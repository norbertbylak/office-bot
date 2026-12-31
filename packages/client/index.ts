import {
  RemoteError,
  errors,
  invitation,
  pairing,
  protocolVersion,
  result,
  session,
  topics,
  accept,
  summary,
  board,
  conversation,
  id,
  offices,
  workspaceEntry,
  type Action,
  type Event,
  type Session,
  type Role,
  type Operation,
  type Invitation,
  type z,
  type message,
} from "@office-bot/shared";

async function post(origin: string, payload: unknown, token?: string) {
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 20000);
  try {
    const response = await fetch(origin + (token ? "/v1/call" : "/v1/pair"), {
      method: "POST",
      redirect: "error",
      credentials: "omit",
      signal: abort.signal,
      headers: {
        "Content-Type": "application/json",
        ...(token && { Authorization: "Bearer " + token }),
      },
      body: JSON.stringify({ version: protocolVersion, payload }),
    });
    const data: unknown = await response.json();
    if (!response.ok) {
      const reason = errors.safeParse(
        data && typeof data === "object" && "reason" in data
          ? data.reason
          : null,
      );
      throw new RemoteError(reason.success ? reason.data : "offline");
    }
    return result.parse(data).data;
  } catch (e) {
    if (e instanceof RemoteError) throw e;
    throw new RemoteError("offline");
  } finally {
    clearTimeout(timeout);
  }
}

export function readInvitation(text: string, role: Role) {
  let value: Invitation;
  try {
    value = invitation.parse(JSON.parse(text));
  } catch {
    throw new RemoteError("invalid");
  }
  if (value.role !== role) throw new RemoteError("denied");
  return value;
}

export async function beginPairing(invite: Invitation, device: string) {
  const { endpoint, host } = invite;
  const { code, claim } = pairing.parse(
    await post(endpoint, { type: "join", invite: invite.invite, host, device }),
  );
  return {
    code,
    async poll() {
      const response = await post(endpoint, { type: "claim", claim });
      if (response === null) return null;
      const grant = session.parse(response);
      if (
        grant.endpoint !== endpoint ||
        grant.host !== host ||
        grant.workspace !== invite.workspace ||
        grant.role !== invite.role
      )
        throw new RemoteError("denied");
      return grant;
    },
  };
}

export type ConnectionState = "connecting" | "online" | "offline" | "denied";

// A retry in the same editor keeps its ID. An edited or confirmed action starts a new intent.
export function pendingCommand(newId: () => string) {
  let pending: { payload: string; id: string } | undefined;
  return {
    idFor(command: unknown) {
      const payload = JSON.stringify(command);
      if (pending?.payload !== payload) pending = { payload, id: newId() };
      return pending.id;
    },
    clear() {
      pending = undefined;
    },
  };
}

export class OfficeClient {
  constructor(readonly grant: Session) {}
  call(name: string, args: unknown[] = [], workspace = this.grant.workspace) {
    const command: Operation = { workspace, name, args };
    return post(this.grant.endpoint, command, this.grant.token);
  }
  async offices() {
    return offices.parse(await this.call("offices"));
  }
  async create(name: string) {
    return workspaceEntry.parse(await this.call("create", [name]));
  }
  async summary(before?: string) {
    return summary.parse(await this.call("summary", before ? [before] : []));
  }
  async tickets(offset = 0, selected?: number) {
    return board.parse(
      await this.call("tickets", selected ? [0, selected] : [offset]),
    );
  }
  async chat(agentId: string, thread?: string, fresh = false, before?: string) {
    return conversation.parse(
      await this.call("conversation", [{ agentId, thread, fresh, before }]),
    );
  }
  async send(input: z.infer<typeof message>) {
    accept.parse(await this.call("send", [input]));
  }
  async stop(agentId: string, thread: string, turn: string) {
    accept.parse(await this.call("stopTurn", [{ agentId, thread, id: turn }]));
  }
  async change(command: string, action: Action) {
    accept.parse(
      await this.call("ticketAction", [{ id: id.parse(command), action }]),
    );
  }

  subscribe(
    refresh: (event?: Event) => void,
    state: (status: ConnectionState) => void,
  ) {
    let active = true;
    let retry: ReturnType<typeof setTimeout>;
    let socket: WebSocket | undefined;
    let delay = 500;
    const connect = () => {
      if (!active) return;
      state("connecting");
      const ws = new WebSocket(
        this.grant.endpoint.replace(/^http/, "ws") + "/v1/events",
      );
      socket = ws;
      let watchdog = setTimeout(() => ws.close(), 15000);
      ws.onopen = () => {
        if (active) ws.send(this.grant.token);
      };
      ws.onmessage = ({ data }) => {
        if (!active || typeof data !== "string") return;
        clearTimeout(watchdog);
        watchdog = setTimeout(() => ws.close(), 42000);
        if (data === "ping") return;
        if (data === "ready") {
          delay = 500;
          state("online");
          refresh();
          return;
        }
        try {
          refresh(topics.parse(JSON.parse(data)));
        } catch {
          ws.close();
        }
      };
      ws.onerror = () => ws.close();
      ws.onclose = ({ code }) => {
        clearTimeout(watchdog);
        if (!active) return;
        if (code === 4003) {
          state("denied");
          return;
        }
        state("offline");
        retry = setTimeout(connect, delay);
        delay = Math.min(delay * 2, 10000);
      };
    };
    connect();
    return () => {
      active = false;
      clearTimeout(retry);
      socket?.close();
    };
  }
}
export { liveQuery } from "./query";
