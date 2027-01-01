import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { createServer as createSecureServer } from "node:https";
import type { LocalRoute } from "./lan";
import { WebSocketServer, type WebSocket } from "ws";
import QRCode from "qrcode";
import {
  RemoteError,
  loopback,
  linkRequest,
  request,
  operation,
  protocolVersion,
  secret,
  type PairingState,
  type Device,
  type Event,
  type Operation,
} from "@office-bot/shared";
import { Devices } from "./devices";

export type Handler = (device: Device, command: Operation) => unknown;
export class OfficeServer {
  readonly devices: Devices;
  private readonly sockets = new Map<WebSocket, Device>();
  private readonly http;
  readonly address: string;
  private readonly ws = new WebSocketServer({
    noServer: true,
    maxPayload: 128,
    perMessageDeflate: false,
  });
  private attempts = 0;
  private reset = 0;
  private heartbeat?: ReturnType<typeof setInterval>;
  private qr = "";

  constructor(
    root: string,
    route: string | LocalRoute,
    private readonly handle: Handler,
  ) {
    const options = { requestTimeout: 20000, headersTimeout: 10000 };
    if (typeof route === "string") {
      this.http = createServer(options);
      this.address = loopback;
      this.devices = new Devices(root, route);
    } else {
      this.http = createSecureServer({
        ...options,
        ...route.tls,
        handshakeTimeout: 8000,
      });
      this.address = route.address;
      this.devices = new Devices(root, route.origin, route.lan);
    }
    this.http.maxConnections = 64;
    this.http.on("request", (req, res) => {
      void this.respond(req, res);
    });
    this.http.on("upgrade", (req, socket, head) => {
      if (
        req.url !== "/v1/events" ||
        (req.headers.origin && req.headers.origin !== this.devices.origin)
      ) {
        socket.destroy();
        return;
      }
      this.ws.handleUpgrade(req, socket, head, (peer) => this.subscribe(peer));
    });
  }

  async listen(port: number) {
    await new Promise<void>((resolve, reject) => {
      this.http.once("error", reject);
      this.http.listen(port, this.address, () => {
        this.http.off("error", reject);
        resolve();
      });
    });
    this.heartbeat = setInterval(() => {
      for (const socket of this.sockets.keys()) socket.send("ping");
    }, 15000);
    const address = this.http.address();
    if (!address || typeof address === "string")
      throw new Error("Missing address");
    return address.port;
  }

  private subscribe(socket: WebSocket) {
    const timer = setTimeout(() => socket.terminate(), 5000);
    socket.on("error", () => socket.terminate());
    socket.on("close", () => {
      clearTimeout(timer);
      this.sockets.delete(socket);
    });
    socket.on("message", (data) => {
      if (this.sockets.has(socket)) {
        socket.close(1008);
        return;
      }
      try {
        if (!Buffer.isBuffer(data)) throw new RemoteError("invalid");
        const device = this.devices.authenticate(
          secret.parse(data.toString("utf8")),
        );
        clearTimeout(timer);
        this.sockets.set(socket, device);
        socket.send("ready");
      } catch {
        socket.close(4003);
      }
    });
  }

  publish(event: Event) {
    const message = JSON.stringify(event);
    for (const [socket, device] of this.sockets) {
      if (device.role !== "desktop" && device.workspace !== event.workspace)
        continue;
      if (socket.bufferedAmount > 65536) socket.terminate();
      else socket.send(message);
    }
  }

