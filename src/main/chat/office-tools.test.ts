import { dirname } from "node:path";
import { ChatService } from "./chat-service";
import { expect, it, vi } from "vitest";
import { privateSpace } from "#shared/workspace/locations";
import { specialists } from "#shared/office/specialists";
import { setup, address } from "../work/work-fixture";
import { SessionUnavailable, ProviderFailure } from "../providers/contract";
import { answerFormats } from "../providers/answer";
import { officeActivity } from "../db/office-activity";

const dev = { agentId: "dev", project: privateSpace("dev") };
const profile = {
  name: "Ada",
  jobTitle: "Tester",
  instructions: "Check the app",
};
const create = { name: "create_agents", agents: [profile] } as const;
const handoff = {
  name: "delegate_to_manager",
  context: "Discussed QA",
} as const;
const request = { text: "Add Ada", id: "request" };
const question = {
  name: "ask_agent",
  scope: "project",
  agentId: "lead",
  question: "Any news?",
} as const;

it("rejects privileged tools and recursive handoffs at the provider boundary", () => {
  const response = {
    reply: "Done",
    memories: [],
    tickets: [],
    approvalTitle: null,
    workflow: null,
    tool: create,
  };
  expect(() => answerFormats.chat.parse(response)).toThrow();
  expect(() =>
    answerFormats.manager.parse({ ...response, workflow: null, tool: handoff }),
  ).toThrow();
  expect(() =>
    answerFormats.delegated.parse({
      reply: "Ask",
      tool: handoff,
    }),
  ).toThrow();
  expect(() =>
    answerFormats.peer.parse({ reply: "Done", tool: create }),
  ).toThrow();
});

it("commits an entire hire once, rejecting duplicate names, permission injection and worker writes", () => {
  const { store } = setup();
  const message = { ...request, ...address, thread: store.newChat(address) };
  store.start(message, "codex");
  const hire = (...agents: (typeof profile)[]) =>
    store.finish(message, "complete", {
      reply: "Added",
      tool: { name: "create_agents", agents },
    });
  expect(() => hire(profile, { ...profile, name: " ADA " })).toThrow();
  expect(() => hire({ ...profile, ...{ role: "manager" } })).toThrow();
  expect(store.office().assignments).toHaveLength(2);
  hire(profile);
  hire(profile);
  const team = store.office().assignments;
  expect(team).toHaveLength(3);
  const added = team[2]!.agent;
  expect(added).toMatchObject(profile);
  expect(
    store.checkAddress({ agentId: added.id, project: privateSpace(added.id) })
      .name,
  ).toBe("Ada");
  const attempt = {
    ...dev,
    ...request,
    id: "other",
    thread: store.newChat(dev),
  };
  store.start(attempt, "codex");
  expect(() =>
    store.finish(attempt, "complete", {
      tool: { name: "create_agents", agents: [{ ...profile, name: "Eve" }] },
    }),
  ).toThrow("Manager required");
  expect(store.office().assignments).toHaveLength(3);
});

it("copies the requested specialist alongside a custom hire and offers its task only on first open", async () => {
  const { store, provider, chat, idle } = setup();
  const message = {
    ...request,
    ...address,
    text: "Hire a product designer named Rae and a tester named Ada",
    thread: store.newChat(address),
  };
  provider.mockResolvedValueOnce(
    answerFormats.manager.parse({
      reply: "Added Rae and Ada.",
      memories: [],
      tickets: [],
      workflow: null,
      approvalTitle: null,
      tool: {
        name: "create_agents",
        agents: [{ name: "Rae", specialist: "designer" }, profile],
      },
    }),
  );
  chat.sendMessage(message);
  await idle();
  const [designer, tester] = store.office().assignments.slice(-2);
  expect(designer?.agent).toMatchObject({
    jobTitle: specialists.designer.jobTitle,
    instructions: specialists.designer.instructions,
    name: "Rae",
    specialist: "designer",
  });
  expect(designer?.agent).not.toHaveProperty("skills");
  expect(tester?.agent).toMatchObject(profile);
  const agentId = designer!.agent.id;
  const peer = { agentId, project: privateSpace(agentId) };
  const first = store.chat(peer);
  expect(first).toMatchObject({ firstTask: "designer", turns: [] });
  expect(store.chat(peer).firstTask).toBeUndefined();
  expect(store.chat(peer, store.newChat(peer)).firstTask).toBeUndefined();
  expect(provider).toHaveBeenCalledTimes(1);
});

