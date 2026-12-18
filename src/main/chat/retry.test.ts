import { expect, it } from "vitest";
import { ProviderFailure } from "../providers/contract";
import { address, setup, task } from "../work/work-fixture";

it("retries the last failed manual message once with its original attachments and keeps the draft intact", async () => {
  const { chat, store, work, idle, provider } = setup();
  const thread = store.newChat(address);
  const target = { ...address, thread };
  work.change({ type: "ticket", draft: { ...task, status: "backlog" } });
  store.addDraftFiles(target, [{ id: "brief", name: "brief.txt" }]);
  provider.mockRejectedValueOnce(new ProviderFailure("networkError"));
  chat.sendMessage({
    ...target,
    id: "original",
    text: "Read this",
    fileIds: ["brief"],
    ticketIds: [1],
  });
  await idle();
  store.addDraftFiles(target, [{ id: "next", name: "next.txt" }]);
  expect(store.chat(address, thread).turns.at(-1)?.status).toBe("networkError");
  chat.retryMessage(target, "original", false);
  expect(() => chat.retryMessage(target, "original", true)).toThrow("Stale");
  await idle();
  expect(() => chat.retryMessage(target, "original", false)).toThrow("Stale");
  const view = store.chat(address, thread);
  expect(view.turns).toHaveLength(2);
  expect(view.turns[1]).toMatchObject({
    text: "Read this",
    status: "complete",
    files: [{ id: "brief" }],
    ticketIds: [1],
  });
  expect(view.draftFiles).toEqual([{ id: "next", name: "next.txt" }]);
  expect(
    JSON.parse(provider.mock.calls[1]![0].prompt.split("\n").at(-1)!),
  ).toMatchObject({ retry: { status: "networkError" } });
});

it("requires confirmation after a possible effect and leaves automatic failures to ticket recovery", async () => {
  const { chat, store, provider, work, dispatch, idle } = setup();
  const target = { ...address, thread: store.newChat(address) };
  provider.mockImplementationOnce(({ activity }) => {
    activity({ kind: "edit", detail: "file.txt" });
    return Promise.reject(new ProviderFailure("connectionLost"));
  });
  chat.sendMessage({ ...target, id: "edit", text: "Change file" });
  await idle();
  expect(() => chat.retryMessage(target, "edit", false)).toThrow(
    "Cannot retry",
  );
  chat.retryMessage(target, "edit", true);
  await idle();
  provider.mockRejectedValueOnce(new ProviderFailure("connectionLost"));
  dispatch.change({ type: "ticket", draft: task });
  await idle();
  const ticket = work.board().tickets[0]!;
  expect(ticket.recovery?.reason).toBe("connectionLost");
  const job = store.conversations.transcript(ticket.chat!).turns[0]!;
  expect(() => chat.retryMessage(ticket.chat!, job.id, true)).toThrow(
    "Cannot retry",
  );
  expect(provider).toHaveBeenCalledTimes(3);
});
