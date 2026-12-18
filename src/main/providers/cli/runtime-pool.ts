interface Runtime {
  close(): void;
  closed: Promise<unknown>;
}

interface Entry<T> {
  runtime: T;
  users: number;
  timer?: NodeJS.Timeout;
}

// The adapter defines compatibility. The pool owns only process lifetime.
// A slow or parallel turn never competes with the budget for idle processes.
export class RuntimePool<T extends Runtime> {
  private readonly entries = new Map<string, Entry<T>>();

  constructor(
    private readonly idleMs: number,
    private readonly maxIdle = 4,
  ) {}

  current(key: string) {
    return this.entries.get(key)?.runtime;
  }

  async use<R>(
    key: string,
    start: () => T,
    run: (runtime: T) => Promise<R>,
  ): Promise<R> {
    let entry = this.entries.get(key);
    if (!entry) {
      const runtime = start();
      entry = { runtime, users: 0 };
      this.entries.set(key, entry);
      void runtime.closed.then(() => this.remove(key, runtime));
    }
    const { runtime } = entry;
    clearTimeout(entry.timer);
    entry.users++;
    try {
      return await run(runtime);
    } finally {
      entry.users--;
      if (!entry.users && this.entries.get(key) === entry) {
        this.entries.delete(key);
        this.entries.set(key, entry);
        entry.timer = setTimeout(() => this.remove(key, runtime), this.idleMs);
        entry.timer.unref();
        const idle = [...this.entries].filter(([, value]) => !value.users);
        if (idle.length > this.maxIdle) this.remove(idle[0]![0]);
      }
    }
  }

  remove(key: string, expected?: T) {
    const entry = this.entries.get(key);
    if (!entry || (expected && entry.runtime !== expected)) return;
    this.entries.delete(key);
    clearTimeout(entry.timer);
    entry.runtime.close();
  }

  shutdown() {
    for (const key of this.entries.keys()) this.remove(key);
  }
}
