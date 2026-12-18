// Keep consuming CLI events while the user decides. A cancellation or a
// disconnected stream must dismiss the card and discard even a late answer.
export class PendingApprovals {
  private readonly pending = new Map<unknown, AbortController>();

  constructor(private readonly stop: AbortSignal) {}

  async handle<T>(
    id: unknown,
    decide: (signal: AbortSignal) => Promise<T>,
    respond: (result: T) => void,
  ) {
    if (this.stop.aborted || this.pending.has(id)) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([this.stop, controller.signal]);
    this.pending.set(id, controller);
    try {
      const result = await decide(signal);
      if (!signal.aborted) respond(result);
    } finally {
      this.pending.delete(id);
    }
  }

  cancel(id: unknown) {
    this.pending.get(id)?.abort();
  }

  close() {
    for (const controller of this.pending.values()) controller.abort();
  }
}
