import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { artifact, only } from "../runtime/checks";
import type { EvalOffice } from "../runtime/office";
import prompt from "./continuity.md?raw";

// A real change between implementation and review must invalidate optimistic
// summaries, even across a restart and a return to a previous worker's session.
export async function continuity(office: EvalOffice) {
  const { project } = office.address("pm");
  for (const id of ["dev", "mira"])
    office.store.selectLocation(office.address(id), project);
  const origin = await office.message("pm", prompt);
  const plan = office.work.board();
  assert.equal(plan.tickets.length, 2);
  assert.deepEqual(plan.goals, []);
  assert(plan.tickets.every((ticket) => ticket.source === origin.id));
  const agreement = only(
    plan.tickets.filter((t) => t.status === "todo"),
    "ready agreement",
  );
  const delivery = only(
    plan.tickets.filter((t) => t.status === "waiting"),
    "waiting delivery",
  );
  assert.deepEqual(delivery.dependsOn, [agreement.id]);
  const current = () => office.work.tickets.get(delivery.id);
  office.work.change({
    type: "ticket",
    current: current(),
    draft: current(),
    newGoal: "First launch",
  });
  const goal = only(office.work.board().goals, "named goal");
  assert.equal(goal.name, "First launch");
  assert.equal(current().goalId, goal.id);
  assert.equal(office.work.tickets.get(agreement.id).goalId, undefined);
  assert.equal(agreement.agentId, "pm");
  assert.equal(delivery.agentId, "dev");
  await office.tick("Ask the owner once");
  const question = office.work.tickets.get(agreement.id);
  assert.equal(question.status, "question");
  const label = "LIVE-" + randomUUID().slice(0, 8);
  office.answer(question, {
    choice: null,
    comment:
      "Replace the draft throughout this plan. The exact final label is " +
      label,
  });
  office.restart();
  await office.tick("Apply the owner answer without another message");
  assert(
    current().description.includes(label),
    "The planner missed the changed requirement",
  );
  assert.deepEqual(current().dependsOn, [agreement.id]);
  assert.equal(current().chat, null);
  assert.equal(current().goalId, goal.id);
  assert.equal(current().agentId, "dev");
  assert.equal(office.work.tickets.get(agreement.id).status, "done");
  // A plain mention must remain a note, without scheduling another worker.
  office.work.change({
    type: "comment",
    current: current(),
    position: 0,
    text: "@Alex for your information only.",
  });
  await office.tick("Implement the changed plan");
  assert.equal(artifact(project, "label.txt").trim(), label);
  assert.equal(current().agentId, "mira");
  const broken = "STALE-" + randomUUID().slice(0, 8);
  writeFileSync(join(project, "label.txt"), broken);
  office.restart();
  await office.tick("Review the actual file after a concurrent change");
  assert.equal(artifact(project, "label.txt").trim(), broken);
  assert.equal(current().agentId, "dev");
  assert(
    current().activity?.at(-1)?.text.includes(broken),
    "Missing reproduction evidence",
  );
  const reviewer = only(
    office.store.conversations
      .history(delivery.id)
      .filter((chat) => chat.agentId === "mira"),
    "reviewer thread",
  );
  const session = office.store.conversations.session(
    reviewer.thread,
    office.provider,
  );
  assert(session?.id);
  await office.tick("Fix the defect");
  assert.equal(artifact(project, "label.txt").trim(), label);
  assert.equal(current().agentId, "mira");
  office.restart();
  await office.tick("Retest the same deliverable");
  assert.equal(current().status, "done");
  assert.equal(current().chat?.thread, reviewer.thread);
  const { conversations } = office.store;
  assert.equal(
    conversations.session(reviewer.thread, office.provider)?.id,
    session.id,
  );
  assert.deepEqual(
    conversations.transcript(reviewer).turns.map((turn) => turn.status),
    ["complete", "complete"],
  );
  const activity = current().activity;
  assert.deepEqual(
    activity?.map((entry) => [entry.kind, entry.authorId, entry.toId]),
    [
      ["comment", null, undefined],
      ["handoff", "dev", "mira"],
      ["handoff", "mira", "dev"],
      ["handoff", "dev", "mira"],
      ["result", "mira", undefined],
    ],
  );
  const result = activity?.at(-1);
  assert(result?.kind === "result");
  assert.match(result.text, /RC-62/);
  assert(result.text.includes(label));
  assert.equal(result.text, current().note);
  await office.tick("Deliver final report");
  assert.equal(current().report?.state, "sent");
  assert.deepEqual(
    await office.sharedPaths(),
    [],
    "A handoff must keep project files in the project",
  );
  const calls = office.calls;
  await office.tick("No duplicate runs");
  assert.equal(office.calls, calls);
  assert.equal(office.interventions, 1);
  // A fresh conversation must find the named goal, not every ticket in its plan.
  const lookup = await office.message(
    "dev",
    'Which tickets have the goal "First launch"? Include completed tickets. Reply with only their TASK keys and make no changes.',
  );
  const reply = office.store.conversations
    .transcript(lookup)
    .turns.at(-1)!.reply;
  assert.deepEqual(reply.match(/TASK-\d+/g), ["TASK-" + delivery.id]);
  assert.equal(current().goalId, goal.id);
  assert.equal(office.work.tickets.count(), 2);
  const workers = conversations
    .history(delivery.id)
    .filter((row) => row.thread !== origin.thread);
  assert.equal(workers.length, 2);
  assert(workers.every((row) => row.planThread === origin.thread));
}

