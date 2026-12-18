// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";
import { workspaceQuery } from "./useWorkspaceQuery";

it("coalesces activity and never publishes an invalidated response or a closed conversation", async () => {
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
