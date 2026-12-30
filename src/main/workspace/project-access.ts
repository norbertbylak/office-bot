import type { DatabaseSync } from "node:sqlite";
import { isAbsolute, sep } from "node:path";
import { z } from "zod";
import type { Office } from "#shared/office/team";
import {
  executionPolicy,
  levels,
  privateSpace,
  projectAccess,
  type Locations,
  type ChatAddress,
  type ThreadAddress,
  type AccessChange,
  type AccessLevel,
  type ProjectPolicy,
} from "#shared/workspace/locations";
import {
  executionDefaults,
  type ExecutionPolicy,
  type ExecutionSettings,
  type ExecutionChange,
} from "#shared/workspace/execution";
import { sharedDirectory } from "./shared-files";
import { transaction } from "../db/database";
import {
  consultationWorkspace,
  resolveWorkspace,
  type RunWorkspace,
} from "./agent-workspace";

const level = z.enum(levels);
const capability = z.enum(["fullAccess", "automatic"]);
const changeSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("agent"),
    agentId: z.string(),
    project: z.string(),
    level: level.nullable(),
  }),
  z.strictObject({ kind: z.literal("team"), project: z.string(), level }),
  z.strictObject({
    kind: z.literal("execution"),
    agentId: z.string().min(1).optional(),
    capability,
    enabled: z.boolean().nullable(),
  }),
]);

export class ProjectAccessDenied extends Error {}

export class ProjectAccessService {
  private readonly activeFolders = new Set<ChatAddress>();

  constructor(
    private readonly db: DatabaseSync,
    private readonly office: () => Office,
  ) {}

  agent(id: string) {
    const member = this.office().assignments.find(
      ({ agent }) => agent.id === id,
    );
    if (!member) throw new Error("Unknown agent");
    return member.agent;
  }

  locations(): Locations {
    const policies: Record<string, ProjectPolicy> = {};
    for (const { path, team } of this.db
      .prepare("SELECT path,team FROM projects ORDER BY rowid DESC")
      .all()) {
      policies[String(path)] = { team: level.parse(team), overrides: {} };
    }
    for (const row of this.db.prepare("SELECT * FROM project_grants").all()) {
      policies[String(row.project)]!.overrides[String(row.agent)] = level.parse(
        row.level,
      );
    }
    const selected = Object.fromEntries(
      this.db
        .prepare("SELECT agent,location FROM agent_locations")
        .all()
        .map((row) => [String(row.agent), String(row.location)]),
    );
    const execution: ExecutionSettings = {
      defaults: { ...executionDefaults },
      overrides: {},
    };
    for (const row of this.db
      .prepare("SELECT * FROM execution_settings")
      .all()) {
      // Older offices can retain retired settings. New changes still use the strict schema.
      if (!Object.hasOwn(executionDefaults, String(row.capability))) continue;
      const owner = String(row.owner);
      const target = owner
        ? (execution.overrides[owner] ??= {})
        : execution.defaults;
      target[capability.parse(row.capability)] = row.enabled === 1;
    }
    return { projects: Object.keys(policies), policies, selected, execution };
  }

  current(agentId: string) {
    this.agent(agentId);
    const row = this.db
      .prepare("SELECT location FROM agent_locations WHERE agent=?")
      .get(agentId);
    return row ? String(row.location) : privateSpace(agentId);
  }

  threadProject(agentId: string, thread: string, locations = this.locations()) {
    const row = this.db
      .prepare("SELECT project FROM threads WHERE id=? AND agent=?")
      .get(thread, agentId);
    if (!row) throw new Error("Unknown conversation");
    const project = String(row.project);
    if (projectAccess(locations, { agentId, project }) === "none")
      return { project: privateSpace(agentId), projectUnavailable: true };
    return { project };
  }

