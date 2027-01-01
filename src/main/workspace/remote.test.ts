import { mkdtempSync, rmSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { expect, it, onTestFinished, vi } from "vitest";
import {
  OfficeClient,
  beginPairing,
  pendingCommand,
  readInvitation,
} from "@office-bot/client";
import { outputQuestion } from "#shared/work/decision";
import { RemoteError } from "@office-bot/shared";
import { providerFor } from "../providers";
import { WorkspaceDirectory } from "./directory";
import { WorkspaceHost } from "./host";
import { serveOffice } from "./remote";

async function start(local?: import("./management").HostActions) {
  const root = mkdtempSync(join(tmpdir(), "office-remote-"));
  const directory = new WorkspaceDirectory(root);
  const host = new WorkspaceHost(directory, "codex", () => {}, true);
  host.open();
  const socket = createServer();
  await new Promise<void>((resolve) => socket.listen(0, "127.0.0.1", resolve));
  const address = socket.address();
  if (!address || typeof address === "string") throw new Error();
  await new Promise<void>((resolve) => socket.close(() => resolve()));
  const remote = serveOffice(
    host,
    "http://127.0.0.1:" + address.port,
    [],
    local,
  );
  onTestFinished(() => {
    remote.close();
    host.shutdown();
    directory.close();
    vi.restoreAllMocks();
    rmSync(root, { recursive: true, force: true });
  });
  const { server } = remote;
  await server.listen(address.port);
  async function pair(role: "desktop" | "mobile" = "mobile") {
    const offer = readInvitation(
      await server.invite("home", "Office", role),
      role,
    );
    const pending = await beginPairing(offer, "Test");
    expect(await pending.poll()).toBeNull();
    expect(() => server.devices.approve("000000")).toThrow();
    server.devices.approve(pending.code);
    const grant = await pending.poll();
    if (!grant) throw new Error();
    await expect(pending.poll()).rejects.toThrow("expired");
    await expect(beginPairing(offer, "Second")).rejects.toThrow("expired");
    return new OfficeClient(grant);
  }
  return { host, server, pair };
}

it("keeps local selection stable, scopes phone calls and disconnects a revoked device", async () => {
  const { host, server, pair } = await start();
  expect(() => new WorkspaceHost(host.directory, "codex", () => {})).toThrow(
    "already in use",
  );
  const phone = await pair();
  const desktop = await pair("desktop");
  const office = await desktop.create("Studio");
  expect(host.directory.read().current.id).toBe("home");
  expect((await phone.summary()).office.id).toBe("home");
  await expect(phone.call("summary", [], office.id)).rejects.toThrow("denied");
  await expect(phone.call("changeAccess", [])).rejects.toThrow("denied");
  await expect(desktop.call("showSharedFolder")).rejects.toThrow("denied");
  const states: string[] = [];
  const updates = vi.fn();
  const stop = phone.subscribe(updates, (s) => states.push(s));
  try {
    await vi.waitFor(() => expect(states.at(-1)).toBe("online"));
    host.runtime(office.id).changed("board");
    host.runtime("home").changed("team");
    await vi.waitFor(() =>
      expect(updates).toHaveBeenCalledWith({
        workspace: "home",
        topics: ["team"],
      }),
    );
    expect(updates).toHaveBeenCalledTimes(2);
    server.revoke(server.devices.authenticate(phone.grant.token).id);
    await vi.waitFor(() => expect(states.at(-1)).toBe("denied"));
    await expect(phone.summary()).rejects.toThrow("denied");
  } finally {
    stop();
  }
});

it("resolves repeated sends against durable history and blocks phone-initiated administration", async () => {
  const { host, pair } = await start();
  const provider = vi
    .spyOn(providerFor("codex"), "sendMessage")
    .mockResolvedValueOnce({ reply: "Ready" })
    .mockResolvedValueOnce({
      reply: "",
      tool: {
        name: "create_agents",
        agents: [{ name: "New", specialist: "designer" }],
      },
    });
  const client = await pair();
  const { thread, location } = await client.chat("mira");
  const request = {
    agentId: "mira",
    thread,
    locationId: location.id,
    text: "Status?",
    id: "turn-one",
  };
  await client.send(request);
  const resumed = new OfficeClient(client.grant);
  await resumed.send(request);
  await vi.waitFor(async () =>
    expect((await resumed.chat("mira", thread)).turns).toMatchObject([
      { reply: "Ready", status: "complete" },
    ]),
  );
  expect(provider).toHaveBeenCalledTimes(1);
  await resumed.send({ ...request, text: "Hire", id: "turn-two" });
  await vi.waitFor(async () =>
    expect((await client.chat("mira", thread)).turns.at(-1)?.status).toBe(
      "denied",
    ),
  );
  expect(host.runtime("home").store.office().assignments).toHaveLength(1);
});

it("refuses a phone draft when the desktop has redirected the thread to a different project", async () => {
  const { host, pair } = await start();
  const desktop = await pair("desktop");
  const phone = await pair();
  const provider = vi
    .spyOn(providerFor("codex"), "sendMessage")
    .mockResolvedValue({ reply: "Ready" });
  const agentId = "mira";
  const { thread, location } = await phone.chat(agentId);
  const draft = {
    agentId,
    thread,
    text: "Update the design",
    id: "old",
    locationId: location.id,
  };
  const project = mkdtempSync(join(realpathSync(tmpdir()), "studio-"));
  onTestFinished(() => rmSync(project, { recursive: true, force: true }));
  const address = { agentId, thread, project: "private:mira" };
  host.runtime("home").store.addProject(address, project, "write", false);
  await desktop.call("selectLocation", [address, project]);
  await expect(phone.send(draft)).rejects.toThrow("conflict");
  expect(provider).not.toHaveBeenCalled();
  const current = await phone.chat(agentId, thread);
  expect(current.location.kind).toBe("project");
  expect(current.location.id).not.toBe(location.id);
  await phone.send({ ...draft, locationId: current.location.id, id: "new" });
  await vi.waitFor(() => expect(provider).toHaveBeenCalledOnce());
});

it("retries a lost desktop acknowledgement once and allows a second intentional run", async () => {
  const { host, pair } = await start();
  const desktop = await pair("desktop");
  const provider = vi
    .spyOn(providerFor("codex"), "sendMessage")
    .mockResolvedValue({ reply: "Ready", outcome: "done" });
  const draft = {
    name: "Report",
    schedule: "interval",
    minutes: 5,
    time: "09:00",
    steps: [{ agentId: "mira", prompt: "Write", approval: false }],
  };
  await desktop.call("changeWork", [
    { type: "workflow", draft, enabled: false },
    "create",
  ]);
  const action = { type: "run", current: { id: 1, version: 1 } };
  const submission = pendingCommand(() => crypto.randomUUID());
  const submit = () =>
    desktop.call("changeWork", [action, submission.idFor(action)]);
  const fetch = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementationOnce(async (...args) => {
    const response = await fetch(...args);
    await response.text();
    throw new Error("Lost response");
  });
  await expect(submit()).rejects.toThrow("offline");
  const { store } = host.runtime("home");
  await vi.waitFor(() =>
    expect(store.work.runs.get(1).status).toBe("complete"),
  );
  await submit();
  expect(store.work.board().runs).toHaveLength(1);
  submission.clear();
  await submit();
  await vi.waitFor(() =>
    expect(store.work.runs.get(2).status).toBe("complete"),
  );
  expect(provider).toHaveBeenCalledTimes(2);
});

it("commits one ticket per operation and rejects changed payloads and stale edits", async () => {
  const { pair } = await start();
  const client = await pair();
  const draft = {
    title: "Brief",
    description: "",
    agentId: null,
    status: "backlog",
  };
  const command = { type: "ticket" as const, draft };
  await client.change("save", command);
  await client.change("save", command);
  const { tickets } = await client.tickets();
  expect(tickets).toHaveLength(1);
  const { id, version } = tickets[0]!;
  const update = {
    ...command,
    draft: { ...draft, title: "Updated" },
    current: { id, version },
  };
  await expect(client.change("save", update)).rejects.toThrow("conflict");
  await client.change("new", update);
  await expect(client.change("stale", update)).rejects.toThrow("conflict");
  expect((await client.tickets()).tickets[0]?.title).toBe("Updated");
});

it("keeps a phone confirmation bound to its office and requires the terminal for desktop pairing", async () => {
  const { pair, server } = await start();
  const desktop = await pair("desktop");
  const other = await desktop.create("Studio");
  const offer = readInvitation(
    await server.invite("home", "Test", "desktop"),
    "desktop",
  );
  const join = await beginPairing(offer, "Second desktop");
  const approve = { type: "approve", code: join.code };
  await expect(desktop.call("devices", [approve])).rejects.toThrow("denied");
  expect(
    await desktop.call("devices", [{ type: "status" }]),
  ).not.toHaveProperty("invitation");
  const phone = await pair();
  const { id } = server.devices.authenticate(phone.grant.token);
  await expect(
    desktop.call("devices", [{ type: "revoke", id }], other.id),
  ).rejects.toThrow("denied");
  await phone.call("disconnect");
  await expect(phone.summary()).rejects.toThrow("denied");
});

it("commits an attachment once on lost acknowledgements and restricts project and file access", async () => {
  const { pair, host } = await start();
  const provider = vi
    .spyOn(providerFor("codex"), "sendMessage")
    .mockResolvedValue({ reply: "Reviewed" });
  const phone = await pair();
  const desktop = await pair("desktop");
  const agentId = "mira";
  const { thread, location } = await phone.chat(agentId);
  const address = { agentId, thread, project: "private:mira" };
  const file = {
    name: "brief.txt",
    data: Buffer.from("Review").toString("base64"),
  };
  const request = {
    agentId,
    thread,
    locationId: location.id,
    file,
    id: "file-turn",
    text: "Read this",
  };
  await Promise.all([phone.send(request), phone.send(request)]);
  await phone.send(request);
  await expect(
    phone.send({ ...request, file: { ...file, data: "YQ==" } }),
  ).rejects.toThrow("conflict");
  await vi.waitFor(async () =>
    expect((await phone.chat(agentId, thread)).turns).toMatchObject([
      { reply: "Reviewed", files: [{ name: "brief.txt" }] },
    ]),
  );
  expect(provider).toHaveBeenCalledOnce();
  await expect(
    desktop.call("addProject", [address, "read", false, host.directory.root]),
  ).rejects.toThrow("denied");
  const upload = { key: "addSharedFiles", args: [], files: [file] };
  await expect(phone.call("upload", [upload])).rejects.toThrow("denied");
  await expect(
    desktop.call("upload", [
      { ...upload, files: [{ ...file, name: "../test" }] },
    ]),
  ).rejects.toThrow("invalid");
  expect(await desktop.call("upload", [upload])).toBe(0);
  expect(await desktop.call("previewSharedFile", [file.name])).toMatchObject({
    content: "Review",
  });
});

it("rejects an old approval when desktop already accepted that output", async () => {
  const { pair, host } = await start();
  const phone = await pair();
  const { store } = host.runtime("home");
  const address = { agentId: "mira", project: "private:mira" };
  const turn = {
    ...address,
    id: "draft",
    thread: store.newChat(address),
    text: "Draft",
  };
  store.start(turn, "codex");
  store.finish(turn, "complete", {
    approvalTitle: "Release notes",
    reply: "Draft for review",
  });
  const ticket = (await phone.tickets()).tickets[0]!;
  expect(ticket.question?.text).toBe("Draft for review");
  const current = { id: ticket.id, version: ticket.version };
  const answer = {
    type: "answerTicket" as const,
    current,
    reply: { choice: "approve", comment: "" },
  };
  store.work.change(answer);
  await expect(phone.change("late", answer)).rejects.toThrow("conflict");
  expect((await phone.tickets()).tickets[0]?.status).toBe("done");
  const completed = (await phone.tickets(0, ticket.id)).tickets[0]!;
  expect(completed.outputVersion).toBe(1);
  expect(completed.position).toBe(0);
  expect(completed.activity).toMatchObject([
    {
      isOutput: true,
      agentId: "mira",
      text: "Draft for review",
      reply: { choice: "approve" },
    },
  ]);
});

it("requires a fresh decision for a revised result and never accepts uploads as approval", async () => {
  const { host, pair } = await start();
  const phone = await pair();
  const { store } = host.runtime("home");
  const { work } = store;
  work.change({
    type: "ticket",
    draft: {
      title: "Review",
      description: "",
      status: "backlog",
      agentId: null,
    },
  });
  const first = outputQuestion(1, "mira", "First draft");
  work.tickets.update(work.tickets.get(1), {
    status: "question",
    approval: { runId: null },
    questions: [first],
  });
  const read = async () => (await phone.tickets(0, 1)).tickets[0]!;
  const ticket = await read();
  expect(ticket).toMatchObject({
    agentId: null,
    canComment: false,
    editable: false,
    question: { outputVersion: 1, agentId: "mira", acceptsFiles: false },
  });
  const answer = {
    type: "answerTicket" as const,
    current: { id: 1, version: ticket.version },
    question: first.id,
    reply: { choice: "approve", comment: "" },
  };
  await expect(
    phone.change("invalid-files", {
      ...answer,
      files: [{ name: "notes.md", data: "YQ==" }],
    }),
  ).rejects.toThrow("unavailable");
  await expect(
    phone.change("missing-notes", {
      ...answer,
      reply: { choice: "changes", comment: "  " },
    }),
  ).rejects.toThrow("unavailable");
  expect(store.db.prepare("SELECT id FROM ticket_files").all()).toHaveLength(0);
  work.tickets.update(work.tickets.get(1), {
    questions: [
      { ...first, reply: { choice: "changes", comment: "Revise the date" } },
      outputQuestion(2, "mira", "New draft"),
    ],
  });
  await expect(phone.change("stale", answer)).rejects.toThrow("conflict");
  const revised = await read();
  expect(revised.question).toMatchObject({
    outputVersion: 2,
    text: "New draft",
  });
  const current = { id: 1, version: revised.version };
  await phone.change("reject", {
    ...answer,
    current,
    question: 2,
    reply: { choice: "reject", comment: "" },
  });
  const blocked = await read();
  expect(blocked).toMatchObject({
    status: "blocked",
    editable: false,
    reason: "rejected",
  });
  expect(blocked.operation).toBeUndefined();
  await expect(
    phone.change("resume", {
      type: "resumeTicket",
      current: { id: 1, version: blocked.version },
    }),
  ).rejects.toThrow("unavailable");
});

it("keeps staged uploads private to a desktop until its ticket is submitted", async () => {
  const { pair } = await start();
  const left = await pair("desktop");
  const right = await pair("desktop");
  const draft = {
    title: "Brief",
    description: "",
    agentId: null,
    status: "backlog",
  };
  const key = "ticket:new";
  const files = [{ name: "notes.txt", data: "YQ==" }];
  const upload = (await left.call("upload", [
    { key: "chooseTicketFiles", args: [key, draft], files },
  ])) as { id: number }[];
  const file = upload[0]!.id;
  expect(
    ((await right.call("snapshot")) as { drafts: unknown }).drafts,
  ).toEqual({});
  expect(await left.call("previewTicketFile", [key, file])).toMatchObject({
    content: "a",
  });
  await expect(right.call("previewTicketFile", [key, file])).rejects.toThrow(
    "invalid",
  );
  const command = { type: "ticket", draft, uploads: { key, ids: [file] } };
  await expect(right.call("changeWork", [command, "save"])).rejects.toThrow(
    "invalid",
  );
  await left.call("changeWork", [command, "save"]);
  await left.call("changeWork", [command, "save"]);
  expect((await left.tickets()).tickets).toHaveLength(1);
  expect(await right.call("previewTicketFile", [1, file])).toMatchObject({
    content: "a",
  });
  const { thread } = await left.chat("mira");
  const address = { agentId: "mira", project: "private:mira", thread };
  await left.call("upload", [{ key: "chooseFiles", args: [address], files }]);
  expect(await right.call("chat", ["mira", thread])).toMatchObject({
    draftFiles: [],
  });
  expect(await left.call("chat", ["mira", thread])).toMatchObject({
    draftFiles: [{ name: "notes.txt" }],
  });
  expect(await right.call("history")).not.toHaveProperty("0.draftFile");
  expect(await left.call("history")).toHaveProperty("0.draftFile", "notes.txt");
});

it("keeps earlier turns reachable after a live reply moves the page boundary", async () => {
  const { host, pair } = await start();
  const client = await pair();
  const { store } = host.runtime("home");
  const address = { agentId: "mira", project: "private:mira" };
  const thread = store.newChat(address);
  function append(i: number) {
    const request = {
      ...address,
      id: "turn-" + i,
      text: "Message " + i,
      thread,
    };
    store.start(request, "codex");
    store.finish(request, "complete", { reply: "Received" });
  }
  for (let i = 0; i < 81; i++) append(i);
  const page = await client.chat("mira", thread);
  expect(page.more).toBe(true);
  append(81);
  const previous = await client.chat("mira", thread, false, page.turns[0]!.id);
  expect(previous.more).toBe(false);
  expect(previous.turns.map((turn) => turn.id)).toEqual(["turn-0"]);
});

it("keeps a scheduled workflow running after the desktop disconnects and routes one mobile approval", async () => {
  const { host, pair } = await start();
  const desktop = await pair("desktop");
  const phone = await pair();
  const { dispatcher, store } = host.runtime("home");
  const push: string[] = [];
  const realFetch = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    if (typeof input === "string" && input.startsWith("https://exp.host/")) {
      if (typeof init?.body === "string") push.push(init.body);
      return Promise.resolve(new Response());
    }
    return realFetch(input, init);
  });
  await phone.call("notify", ["ExpoPushToken[test-device]"]);
  const provider = vi
    .spyOn(providerFor("codex"), "sendMessage")
    .mockResolvedValue({ reply: "Confidential report" });
  const draft = {
    name: "Daily",
    schedule: "interval",
    minutes: 5,
    time: "09:00",
    steps: [{ agentId: "mira", prompt: "Prepare", approval: true }],
  };
  await desktop.call("changeWork", [
    { type: "workflow", draft, enabled: true },
    "schedule",
  ]);
  await desktop.call("disconnect");
  dispatcher.tick(store.work.flows.get(1).next!);
  await vi.waitFor(() => expect(store.work.runs.get(1).status).toBe("waiting"));
  const item = (await phone.tickets()).tickets[0]!;
  expect(item.question?.text).toBe("Confidential report");
  expect(push).toHaveLength(1);
  expect(push[0]).not.toContain("Confidential report");
  const current = { id: item.id, version: item.version };
  const answer = {
    type: "answerTicket" as const,
    current,
    reply: { choice: "approve", comment: "" },
  };
  await phone.change("decision", answer);
  await phone.change("decision", answer);
  expect(store.work.runs.get(1).status).toBe("complete");
  expect(provider).toHaveBeenCalledOnce();
});

