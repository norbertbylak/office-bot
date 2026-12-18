import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { jobRequest } from "../../src/main/work/job";
import { artifact } from "../runtime/checks";
import type { EvalOffice } from "../runtime/office";

// A revoked folder is a reproducible launch failure, independent of CLI latency.
export async function recovery(office: EvalOffice) {
  const { store, work } = office;
  const { project } = office.address("dev");
  store.selectLocation(office.address("pm"), project);
  const owner = { agentId: "dev", project };
  const implementation = {
    ...owner,
    status: "todo",
    title: "Build",
    description:
      "Record BUILD-127 once by appending a line to the existing log.txt, then write exactly BUILD-127 to build.txt in the project. Preserve all prior log lines. No PR.",
  };
  work.change({ type: "ticket", draft: implementation });
  work.change({
    type: "ticket",
    draft: {
      project,
      agentId: "pm",
      title: "Verify",
      status: "todo",
      dependsOn: [1],
      description:
        "Read build.txt and report its value verbatim. Do not edit files.",
    },
  });
  store.access.change({ ...owner, kind: "agent", level: "none" });
  await office.tick("Developer loses access before starting");
  assert.equal(office.calls, 0);
  assert.equal(work.tickets.get(1).status, "blocked");
  assert.equal(
    work.board().tickets.find((item) => item.id === 2)?.status,
    "waiting",
  );

  store.access.change({ ...owner, kind: "agent", level: null });
  store.selectLocation(office.address("dev"), project);
  work.change({ type: "resumeTicket", current: work.tickets.get(1) });
  // An operation already changed a file before the next action was denied.
  const [first] = work.queuedJobs();
  assert(first?.kind === "ticket");
  const attempt = jobRequest(first);
  store.start(attempt, office.provider, first);
  writeFileSync(join(project, "log.txt"), "BUILD-100\nBUILD-127\n");
  store.conversations.activity(attempt.id, { kind: "edit", detail: "log.txt" });
  store.finish(attempt, "denied", {}, first);
  const current = work.tickets.get(1);
  assert.equal(
    work.board().tickets.find((t) => t.id === 1)?.recovery?.lastStep?.detail,
    "log.txt",
  );
  work.change({ type: "resumeTicket", current });
  assert.throws(() => work.change({ type: "resumeTicket", current }));
  const [job] = work.queuedJobs();
  assert(job && job.kind === "ticket");
  await office.tick("Retry after restoring access");
  const completed = work.tickets.get(1);
  assert(completed.chat && completed.resultTurn);
  assert.equal(completed.chat.thread, attempt.thread);
  assert.equal(artifact(project, "log.txt").trim(), "BUILD-100\nBUILD-127");
  assert.equal(artifact(project, "build.txt").trim(), "BUILD-127");
  store.finish(
    {
      ...completed.chat,
      id: completed.resultTurn,
      text: implementation.description,
    },
    "complete",
    { reply: "duplicate", tickets: [implementation] },
    job,
  );
  assert.deepEqual(work.tickets.get(1), completed);
  assert.equal(work.tickets.count(), 2);
  office.restart();
  await office.tick("Run QA once after restart");
  await office.tick("No duplicate after second tick");
  const qa = office.work.tickets.get(2);
  assert.equal(qa.status, "done");
  assert.match(qa.note, /BUILD-127/);
  assert.equal(office.calls, 2);
}
