/**
 * One page's World socket, accounted from the frames Chrome saw (CDP
 * Network.webSocketFrame*), so nothing is parsed on the page's own thread.
 * A reply is every frame sharing a request id: a chunked `world.snapshot`
 * counts as one reply of all its chunks.
 */
export type FrameAccount = {
  /** Requests sent, by method. */
  requests: Record<string, number>;
  /** Reply characters received, by method. */
  replyChars: Record<string, number>;
  /** Largest reply in characters, with its method. */
  largestReply: { method: string; chars: number };
  /** Largest single frame in characters. */
  largestFrame: number;
  /** Round trips in ms by method (request sent to last reply frame). */
  roundTrips: Record<string, number[]>;
  /** Controls received, by type. */
  controls: Record<string, number>;
  /** The newest `world.snapshot` revision this page received. */
  snapshotRevision: number;
  /** Sockets the page opened (one is the first connect). */
  sockets: number;
  /** Sockets that closed. */
  closes: number;
};

type Pending = { method: string; at: number; chars: number; parts: string[] };

const emptyAccount = (snapshotRevision = 0): FrameAccount => ({
  requests: {},
  replyChars: {},
  largestReply: { method: "", chars: 0 },
  largestFrame: 0,
  roundTrips: {},
  controls: {},
  snapshotRevision,
  sockets: 0,
  closes: 0,
});

/** Accounts one page's frames; times are seconds, as CDP reports them. */
export class TabFrames {
  private pending = new Map<string, Pending>();
  private listeners = new Set<() => void>();
  account: FrameAccount = emptyAccount();

  /**
   * Ends a phase: returns its account and starts a fresh one. Replies still
   * in flight count in the new phase, where they land.
   */
  phase(): FrameAccount {
    const done = this.account;
    this.account = emptyAccount(done.snapshotRevision);
    return done;
  }

  /** Calls `listener` after every frame or close; returns its removal. */
  onChange(listener: () => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  opened() {
    this.account.sockets += 1;
  }

  closed() {
    this.account.closes += 1;
    this.pending.clear();
    this.changed();
  }

  private changed() {
    for (const listener of this.listeners) listener();
  }

  sent(payload: string, at: number) {
    const message = parse(payload);
    if (typeof message?.id !== "string" || typeof message.method !== "string")
      return;
    const requests = this.account.requests;
    requests[message.method] = (requests[message.method] ?? 0) + 1;
    this.pending.set(message.id, {
      method: message.method,
      at,
      chars: 0,
      parts: [],
    });
  }

  received(payload: string, at: number) {
    this.count(payload, at);
    this.changed();
  }

  private count(payload: string, at: number) {
    this.account.largestFrame = Math.max(
      this.account.largestFrame,
      payload.length,
    );
    const message = parse(payload);
    if (!message) return;
    const control = message.control as { type?: unknown } | undefined;
    if (control && typeof control.type === "string") {
      const controls = this.account.controls;
      controls[control.type] = (controls[control.type] ?? 0) + 1;
      return;
    }
    if (typeof message.id !== "string") return;
    const pending = this.pending.get(message.id);
    if (!pending) return;
    pending.chars += payload.length;
    const chunk = message.world_snapshot_chunk as
      | { index: number; total: number; data: string }
      | undefined;
    if (chunk) {
      pending.parts.push(chunk.data);
      if (chunk.index + 1 < chunk.total) return;
    }
    this.pending.delete(message.id);
    const { method, chars } = pending;
    this.account.replyChars[method] =
      (this.account.replyChars[method] ?? 0) + chars;
    if (chars > this.account.largestReply.chars)
      this.account.largestReply = { method, chars };
    (this.account.roundTrips[method] ??= []).push(
      Math.round((at - pending.at) * 1000),
    );
    if (method === "world.snapshot") {
      const result = chunk ? parse(pending.parts.join("")) : message.result;
      const revision = Number(
        (result as { revision?: unknown } | null)?.revision ?? 0,
      );
      this.account.snapshotRevision = Math.max(
        this.account.snapshotRevision,
        revision,
      );
    }
  }

  /** Requests still waiting for their reply. */
  inFlight() {
    return [...this.pending.values()].map((p) => p.method);
  }
}

function parse(payload: string): Record<string, unknown> | null {
  try {
    const value = JSON.parse(payload);
    return value && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

/** The largest value, or 0 for none. */
export const largest = (values: readonly number[] | undefined) =>
  values?.length ? Math.max(...values) : 0;