async function managedOffice(local?: import("./management").HostActions) {
  const context = await start(local);
  const phone = await context.pair();
  const owner = await context.pair("desktop");
  const id = (await phone.summary()).deviceId!;
  const grant = (enabled: boolean) =>
    owner.call("devices", [{ type: "management", id, enabled }]);
  return { ...context, owner, phone, grant };
}

it("requires a separate management grant and refuses a deletion after a concurrent desktop comment", async () => {
  const { owner, phone, grant, pair } = await managedOffice();
  const draft = {
    title: "Brief",
    description: "",
    status: "backlog",
    agentId: null,
  };
  await phone.change("new", {
    type: "ticket",
    draft,
    files: [{ name: "notes.txt", data: "YQ==" }],
  });
  const ticket = (await phone.tickets(0, 1)).tickets[0]!;
  const current = { id: ticket.id, version: ticket.version };
  const deletion = { type: "deleteTicket" as const, current, position: 0 };
  await expect(phone.change("delete", deletion)).rejects.toThrow("management");
  await expect(
    phone.call("devices", [
      {
        type: "management",
        id: (await phone.summary()).deviceId,
        enabled: true,
      },
    ]),
  ).rejects.toThrow("denied");
  await grant(true);
  await expect((await pair()).change("delete", deletion)).rejects.toThrow(
    "management",
  );
  await expect(phone.call("offices")).rejects.toThrow("denied");
  await owner.call("changeWork", [
    { type: "comment", current, text: "Check this", position: 0 },
    "desktop",
  ]);
  await expect(phone.change("delete", deletion)).rejects.toThrow("conflict");
  expect(await phone.received("delete", "ticket")).toBe(false);
  expect(
    await phone.call("previewTicketFile", [ticket.id, ticket.files[0]!.id]),
  ).toMatchObject({ content: "a" });
  await phone.change("delete", { ...deletion, position: 1 });
  await phone.change("delete", { ...deletion, position: 1 });
  expect(await phone.received("delete", "ticket")).toBe(true);
  expect((await owner.tickets()).tickets).toHaveLength(0);
});

