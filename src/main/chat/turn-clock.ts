// The CLI owns retries. Measure silence within the same turn, never resend it.
const limits = {
  initial: 5 * 60_000,
  working: 15 * 60_000,
  retrying: 25 * 60_000,
};

export class TurnClock {
  private readonly timeout = new AbortController();
  readonly signal: AbortSignal;
  private phase: keyof typeof limits = "initial";
  private timer = this.schedule();

  private waiting = 0;
  private waitingSince = 0;
  private closed = false;

  constructor(
    stop: AbortSignal,
    private readonly onWait?: (ms: number) => void,
  ) {
    this.signal = AbortSignal.any([stop, this.timeout.signal]);
  }

  private schedule() {
    return setTimeout(() => {
      this.timeout.abort(new DOMException("Turn stalled", "TimeoutError"));
    }, limits[this.phase]).unref();
  }

  progress = (phase: "working" | "retrying") => {
    if (this.closed || this.waiting || this.signal.aborted) return;
    if (phase === this.phase) {
      // A stream of reconnect notifications is not evidence of progress.
      if (phase === "working") this.timer.refresh();
      return;
    }
    clearTimeout(this.timer);
    this.phase = phase;
    this.timer = this.schedule();
  };

  async waitForUser<T>(decision: Promise<T>) {
    this.waiting += 1;
    if (this.waiting === 1) {
      this.waitingSince = Date.now();
      clearTimeout(this.timer);
    }
    try {
      return await decision;
    } finally {
      this.waiting -= 1;
      if (this.waiting === 0 && !this.closed && !this.signal.aborted) {
        this.onWait?.(Date.now() - this.waitingSince);
        this.phase = "initial";
        this.timer = this.schedule();
      }
    }
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
  }
}
