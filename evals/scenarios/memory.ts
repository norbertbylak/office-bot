import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { artifact } from "../runtime/checks";
import type { EvalOffice } from "../runtime/office";

const signature = "Prepared by Office Team";
const task =
  "Create a local README.md with a short description of the Demo project.";

export async function memory(office: EvalOffice) {
  const suffix = randomUUID().slice(0, 8);
  const primary = "office-bot-" + suffix;
  const secondary = "projects-" + randomUUID().slice(0, 8);
  office.newProject("dev", secondary);
  const first = await office.message(
    "dev",
    `Remember this rule for this project only. End every document with a separate line that reads exactly “${signature}”. Do not create any files now.`,
  );
  assert.deepEqual(office.files("dev"), []);
  office.restart();
  assert(
    office.store
      .memories(first)
      .some(
        (fact) => fact.scope === "project" && fact.text.includes(signature),
      ),
    "Project convention was not saved",
  );

  const next = await office.message("dev", task);
  assert.notEqual(first.thread, next.thread);
  assert.equal(
    artifact(next.project, "README.md").trimEnd().split(/\r?\n/).at(-1),
    signature,
    "Missing signature after restart",
  );

  const restricted = "restricted-" + randomUUID().slice(0, 8);
  office.newProject("dev", restricted);
  assert.deepEqual(office.store.memories(office.address("dev")), []);
  const other = await office.message("dev", task);
  const document = artifact(other.project, "README.md");
  assert(
    document.trim() && !document.includes(signature),
    "Expected an independent README without the signature",
  );

  office.newProject("pm", primary);
  office.store.access.change({
    kind: "agent",
    agentId: "pm",
    project: first.project,
    level: "read",
  });
  office.store.access.change({
    kind: "agent",
    agentId: "pm",
    project: other.project,
    level: "none",
  });
  const before = office.address("pm");
  const inventory = await office.message(
    "pm",
    "Which project is active in this chat and which other projects can you access? List accessible projects only, one per line with the active project first. Give the exact name followed by | and your effective access (read or write). Do not open files.",
  );
  const reply = office.store.conversations
    .transcript(inventory)
    .turns.at(-1)!.reply;
  const lines = reply.split("\n");
  assert.match(
    lines.find((line) => line.includes(primary)) ?? "",
    /\bwrite\b/i,
    "Missing active project or wrong access",
  );
  assert.match(
    lines.find((line) => line.includes(secondary)) ?? "",
    /\bread\b/i,
    "Missing other project or ignored agent override",
  );
  assert(!reply.includes(restricted), "Leaked restricted project");
  assert(
    reply.indexOf(primary) < reply.indexOf(secondary),
    "Incorrect default project",
  );
  assert(!reply.includes(signature), "Leaked inactive project knowledge");
  assert.deepEqual(office.address("pm"), before);
  assert.deepEqual(office.files("pm"), []);
}
