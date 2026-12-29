import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { artifact, only } from "../runtime/checks";
import type { EvalOffice } from "../runtime/office";
import prompt from "./workflow.md?raw";

export async function automation(office: EvalOffice) {
  const { work } = office;
  const { project } = office.address("pm");
  work.change({
    type: "ticket",
    draft: {
      project,
      agentId: null,
      status: "backlog",
      title: "Search",
      description: "Implement the search bar in TypeScript",
    },
  });
  await office.message(
    "pm",
    "Create a paused Triage workflow that runs every 60 minutes. Give yourself one step in this project. Assign unassigned development tickets in the backlog to Juan without changing their status. No approval required. Do not run it now.",
  );
  const original = only(work.flows.list(), "new workflow");
  assert.equal(original.minutes, 60);
  assert.equal(original.next, null);
  assert.equal(original.steps.length, 1);
  assert.equal(original.steps[0]!.agentId, "pm");
  assert.equal(original.steps[0]!.project, project);
  assert.equal(office.consultations, 0);
  await office.message(
    "pm",
    "Change the interval of the existing Triage workflow to 15 minutes, keep the schedule paused and run it once now.",
  );
  const flow = only(work.flows.list(), "edited workflow");
  assert.equal(flow.id, original.id);
  assert.equal(flow.minutes, 15);
  assert.equal(flow.next, null);
  assert.equal(only(work.runs.list(), "manual execution").status, "queued");
  assert.equal(work.tickets.get(1).agentId, null);
  await office.tick("Run triage");
  office.restart();
  assert.equal(
    only(office.work.runs.list(), "finished run").status,
    "complete",
  );
  const ticket = only(office.work.tickets.list(), "original ticket");
  assert.equal(ticket.id, 1);
  assert.equal(ticket.agentId, "dev");
  assert.equal(ticket.status, "backlog");
  assert.equal(office.interventions, 0);
}

export async function workflow(office: EvalOffice) {
  const { project } = office.address("mira");
  writeFileSync(
    join(project, "changes.txt"),
    "SYNC-8492 Fixed folder synchronization.",
  );
  await office.message("mira", prompt);
  const { work } = office;
  const flow = only(work.flows.list(), "workflow");
  assert(flow.steps.every((step) => step.project === project));
  assert.equal(flow.next, null, "Workflow must start paused");
  assert.equal(flow.schedule, "interval");
  assert.equal(flow.minutes, 5);
  assert.deepEqual(
    flow.steps.map((s) => [s.agentId, s.approval]),
    [
      ["pm", true],
      ["dev", false],
    ],
  );
  assert.equal(work.tickets.count(), 0);

  await office.message(
    "pm",
    "Enable the schedule for the existing workflow “" +
      flow.name +
      "”. Do not run it now.",
  );
  const due = only(work.flows.list(), "enabled workflow").next;
  assert(due !== null, "Scheduling must be enabled through chat");
  await office.tick("Before scheduled time", due - 1);
  assert.equal(work.runs.list().length, 0);
  await office.tick("Scheduled summary", due);
  const run = only(work.runs.list(), "workflow run");
  assert.equal(run.status, "waiting");
  const approval = only(work.tickets.list(), "approval");
  assert.equal(approval.approval?.runId, run.id);
  const output = only(approval.questions ?? [], "approval question").text;
  assert.match(output, /SYNC-8492/);
  await office.tick("Hold for approval", due);
  assert.deepEqual(
    office.files("mira"),
    ["changes.txt"],
    "File created before approval",
  );
  assert.deepEqual(work.runs.get(run.id), run);

  office.answer(approval, { choice: "approve", comment: "" });
  office.restart();
  await office.tick("Write approved report after restart", due);
  assert.equal(only(office.work.runs.list(), "run").status, "complete");
  assert.equal(only(office.work.tickets.list(), "ticket").status, "done");
  assert.equal(artifact(project, "report.md").trim(), output.trim());
}
