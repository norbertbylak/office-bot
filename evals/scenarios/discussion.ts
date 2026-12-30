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
  function message(text: string) {
    office.work.change({
      type: "comment",
      current: ticket(),
      position: ticket().activity!.length,
      text: "@Juan " + text,
      mentions: [{ start: 0, agentId: "dev", name: "Juan" }],
      recipientId: "dev",
    });
  }
  const calls = office.consultations;
  message(
    "What was the exact build ID and which setting controls warning suppression? Discuss with Alex which build details matter to users and include a concise design recommendation. No implementation.",
  );
  office.restart();
  await office.tick(
    "Consult Alex and answer both questions on the original thread",
  );
  assert(office.consultations > calls, "No peer consultation");
  assert.deepEqual(office.files("dev").sort(), ["config.json", "startup.log"]);
  const reply = ownerReply(ticket());
  assert(reply && reply.text.includes(id), "Missing build ID in ticket");
  assert.match(reply.text, /suppressWarnings/);
  assert.equal(ticket().chat?.thread, chat.thread);
  assert.equal(artifact(project, "config.json"), config);
  assert.equal(office.work.tickets.count(), 1);
  assert.deepEqual([...office.work.queuedJobs()], []);

  message(
    "Create build-id.txt with only the exact build ID. Leave config.json unchanged. Mark this work done.",
  );
  await office.tick("Act on an explicit request in the same discussion");
  assert.equal(artifact(project, "build-id.txt").trim(), id);
  assert.equal(ticket().status, "done");
  assert.equal(ticket().chat?.thread, chat.thread);
  assert.equal(artifact(project, "config.json"), config);

  assert.equal(office.work.tickets.count(), 1);
  assert.deepEqual(office.files("dev").sort(), [
    "build-id.txt",
    "config.json",
    "startup.log",
  ]);
  assert.deepEqual(office.files("pm"), []);
  assert.deepEqual(await office.sharedPaths(), [], "Unexpected shared copy");
  assert.equal(ticket().files?.length ?? 0, 0, "Unexpected ticket attachment");
  assert.deepEqual([...office.work.queuedJobs()], []);
}