it("rejects stale phone settings, checks live access requests and rechecks management during a tool call", async () => {
  const { phone, owner, grant, host } = await managedOffice();
  await grant(true);
  const { revision } = await phone.management();
  const change = {
    kind: "execution" as const,
    capability: "automatic" as const,
    enabled: true,
  };
  await owner.call("changeAccess", [change]);
  await expect(
    phone.manage(
      { type: "access", change: { ...change, enabled: false } },
      revision,
    ),
  ).rejects.toThrow("conflict");
  const { service } = host.runtime("home");
  const { thread, location } = await phone.chat("mira");
  const waiting = service.requests.ask(
    { thread, agentId: "mira", project: "private:mira" },
    {
      question: "Delete the test ticket?",
      targetId: "mira",
      turnId: "turn",
      temporary: true,
      operation: "deleteTickets",
    },
    new AbortController().signal,
  );
  const state = await phone.management();
  const decision = {
    type: "decide" as const,
    id: state.requests[0]!.id,
    decision: "once" as const,
  };
  await expect(
    phone.manage({ ...decision, decision: "always" }, state.revision),
  ).rejects.toThrow("invalid");
  await phone.manage(decision, state.revision);
  expect(await waiting).toBe("once");
  await expect(phone.manage(decision, state.revision)).rejects.toThrow(
    "conflict",
  );
  const result = Promise.withResolvers<{
    reply: string;
    tool: {
      name: "create_agents";
      agents: { name: string; specialist: "designer" }[];
    };
  }>();
  const provider = vi
    .spyOn(providerFor("codex"), "sendMessage")
    .mockReturnValueOnce(result.promise);
  const send = (id: string) =>
    phone.send({
      id,
      agentId: "mira",
      thread,
      locationId: location.id,
      text: "Hire",
    });
  await send("one");
  await vi.waitFor(() => expect(provider).toHaveBeenCalledOnce());
  await grant(false);
  result.resolve({
    reply: "",
    tool: {
      name: "create_agents",
      agents: [{ name: "Ada", specialist: "designer" }],
    },
  });
  await vi.waitFor(async () =>
    expect((await phone.chat("mira", thread)).turns.at(-1)?.status).toBe(
      "denied",
    ),
  );
  await expect(phone.management()).rejects.toThrow("management");
  await grant(true);
  provider.mockReturnValueOnce(result.promise);
  await send("two");
  await vi.waitFor(async () =>
    expect((await phone.summary()).agents).toHaveLength(2),
  );
});

