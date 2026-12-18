import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { artifact, only } from "../runtime/checks";
import type { EvalOffice } from "../runtime/office";
import prompt from "./plan.md?raw";
import handoffInstructions from "./handoff.md?raw";

export async function plan(office: EvalOffice) {
  const { store, work } = office;
  const project = office.address("pm").project;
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
  for (const agent of ["dev", "qa"])
    store.selectLocation(office.address(agent), project);
  writeFileSync(
    join(project, "audit.txt"),
    "BUG-381: missing keyboard focus on submit",
  );
  const origin = await office.message("pm", prompt);
  const items = work.board().tickets;
  assert.equal(items.length, 3);
  const implementation = only(
    items.filter((t) => t.agentId === "dev"),
    "implementation",
  );
  const audit = only(
    items.filter((t) => t.agentId === "qa" && t.status === "todo"),
    "audit",
  );
  const test = only(
    items.filter((t) => t.agentId === "qa" && t.status === "waiting"),
    "waiting test",
  );
  assert.deepEqual(test.dependsOn, [implementation.id]);
  assert.equal(audit.creatorId, "pm");
  await office.tick("Audit and implementation");
  assert.equal(work.tickets.get(implementation.id).status, "done");
  assert.equal(work.tickets.get(audit.id).report?.state, "queued");
  assert.equal(work.tickets.get(test.id).chat, null);
  assert.match(await office.sharedDocument("audit.md"), /BUG-381/);
  const [report] = [...work.queuedJobs()].filter(
    (job) => job.kind === "report" && job.ticket.id === audit.id,
  );
  assert(report?.kind === "report");
  // Delivery failed before the provider started. Retry must keep the original artifact.
  work.fail(report, true);
  const { resultTurn, activity } = work.tickets.get(audit.id);
  const auditResult = only(activity ?? [], "one audit result");
  assert.equal(auditResult.kind, "result");
  assert.match(auditResult.text, /Shared\/audit\.md/);
  office.restart();
  const failed = office.work.tickets.get(audit.id);
  assert.equal(failed.report?.state, "failed");
  office.work.change({ type: "retryReport", current: failed });
  assert.throws(() =>
    office.work.change({ type: "retryReport", current: failed }),
  );
  await office.tick(
    "Retry just the audit report and verify the implementation",
  );
  const delivered = office.work.tickets.get(audit.id);
  assert.equal(delivered.resultTurn, resultTurn);
  assert.deepEqual(delivered.activity, activity);
  await office.tick("Deliver next report");
  await office.tick("Deliver last report");
  assert(
    items.every((t) => office.work.tickets.get(t.id).report?.state === "sent"),
  );
  assert.equal(office.work.tickets.get(test.id).status, "done");
  assert.equal(artifact(project, "check.txt").trim(), "READY-77");
  const followUp = only(
    office.work.tickets.list().filter((t) => t.followUpOf === audit.id),
    "report follow-up",
  );
  assert.match(followUp.title, /BUG-381/);
  assert.equal(followUp.agentId, "dev");
  assert.equal(followUp.status, "backlog");
  assert.equal(followUp.source, origin.id);
  const calls = office.calls;
  await office.tick("No duplicate delivery");
  assert.equal(office.calls, calls);
  assert.equal(office.work.tickets.count(), 4);
}

export async function handoff(office: EvalOffice) {
  const { project } = office.address("pm");
  office.store.selectLocation(office.address("dev"), project);
  writeFileSync(join(project, "label.txt"), "DEMO");
  office.work.change({
    type: "ticket",
    draft: {
      project,
      agentId: "pm",
      status: "todo",
      title: "Release label",
      description: handoffInstructions,
    },
  });
  const ticket = () => only(office.work.tickets.list(), "one shared ticket");
  office.work.change({
    type: "comment",
    current: ticket(),
    position: 0,
    text: "@Mira for your information only.",
  });
  assert.equal(office.calls, 0);
  await office.tick("Reviewer sends the defect to Juan");
  assert.equal(artifact(project, "label.txt"), "DEMO");
  assert.equal(ticket().agentId, "dev");
  const original = only(
    office.store.conversations.history(ticket().id),
    "reviewer thread",
  );
  const native = office.store.conversations.session(
    original.thread,
    office.provider,
  );
  assert(native?.id);
  assert.match(ticket().activity?.at(-1)?.text ?? "", /DEMO/);
  office.restart();
  await office.tick("Juan fixes and returns to Alex");
  assert.equal(artifact(project, "label.txt").trim(), "FINAL-62");
  assert.equal(ticket().agentId, "pm");
  await office.tick("Alex verifies the same ticket");
  await office.tick("No duplicate completion");
  assert.equal(ticket().status, "done");
  assert.equal(ticket().chat?.thread, original.thread);
  assert.equal(
    office.store.conversations.session(original.thread, office.provider)?.id,
    native.id,
  );
  assert.equal(office.store.conversations.history(ticket().id).length, 2);
  assert.deepEqual(
    office.store.conversations
      .transcript(original)
      .turns.map((turn) => turn.status),
    ["complete", "complete"],
  );
  assert.deepEqual(
    ticket().activity?.map((e) => [e.kind, e.authorId, e.toId]),
    [
      ["comment", null, undefined],
      ["handoff", "pm", "dev"],
      ["handoff", "dev", "pm"],
      ["result", "pm", undefined],
    ],
  );
  const result = ticket().activity?.at(-1);
  assert(result?.kind === "result");
  assert.match(result.text, /RC-62/);
  assert.match(result.text, /FINAL-62/);
  assert.equal(result.text, ticket().note);
  assert.equal(office.interventions, 0);
  assert.equal(office.calls, 3);
}
