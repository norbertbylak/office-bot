// Publish the first text immediately. During a burst, one pending update
// carries the newest prefix to SQLite and the subscribed chat window.
export class ReplyPreview {
  private timer: NodeJS.Timeout | undefined;
  private published = "";
  private latest = "";
  private closed = false;

  constructor(private readonly publish: (reply: string) => void) {}

  update = (reply: string) => {
    if (this.closed) return;
    this.latest = reply;
    if (!this.timer) this.flush();
  };

  private flush = () => {
    this.timer = undefined;
    if (this.latest === this.published) return;
    try {
      this.publish(this.latest);
    } catch {
      // A failed preview write must not crash the timer or replay the turn.
      console.warn("Could not save chat reply preview");
      return;
    }
    this.published = this.latest;
    this.timer = setTimeout(this.flush, 80);
  };

  // Move a provisional answer into the activity log without waiting for the
  // next throttle tick. The renderer must never see it in both places.
  clear() {
    clearTimeout(this.timer);
    this.latest = "";
    this.flush();
  }

  get text() {
    return this.latest;
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
  }
}
