import { expect, it, vi } from "vitest";
import { Drafts, draftQuestion, replyKey } from "./drafts";
import type { Ticket } from "@office-bot/shared";

vi.mock("expo-secure-store", () => {
  const data = new Map<string, string>();
  return {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
    setItemAsync: (key: string, value: string) =>
      Promise.resolve(data.set(key, value)),
    getItemAsync: (key: string) => Promise.resolve(data.get(key)),
    deleteItemAsync: (key: string) => Promise.resolve(data.delete(key)),
  };
});

it("restores separate drafts after an activity refresh, edit and notification without carrying a decision to a new result", async () => {
  const drafts = new Drafts("studio");
  const ticket: Ticket = {
    id: 1,
    title: "Test",
    description: "",
    agentId: null,
    status: "backlog",
    version: 1,
    position: 0,
    activity: [],
    editable: true,
    files: [],
    answers: [],
    canComment: true,
    waitingOn: [],
    unavailableAgents: [],
    chats: [],
  };
  const key = replyKey(ticket);
  const comment = { comment: "Still typing", choice: null };
  drafts.set(key, comment);
  drafts.set("chat:thread", { id: "one", text: "Chat", locationId: "folder" });
  drafts.set("editor:1:1", {
    draft: { title: "Edit", description: "", agentId: null, status: "backlog" },
  });
  drafts.set(replyKey({ ...ticket, id: 2 }), {
    ...comment,
    comment: "From notification",
  });
  const result = {
    ...ticket,
    question: {
      id: 1,
      text: "Draft",
      agentId: "mira",
      workflow: false,
      acceptsFiles: false,
      isOutput: true as const,
      suggestions: ["approve", "reject"],
    },
  };
  drafts.set(replyKey(result), { comment: "", choice: "approve" });
  await drafts.flush();
  const restored = await new Drafts("studio").restore();
  expect(
    restored.get(replyKey({ ...ticket, position: 1, version: 2 })),
  ).toEqual(comment);
  expect(restored.ticketDraftKeys()).toEqual([
    key,
    "editor:1:1",
    "reply:2:comment",
    replyKey(result),
  ]);
  expect(draftQuestion(replyKey(result))).toBe(result.question.text);
  expect(draftQuestion(key)).toBeUndefined();
  expect(restored.get("chat:thread")?.text).toBe("Chat");
  expect(restored.get("chat:other")).toBeUndefined();
  expect(
    restored.get(
      replyKey({ ...result, question: { ...result.question, id: 2 } }),
    ),
  ).toBeUndefined();
  expect(
    restored.get(
      replyKey({
        ...result,
        question: { ...result.question, text: "Revised" },
      }),
    ),
  ).toBeUndefined();
  expect(restored.get(replyKey({ ...result, version: 2 }))).toBeUndefined();
  expect((await new Drafts("other").restore()).get(key)).toBeUndefined();
  const pending = {
    id: "operation",
    key,
    original: comment,
    action: {
      type: "comment" as const,
      text: comment.comment,
      current: { id: 1, version: 1 },
      position: 0,
    },
  };
  restored.set("pending", pending);
  restored.set(key, { ...comment, comment: "Newer draft" });
  restored.finish(pending);
  expect(restored.get(key)?.comment).toBe("Newer draft");
  await restored.forget();
  expect((await new Drafts("studio").restore()).get(key)).toBeUndefined();
});

it("lists unsent threads after restart and removes only the discarded draft", async () => {
  const drafts = new Drafts("drafts");
  const first = { id: "one", text: "First note", locationId: "home" };
  drafts.set("chat:first", first);
  drafts.set("chat:blank", { ...first, id: "two", text: "" });
  drafts.set("chat:attachment", {
    ...first,
    id: "three",
    text: "",
    ticketIds: [4],
  });
  await drafts.flush();

  const reopened = await new Drafts("drafts").restore();
  expect([...reopened.readChats().keys()]).toEqual(["first", "attachment"]);
  expect(reopened.get("chat:first")).toEqual(first);
  reopened.set("chat:first", undefined);
  expect([...reopened.readChats().keys()]).toEqual(["attachment"]);
  await reopened.flush();
  expect((await new Drafts("drafts").restore()).readChats().has("first")).toBe(
    false,
  );
});

it("opens the selected draft after restart without a cached chat or a confirmed project", async () => {
  const saved = new Drafts("offline");
  const first = { id: "one", text: "First", locationId: "original" };
  const second = { id: "two", text: "Second", locationId: "other" };
  saved.set("chat:first", first);
  saved.set("chat:second", second);
  await saved.flush();

  const drafts = await new Drafts("offline").restore();
  expect(drafts.localChat("mira", "first", true)).toEqual({
    agentId: "mira",
    thread: "first",
    location: { kind: "draft", id: "original" },
  });
  // The socket may still look connected when the user taps another row.
  expect(drafts.localChat("mira", "second", false)?.location.id).toBe("other");
  drafts.set("chat:first", { ...first, text: "Edited offline" });
  drafts.set("chat:second", undefined);
  await drafts.flush();

  const reopened = await new Drafts("offline").restore();
  expect(reopened.localChat("mira", "second", true)).toBeUndefined();
  expect(reopened.get("chat:first")).toEqual({
    ...first,
    text: "Edited offline",
  });
});
