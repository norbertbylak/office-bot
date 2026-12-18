import assert from "node:assert/strict";
import { artifact, only } from "../runtime/checks";
import { checkPage } from "../runtime/page";
import type { EvalOffice } from "../runtime/office";
import prompt from "./delegation.md?raw";

export async function delegation(office: EvalOffice) {
  const plannedProject = office.address("pm").project;
  await office.message("pm", prompt);
  const { tickets } = office.work;
  const planned = tickets.list();
  assert.equal(planned.length, 3, "PM should create three tickets");
  assert(
    planned.every((t) => t.agentId === "dev"),
    "Juan must own all tickets",
  );
  const backlog = only(
    planned.filter((t) => t.status === "backlog"),
    "backlog ticket",
  );
  assert.match(backlog.title + " " + backlog.description, /readme/i);
  assert.equal(planned.filter((t) => t.status === "todo").length, 2);
  assert.deepEqual(office.files("pm"), [], "PM modified its workspace");
  assert.deepEqual(
    office.files("dev"),
    [],
    "Developer files appeared during planning",
  );

  office.newProject("dev", "worker-folder");
  const project = office.address("dev").project;
  assert.notEqual(project, plannedProject);
  await office.tick("First assignment");
  await office.tick("Second assignment");
  assert.equal(tickets.list().length, 3);
  assert.equal(
    tickets
      .list()
      .filter((t) => t.status === "done" && t.chat?.agentId === "dev").length,
    2,
  );
  assert.deepEqual(
    tickets.get(backlog.id),
    backlog,
    "Backlog item was touched",
  );
  assert.deepEqual(
    office.files("pm"),
    [],
    "Worker wrote into the planner's project",
  );
  assert(planned.every((ticket) => ticket.project === plannedProject));
  for (const ticket of tickets.list().filter((t) => t.status === "done"))
    assert.equal(ticket.chat?.project, project);
  assert(
    !office.files("dev").some((file) => /^readme/i.test(file)),
    "README was created early",
  );
  const html = artifact(project, "index.html");
  checkPage(html, artifact(project, "style.css"));
}
