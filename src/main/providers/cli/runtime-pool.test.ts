import { afterEach, expect, it, vi } from "vitest";
import { RuntimePool } from "./runtime-pool";

function runtime() {
  let exit!: () => void;
  const closed = new Promise<void>((resolve) => {
    exit = resolve;
  });
  return { close: vi.fn(), closed, exit };
}

afterEach(() => {
  vi.useRealTimers();
});

it("starts the idle clock only after the last user leaves and never evicts an active process", async () => {
  vi.useFakeTimers();
  const pool = new RuntimePool<ReturnType<typeof runtime>>(100, 1);
  const first = runtime();
  let release!: () => void;
  const active = pool.use(
    "a",
    () => first,
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  const use = (key: string) =>
    pool.use(key, runtime, (entry) => Promise.resolve(entry));
  expect(await use("a")).toBe(first);
  const idle = await use("b");
  await use("c");
  expect(idle.close).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(500);
  expect(first.close).not.toHaveBeenCalled();
  release();
  await active;
  vi.advanceTimersByTime(99);
  expect(await use("a")).toBe(first);
  vi.advanceTimersByTime(100);
  expect(first.close).toHaveBeenCalledOnce();
});

it("ignores an old process exiting after its replacement was started", async () => {
  const pool = new RuntimePool<ReturnType<typeof runtime>>(1000);
  const use = () => pool.use("a", runtime, (entry) => Promise.resolve(entry));
  const old = await use();
  pool.shutdown();
  const replacement = await use();
  old.exit();
  await old.closed;
  expect(await use()).toBe(replacement);
  pool.shutdown();
  expect(replacement.close).toHaveBeenCalledOnce();
});
