import { afterEach, expect, it, vi } from "vitest";
import { TurnClock } from "./turn-clock";

const minute = 60_000;

afterEach(() => {
  vi.useRealTimers();
});

it("waits for a human without expiring, then restarts the provider deadline", async () => {
  vi.useFakeTimers();
  const clock = new TurnClock(new AbortController().signal);
  const pending = Promise.withResolvers<void>();
  const result = clock.waitForUser(pending.promise);
  vi.advanceTimersByTime(60 * minute);
  expect(clock.signal.aborted).toBe(false);
  pending.resolve();
  await result;
  vi.advanceTimersByTime(5 * minute);
  expect(clock.signal.aborted).toBe(true);
});

it("does not grant a long wait to an unresponsive startup", () => {
  vi.useFakeTimers();
  const clock = new TurnClock(new AbortController().signal);
  vi.advanceTimersByTime(5 * minute);
  expect(clock.signal.reason).toMatchObject({ name: "TimeoutError" });
});

it("allows a native retry beyond five minutes and resets silence only on real progress", () => {
  vi.useFakeTimers();
  const clock = new TurnClock(new AbortController().signal);
  clock.progress("working");
  clock.progress("retrying");
  vi.advanceTimersByTime(557_000);
  expect(clock.signal.aborted).toBe(false);
  clock.progress("working");
  vi.advanceTimersByTime(14 * minute);
  clock.progress("working");
  vi.advanceTimersByTime(14 * minute);
  expect(clock.signal.aborted).toBe(false);
  vi.advanceTimersByTime(minute);
  expect(clock.signal.reason).toMatchObject({ name: "TimeoutError" });
});

it("bounds consecutive reconnects even when the CLI keeps notifying", () => {
  vi.useFakeTimers();
  const clock = new TurnClock(new AbortController().signal);
  clock.progress("retrying");
  vi.advanceTimersByTime(24 * minute);
  clock.progress("retrying");
  expect(clock.signal.aborted).toBe(false);
  vi.advanceTimersByTime(minute);
  expect(clock.signal.aborted).toBe(true);
});

it("honors Stop immediately during a retry and clears the pending timer", () => {
  vi.useFakeTimers();
  const stop = new AbortController();
  const clock = new TurnClock(stop.signal);
  clock.progress("retrying");
  stop.abort();
  expect(clock.signal.reason).toBe(stop.signal.reason);
  clock.close();
  expect(vi.getTimerCount()).toBe(0);
});

it("pauses through overlapping requests, counts the wait once and ignores late replies after close", async () => {
  vi.useFakeTimers();
  const onWait = vi.fn();
  const clock = new TurnClock(new AbortController().signal, onWait);
  const first = Promise.withResolvers<void>();
  const second = Promise.withResolvers<void>();
  const one = clock.waitForUser(first.promise);
  vi.advanceTimersByTime(minute);
  const two = clock.waitForUser(second.promise);
  vi.advanceTimersByTime(minute);
  first.resolve();
  await one;
  clock.progress("working");
  vi.advanceTimersByTime(60 * minute);
  expect(clock.signal.aborted).toBe(false);
  second.resolve();
  await two;
  expect(onWait).toHaveBeenCalledExactlyOnceWith(62 * minute);
  const late = clock.waitForUser(Promise.resolve());
  clock.close();
  await late;
  expect(vi.getTimerCount()).toBe(0);
});
