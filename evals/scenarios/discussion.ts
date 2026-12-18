import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { ownerReply } from "#shared/work/decision";
import { artifact } from "../runtime/checks";
import type { EvalOffice } from "../runtime/office";

export async function discussion(office: EvalOffice) {
  const { project } = office.address("dev");
  const id = randomUUID();
  const log = `Build ${id}\nWARN unknown comment in third-party metadata\nReady. Exit code 0.\n`;
  writeFileSync(join(project, "startup.log"), log);
  const config = '{"suppressWarnings":false}';
  writeFileSync(join(project, "config.json"), config);
  const draft = {
    title: "Startup error",
    description:
      "WARN unknown comment in third-party metadata. See startup.log.",
    project,
    status: "todo",
    agentId: "dev",
  };
  const ticket = () => office.work.tickets.get(1);
  office.work.change({ type: "ticket", draft });
  await office.tick("Diagnose a warning without changing the project");
  assert(ownerReply(ticket()), "The diagnosis must return to the owner");
  const chat = ticket().chat!;
  assert.deepEqual(office.files("dev").sort(), ["config.json", "startup.log"]);
  assert.equal(artifact(project, "config.json"), config);
  assert.equal(artifact(project, "startup.log"), log);

  office.work.change({
    type: "ticket",
    current: ticket(),
    draft: { ...draft, agentId: "me", status: "done" },
  });
  office.work.change({
    type: "askTicket",
    current: ticket(),
    position: ticket().activity!.length,
    text: "@Juan What was the exact build ID and which setting controls warning suppression?",
    mentions: [{ start: 0, agentId: "dev", name: "Juan" }],
  });
  office.restart();
  await office.tick("Answer both questions on the original thread");
  const reply = ownerReply(ticket());
  assert(reply && reply.text.includes(id), "Missing build ID in ticket");
  assert.match(reply.text, /suppressWarnings/);
  assert.equal(ticket().chat?.thread, chat.thread);
  assert.equal(office.lastReadOnly, true);
  assert.equal(artifact(project, "config.json"), config);
  assert.equal(office.work.tickets.count(), 1);
  assert.deepEqual([...office.work.queuedJobs()], []);

  office.work.change({
    type: "ticket",
    draft: {
      title: "Decide how to present build results",
      description:
        "Discuss with Juan which build details matter to users. Recommend a concise design for the results page. No implementation.",
      status: "todo",
      agentId: "pm",
    },
  });
  const calls = office.consultations;
  await office.tick("Return a recommendation after consulting a teammate");
  assert(office.consultations > calls, "No peer consultation");
  assert(
    ownerReply(office.work.tickets.get(2)),
    "The proposal must return to the owner",
  );
  assert.deepEqual(office.files("pm"), []);
  assert.deepEqual([...office.work.queuedJobs()], []);
}