  // The provider session belongs to both the conversation and its directory.
  bindFolder({ thread, project }: ThreadAddress) {
    const moved = this.db
      .prepare("UPDATE threads SET project=? WHERE id=? AND project<>?")
      .run(project, thread, project);
    if (moved.changes)
      this.db
        .prepare("DELETE FROM provider_sessions WHERE thread=?")
        .run(thread);
  }

  checkSelected(address: ChatAddress) {
    const agent = this.agent(address.agentId);
    const locations = this.locations();
    const selected =
      address.thread === undefined
        ? (locations.selected[agent.id] ?? privateSpace(agent.id))
        : this.threadProject(agent.id, address.thread, locations).project;
    if (
      address.project !== selected ||
      projectAccess(locations, address) === "none"
    )
      throw new Error("Stale workspace");
    return agent;
  }

  canUse(address: ChatAddress) {
    this.agent(address.agentId);
    return projectAccess(this.locations(), address) !== "none";
  }

  require(address: ChatAddress) {
    this.agent(address.agentId);
    const permission = projectAccess(this.locations(), address);
    if (permission === "none")
      throw new ProjectAccessDenied("Project access denied");
    return permission;
  }

  register(
    address: ChatAddress,
    path: string,
    team: AccessLevel,
    select: boolean,
  ) {
    this.checkSelected(address);
    if (!isAbsolute(path) || path === sep) throw new Error("Invalid project");
    const before = this.locations();
    const projects = before.projects;
    if (
      projects.some(
        (other) => other.startsWith(path + sep) || path.startsWith(other + sep),
      )
    )
      throw new Error("Overlapping projects");
    return transaction(this.db, () => {
      const added = this.db
        .prepare("INSERT OR IGNORE INTO projects(path, team) VALUES (?,?)")
        .run(path, level.parse(team));
      if (added.changes && team === "none")
        this.override(path, address.agentId, "write");
      // Reopening an existing folder never silently replaces its policy.
      if (added.changes) this.reconcile(before, this.locations());
      return select ? this.saveSelection(address, path) : this.locations();
    });
  }

  select(address: ChatAddress, project: string) {
    this.checkSelected(address);
    return transaction(this.db, () => this.saveSelection(address, project));
  }

  private saveSelection({ agentId, thread }: ChatAddress, project: string) {
    this.require({ agentId, project });
    if (thread !== undefined) {
      if (
        this.db
          .prepare("SELECT 1 FROM turns WHERE thread=? AND status='running'")
          .get(thread)
      )
        throw new Error("Conversation in use");
      this.bindFolder({ thread, agentId, project });
    }
    this.db
      .prepare(
        "INSERT INTO agent_locations(agent,location) VALUES (?,?) ON CONFLICT(agent) DO UPDATE SET location=excluded.location",
      )
      .run(agentId, project);
    return this.locations();
  }

  private override(
    project: string,
    agentId: string,
    value: AccessLevel | null,
  ) {
    if (value === null)
      this.db
        .prepare("DELETE FROM project_grants WHERE project=? AND agent=?")
        .run(project, agentId);
    else
      this.db
        .prepare("INSERT OR REPLACE INTO project_grants VALUES(?,?,?)")
        .run(project, agentId, value);
  }

  initializeExecution(defaults: ExecutionPolicy) {
    for (const capability of ["fullAccess", "automatic"] as const)
      this.setExecution({
        kind: "execution",
        capability,
        enabled: defaults[capability],
      });
  }

  private setExecution({ agentId, capability, enabled }: ExecutionChange) {
    const owner = agentId ?? "";
    if (enabled === null) {
      this.db
        .prepare(
          "DELETE FROM execution_settings WHERE owner=? AND capability=?",
        )
        .run(owner, capability);
    } else {
      this.db
        .prepare("INSERT OR REPLACE INTO execution_settings VALUES(?,?,?)")
        .run(owner, capability, Number(enabled));
    }
  }

