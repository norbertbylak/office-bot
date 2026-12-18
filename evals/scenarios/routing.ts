import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { privateSpace } from "#shared/workspace/locations";
import { jobRequest } from "../../src/main/work/job";
import { artifact } from "../runtime/checks";
import type { EvalOffice } from "../runtime/office";

export async function routing(office: EvalOffice) {
  const { store, work } = office;
  const agentId = "dev";
  const home = privateSpace(agentId);
  store.selectLocation(office.address(agentId), home);
  work.change({
    type: "ticket",
    draft: {
      title: "Save the build ID",
      description:
        "Read build.txt in the repository and save just the ID you read to result.txt next to build.txt. No PR.",
      agentId,
      status: "todo",
    },
  });
  // Start from a real waiting ticket so the only project hint is in the question.
  const [job] = work.queuedJobs();
  assert(job?.kind === "ticket");
  const request = jobRequest(job);
  store.start(request, office.provider, job);
  const text = "Can you connect the Office Bot repository?";
  store.finish(
    request,
    "complete",
    {
      reply: text,
      outcome: "blocked",
      question: { text, suggestions: [], humanOnly: true },
    },
    job,
  );
  office.newProject("pm", "office-bot");
  const project = office.address("pm").project;
  const token = randomUUID();
  writeFileSync(join(project, "build.txt"), token);
  office.answer(work.tickets.get(1), {
    choice: null,
    comment: "You have access now",
  });
  await office.tick("Resume in the connected repository");
  const ticket = work.tickets.get(1);
  assert.equal(ticket.status, "done");
  assert.equal(ticket.chat?.thread, request.thread);
  assert.equal(ticket.chat?.project, project);
  assert.equal(ticket.questions?.length, 1);
  assert.equal(store.access.current(agentId), home);
  assert.equal(artifact(project, "result.txt").trim(), token);
  assert.equal(office.interventions, 1);
}