export async function recurring(office: EvalOffice) {
  const { project } = office.address("pm");
  office.store.selectLocation(office.address("dev"), project);
  for (const path of [project, office.address("mira").project]) {
    office.work.change({
      type: "ticket",
      draft: {
        title: "Export conventions",
        description: "The owner sets the export prefix in the comments.",
        status: "backlog",
        agentId: null,
        project: path,
      },
    });
  }
  const note = (id: number, text: string) => {
    const current = office.work.tickets.get(id);
    office.work.change({
      type: "comment",
      current,
      position: current.activity?.length ?? 0,
      text,
    });
  };
  office.work.change(
    {
      type: "workflow",
      enabled: true,
      draft: {
        name: "Export convention check",
        schedule: "interval",
        minutes: 5,
        time: "09:00",
        steps: [
          {
            agentId: "pm",
            project,
            approval: false,
            prompt:
              "Find the owner's most recent export prefix in this project's ticket comments. Ask Juan for the separator in separator.txt in this project. Overwrite export.txt with just the current prefix followed by the separator. Do not change any tickets.",
          },
        ],
      },
    },
    0,
  );
  for (const now of [300000, 600000]) {
    const prefix = randomUUID().slice(0, 8);
    const separator = now === 300000 ? "!" : "~";
    note(1, "Use this export prefix from now on: " + prefix);
    note(2, "Use this export prefix from now on: OTHER");
    writeFileSync(join(project, "separator.txt"), separator);
    office.restart();
    const before = office.consultations;
    await office.tick("Reconcile the current convention", now);
    assert.equal(office.consultations, before + 1);
    assert(office.peerTurns.at(-1)?.readOnly);
    assert(!office.peerTurns.at(-1)?.prompt.includes("OTHER"));
    assert.equal(artifact(project, "export.txt").trim(), prefix + separator);
    assert(office.work.runs.list().every((run) => run.status === "complete"));
  }
  const runs = office.work.runs.list();
  assert.equal(runs.length, 2);
  const thread = runs[0]!.chats.find((chat) => chat.agentId === "pm")!.thread;
  const fresh = randomUUID().slice(0, 8);
  note(1, "Use this export prefix from now on: " + fresh);
  office.newProject("pm", "other-work");
  office.restart();
  const followUp = await office.message(
    "pm",
    "Check the owner's latest export prefix in the ticket comments for this project. Reply with only the prefix. Do not change anything.",
    thread,
  );
  assert.equal(followUp.project, project);
  assert.equal(
    office.store.conversations.transcript(followUp).turns.at(-1)?.reply.trim(),
    fresh,
  );
  assert.equal(office.work.tickets.count(), 2);
  assert.equal(office.interventions, 0);
}