it("recovers a lost comment acknowledgement and commits one copy of an inline file", async () => {
  const { phone } = await managedOffice();
  const action = {
    type: "ticket" as const,
    draft: { title: "Test", description: "", agentId: null, status: "backlog" },
    files: [{ name: "brief.txt", data: "YQ==" }],
  };
  await phone.change("ticket", action);
  await phone.change("ticket", action);
  const ticket = (await phone.tickets(0, 1)).tickets[0]!;
  expect(ticket.files).toHaveLength(1);
  const comment = {
    type: "comment" as const,
    current: { id: ticket.id, version: ticket.version },
    text: "Only once",
    position: 0,
  };
  const realFetch = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementationOnce(async (...args) => {
    await (await realFetch(...args)).text();
    throw new Error("Dropped response");
  });
  await expect(phone.change("reply", comment)).rejects.toThrow("offline");
  const resumed = new OfficeClient(phone.grant);
  expect(await resumed.received("reply", "ticket")).toBe(true);
  await resumed.change("reply", comment);
  expect(
    (await resumed.tickets(0, ticket.id)).tickets[0]?.activity,
  ).toHaveLength(1);
});

it("requires the local window for an office change and rechecks the grant after a native prompt", async () => {
  const pending = Promise.withResolvers<boolean>();
  const prompt = vi
    .fn()
    .mockResolvedValueOnce(false)
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValue(true);
  const local = {
    confirmOffice: prompt,
    reload: vi.fn(),
    language: vi.fn(),
    pickProject: vi.fn(),
    showTicketFolder: vi.fn(),
    showSharedFolder: vi.fn(),
    addSharedFiles: vi.fn(),
  };
  const { phone, host, grant } = await managedOffice(local);
  const original = host.directory.read().current.name;
  const rename = () =>
    phone.officeRequest({ type: "rename", name: "Studio" }, original);
  await grant(true);
  await expect(rename()).rejects.toThrow("cancelled");
  const change = rename();
  await vi.waitFor(() => expect(prompt).toHaveBeenCalledTimes(2));
  await grant(false);
  pending.resolve(true);
  await expect(change).rejects.toThrow("management");
  expect(host.directory.read().current.name).toBe(original);
  await grant(true);
  await rename();
  expect((await phone.summary()).office.name).toBe("Studio");
  await expect(rename()).rejects.toThrow("conflict");
  await phone.officeRequest({ type: "remove" }, "Studio");
  await expect(phone.summary()).rejects.toThrow("denied");
});

