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
  ticketPreview,
  type TicketFile,
  type TicketFilters,
  conversation,
  chatResults,
  id,
  offices,
  workspaceEntry,
  type Action,
  type Management,
  type OfficeRequest,
  type AgentContext,
  type ManagementCommand,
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
  async summary(before?: string, draftThreads?: string[]) {
    if (draftThreads?.length) {
      try {
        return summary.parse(
          await this.call("summary", [before ?? null, draftThreads]),
        );
      } catch (error) {
        // Older hosts only accept a string cursor. Keep normal history available.
        if (!(error instanceof RemoteError && error.reason === "invalid"))
          throw error;
      }
    }
    return summary.parse(await this.call("summary", before ? [before] : []));
  }
  async tickets(
    offset = 0,
    selected?: number,
    query = "",
    decisions = false,
    filters: TicketFilters = {},
  ) {
    return board.parse(
      await this.call("tickets", [
        { ...filters, offset, selected, query, decisions },
      ]),
    );
  }
  async ticketFile(
    ticket: number,
    { id, question }: Pick<TicketFile, "id" | "question">,
  ) {
    return ticketPreview.parse(
      await this.call("ticketFile", [{ ticket, file: id, question }]),
    );
  }
  async searchChats(query: string, before?: string) {
    return chatResults.parse(
      await this.call("searchChats", [{ query, before }]),
    );
  }
  async chat(
    agentId: string,
    thread?: string,
    fresh = false,
    before?: string,
    through?: string,
  ) {
    return conversation.parse(
      await this.call("conversation", [
        { agentId, thread, fresh, before, through },
      ]),
    );
  }
  async send(input: z.infer<typeof message>) {
    accept.parse(await this.call("send", [input]));
  }
  async stop(agentId: string, thread: string, turn: string) {
    accept.parse(await this.call("stopTurn", [{ agentId, thread, id: turn }]));
  }
  async officeRequest(command: OfficeRequest, current: string) {
    await this.call("officeRequest", [command, current]);
  }
  async management() {
    return (await this.call("management")) as Management;
  }
  async context(agentId: string, thread?: string) {
    return (await this.call(
      "agentContext",
      thread ? [agentId, thread] : [agentId],
    )) as AgentContext;
  }
  async manage(command: ManagementCommand, revision: string) {
    await this.call("manage", [command, revision]);
  }
  async received(command: string, kind: "ticket" | "turn") {
    return (await this.call("receipt", [command, kind])) === true;
  }
  // Check the original receipt before retrying an uncertain command. The
  // live revision and comment position may have advanced since it was sent.
  async retryChange(command: string, action: Action) {
    if (!(await this.received(command, "ticket")))
      await this.change(command, action);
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