it("keeps a designer's methods but drops desktop guidance after revocation and in peer advice", async () => {
  const { store, path, provider } = setup();
  const server = { command: "/test/driver", args: ["mcp"], env: {} };
  const chat = new ChatService(
    store,
    dirname(path),
    vi.fn(),
    () => ({
      sendMessage: provider,
    }),
    () => server,
  );
  const idle = () => vi.waitFor(() => expect(chat.hasActiveRuns).toBe(false));
  const agentId = "luna";
  const agent = {
    id: agentId,
    name: "Luna",
    specialist: "designer",
    instructions: "Review keyboard access first.",
  } as const;
  store.change({ type: "addAgent", teamId: "one", agent });
  const target = { agentId, project: privateSpace(agentId) };
  const thread = store.newChat(target);
  const allow = (enabled: boolean) =>
    store.access.change({
      kind: "execution",
      capability: "computerUse",
      agentId,
      enabled,
    });
  const context = (index: number): unknown =>
    JSON.parse(provider.mock.calls[index]![0].prompt.split("\n").at(-1)!);
  const methods = [{ name: "visualReview" }, { name: "interactionTest" }];

  allow(true);
  chat.sendMessage({ ...target, thread, id: "live", text: "Check the form." });
  await idle();
  expect(provider.mock.calls[0]![0].workspace.desktop).toEqual(server);
  expect(context(0)).toMatchObject({
    cli: { provider: "codex", providerTools: true },
    instructions: agent.instructions,
    skills: {
      recommendedTools: ["Figma", "Playwright", "Frontend Design"],
      methods,
      toolGuidance: [expect.stringContaining("office_desktop")],
    },
  });

  allow(false);
  store.addDraftFiles({ ...target, thread }, [
    { id: "mockup", name: "form.png" },
  ]);
  chat.sendMessage({
    ...target,
    thread,
    id: "offline",
    text: "Check the mockup.",
    fileIds: ["mockup"],
  });
  await idle();
  expect(provider.mock.calls[1]![0].workspace.desktop).toBeUndefined();
  expect(provider.mock.calls[1]![0].images).toMatchObject([
    { mediaType: "image/png" },
  ]);
  expect(context(1)).toMatchObject({
    skills: {
      methods,
      toolGuidance: [expect.stringContaining("attached images")],
    },
  });

  allow(true);
  provider.mockResolvedValueOnce({
    reply: "Checking",
    tool: { ...question, agentId },
  });
  chat.sendMessage({
    ...dev,
    thread: store.newChat(dev),
    id: "peer",
    text: "Ask Luna.",
  });
  await idle();
  expect(context(2)).not.toHaveProperty("skills");
  expect(context(3)).toMatchObject({ skills: { methods, toolGuidance: [] } });
  expect(context(3)).not.toHaveProperty("skills.recommendedTools");
  expect(provider.mock.calls[3]![0].workspace.desktop).toBeUndefined();
});

it("rejects unknown specialists and attempts to override a template inside a hire batch", () => {
  const { store } = setup();
  const message = { ...request, ...address, thread: store.newChat(address) };
  store.start(message, "codex");
  for (const invalid of [
    { name: "Rae", specialist: "missing" },
    { name: "Rae", specialist: "designer", instructions: "Override" },
  ]) {
    const tool = { name: "create_agents", agents: [profile, invalid] };
    expect(() =>
      answerFormats.delegated.parse({ reply: "Added", tool }),
    ).toThrow();
    expect(() =>
      store.finish(message, "complete", {
        tool: {
          name: "create_agents",
          agents: [profile, { ...profile, ...invalid }],
        },
      }),
    ).toThrow();
  }
  expect(store.office().assignments).toHaveLength(2);
});

it("routes hiring through the manager without attaching the sender's session or escalating file access", async () => {
  const { store, provider, chat, idle } = setup();
  const message = {
    ...dev,
    ...request,
    text: "Hire Ada",
    thread: store.newChat(dev),
  };
  store.conversations.bindSession(message.thread, "codex", "native");
  provider
    .mockResolvedValueOnce({ reply: "Routing", tool: handoff })
    .mockResolvedValueOnce({
      reply: "Added",
      tool: { ...create, agents: [profile] },
    });
  chat.sendMessage(message);
  await idle();
  expect(provider).toHaveBeenCalledTimes(2);
  const manager = provider.mock.calls[1]![0];
  expect(manager.prompt).toContain(message.text);
  expect(manager.sessionId).toBeUndefined();
  expect(manager.workspace).toMatchObject({
    consultation: true,
    fullAccess: false,
  });
  expect(store.office().assignments.at(-1)?.agent.name).toBe("Ada");
  expect(store.conversations.session(message.thread, "codex")?.id).toBe(
    "native",
  );
});