it("prevents a paused workflow from running twice after a lost phone acknowledgement", async () => {
  const { phone, grant, host } = await managedOffice();
  const draft = {
    name: "Review",
    schedule: "manual" as const,
    minutes: 60,
    time: "09:00",
    steps: [{ agentId: "mira", prompt: "Review", approval: false }],
  };
  const action = { type: "workflow" as const, draft, enabled: false };
  await expect(phone.change("flow", action)).rejects.toThrow("management");
  await grant(true);
  await phone.change("flow", action);
  const workflow = (await phone.management()).workflows[0]!;
  const provider = vi
    .spyOn(providerFor("codex"), "sendMessage")
    .mockResolvedValue({ reply: "Ready" });
  const run = {
    type: "run" as const,
    current: { id: workflow.id, version: workflow.version },
  };
  await phone.change("run", run);
  await vi.waitFor(() =>
    expect(host.runtime("home").store.work.runs.get(1).status).toBe("complete"),
  );
  await phone.change("run", run);
  expect((await phone.management()).runs).toHaveLength(1);
  expect(provider).toHaveBeenCalledOnce();
});

it("resolves device-local drafts after a fresh conversation without listing other empty threads", async () => {
  const { pair } = await start();
  const phone = await pair();
  const first = await phone.chat("mira");
  const next = await phone.chat("mira", undefined, true);
  expect(next.thread).not.toBe(first.thread);
  const resumed = new OfficeClient(phone.grant);
  const summary = await resumed.summary(undefined, [first.thread, "missing"]);
  expect(summary.draftThreads).toEqual([{ id: first.thread, agentId: "mira" }]);
  expect(summary.threads).toEqual([]);
  expect((await resumed.chat("mira", first.thread)).turns).toEqual([]);
  const second = await pair();
  expect((await second.summary()).draftThreads).toBeUndefined();
});

it("explains why an unassigned or owner ticket cannot start and permits assignment to an agent", async () => {
  const { pair } = await start();
  const phone = await pair();
  const draft = {
    title: "Notes",
    description: "",
    agentId: null,
    status: "backlog",
  };
  await phone.change("new", { type: "ticket", draft });
  for (const agentId of ["me", "mira"]) {
    const { id, version, status } = (await phone.tickets()).tickets[0]!;
    expect(status).toBe("backlog");
    const current = { id, version };
    await expect(
      phone.change("start", { type: "queue", tickets: [current] }),
    ).rejects.toThrow("agentRequired");
    expect(await phone.received("start", "ticket")).toBe(false);
    await phone.change("assign-" + agentId, {
      type: "ticket",
      draft: { ...draft, agentId },
      current,
    });
  }
  expect((await phone.tickets()).tickets[0]).toMatchObject({
    agentId: "mira",
    status: "backlog",
  });
});

