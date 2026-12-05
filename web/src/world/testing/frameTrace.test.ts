import { expect, test } from "bun:test";
import { gestureTrace, mainThreadWork } from "./frameTrace";

test("pan metrics exclude cold frames begun before the gesture, retaining actual missing pan content", () => {
  const before = { name: "PipelineReporter", ts: 5, missing: true };
  const during = { name: "PipelineReporter", ts: 15, missing: true };
  const events = [
    before,
    { name: "start", ts: 10 },
    during,
    { name: "end", ts: 20 },
    { name: "PipelineReporter", ts: 25 },
  ];
  expect(gestureTrace(events, "start", "end")).toContain(during);
  expect(gestureTrace(events, "start", "end")).not.toContain(before);
  for (const rows of [
    [],
    events.filter((event) => event.name !== "start"),
    events.filter((event) => event.name !== "end"),
  ])
    expect(() => gestureTrace(rows, "start", "end")).toThrow("boundaries");
});

test("a frame's main-thread work counts only that thread's tasks inside the frame, once", () => {
  const thread = { ph: "X", pid: 1, tid: 1 };
  // The mark sits at trace 1000 µs and page time 100 ms.
  const events = [
    {
      name: "mark",
      ts: 1000,
      ph: "I",
      pid: 1,
      tid: 1,
      args: { data: { startTime: 100 } },
    },
    // Frame: page 110–170 ms, trace 11000–71000 µs.
    { ...thread, name: "RunTask", ts: 9000, dur: 4000 }, // 2 ms inside
    { ...thread, name: "RunTask", ts: 20000, dur: 3000 },
    { ...thread, name: "RunTask", ts: 21000, dur: 1000 }, // nested: counted once
    { ...thread, name: "RunTask", ts: 70000, dur: 5000 }, // 1 ms inside
    { ...thread, name: "Paint", ts: 30000, dur: 30000 }, // not a task
    { name: "RunTask", ts: 30000, dur: 30000, ph: "X", pid: 2, tid: 1 }, // GPU process
    { name: "RunTask", ts: 30000, dur: 30000, ph: "X", pid: 1, tid: 9 }, // compositor
  ];
  expect(mainThreadWork(events, "mark", { start: 110, duration: 60 })).toBe(6);
  expect(mainThreadWork(events, "mark", { start: 200, duration: 60 })).toBe(0);
  expect(() =>
    mainThreadWork(events.slice(1), "mark", { start: 110, duration: 60 }),
  ).toThrow("mark");
});
