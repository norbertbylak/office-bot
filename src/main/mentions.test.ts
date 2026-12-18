import { expect, it } from "vitest";
import { currentMentions, editMentions } from "#shared/office/mentions";
import { address, setup, task } from "./work/work-fixture";

it("keeps the selected identity across trims, renaming, name reuse and deletion", () => {
  const { store, work } = setup();
  const text = "@dev and @dev";
  const mentions = [{ start: 9, name: "dev", agentId: "dev" }];
  const request = {
    ...address,
    thread: store.newChat(address),
    text,
    mentions,
    id: "one",
  };
  store.start(request, "codex");
  expect(() => store.start({ ...request, mentions: [] }, "codex")).toThrow(
    "Message conflict",
  );
  store.finish(request, "complete", { reply: "OK" });
  const input = {
    text: "  " + text + " ",
    mentions: [{ ...mentions[0]!, start: 11 }],
  };
  work.change({
    type: "ticket",
    draft: {
      ...task,
      agentId: null,
      status: "backlog",
      description: input.text,
      mentions: input.mentions,
    },
  });
  work.change({
    type: "comment",
    current: { id: 1, version: 1 },
    position: 0,
    ...input,
  });
  store.change({
    type: "editAgent",
    agentId: "dev",
    profile: { name: "Marek", avatarIndex: 1 },
  });
  store.change({
    type: "addAgent",
    teamId: "one",
    agent: { id: "other", name: "dev" },
  });
  const ticket = work.tickets.get(1);
  const turn = store.chat(address, request.thread).turns[0]!;
  const comment = ticket.activity![0]!;
  const check = () => {
    for (const item of [
      turn,
      comment,
      { ...ticket, text: ticket.description },
    ]) {
      expect(item.mentions).toEqual(mentions);
      expect(
        currentMentions(item.text, item.mentions, store.office()).text,
      ).toBe("@dev and @Marek");
    }
  };
  check();
  const removal = store.prepareRemoval("dev");
  if (typeof removal === "string") throw new Error(removal);
  removal.commit();
  check();
});

it("does not shift a selected name to an identical unmarked occurrence on deletion", () => {
  const first = { start: 0, agentId: "one", name: "Ada" };
  const last = { ...first, start: 5 };
  expect(editMentions("@Ada @Ada", "@Ada", 0, [first])).toEqual([]);
  expect(editMentions("@Ada @Ada", "@Ada", 0, [last])).toEqual([first]);
  expect(editMentions("@Ada", "@Ala", 3, [first])).toEqual([]);
  expect(editMentions("@Ada", "Hej @Ada", 4, [first])).toEqual([
    { ...first, start: 4 },
  ]);
});

it("keeps a mention on the reply comment after the selected choice is prepended in chat", async () => {
  const { dispatch, store, work, provider, idle } = setup();
  provider.mockResolvedValueOnce({
    reply: "Choose",
    outcome: "blocked",
    question: { text: "Which channel?", suggestions: ["Email"] },
  });
  dispatch.change({ type: "ticket", draft: task });
  await idle();
  const current = work.tickets.get(1);
  dispatch.change({
    type: "answerTicket",
    current,
    reply: {
      choice: "Email",
      comment: "  @lead",
      mentions: [{ start: 2, agentId: "lead", name: "lead" }],
    },
  });
  await idle();
  expect(
    store.conversations.transcript(current.chat!).turns.at(-1),
  ).toMatchObject({
    text: "Email\n@lead",
    mentions: [{ start: 6, agentId: "lead", name: "lead" }],
  });
});
