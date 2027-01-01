import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import {
  RemoteError,
  endpoint,
  protocolVersion,
  type Invitation,
  type Lan,
  type Device,
  type Role,
  type Session,
} from "@office-bot/shared";

function nonce() {
  return randomBytes(32).toString("base64url");
}
function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

interface Offer {
  invitation: Invitation;
  expires: number;
  pending?: { name: string; code: string; claim: string; approved: boolean };
}

export class Devices {
  private db: DatabaseSync;
  private readonly managers = new Set<string>();
  private offer: Offer | undefined;
  readonly host: string;
  readonly origin: string;

  constructor(
    root: string,
    origin: string,
    readonly lan?: Lan,
  ) {
    this.origin = endpoint.parse(origin);
    this.db = new DatabaseSync(join(root, "devices.sqlite"));
    this.db.exec(`CREATE TABLE IF NOT EXISTS identity(id TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY, digest TEXT UNIQUE NOT NULL, name TEXT NOT NULL, workspace TEXT NOT NULL, role TEXT NOT NULL, push TEXT);`);
    this.db
      .prepare(
        "INSERT INTO identity SELECT ? WHERE NOT EXISTS (SELECT 1 FROM identity)",
      )
      .run(randomUUID());
    this.host = String(this.db.prepare("SELECT id FROM identity").get()!.id);
  }

  get current() {
    if (this.offer && Date.now() >= this.offer.expires) this.cancel();
    return this.offer;
  }

  invite(workspace: string, name: string, role: Role) {
    if (this.lan && role !== "mobile") throw new RemoteError("denied");
    const invitation: Invitation = {
      host: this.host,
      endpoint: this.origin,
      workspace,
      name,
      role,
      invite: nonce(),
      version: protocolVersion,
      ...(this.lan && { lan: this.lan }),
    };
    this.offer = { invitation, expires: Date.now() + 120000 };
    return invitation;
  }

  join(host: string, invite: string, name: string) {
    const offer = this.current;
    if (
      host !== this.host ||
      !offer ||
      offer.pending ||
      offer.invitation.invite !== invite
    )
      throw new RemoteError("expired");
    const code = String(randomInt(100000, 1000000));
    const claim = nonce();
    // Only the opt-in LAN listener issues scan-to-connect invitations.
    // A client cannot request this policy on a proxied host.
    offer.pending = { name, code, claim, approved: !!this.lan };
    return { code, claim };
  }

  approve(code: string) {
    const pending = this.current?.pending;
    if (!pending || pending.code !== code) throw new RemoteError("expired");
    pending.approved = true;
  }

  claim(claim: string): Session | null {
    const offer = this.current;
    if (!offer?.pending || offer.pending.claim !== claim)
      throw new RemoteError("expired");
    if (!offer.pending.approved) return null;
    const token = nonce();
    const { role, workspace } = offer.invitation;
    this.db
      .prepare(
        "INSERT INTO devices(id,digest,name,workspace,role) VALUES(?,?,?,?,?)",
      )
      .run(randomUUID(), digest(token), offer.pending.name, workspace, role);
    this.cancel();
    return {
      host: this.host,
      endpoint: this.origin,
      token,
      role,
      workspace,
      ...(this.lan && { lan: this.lan }),
    };
  }

  cancel() {
    this.offer = undefined;
  }
  // Management is opt-in for one paired phone and ends when sharing stops.
  manage(workspace: string, id: string, enabled: boolean) {
    if (
      !this.devices().some(
        (d) => d.id === id && d.role === "mobile" && d.workspace === workspace,
      )
    )
      throw new RemoteError("denied");
    if (enabled) this.managers.add(id);
    else this.managers.delete(id);
  }

  manages(id: string) {
    return this.managers.has(id);
  }

  authenticate(token: string) {
    const device = this.db
      .prepare("SELECT id,name,role,workspace FROM devices WHERE digest=?")
      .get(digest(token));
    if (!device) throw new RemoteError("denied");
    return {
      ...device,
      management: this.manages(String(device.id)),
    } as unknown as Device;
  }
  devices() {
    return this.db
      .prepare("SELECT id,name,workspace,role FROM devices")
      .all()
      .map((row) => ({
        ...row,
        management: this.manages(String(row.id)),
      })) as unknown as Device[];
  }
  notifications(id: string) {
    return Boolean(
      this.db.prepare("SELECT push FROM devices WHERE id=?").get(id)?.push,
    );
  }
  subscribe(id: string, token: string | null) {
    this.db.prepare("UPDATE devices SET push=? WHERE id=?").run(token, id);
  }
  recipients(workspace: string) {
    return this.db
      .prepare(
        "SELECT DISTINCT push FROM devices WHERE workspace=? AND push IS NOT NULL",
      )
      .all(workspace)
      .map((row) => String(row.push));
  }
  revoke(id: string) {
    this.managers.delete(id);
    this.db.prepare("DELETE FROM devices WHERE id=?").run(id);
  }
  close() {
    this.managers.clear();
    this.db.close();
  }
}
