import { expect, it, vi } from "vitest";
import { groupNewThread } from "./sidebar";

it("reuses a later page of sections without creating a duplicate", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce({
      data: [{ id: "x", name: "Other" }],
      nextCursor: "next",
    })
    .mockResolvedValueOnce({ data: [{ id: "existing", name: "OfficeBot" }] })
    .mockResolvedValueOnce({});
  await groupNewThread(request, "chat");
  expect(request).toHaveBeenNthCalledWith(2, "threadSection/list", {
    cursor: "next",
  });
  expect(request).toHaveBeenLastCalledWith("thread/section/move", {
    threadId: "chat",
    sectionId: "existing",
  });
  expect(request).toHaveBeenCalledTimes(3);
});

it("creates one section for simultaneous first conversations and moves each on its own connection", async () => {
  const first = vi
    .fn()
    .mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ section: { id: "shared" } })
    .mockResolvedValueOnce({});
  const second = vi.fn().mockResolvedValue({});
  await Promise.all([
    groupNewThread(first, "one"),
    groupNewThread(second, "two"),
  ]);
  expect(first).toHaveBeenCalledWith("threadSection/create", {
    name: "OfficeBot",
  });
  expect(first).toHaveBeenLastCalledWith("thread/section/move", {
    threadId: "one",
    sectionId: "shared",
  });
  expect(second).toHaveBeenCalledExactlyOnceWith("thread/section/move", {
    threadId: "two",
    sectionId: "shared",
  });
});

it("keeps a completed answer usable when the CLI rejects sections or stalls during a move", async () => {
  const unsupported = vi.fn().mockRejectedValue(new Error("method not found"));
  await expect(groupNewThread(unsupported, "one")).resolves.toBeUndefined();
  const stalled = vi
    .fn()
    .mockResolvedValueOnce({ data: [{ id: "existing", name: "OfficeBot" }] })
    .mockImplementationOnce(() => new Promise(() => {}));
  await expect(groupNewThread(stalled, "two")).resolves.toBeUndefined();
  expect(stalled).toHaveBeenCalledTimes(2);
});