  private async respond(req: IncomingMessage, res: ServerResponse) {
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    try {
      const link = req.url === "/v1/pair";
      if (
        (!link && req.url !== "/v1/call") ||
        req.method !== "POST" ||
        (req.headers.origin && req.headers.origin !== this.devices.origin) ||
        req.headers["content-type"]?.split(";")[0] !== "application/json"
      )
        throw new RemoteError("invalid");
      if (Date.now() > this.reset) {
        this.attempts = 0;
        this.reset = Date.now() + 60000;
      }
      if (this.attempts >= 120) throw new RemoteError("limit");
      let device: Device | undefined;
      if (!link) {
        const header = req.headers.authorization;
        if (!header?.startsWith("Bearer ")) throw new RemoteError("denied");
        try {
          device = this.devices.authenticate(header.slice(7));
        } catch {
          this.attempts++;
          throw new RemoteError("denied");
        }
      } else this.attempts++;
      const chunks: Buffer[] = [];
      let bytes = 0;
      for await (const part of req as AsyncIterable<Buffer>) {
        bytes += part.length;
        if (bytes > (link ? 2048 : 9 * 1024 * 1024))
          throw new RemoteError("limit");
        chunks.push(part);
      }
      const body = request.parse(JSON.parse(Buffer.concat(chunks).toString()));
      if (body.version !== protocolVersion)
        throw new RemoteError("incompatible");
      let data: unknown;
      if (!device) {
        const input = linkRequest.parse(body.payload);
        data =
          input.type === "join"
            ? this.devices.join(input.host, input.invite, input.device)
            : this.devices.claim(input.claim);
      } else {
        const cmd = operation.parse(body.payload);
        if (device.role !== "desktop" && cmd.workspace !== device.workspace)
          throw new RemoteError("denied");
        // Recheck the grant after an upload, which can outlive revocation.
        const current = this.devices.authenticate(
          req.headers.authorization!.slice(7),
        );
        data = await this.handle(current, cmd);
        // A confirmed removal revokes every phone, including the caller.
        const removed =
          cmd.name === "officeRequest" &&
          data &&
          typeof data === "object" &&
          "removed" in data &&
          data.removed === true;
        if (cmd.name !== "disconnect" && !removed)
          this.devices.authenticate(req.headers.authorization!.slice(7));
      }
      res.end(JSON.stringify({ data: data ?? null }));
    } catch (error) {
      const reason = error instanceof RemoteError ? error.reason : "invalid";
      res.statusCode =
        reason === "denied" ? 403 : reason === "conflict" ? 409 : 400;
      res.end(JSON.stringify({ reason }));
    }
  }

  async invite(workspace: string, name: string, role: Device["role"]) {
    this.qr = "";
    const invite = this.devices.invite(workspace, name, role);
    const value = JSON.stringify(invite);
    const qr = await QRCode.toDataURL(value, { width: 320, margin: 4 });
    if (this.devices.current?.invitation === invite) this.qr = qr;
    return value;
  }

  phones(workspace: string) {
    return this.devices
      .devices()
      .filter(
        (phone) => phone.workspace === workspace && phone.role === "mobile",
      );
  }

  state(workspace: string): PairingState {
    const current = this.devices.current;
    const offer =
      current?.invitation.workspace === workspace &&
      current.invitation.role === "mobile"
        ? current
        : undefined;
    const pending = offer?.pending;
    return {
      origin: this.devices.origin,
      direct: !!this.devices.lan,
      devices: this.phones(workspace),
      ...(offer && {
        invitation: {
          qr: this.qr,
          value: JSON.stringify(offer.invitation),
          expires: offer.expires,
          ...(pending &&
            !this.devices.lan && {
              pending: { code: pending.code, device: pending.name },
            }),
        },
      }),
    };
  }

  revoke(id: string) {
    this.devices.revoke(id);
    for (const [socket, device] of this.sockets)
      if (device.id === id) {
        this.sockets.delete(socket);
        socket.close(4003);
      }
  }

  close() {
    clearInterval(this.heartbeat);
    for (const socket of this.ws.clients) socket.terminate();
    this.ws.close();
    this.http.close();
    this.http.closeAllConnections();
    this.devices.close();
  }
}

export { Devices };
export type { LocalRoute };
export function terminalQR(invite: string) {
  return QRCode.toString(invite, { type: "terminal", small: true });
}