it("searches descriptions and pending requests before paging and preserves direct lookup", async () => {
  const { host, pair } = await start();
  const phone = await pair();
  const { work } = host.runtime("home").store;
  for (let i = 1; i <= 42; i++) {
    work.change({
      type: "ticket",
      draft: {
        title: "Item " + i,
        description: i === 42 ? "Hidden lighthouse" : "",
        agentId: null,
        status: "backlog",
      },
    });
  }
  const first = await phone.tickets();
  expect(first.more).toBe(true);
  expect(first.tickets.map((item) => item.id)).toEqual(
    Array.from({ length: 40 }, (_, index) => index + 1),
  );
  expect(first.counts).toMatchObject({
    open: 42,
    completed: 0,
    groups: { backlog: 42 },
  });
  expect(
    (await phone.tickets(0, undefined, " LIGHTHOUSE ")).tickets,
  ).toMatchObject([{ id: 42 }]);
  expect((await phone.tickets(0, undefined, "TASK-42")).tickets).toMatchObject([
    { id: 42 },
  ]);
  expect((await phone.tickets(0, undefined, "Item 42")).tickets).toHaveLength(
    1,
  );
  expect(
    (await phone.tickets(0, undefined, "lighthouse", true)).tickets,
  ).toEqual([]);
  work.tickets.update(work.tickets.get(42), {
    status: "question",
    questions: [
      {
        id: 1,
        agentId: "mira",
        text: "Which date?",
        suggestions: [],
        reply: null,
      },
    ],
  });
  expect(
    (await phone.tickets(0, undefined, "lighthouse", true)).tickets,
  ).toMatchObject([{ id: 42, agentId: null, question: { agentId: "mira" } }]);
  expect((await phone.tickets(40, 42)).tickets).toMatchObject([{ id: 42 }]);
  const prioritized = await phone.tickets();
  expect(prioritized.tickets.slice(0, 3).map(({ id }) => id)).toEqual([
    42, 1, 2,
  ]);
  expect((await phone.tickets(40)).tickets.map(({ id }) => id)).toEqual([
    40, 41,
  ]);
});

it("distinguishes impossible actions from stale commands and projects waiting dependencies", async () => {
  const { host, pair } = await start();
  const phone = await pair();
  const { work } = host.runtime("home").store;
  const draft = {
    title: "Brief",
    description: "",
    status: "backlog",
    agentId: null,
  };
  work.change({ type: "ticket", draft });
  work.change({
    type: "ticket",
    draft: { ...draft, agentId: "me", status: "todo" },
  });
  work.change({
    type: "ticket",
    draft: { ...draft, agentId: "mira", status: "todo", dependsOn: [1] },
  });
  const read = async (id: number) => (await phone.tickets(0, id)).tickets[0]!;
  expect(await read(1)).toMatchObject({
    reason: "assignAgent",
    editable: true,
  });
  expect(await read(2)).toMatchObject({ reason: "ownerTask" });
  expect(await read(3)).toMatchObject({
    reason: "dependencies",
    waitingOn: [1],
    status: "waiting",
    editable: true,
  });
  const current = { id: 1, version: 1 };
  await expect(
    phone.change("run", { type: "queue", tickets: [current] }),
  ).rejects.toThrow("agentRequired");
  await expect(
    phone.change("pause", {
      type: "pauseTicket",
      current: { id: 3, version: 1 },
    }),
  ).rejects.toThrow("unavailable");
  work.change({
    type: "ticket",
    current,
    draft: { ...draft, agentId: "mira" },
  });
  expect((await read(1)).operation).toBe("queue");
  await expect(
    phone.change("run", { type: "queue", tickets: [current] }),
  ).rejects.toThrow("conflict");
});

it("commits mobile uploads once with creation, edits and a file-only answer after a lost response", async () => {
  const { host, pair } = await start();
  const phone = await pair();
  const desktop = await pair("desktop");
  const other = await desktop.create("Studio");
  const provider = vi
    .spyOn(providerFor("codex"), "sendMessage")
    .mockResolvedValueOnce({
      reply: "Send a brief",
      outcome: "blocked",
      question: {
        text: "Send a brief",
        requestType: "materials",
        suggestions: [],
      },
    })
    .mockResolvedValueOnce({ reply: "Brief received", outcome: "done" });
  const draft = {
    title: "Brief",
    description: "",
    status: "backlog",
    agentId: "mira",
  };
  const file = { name: "brief.txt", data: "YQ==" };
  const create = { type: "ticket" as const, draft, files: [file] };
  await phone.change("create", create);
  await phone.change("create", create);
  await phone.change("edit", {
    ...create,
    current: { id: 1, version: 1 },
    draft: { ...draft, status: "todo" },
    files: [{ ...file, name: "edit.txt" }],
  });
  const { store } = host.runtime("home");
  await vi.waitFor(() =>
    expect(store.work.tickets.get(1).status).toBe("question"),
  );
  const read = async () => (await phone.tickets(0, 1)).tickets[0]!;
  const ticket = await read();
  expect(ticket.files).toMatchObject([
    { name: "brief.txt", bytes: 1 },
    { name: "edit.txt" },
  ]);
  expect(ticket.question?.acceptsFiles).toBe(true);
  const question = ticket.question!.id;
  const answer = {
    type: "answerTicket" as const,
    question,
    current: { id: 1, version: ticket.version },
    reply: { choice: null, comment: "" },
    files: [{ ...file, name: "answer.txt" }],
  };
  await expect(
    phone.change("wrong", { ...answer, question: question + 1 }),
  ).rejects.toThrow("conflict");
  const realFetch = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementationOnce(async (...args) => {
    const response = await realFetch(...args);
    await response.text();
    throw new Error("Lost response");
  });
  await expect(phone.change("answer", answer)).rejects.toThrow("offline");
  await phone.change("answer", answer);
  await vi.waitFor(() => expect(store.work.tickets.get(1).status).toBe("done"));
  expect(provider).toHaveBeenCalledTimes(2);
  const { answers } = await read();
  expect(answers).toMatchObject([
    { files: [{ name: "answer.txt", question, bytes: 1 }] },
  ]);
  const material = answers[0]!.files[0]!;
  expect(
    store.db.prepare("SELECT id FROM ticket_files WHERE ticket=1").all(),
  ).toHaveLength(3);
  expect(await phone.ticketFile(1, material)).toEqual({
    kind: "text",
    content: "a",
  });
  expect(
    await desktop.call("previewTicketFile", [1, material.id]),
  ).toMatchObject({ content: "a" });
  await expect(phone.ticketFile(1, { id: material.id })).rejects.toThrow(
    "denied",
  );
  await expect(phone.ticketFile(2, material)).rejects.toThrow("denied");
  await expect(
    phone.ticketFile(1, { ...material, question: question + 1 }),
  ).rejects.toThrow("denied");
  await expect(
    phone.call(
      "ticketFile",
      [{ ticket: 1, file: material.id, question }],
      other.id,
    ),
  ).rejects.toThrow("denied");
});

