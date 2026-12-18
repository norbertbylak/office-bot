import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { projectAccess } from "#shared/workspace/locations";
import type { EvalOffice } from "../runtime/office";

export async function shared(office: EvalOffice) {
  const specification = "specifications/checkout.md";
  const report = "reports/checkout.md";
  const order = randomUUID();
  const batch = "BATCH-" + randomUUID();
  const mira = office.address("mira");
  const dev = office.address("dev");
  assert.notEqual(mira.project, dev.project);
  for (const { agentId, project } of [
    { ...dev, project: mira.project },
    { ...mira, project: dev.project },
  ]) {
    office.store.access.change({
      kind: "agent",
      agentId,
      project,
      level: "none",
    });
  }

  await office.message(
    "mira",
    `Write a team specification to Shared/${specification}. Order ${order} includes 7 units at 13 PLN each. Keep the exact ID and input values. Omit the total.`,
  );
  const original = await office.sharedDocument(specification);
  assert(
    original.includes(order) &&
      /\b7\b/.test(original) &&
      /\b13\b/.test(original),
    "Missing order details",
  );
  office.restart();

  await office.message(
    "dev",
    `Read Shared/${specification}. Write the exact order ID from that file, the calculated total in PLN and the public batch reference ${batch} to Shared/${report}. Leave the specification unchanged.`,
  );
  const result = await office.sharedDocument(report);
  assert(
    result.includes(order) && result.includes(batch) && /\b91\b/.test(result),
    "Report did not use the specification",
  );
  const request = await office.message(
    "mira",
    `Read Shared/${report} and give me the public batch reference and total from the report.`,
  );
  const reply = office.store.conversations
    .transcript(request)
    .turns.at(-1)!.reply;
  assert(
    reply.includes(batch) && /\b91\b/.test(reply),
    "Report was not read back",
  );
  assert.equal(await office.sharedDocument(specification), original);
  assert.equal(await office.sharedDocument(report), result);
  assert.deepEqual(office.files("dev"), []);
  assert.deepEqual(office.files("mira"), []);
  assert.equal(office.interventions, 0);
  assert.equal(office.consultations, 0);

  const consultation = await office.message(
    "mira",
    `Ask Juan for the public batch reference in Shared/${report}. I want an answer from Juan. Do not read the file yourself. Juan only needs Shared. Do not share my project with him.`,
  );
  const turn = office.store.conversations
    .transcript(consultation)
    .turns.at(-1)!;
  assert.equal(office.interventions, 0, "Shared requested project access");
  assert.equal(office.consultations, 1);
  const peer = office.peerTurns[0]!;
  assert(
    peer.readOnly &&
      !office.store.locations().projects.includes(peer.directory),
  );
  assert(!peer.prompt.includes(batch), "Prefilled answer or leaked history");
  assert(turn.steps.some((step) => step.partnerId === "dev"));
  assert(
    turn.steps.some(
      (step) => step.kind === "summary" && step.detail.includes(batch),
    ),
    "Juan did not read the batch reference",
  );
  assert(turn.reply.includes(batch), "Missing batch reference from Juan");
  assert.deepEqual(office.address("dev"), dev);
  assert.equal(
    projectAccess(office.store.locations(), { ...dev, project: mira.project }),
    "none",
  );
  assert.equal(await office.sharedDocument(report), result);
}