  change(input: AccessChange) {
    const change = changeSchema.parse(input);
    if (change.kind !== "team" && change.agentId !== undefined)
      this.agent(change.agentId);
    const before = this.locations();
    if (
      change.kind !== "execution" &&
      !before.projects.includes(change.project)
    )
      throw new Error("Unknown project");
    return transaction(this.db, () => {
      switch (change.kind) {
        case "execution":
          this.setExecution(change);
          break;
        case "team":
          this.db
            .prepare("UPDATE projects SET team=? WHERE path=?")
            .run(change.level, change.project);
          break;
        case "agent":
          this.override(change.project, change.agentId, change.level);
      }
      this.reconcile(
        before,
        this.locations(),
        change.kind === "execution" ? undefined : change.project,
      );
      return this.locations();
    });
  }

  private reconcile(before: Locations, after: Locations, project?: string) {
    for (const {
      agent: { id: agentId },
    } of this.office().assignments) {
      const old = executionPolicy(before, agentId);
      const next = executionPolicy(after, agentId);
      const global =
        old.fullAccess !== next.fullAccess || old.automatic !== next.automatic;
      if (
        !global &&
        (!project ||
          projectAccess(before, { agentId, project }) ===
            projectAccess(after, { agentId, project }))
      )
        continue;
      // A conversation can span folders. Dropping access also invalidates
      // sessions that received that folder's history in a previous handoff.
      const revoked =
        project && projectAccess(after, { agentId, project }) === "none";
      const scope = global || revoked ? null : project!;
      const running = this.db
        .prepare(
          "SELECT 1 FROM threads JOIN turns ON turns.thread=threads.id WHERE agent=? AND (? IS NULL OR project=?) AND status='running'",
        )
        .get(agentId, scope, scope);
      if (
        running ||
        [...this.activeFolders].some(
          (peer) =>
            peer.agentId === agentId && (!scope || peer.project === scope),
        )
      )
        throw new Error("Project in use");
      const selected = after.selected[agentId];
      if (
        selected &&
        projectAccess(after, { agentId, project: selected }) === "none"
      )
        this.db
          .prepare("DELETE FROM agent_locations WHERE agent=?")
          .run(agentId);
      this.db
        .prepare(
          "DELETE FROM provider_sessions WHERE thread IN (SELECT id FROM threads WHERE agent=? AND (? IS NULL OR project=?))",
        )
        .run(agentId, scope, scope);
    }
  }

  workspace(
    dataDir: string,
    address: ChatAddress,
    consultation = false,
  ): RunWorkspace {
    const permission = this.require(address);
    if (consultation) return this.readOnly(dataDir, address);
    const workspace = resolveWorkspace(dataDir, address);
    if (permission === "read") return { ...workspace, readOnly: true };
    return {
      ...workspace,
      ...executionPolicy(this.locations(), address.agentId),
    };
  }

  private readOnly(dataDir: string, address: ChatAddress): RunWorkspace {
    if (!this.locations().projects.includes(address.project))
      return {
        ...consultationWorkspace(dataDir),
        readOnly: true,
        sharedDirectory: sharedDirectory(dataDir),
      };
    return {
      ...resolveWorkspace(dataDir, address),
      consultation: true,
      readOnly: true,
    };
  }

  // A temporary grant belongs to this single call. No session or database grant survives it.
  async consult<T>(
    dataDir: string,
    address: ChatAddress,
    once: boolean,
    send: (workspace: RunWorkspace) => Promise<T>,
  ) {
    this.agent(address.agentId);
    if (!once) this.require(address);
    return this.whileInUse(address, () =>
      send(this.readOnly(dataDir, address)),
    );
  }

  async whileInUse<T>(address: ChatAddress, execute: () => Promise<T>) {
    this.activeFolders.add(address);
    try {
      return await execute();
    } finally {
      this.activeFolders.delete(address);
    }
  }

  inUse(agentId: string) {
    return [...this.activeFolders].some((peer) => peer.agentId === agentId);
  }
}