it("finds older mobile messages across both page boundaries and hides unavailable conversations", async () => {
  const { host, pair } = await start();
  const client = await pair();
  const { store } = host.runtime("home");
  const address = { agentId: "mira", project: "private:mira" };
  const thread = store.newChat(address);
  for (let i = 0; i < 82; i++) {
    const turn = {
      ...address,
      thread,
      id: "archive-" + i,
      text: "Question " + i,
    };
    store.start(turn, "codex");
    store.finish(turn, "complete", {
      reply: i === 0 ? "Oldest ŁÓDŹ note" : "",
    });
  }
  for (let i = 0; i < 61; i++) {
    const turn = {
      ...address,
      thread: store.newChat(address),
      id: "new-" + i,
      text: "Next " + i,
    };
    store.start(turn, "codex");
    store.finish(turn, "complete");
  }
  const summary = await client.summary();
  expect(summary.threads.some((item) => item.id === thread)).toBe(false);
  expect(summary.threads[0]).toMatchObject({
    status: "complete",
    preview: "",
  });
  expect(summary.threads[0]?.at).toBeGreaterThan(0);
  const result = await client.searchChats("łódź");
  expect(result.matches).toMatchObject([
    { id: "archive-0", thread, author: "agent", snippet: "Oldest ŁÓDŹ note" },
  ]);
  const focus = await client.chat(
    "mira",
    thread,
    false,
    undefined,
    result.matches[0]!.id,
  );
  expect(focus.turns.map((turn) => turn.id)).toEqual(["archive-0"]);
  const page = await client.searchChats("Question");
  expect(page.more).toBe(true);
  expect(page.matches[0]).toMatchObject({ author: "user", id: "archive-81" });
  expect(
    (await client.searchChats("Question", page.matches.at(-1)!.id)).matches[0]
      ?.id,
  ).toBe("archive-51");
  expect((await client.searchChats("Mira")).more).toBe(true);
  store.db
    .prepare("UPDATE threads SET title=? WHERE id=?")
    .run("Renamed", thread);
  expect((await client.searchChats("Renamed")).matches).toHaveLength(1);
  store.db
    .prepare("UPDATE threads SET project=? WHERE id=?")
    .run("/unavailable", thread);
  expect((await client.searchChats("łódź")).matches).toEqual([]);
  await expect(client.chat("mira", thread)).rejects.toThrow("denied");
});

it("links a created or updated ticket outside the first page to its visible chats", async () => {
  const { host, pair } = await start();
  const client = await pair();
  const { store } = host.runtime("home");
  const address = { agentId: "mira", project: "private:mira" };
  const original = {
    ...address,
    thread: store.newChat(address),
    id: "plan",
    text: "Plan the release",
  };
  const draft = {
    title: "Verify",
    description: "",
    agentId: null,
    status: "backlog",
  };
  store.start(original, "codex");
  store.finish(original, "complete", {
    tickets: [{ ...draft, backlog: true }],
  });
  for (let i = 0; i < 41; i++)
    store.work.change({
      type: "ticket",
      draft: { ...draft, status: "todo", title: "Extra " + i },
    });
  const update = {
    ...address,
    thread: store.newChat(address),
    id: "edit",
    text: "Change the plan",
  };
  store.start(update, "codex");
  store.conversations.activity(update.id, {
    kind: "ticketsUpdated",
    detail: "TASK-1",
    updatedTicketIds: [1],
  });
  expect((await client.summary()).threads[0]?.status).toBe("running");
  store.finish(update, "complete");
  const links = [{ id: 1, title: "Verify", status: "backlog" }];
  const planned = (await client.chat("mira", original.thread)).turns[0]!;
  expect(planned.created).toEqual([1]);
  expect(planned.ticketLinks).toEqual(links);
  const updated = (await client.chat("mira", update.thread)).turns[0]!;
  expect(updated.updated).toEqual([1]);
  expect(updated.ticketLinks).toEqual(links);
  expect((await client.tickets()).tickets.some((item) => item.id === 1)).toBe(
    false,
  );
  const selected = (await client.tickets(40, 1)).tickets[0]!;
  expect(selected.chats.map((chat) => chat.thread)).toEqual([
    update.thread,
    original.thread,
  ]);
  expect((await client.tickets(0, 999)).tickets).toEqual([]);
});

