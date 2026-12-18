import assert from "node:assert/strict";
import { artifact, only } from "../runtime/checks";
import { checkPage } from "../runtime/page";
import type { EvalOffice } from "../runtime/office";
import description from "./consultation.md?raw";

// A fixed planning turn keeps the missing detail out of the developer's input.
// Both the question and the advisor's decision come from the actual provider.
function seedTicket(office: EvalOffice, planning: string) {
  const request = office.request("pm", planning);
  office.store.start(request, office.provider);
  office.store.finish(request, "complete", {
    reply: "I assigned the ticket to Juan.",
    tickets: [
      { title: "Brand page", description, agentId: "dev", backlog: false },
    ],
  });
}

async function resolveColor(office: EvalOffice, escalate: boolean) {
  const color = escalate ? "#23A455" : "#E85D34";
  office.store.selectLocation(
    office.address("dev"),
    office.address("pm").project,
  );
  seedTicket(
    office,
    escalate
      ? "Assign the page to Juan and start the ticket. We haven’t chosen a brand color yet."
      : "Assign the page to Juan and start the ticket. The agreed brand color is " +
          color +
          ".",
  );
  const ticket = () => only(office.work.tickets.list(), "ticket");
  await office.tick("Developer · clarification");
  const waiting = ticket();
  assert.equal(waiting.status, "consulting", "Expected a question for the PM");
  assert.equal(waiting.agentId, "dev");
  assert.equal(waiting.questions?.at(-1)?.consultation?.agentId, "pm");
  assert(waiting.chat?.agentId === "dev");
  assert.deepEqual(
    office.files("dev"),
    [],
    "Developer wrote files before clarification",
  );

  await office.tick("PM · consultation");
  const reviewed = ticket();
  const question = only(reviewed.questions ?? [], "question");
  assert.equal(question.consultation?.agentId, "pm");
  if (escalate) {
    assert.equal(
      question.consultation.escalation,
      "uncertain",
      "PM should escalate the missing decision",
    );
    assert.equal(reviewed.status, "question");
    assert.equal(reviewed.agentId, null);
    await office.tick("Waiting for user");
    assert.deepEqual(ticket(), reviewed);
    assert.deepEqual(office.files("dev"), []);
    office.answer(reviewed, { choice: null, comment: color });
  } else {
    assert(
      !question.consultation.escalation,
      "PM escalated an established requirement",
    );
    assert(
      question.reply?.comment.toUpperCase().includes(color),
      "Wrong color from PM",
    );
  }

  assert.equal(ticket().status, "todo");
  assert.equal(ticket().agentId, "dev");
  await office.tick("Developer · resume");
  const result = ticket();
  assert.equal(
    result.status,
    "done",
    "Developer should finish after receiving the answer",
  );
  assert.deepEqual(
    result.chat,
    waiting.chat,
    "Developer lost the original thread",
  );
  assert.equal(
    office.store.conversations.transcript(waiting.chat).turns.length,
    2,
  );
  assert.equal(result.questions?.length, 1);
  const html = artifact(office.address("dev").project, "index.html");
  assert.equal(checkPage(html), color, "Wrong heading color");
}

export const collaboration = (office: EvalOffice) =>
  resolveColor(office, false);
export const humanInTheLoop = (office: EvalOffice) =>
  resolveColor(office, true);
