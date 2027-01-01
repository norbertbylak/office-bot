import { expect, it, vi } from "vitest";
import { Drafts, replyKey } from "./drafts";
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