it("delivers only a selected leading phone mention and keeps the full result past 25 comments", async () => {
  const { pair, host } = await start();
  const phone = await pair();
  const { store } = host.runtime("home");
  const reply = "Long result. ".repeat(340) + "**Finished**";
  const provider = vi
    .spyOn(providerFor("codex"), "sendMessage")
    .mockResolvedValue({ outcome: "done", reply });
  await phone.change("draft", {
    type: "ticket",
    draft: {
      title: "Review",
      description: "",
      status: "backlog",
      agentId: "mira",
    },
  });
  const read = async () => (await phone.tickets(0, 1)).tickets[0]!;
  const { id, version } = await read();
  const comment = {
    type: "comment" as const,
    text: "@Mira Review this",
    current: { id, version },
    position: 0,
  };
  await phone.change("paste", comment);
  const mentions = [{ agentId: "mira", name: "Mira", start: 0 }];
  const command = { ...comment, position: 1, mentions, recipientId: "mira" };
  await expect(
    phone.change("wrong", { ...command, recipientId: "other" }),
  ).rejects.toThrow("conflict");
  await expect(
    phone.change("stale", { ...command, position: 0 }),
  ).rejects.toThrow("conflict");
  expect(provider).not.toHaveBeenCalled();
  const send = phone.change.bind(phone);
  const receipt = crypto.randomUUID();
  vi.spyOn(phone, "change").mockImplementationOnce(async (id, action) => {
    await send(id, action);
    throw new RemoteError("offline");
  });
  await expect(phone.change(receipt, command)).rejects.toThrow("offline");
  await vi.waitFor(() => expect(store.work.tickets.get(1).status).toBe("done"));
  const result = await read();
  await phone.retryChange(receipt, command);
  expect(provider).toHaveBeenCalledTimes(1);
  expect(result.activity).toMatchObject([
    { kind: "comment", text: comment.text },
    { kind: "assignment", toId: "mira", mentions },
    { kind: "result", text: reply, authorId: "mira" },
  ]);
  for (let i = 0; i < 30; i++) {
    await phone.change("note-" + i, {
      ...comment,
      text: "Note " + i,
      current: { id, version: result.version },
      position: result.position + i,
    });
  }
  const details = await read();
  expect(details.activity).toHaveLength(33);
  expect(details.activity[2]?.text).toBe(reply);
  expect((await phone.tickets()).tickets[0]?.activity).toEqual([]);
  expect(provider).toHaveBeenCalledTimes(1);
});

it("limits workflow tools to the current grant and forwards a manual target from the same chat", async () => {
  const { phone, grant, host } = await managedOffice();
  const draft = {
    name: "Inspect a selection",
    schedule: "manual" as const,
    minutes: 60,
    time: "09:00",
    steps: [{ agentId: "mira", prompt: "Inspect", approval: false }],
  };
  await grant(true);
  await phone.change("flow", { type: "workflow", draft, enabled: false });
  const { thread, location } = await phone.chat("mira");
  const provider = vi
    .spyOn(providerFor("codex"), "sendMessage")
    .mockResolvedValue({ reply: "Ready", outcome: "done" });
  async function ask(id: string) {
    await phone.send({
      thread,
      agentId: "mira",
      locationId: location.id,
      id,
      text: "Inspect selection B",
    });
    await vi.waitFor(async () =>
      expect((await phone.chat("mira", thread)).turns.at(-1)?.status).toBe(
        "complete",
      ),
    );
  }
  await grant(false);
  await ask("standard");
  expect(
    JSON.stringify(provider.mock.calls[0]![0].response.schema),
  ).not.toContain("read_workflow");
  await grant(true);
  provider
    .mockResolvedValueOnce({
      reply: "",
      tool: { name: "read_workflow", id: 1 },
    })
    .mockResolvedValueOnce({
      reply: "",
      tool: {
        name: "control_workflow",
        id: 1,
        action: "run",
        input: "selection B",
        runId: null,
      },
    });
  await ask("owner");
  // The host normally polls every five seconds once the chat releases this agent.
  host.runtime("home").dispatcher.tick();
  expect(JSON.stringify(provider.mock.calls[1]![0].response.schema)).toContain(
    "control_workflow",
  );
  await vi.waitFor(() =>
    expect(host.runtime("home").store.work.runs.get(1)).toMatchObject({
      status: "complete",
      trigger: "manual",
      input: "selection B",
    }),
  );
  await grant(false);
  await ask("restricted");
  expect(
    JSON.stringify(provider.mock.calls.at(-1)![0].response.schema),
  ).not.toContain("control_workflow");
});

it("filters by owner, goal and completion before paging while keeping a direct ticket address independent", async () => {
  const { pair } = await start();
  const phone = await pair();
  const draft = {
    title: "Brief",
    description: "Compare formats",
    agentId: "me",
    status: "backlog",
  };
  await phone.change("manual", { type: "ticket", draft, newGoal: "Planning" });
  await phone.change("completed", {
    type: "ticket",
    draft: { ...draft, status: "done", agentId: null },
  });
  const page = await phone.tickets(0, undefined, "formats", false, {
    agentId: "me",
    goalId: 1,
    done: false,
  });
  expect(page.tickets.map(({ id }) => id)).toEqual([1]);
  expect(
    (
      await phone.tickets(0, undefined, "", false, { agentId: "-", done: true })
    ).tickets.map((item) => item.id),
  ).toEqual([2]);
  expect(
    (await phone.tickets(0, 1, "", false, { done: true })).tickets[0]?.id,
  ).toBe(1);
});