it("shows a real visit in progress and drops a late peer response after Stop", async () => {
  const { store, provider, chat, idle } = setup();
  const message = { ...dev, ...request, thread: store.newChat(dev) };
  const waiting = Promise.withResolvers<{ reply: string }>();
  provider
    .mockResolvedValueOnce({ reply: "Pretend result", tool: question })
    .mockReturnValueOnce(waiting.promise);
  chat.sendMessage(message);
  await vi.waitFor(() =>
    expect(officeActivity(store.db)[0]?.partnerId).toBe("lead"),
  );
  chat.stop(message, message.id);
  waiting.resolve({ reply: "Late" });
  await idle();
  expect(store.conversations.transcript(message).turns[0]).toMatchObject({
    status: "stopped",
    reply: "",
  });
  expect(provider.mock.calls[1]![0].signal.aborted).toBe(true);
  expect(provider).toHaveBeenCalledTimes(2);
  expect(store.work.tickets.count()).toBe(0);
});

it("uses the recipient's project only and makes the verified reply available when resuming", async () => {
  const { store, provider, chat, idle } = setup();
  const own = {
    ...request,
    ...address,
    thread: store.newChat(address),
    text: "Private user message",
    id: "own",
  };
  store.start(own, "codex");
  store.finish(own, "complete", { reply: "QA-194" });
  const message = { ...request, ...dev, thread: store.newChat(dev) };
  store.conversations.bindSession(message.thread, "codex", "session");
  provider
    .mockResolvedValueOnce({ reply: "Will check", tool: question })
    .mockResolvedValueOnce({ reply: "QA-194" })
    .mockResolvedValueOnce({ reply: "The lead checked QA-194." });
  chat.sendMessage(message);
  await idle();
  const peer = provider.mock.calls[1]![0];
  expect(peer.prompt).toContain("QA-194");
  expect(peer.sessionId).toBeUndefined();
  expect(provider.mock.calls[2]![0].sessionId).toBe("session");
  expect(provider.mock.calls[2]![0].prompt).toContain("QA-194");
  expect(store.conversations.transcript(message).turns).toMatchObject([
    { status: "complete", reply: "The lead checked QA-194." },
  ]);
  expect(peer.prompt).not.toContain(own.text);
  expect(store.conversations.recentWork(dev).today).toHaveLength(1);
  expect(
    store.conversations.recentWork({ ...address, project: "other" }).today,
  ).toEqual([]);
  chat.sendMessage({ ...message, id: "follow", text: "And then?" });
  await idle();
  expect(provider.mock.calls[3]![0].prompt).toContain("QA-194");
  expect(store.work.tickets.count()).toBe(0);
});

it("keeps a consultation inside the sender's turn and saves the requested ticket exactly once", async () => {
  const { store, provider, chat, idle } = setup();
  const message = {
    ...address,
    id: "discuss",
    thread: store.newChat(address),
    text: "Discuss the form and create a ticket for me to review before assignment.",
  };
  const ask = {
    ...question,
    scope: "shared",
    agentId: "dev",
    question: "Which acceptance check?",
  } as const;
  const peer = Promise.withResolvers<{ reply: string }>();
  const check = "Tab moves from the title to the description.";
  provider
    .mockImplementationOnce(({ bind }) => {
      bind("caller");
      return Promise.resolve({ reply: "", tool: ask });
    })
    .mockImplementationOnce(({ onReply }) => {
      onReply?.("Partial peer response");
      return peer.promise;
    })
    .mockResolvedValueOnce({
      reply: "Ready for review.",
      tickets: [
        {
          title: "Ticket fields",
          description: check,
          agentId: null,
          backlog: true,
        },
      ],
    });

  chat.sendMessage(message);
  await vi.waitFor(() => expect(provider).toHaveBeenCalledTimes(2));
  expect(store.conversations.transcript(message).turns).toMatchObject([
    { status: "running", reply: "" },
  ]);
  expect(store.work.tickets.count()).toBe(0);
  peer.resolve({ reply: check });
  await idle();

  const followUp = provider.mock.calls[2]![0];
  expect(followUp.sessionId).toBe("caller");
  expect(followUp.prompt).not.toContain(message.text);
  expect(JSON.parse(followUp.prompt.split("\n").at(-1)!)).toMatchObject({
    remaining: 7,
    toolResults: [
      {
        tool: "ask_agent",
        result: { agentId: "dev", name: "dev", reply: check },
      },
    ],
  });
  chat.sendMessage(message);
  await idle();
  expect(provider).toHaveBeenCalledTimes(3);
  expect(store.conversations.transcript(message).turns).toMatchObject([
    {
      status: "complete",
      reply: "Ready for review.",
      steps: [
        { kind: "contact", partnerId: "dev" },
        { kind: "summary", detail: check },
      ],
    },
  ]);
  expect(store.work.tickets.list()).toMatchObject([
    {
      source: message.id,
      creatorId: address.agentId,
      description: check,
      status: "backlog",
      agentId: null,
      chat: null,
    },
  ]);
});

