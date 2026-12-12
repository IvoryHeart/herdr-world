import { expect, test } from "bun:test";

/*
 * When an agent's peek opens and closes, in Town and the World view alike
 * (owner try 5, item 9): a hovered agent's card after a moment, the next
 * one sooner, a left one closed after a moment unless the pointer is on it.
 */
if (process.env.PEEK_HOVER_DOM !== "1") {
  test("a peek's hover timing in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../../testing/reactDomPreload.ts", import.meta.url)
          .pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, PEEK_HOVER_DOM: "1" },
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
  const { act, createElement, useState } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { injectClock } = await import("../../../clock");
  const { usePeekHover, PEEK_OPEN_MS, PEEK_CLOSE_MS } = await import(
    "./usePeekHover"
  );

  // The fake clock: each timer with its delay, run when the test says.
  const timers = new Map<number, { run: () => void; delay: number }>();
  let nextTimer = 1;
  injectClock({
    setTimeout: (run: () => void, delay = 0) => {
      timers.set(nextTimer, { run, delay });
      return nextTimer++;
    },
    clearTimeout: (id?: number) => void timers.delete(id ?? 0),
  });
  /** The delays waiting now, then runs them. */
  const elapse = async () => {
    const due = [...timers.values()];
    timers.clear();
    await act(async () => {
      for (const timer of due) timer.run();
    });
    return due.map((timer) => timer.delay);
  };

  test("hovered, an agent's card comes after a moment and the next sooner; left, it closes after a moment unless held; a press shows it at once and keeps it", async () => {
    let hover!: ReturnType<typeof usePeekHover<string>>;
    let shown = null as string | null;
    function Probe() {
      const [peek, setPeek] = useState<string | null>(null);
      shown = peek;
      hover = usePeekHover<string>(peek !== null, setPeek);
      return null;
    }
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(Probe)));

    // A hover: nothing yet, its card after the moment.
    await act(async () => hover.hover("a"));
    expect(shown).toBeNull();
    expect(await elapse()).toEqual([PEEK_OPEN_MS]);
    expect(shown).toBe("a");
    // The next agent while a card stands: sooner.
    await act(async () => hover.hover("b"));
    const [sooner] = await elapse();
    expect(sooner).toBeLessThan(PEEK_OPEN_MS);
    expect(shown).toBe("b");
    // Left for the card: the pointer on it holds it, the close is called off.
    await act(async () => hover.hover(null));
    await act(async () => hover.hold(true));
    expect(await elapse()).toHaveLength(0);
    expect(shown).toBe("b");
    // Off the card: it closes after a moment.
    await act(async () => hover.hold(false));
    expect(await elapse()).toEqual([PEEK_CLOSE_MS]);
    expect(shown).toBeNull();
    // A press shows a card at once; leaving its agent does not close it.
    await act(async () => hover.show("c"));
    expect(shown).toBe("c");
    await act(async () => hover.hover(null));
    expect(await elapse()).toHaveLength(0);
    expect(shown).toBe("c");
    // Closed, at once; a hover half done is called off with it.
    await act(async () => hover.hover("d"));
    await act(async () => hover.close());
    expect(await elapse()).toHaveLength(0);
    expect(shown).toBeNull();
    await act(async () => root.unmount());
  });
}
