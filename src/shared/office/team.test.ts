import {
  changeOffice,
  mira,
  restoreManager,
  type Agent,
  type Office,
  type OfficeCommand,
} from "./team";
import { expect, it } from "vitest";

const empty: Office = { teams: ["a", "b"], assignments: [] };
const add = (n: number, teamId: string): OfficeCommand => ({
  type: "addAgent",
  teamId,
  agent: { id: String(n), name: "Agent " + n },
});

it("allocates separate team tables with unique seats up to 200 agents", () => {
  let office = empty;
  for (let n = 0; n < 200; n++)
    office = changeOffice(office, add(n, n % 2 ? "a" : "b"));
  const seats = office.assignments.map((a) => a.bay + "/" + a.slot);
  expect(new Set(seats).size).toBe(200);
  const owners = new Map(office.assignments.map((a) => [a.bay, a.teamId]));
  expect(owners.size).toBe(50);
  expect(office.assignments.every((a) => owners.get(a.bay) === a.teamId)).toBe(
    true,
  );
});

it("ignores a duplicate agent even when added to a different team", () => {
  const office = changeOffice(empty, add(1, "a"));
  expect(changeOffice(office, add(1, "b"))).toBe(office);
});

it("updates the profile without moving the agent, even when two agents share an avatar", () => {
  const agent: Agent = { id: "a", name: "Ada" };
  let office = changeOffice(empty, {
    type: "addAgent",
    teamId: "a",
    agent,
    avatarIndex: 2,
  });
  office = changeOffice(office, {
    type: "addAgent",
    teamId: "b",
    agent: { ...agent, id: "b", name: "Jan" },
    avatarIndex: 1,
  });
  const edited = changeOffice(office, {
    type: "editAgent",
    agentId: "a",
    profile: { name: " Ada M. ", avatarIndex: 1 },
  });
  expect(edited.assignments[0]).toEqual({
    ...office.assignments[0],
    agent: { ...agent, name: "Ada M." },
    avatarIndex: 1,
  });
  expect(edited.assignments[1]).toBe(office.assignments[1]);
  expect(
    changeOffice(edited, {
      type: "editAgent",
      agentId: "a",
      profile: { name: " ", avatarIndex: 0 },
    }),
  ).toBe(edited);
});

it("protects Mira from a stale rename while allowing instructions, avatars and names of other agents to change", () => {
  const office = changeOffice(empty, {
    type: "addAgent",
    agent: mira,
    teamId: "a",
  });
  const edited = changeOffice(office, {
    type: "editAgent",
    agentId: mira.id,
    profile: {
      name: "Someone else",
      avatarIndex: 2,
      instructions: "Help with tasks.",
    },
  });
  expect(edited.assignments[0]).toMatchObject({
    avatarIndex: 2,
    agent: { ...mira, instructions: "Help with tasks." },
  });
  const oldSeat = edited.assignments[0]!;
  const old = {
    ...edited,
    assignments: [
      { ...oldSeat, agent: { ...oldSeat.agent, name: "Old name" } },
    ],
  };
  expect(restoreManager(old)).toEqual(edited);
  expect(restoreManager(edited)).toBe(edited);
});

it("keeps the manager assigned when clearing and rewriting instructions", () => {
  const office = changeOffice(empty, {
    type: "addAgent",
    teamId: "a",
    agent: {
      id: "ada",
      name: "Ada",
      role: "manager",
      instructions: "Review drafts.",
    },
  });
  const profile = { name: "Ada", avatarIndex: 0 };
  const clear = changeOffice(office, {
    type: "editAgent",
    agentId: "ada",
    profile: { ...profile, instructions: "" },
  });
  expect(clear.assignments[0]?.agent).toEqual({
    id: "ada",
    name: "Ada",
    role: "manager",
    instructions: "",
  });
  const edited = changeOffice(clear, {
    type: "editAgent",
    agentId: "ada",
    profile: { ...profile, instructions: "  Summarize builds.  " },
  });
  expect(edited.assignments[0]?.agent).toEqual({
    id: "ada",
    name: "Ada",
    role: "manager",
    instructions: "Summarize builds.",
  });
});

it("rejects normalized duplicate names on manual add and rename, but permits editing one's own profile", () => {
  const office = changeOffice(empty, add(1, "a"));
  const rename = (name: string) =>
    changeOffice(office, {
      type: "editAgent",
      agentId: "1",
      profile: { name, avatarIndex: 1 },
    });
  expect(() => rename(" ＭiRa ")).toThrow();
  expect(() =>
    changeOffice(office, {
      type: "addAgent",
      agent: { id: "2", name: " agent １ " },
      teamId: "b",
    }),
  ).toThrow();
  expect(rename("AGENT 1").assignments[0]?.agent.name).toBe("AGENT 1");
});

it("keeps the saved model on setup replay but drops it when the provider changes", () => {
  const model = { id: "sonnet", effort: "medium", fast: false };
  const office = changeOffice(changeOffice(empty, add(1, "a")), {
    type: "selectModel",
    agentId: "1",
    provider: "claude",
    model,
  });
  const replay = changeOffice(office, {
    type: "selectProvider",
    agentId: "1",
    provider: "claude",
  });
  expect(replay.assignments[0]?.agent.model).toEqual(model);
  const switched = changeOffice(replay, {
    type: "selectProvider",
    agentId: "1",
    provider: "codex",
  });
  expect(switched.assignments[0]?.agent.provider).toBe("codex");
  expect(switched.assignments[0]?.agent.model).toBeUndefined();
});
