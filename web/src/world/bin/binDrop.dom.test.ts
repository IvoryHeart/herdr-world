import { expect, test } from "bun:test";

/*
 * A drop on a stop or the bin counts only once the carry has rested there
 * (owner try 6, item 15): the target is marked over at once and armed after
 * BIN_DROP_HOLD_MS, and moving to another target, or off, starts again.
 */
if (process.env.BIN_DROP_DOM !== "1") {
  test("the bin's drop hold in an isolated DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, BIN_DROP_DOM: "1" },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    const [out, err, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    if (code !== 0) throw new Error(`${out}\n${err}`);
    expect(code).toBe(0);
  }, 20_000);
} else {
  const { injectClock } = await import("../../clock");
  const { BIN_DROP_HOLD_MS, binDropArmed, markBinDrop } = await import(
    "./binDrop"
  );

  // A manual clock: timers run only when the test advances it.
  let now = 0;
  let next = 1;
  const timers = new Map<number, { at: number; run(): void }>();
  injectClock({
    now: () => now,
    setTimeout: (run, delay = 0) => {
      timers.set(next, { at: now + delay, run });
      return next++;
    },
    clearTimeout: (id) => {
      if (id !== undefined) timers.delete(id);
    },
  });
  const advance = (ms: number) => {
    now += ms;
    for (const [id, timer] of [...timers])
      if (timer.at <= now) {
        timers.delete(id);
        timer.run();
      }
  };
  const target = () => {
    const element = document.createElement("button");
    element.setAttribute("data-bin-drop", "");
    document.body.append(element);
    return element;
  };

  test("a target is armed only after the carry rests on it for the hold", () => {
    const stop = target();
    let told = 0;
    markBinDrop(stop, () => told++);
    expect(stop.hasAttribute("data-bin-over")).toBe(true);
    expect(binDropArmed()).toBe(false);
    advance(BIN_DROP_HOLD_MS - 1);
    // Moving on the same target keeps its hold.
    markBinDrop(stop, () => told++);
    expect(binDropArmed()).toBe(false);
    advance(1);
    expect(binDropArmed()).toBe(true);
    expect(stop.hasAttribute("data-bin-armed")).toBe(true);
    expect(told).toBe(1);
    markBinDrop(null);
    expect(stop.hasAttribute("data-bin-over")).toBe(false);
    expect(stop.hasAttribute("data-bin-armed")).toBe(false);
    expect(binDropArmed()).toBe(false);
  });

  test("moving to another target, or off and back, starts the hold again", () => {
    const first = target();
    const second = target();
    markBinDrop(first);
    advance(BIN_DROP_HOLD_MS - 100);
    markBinDrop(second);
    advance(100);
    expect(binDropArmed()).toBe(false);
    expect(first.hasAttribute("data-bin-armed")).toBe(false);
    markBinDrop(null);
    markBinDrop(second);
    advance(BIN_DROP_HOLD_MS - 1);
    expect(binDropArmed()).toBe(false);
    advance(1);
    expect(binDropArmed()).toBe(true);
    markBinDrop(null);
  });
}
