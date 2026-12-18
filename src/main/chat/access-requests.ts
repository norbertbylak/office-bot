import { randomUUID } from "node:crypto";
import { projectAccess } from "#shared/workspace/locations";
import type { NotifyWorkspace } from "#shared/workspace/bridge";
import type {
  AccessRequest,
  AccessDetails,
  AccessDecision,
  ThreadAddress,
} from "#shared/workspace/locations";
import type { ProjectAccessService } from "../workspace/project-access";
import { ProviderFailure } from "../providers/contract";

interface Pending {
  request: AccessRequest;
  resolve: (decision: AccessDecision) => void;
  signal: AbortSignal;
}

// No reusable tokens. Only the trusted window can answer a live, workspace-local request.
export class AccessRequests {
  private readonly pending = new Map<string, Pending>();
  constructor(
    private readonly access: ProjectAccessService,
    private readonly changed: NotifyWorkspace,
  ) {}

  list() {
    return [...this.pending.values()].map(({ request }) => request);
  }

  async ask(
    { thread, project, agentId }: ThreadAddress,
    details: AccessDetails,
    signal: AbortSignal,
  ) {
    signal.throwIfAborted();
    const id = randomUUID();
    const request = { id, thread, project, agentId, ...details };
    const { promise, resolve, reject } =
      Promise.withResolvers<AccessDecision>();
    const stop = () => reject(signal.reason);
    signal.addEventListener("abort", stop, { once: true });
    this.pending.set(id, { request, resolve, signal });
    this.changed("requests");
    try {
      const decision = await promise;
      if (decision === "deny" && !request.operation)
        throw new ProviderFailure("denied");
      return decision;
    } finally {
      signal.removeEventListener("abort", stop);
      this.pending.delete(id);
      this.changed("requests");
    }
  }

  decide(id: string, decision: AccessDecision) {
    const pending = this.pending.get(id);
    if (!pending || !["once", "always", "deny"].includes(decision))
      throw new Error("Invalid access decision");
    pending.signal.throwIfAborted();
    const { project, targetId, temporary, level } = pending.request;
    if (decision === "once" && !temporary) throw new Error("Invalid grant");
    if (decision === "always") {
      if (!level) throw new Error("Cannot persist an operation");
      const current = projectAccess(this.access.locations(), {
        project,
        agentId: targetId,
      });
      if (current !== "write" && current !== level)
        this.access.change({
          kind: "agent",
          project,
          agentId: targetId,
          level,
        });
    }
    this.pending.delete(id);
    pending.resolve(decision);
    return this.access.locations();
  }
}
