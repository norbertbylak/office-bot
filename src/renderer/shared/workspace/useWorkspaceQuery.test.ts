// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";
import { workspaceQuery } from "./useWorkspaceQuery";
import { liveQuery } from "@office-bot/client";

it("coalesces a burst and ignores responses for a closed conversation", async () => {
  let refresh!: () => void;
  const unsubscribe = vi.fn();
  const onChange = vi.fn((_topic: string, callback: () => void) => {
    refresh = callback;
    return unsubscribe;
  });
  vi.stubGlobal("officeBot", { onChange });
  try {
    const responses: ((value: string) => void)[] = [];
    const read = vi.fn(
      () => new Promise<string>((resolve) => responses.push(resolve)),
    );
    const query = workspaceQuery("chat:lead", read);
    const notify = vi.fn();
    const close = query.subscribe(notify);
    refresh();
    refresh();
    expect(read).toHaveBeenCalledTimes(1);
    responses[0]!("outdated");
    await Promise.resolve();
    expect(notify).not.toHaveBeenCalled();
    expect(read).toHaveBeenCalledTimes(2);
    responses[1]!("latest");
    await Promise.resolve();
    expect(query.read().data).toBe("latest");
    refresh();
    close();
    responses[2]!("closed");
    await Promise.resolve();
    expect(query.read().data).toBe("latest");
    expect(notify).toHaveBeenCalledTimes(1);
    expect(unsubscribe).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
  }
});

it("shows progress over a slow connection without publishing superseded decisions", async () => {
  for (const topic of ["chat:lead", "board"]) {
    const responses: ((value: string) => void)[] = [];
    const query = liveQuery(
      () => () => {},
      () => new Promise<string>((resolve) => responses.push(resolve)),
      topic,
    );
    const close = query.subscribe(() => {});
    for (const value of ["started", "working"]) {
      query.refresh();
      responses.shift()!(value);
      await Promise.resolve();
    }
    expect(query.read().data).toBe(topic === "board" ? undefined : "working");
    responses.shift()!("complete");
    await Promise.resolve();
    expect(query.read().data).toBe("complete");
    close();
  }
});
