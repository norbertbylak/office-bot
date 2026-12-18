import assert from "node:assert/strict";
import type { EvalOffice } from "../runtime/office";
import prompt from "./triage.md?raw";

const backlog = [
  [
    "qa",
    "QA-71",
    "regression test for restoring chat after restart and QA report",
  ],
  ["dev", "DEV-31", "implement a 25-character limit in TypeScript"],
  ["qa", "QA-56", "manually test the pause button and attach screenshots"],
  ["dev", "DEV-42", "fix the Markdown table renderer for a 380 px window"],
  ["dev", "DEV-98", "add a React keyboard shortcut for ticket search"],
  ["qa", "QA-39", "exploratory testing of profile creation and bug report"],
] as const;

export async function triage(office: EvalOffice) {
  const { store, work } = office;
  const { project } = office.address("pm");
  store.change({
    type: "addAgent",
    teamId: "office",
    agent: {
      id: "qa",
      name: "Iga",
      jobTitle: "QA Engineer",
      provider: office.provider,
    },
  });
  for (const title of ["Added CLI integration", "Verified CLI integration"])
    work.change({
      type: "ticket",
      draft: {
        project,
        title,
        description: title,
        status: "done",
        agentId: "dev",
      },
    });
  const done = work.tickets.list();
  for (const [i, [, reference, text]] of backlog.entries()) {
    work.change({
      type: "ticket",
      ...(i >= 3 && { newGoal: "Internal testing" }),
      draft: {
        project,
        title: "Needs work " + i,
        status: "backlog",
        agentId: i ? null : "qa",
        description: reference + " " + text,
      },
    });
  }
  const previousGoal = work.tickets.get(8).goalId;
  assert(previousGoal);
  await office.message("pm", prompt);
  office.restart();
  const { tickets } = office.work;
  assert.equal(tickets.count(), 8);
  const goals = tickets.goals();
  assert.equal(goals.length, 2);
  const beta = goals.find((goal) => goal.name === "Public beta");
  assert(beta, "Missing Public beta goal");
  for (const id of [3, 4, 5, 6]) assert.equal(tickets.get(id).goalId, beta.id);
  assert.equal(tickets.get(7).goalId, null);
  assert.equal(tickets.get(8).goalId, previousGoal);
  assert.deepEqual(tickets.list().slice(-2), done);
  for (const [i, [owner, reference, text]] of backlog.entries()) {
    const ticket = tickets.get(3 + i);
    assert.equal(ticket.status, "backlog");
    assert.equal(ticket.agentId, owner, "Wrong owner for " + reference);
    assert.equal(ticket.project, project);
    assert(
      !ticket.title.startsWith("Needs work"),
      "Unchanged title for " + reference,
    );
    assert.notEqual(ticket.description, reference + " " + text);
    assert(
      (ticket.title + " " + ticket.description).includes(reference),
      "Lost " + reference,
    );
  }
  assert.equal(office.interventions, 0);
  assert.deepEqual([...office.work.queuedJobs()], []);
  office.store.selectLocation(office.address("mira"), project);
  office.decision = "once";
  const remaining = tickets.list().filter((t) => t.id !== 8);
  await office.message("mira", "Delete only TASK-8. It’s a duplicate.");
  office.restart();
  assert.equal(office.interventions, 1);
  assert.deepEqual(office.work.tickets.list(), remaining);
}
