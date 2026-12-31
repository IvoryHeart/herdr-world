import { expect, test } from "bun:test";
import type { FilePreview } from "../../types";
import {
  DOCUMENT_FOLLOW_MS,
  type DocumentReadState,
  followDocument,
} from "./documentFollow";

const preview = (text: string, mtime_ms = 1): FilePreview =>
  ({
    path: "/example/harbour/plan.md",
    root: "/example/harbour",
    size: text.length,
    mtime_ms,
    text,
    binary: false,
    truncated: false,
  }) as FilePreview;

/** A clock whose timers run when the test says, announcing each new one. */
function fakeClock() {
  const timers = new Map<number, { run: () => void; delay?: number }>();
  let id = 0;
  let waiting: ((timer: number) => void) | null = null;
  return {
    timers,
    clock: {
      setTimeout(run: () => void, delay?: number) {
        timers.set(++id, { run, delay });
        waiting?.(id);
        waiting = null;
        return id;
      },
      clearTimeout(timer: number | undefined) {
        if (timer !== undefined) timers.delete(timer);
      },
    },
    /** Resolves when the next timer is set: the previous read finished. */
    scheduled: () =>
      new Promise<number>((resolve) => {
        waiting = resolve;
      }),
    fire(timer: number) {
      const entry = timers.get(timer)!;
      timers.delete(timer);
      entry.run();
    },
  };
}

function follow(reads: (FilePreview | Error)[], shown = () => true) {
  const time = fakeClock();
  const states: DocumentReadState[] = [];
  let count = 0;
  const stop = followDocument({
    read: async () => {
      const next = reads[Math.min(count++, reads.length - 1)]!;
      if (next instanceof Error) throw next;
      return next;
    },
    visible: shown,
    clock: time.clock,
    onState: (state) => states.push(state),
  });
  return { time, states, stop, reads: () => count };
}

test("a document shows its first read, then a new read only when the file changed", async () => {
  const doc = follow([preview("one"), preview("one"), preview("two", 2)]);
  let timer = await doc.time.scheduled();
  expect(doc.time.timers.get(timer)!.delay).toBe(DOCUMENT_FOLLOW_MS);
  expect(
    doc.states.map((state) => [state.loading, state.preview?.text]),
  ).toEqual([
    [true, undefined],
    [false, "one"],
  ]);
  const first = doc.states[1]!.preview!.resource_revision!;
  let next = doc.time.scheduled();
  doc.time.fire(timer);
  timer = await next;
  // Unchanged: nothing new is shown.
  expect(doc.states).toHaveLength(2);
  next = doc.time.scheduled();
  doc.time.fire(timer);
  await next;
  expect(doc.states).toHaveLength(3);
  expect(doc.states[2]!.preview!.text).toBe("two");
  expect(doc.states[2]!.preview!.resource_revision!).toBeGreaterThan(first);
  expect(doc.reads()).toBe(3);
  doc.stop();
  expect(doc.time.timers.size).toBe(0);
});

test("a failed read is shown and following goes on, so the document returns", async () => {
  const doc = follow([new Error("No such file"), preview("back")]);
  const timer = await doc.time.scheduled();
  expect(doc.states[1]).toEqual({
    preview: null,
    loading: false,
    error: "No such file",
  });
  const next = doc.time.scheduled();
  doc.time.fire(timer);
  await next;
  expect(doc.states[2]!.preview!.text).toBe("back");
  expect(doc.states[2]!.error).toBeNull();
  doc.stop();
});

test("a hidden page skips its reads but keeps following", async () => {
  let shown = true;
  const doc = follow([preview("one"), preview("two", 2)], () => shown);
  let timer = await doc.time.scheduled();
  shown = false;
  let next = doc.time.scheduled();
  doc.time.fire(timer);
  timer = await next;
  expect(doc.reads()).toBe(1);
  shown = true;
  next = doc.time.scheduled();
  doc.time.fire(timer);
  await next;
  expect(doc.reads()).toBe(2);
  expect(doc.states.at(-1)!.preview!.text).toBe("two");
  doc.stop();
});

test("a read already on screen stays shown and following starts with the next read", async () => {
  const time = fakeClock();
  const states: DocumentReadState[] = [];
  let reads = 0;
  const kept = preview("kept");
  const stop = followDocument({
    read: async () => (++reads === 1 ? preview("kept") : preview("new", 2)),
    visible: () => true,
    clock: time.clock,
    onState: (state) => states.push(state),
    shown: kept,
  });
  // Nothing blanks the kept read, and nothing is read until the timer.
  expect(states).toEqual([]);
  expect(reads).toBe(0);
  let timer = [...time.timers.keys()][0]!;
  expect(time.timers.get(timer)!.delay).toBe(DOCUMENT_FOLLOW_MS);
  let next = time.scheduled();
  time.fire(timer);
  timer = await next;
  // The same file: still nothing new.
  expect(states).toEqual([]);
  next = time.scheduled();
  time.fire(timer);
  await next;
  expect(states.map((state) => state.preview?.text)).toEqual(["new"]);
  stop();
  expect(time.timers.size).toBe(0);
});
