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

import { transport, type PinnedTransport, type Transport } from "./transport";
export type { PinnedTransport, Transport } from "./transport";

async function post(
  connection: Transport,
  origin: string,
  payload: unknown,
  token?: string,
) {
  try {
    const response = await connection.post(
      origin + (token ? "/v1/call" : "/v1/pair"),
      JSON.stringify({ version: protocolVersion, payload }),
      token,
    );
    const { data } = response;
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

export async function beginPairing(
  invite: Invitation,
  device: string,
  pinned?: PinnedTransport,
) {
  const connection = transport(invite, pinned);
  const { endpoint, host } = invite;
  const { code, claim } = pairing.parse(
    await post(connection, endpoint, {
      type: "join",
      invite: invite.invite,
      host,
      device,
    }),
  );
  return {
    code,
    async poll() {
      const response = await post(connection, endpoint, {
        type: "claim",
        claim,
      });
      if (response === null) return null;
      const grant = session.parse(response);
      if (
        grant.endpoint !== endpoint ||
        grant.lan?.fingerprint !== invite.lan?.fingerprint ||
        grant.lan?.hostname !== invite.lan?.hostname ||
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

// A live board refresh can advance both the version and the discussion
// position before the phone receives the acknowledgement. Replay that exact
// command on retry, so the host can recognize the original receipt.
export function ticketSubmission(newId: () => string) {
  const pending = pendingCommand(newId);
  let uncertain: Extract<Action, { type: "comment" }> | undefined;
  function clear() {
    pending.clear();
    uncertain = undefined;
  }
  return {
    clear,
    async send(client: OfficeClient, action: Action) {
      if (
        uncertain &&
        action.type === "comment" &&
        uncertain.current.id === action.current.id &&
        uncertain.text === action.text &&
        uncertain.recipientId === action.recipientId &&
        JSON.stringify(uncertain.mentions) === JSON.stringify(action.mentions)
      )
        action = uncertain;
      uncertain = undefined;
      try {
        await client.change(pending.idFor(action), action);
        clear();
      } catch (error) {
        if (
          error instanceof RemoteError &&
          error.reason === "offline" &&
          action.type === "comment"
        ) {
          uncertain = action;
        }
        throw error;
      }
    },
  };
}

export class OfficeClient {
  private readonly connection: Transport;
  private origin: string;

  constructor(
    readonly grant: Session,
    pinned?: PinnedTransport,
  ) {
    this.connection = transport(grant, pinned);
    this.origin = grant.endpoint;
  }
  call(name: string, args: unknown[] = [], workspace = this.grant.workspace) {
    const command: Operation = { workspace, name, args };
    return post(this.connection, this.origin, command, this.grant.token);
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
    let disconnect: (() => void) | undefined;
    let delay = 500;
    const connect = () => {
      if (!active) return;
      state("connecting");
      let watchdog: ReturnType<typeof setTimeout>;
      let finished = false;
      let stop = () => {};
      const close = (code = 0) => {
        if (finished) return;
        finished = true;
        clearTimeout(watchdog);
        stop();
        if (!active) return;
        if (code === 4003) {
          state("denied");
          return;
        }
        // Only retry the subscription. Never resubmit a command after a lost reply.
        const hostname = this.grant.lan?.hostname;
        if (hostname) {
          this.origin =
            this.origin === this.grant.endpoint
              ? this.grant.endpoint.replace(/\/\/[\d.]+/, "//" + hostname)
              : this.grant.endpoint;
        }
        state("offline");
        retry = setTimeout(connect, delay);
        delay = Math.min(delay * 2, 10000);
      };
      const receive = (data: string) => {
        if (!active || finished) return;
        clearTimeout(watchdog);
        watchdog = setTimeout(close, 42000);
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
          close();
        }
      };
      watchdog = setTimeout(close, 15000);
      stop = this.connection.events(
        this.origin.replace(/^http/, "ws") + "/v1/events",
        this.grant.token,
        receive,
        close,
      );
      if (finished) stop();
      disconnect = close;
    };
    connect();
    return () => {
      active = false;
      clearTimeout(retry);
      disconnect?.();
    };
  }
}
export { liveQuery } from "./query";