it("carries successive replies in order without sharing one peer's context with the next", async () => {
  const { store, provider, chat, idle } = setup();
  store.change({
    type: "addAgent",
    teamId: "one",
    agent: { id: "qa", name: "QA" },
  });
  const message = {
    ...dev,
    id: "compare",
    text: "Ask both and compare",
    thread: store.newChat(dev),
  };
  provider
    .mockResolvedValueOnce({ reply: "", tool: question })
    .mockResolvedValueOnce({ reply: "First finding" })
    .mockResolvedValueOnce({ reply: "", tool: { ...question, agentId: "qa" } })
    .mockResolvedValueOnce({ reply: "Second finding" })
    .mockResolvedValueOnce({ reply: "Compared." });
  chat.sendMessage(message);
  await idle();
  expect(provider.mock.calls[3]![0].prompt).not.toContain("First finding");
  const final = provider.mock.calls[4]![0];
  expect(JSON.parse(final.prompt.split("\n").at(-1)!)).toMatchObject({
    toolResults: [
      { result: { agentId: "lead", reply: "First finding" } },
      { result: { agentId: "qa", reply: "Second finding" } },
    ],
  });
  expect(store.conversations.transcript(message).turns).toMatchObject([
    { status: "complete", reply: "Compared." },
  ]);
});

it("passes each receipt once in the bound CLI session and refreshes the next user message", async () => {
  const { store, provider, chat, idle } = setup();
  const thread = store.newChat(address);
  const marker = "Check access then check progress";
  provider
    .mockImplementationOnce(({ bind }) => {
      bind("attached");
      return Promise.resolve({
        reply: "",
        tool: { name: "permissions" as const },
      });
    })
    .mockResolvedValueOnce({ reply: "", tool: { name: "progress" } })
    .mockResolvedValueOnce({ reply: "Checked" });
  chat.sendMessage({ ...address, thread, id: "inspect", text: marker });
  await idle();

  const [first, second, third] = provider.mock.calls.map(([turn]) => turn);
  expect(first!.prompt).toContain(marker);
  for (const [turn, tool] of [
    [second!, "permissions"],
    [third!, "progress"],
  ] as const) {
    expect(turn.sessionId).toBe("attached");
    expect(turn.prompt).not.toContain(marker);
    const data: unknown = JSON.parse(turn.prompt.split("\n").at(-1)!);
    expect(data).toMatchObject({ toolResults: [{ tool }] });
    expect(data).not.toHaveProperty("work");
    expect(data).not.toHaveProperty("memories");
  }
  chat.sendMessage({ ...address, thread, id: "next", text: "Next message" });
  await idle();
  const next = provider.mock.calls[3]![0];
  expect(next.sessionId).toBe("attached");
  expect(JSON.parse(next.prompt.split("\n").at(-1)!)).toMatchObject({
    user: "Next message",
    work: { ticketCount: 0 },
  });
});

it.each([true, false])(
  "restores context after a rejected session only, preserving earlier changes (missing=%s)",
  async (missing) => {
    const { store, provider, chat, idle, work } = setup();
    const thread = store.newChat(address);
    work.change({
      type: "ticket",
      draft: {
        title: "Test",
        description: "",
        agentId: null,
        status: "backlog",
      },
    });
    provider
      .mockImplementationOnce(({ bind }) => {
        bind("old");
        return Promise.resolve({
          reply: "",
          tool: {
            name: "comment_ticket" as const,
            key: "TASK-1",
            text: "Checked once",
          },
        });
      })
      .mockResolvedValueOnce({ reply: "", tool: { name: "list_shared" } })
      .mockRejectedValueOnce(
        missing
          ? new SessionUnavailable()
          : new ProviderFailure("connectionLost"),
      )
      .mockImplementationOnce(({ bind }) => {
        bind("new");
        return Promise.resolve({ reply: "Complete" });
      });
    const text = "Leave a note and list shared files";
    chat.sendMessage({ ...address, thread, id: "save", text });
    await idle();
    expect(
      work.tickets.get(1).activity?.filter((item) => item.kind === "comment"),
    ).toHaveLength(1);
    expect(provider).toHaveBeenCalledTimes(missing ? 4 : 3);
    if (!missing) {
      expect(store.chat(address, thread).turns.at(-1)?.status).toBe(
        "connectionLost",
      );
      return;
    }
    const recovered = provider.mock.calls[3]![0];
    expect(recovered.sessionId).toBeUndefined();
    expect(JSON.parse(recovered.prompt.split("\n").at(-1)!)).toMatchObject({
      user: text,
      toolResults: [{ tool: "comment_ticket" }, { tool: "list_shared" }],
    });
    expect(store.chat(address, thread).turns.at(-1)?.status).toBe("complete");
  },
);
