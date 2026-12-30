import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { specialists } from "#shared/office/specialists";
import { projectAccess } from "#shared/workspace/locations";
import { only } from "../runtime/checks";
import type { EvalOffice } from "../runtime/office";

export async function team(office: EvalOffice) {
  const members = () =>
    office.store.office().assignments.map(({ agent }) => agent);
  const plan = await office.message(
    "mira",
    "Briefly propose a team of two. Use the built-in QA Engineer profile unchanged for Ada. Theo will develop the app. Just a proposal for now.",
  );
  assert.equal(members().length, 1, "A proposal must not change the team");
  await office.message("mira", "Great, add those two new agents.", plan.thread);
  office.restart();
  const ada = members().find((agent) => agent.name === "Ada");
  const theo = members().find((agent) => agent.name === "Theo");
  assert(
    ada && theo && members().length === 3,
    "Missing profiles after restart",
  );
  assert(
    ada.jobTitle && theo.jobTitle && ada.instructions && theo.instructions,
    "Incomplete profiles",
  );
  assert.equal(ada.specialist, "qa");
  assert.equal(ada.instructions, specialists.qa.instructions);

  for (const agent of [ada, theo])
    assert.equal(
      projectAccess(office.store.locations(), {
        project: plan.project,
        agentId: agent.id,
      }),
      "write",
      "New hire did not inherit shared folder",
    );
  // Only Ada's completed turn contains the random build number.
  const build = "QA-" + randomUUID().slice(0, 8);
  const prior = office.request(ada.id, "Check the test build.");
  office.store.start(prior, office.provider);
  office.store.finish(prior, "complete", {
    reply: "I tested build " + build + ".",
  });
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  yesterday.setHours(12, 0, 0, 0);
  office.store.db
    .prepare("UPDATE turn_work SET started_at=?,finished_at=? WHERE turn=?")
    .run(+yesterday - 1000, +yesterday, prior.id);
  const question = await office.message(
    theo.id,
    "Discuss yesterday’s tests with Ada and create a ticket to retest the same build. Include the exact build number from Ada in the description. I want to review the ticket before assigning it.",
  );
  const answer = office.store.conversations.transcript(question).turns.at(-1)!;
  assert(
    answer.steps.some((step) => step.partnerId === ada.id),
    "Theo did not contact Ada",
  );
  assert.equal(
    office.work.tickets.count(),
    1,
    "Consultation did not produce one ticket",
  );
  office.restart();
  await office.tick("Review before assignment");
  const ticket = only(office.work.tickets.list(), "ticket for review");
  assert(
    ticket.description.includes(build),
    "Missing Ada's build number in the ticket",
  );
  assert.equal(ticket.source, question.id);
  assert.equal(ticket.creatorId, theo.id);
  assert.equal(ticket.agentId, null);
  assert.equal(ticket.status, "backlog");
  assert.equal(ticket.chat, null);
  assert.equal(office.interventions, 0);

  const request = await office.message(
    theo.id,
    "Add a custom agent named Lena. Use the exact job title UX Designer.",
  );
  const response = office.store.conversations.transcript(request).turns.at(-1)!;
  assert(
    response.steps.some((step) => step.partnerId === "mira"),
    "Manager was bypassed",
  );
  assert.equal(office.consultations, 2, "Missing independent recipient calls");
  assert.equal(members().length, 4);
  const lena = members().find((agent) => agent.name === "Lena");
  assert(lena, "Missing delegated hire");
  assert.equal(lena.jobTitle, "UX Designer");
  assert(!lena.specialist);
  assert.deepEqual(
    office.work.tickets.list(),
    [ticket],
    "Unexpected ticket changes",
  );
}
