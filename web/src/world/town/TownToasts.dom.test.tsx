import { expect, test } from "bun:test";
import { Window } from "happy-dom";

// An agent finishing toasts in Town. While many agents finish, that is
// almost every World revision: a toast must render only the notes, not
// all of Town (#1749).
if (process.env.TOWN_TOASTS_DOM_TEST !== "1") {
  test("Town's toasts in an isolated DOM", async () => {
    const child = Bun.spawn([process.execPath, "test", import.meta.path], {
      env: { ...process.env, TOWN_TOASTS_DOM_TEST: "1" },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    if (code) throw new Error(`${stdout}\n${stderr}`);
    expect(code).toBe(0);
  }, 15_000);
} else {
  const browser = new Window({ url: "https://world.example.test" });
  for (const [key, value] of Object.entries({
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    Element: browser.Element,
    Node: browser.Node,
    IS_REACT_ACT_ENVIRONMENT: true,
  }))
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true,
    });

  test("a toast renders only the notes; each note leaves on its own timer", async () => {
    const { act } = await import("react");
    const { createRoot } = await import("react-dom/client");
    const { injectClock } = await import("../../clock");
    const { NO_TRACE } = await import("../devtools/flag");
    const { useTownToasts } = await import("./TownToasts");
    const timers = new Map<number, { at: number; run: () => void }>();
    let now = 0;
    let next = 0;
    const restore = injectClock({
      setTimeout: (run, delay = 0) => {
        timers.set(++next, { at: now + delay, run });
        return next;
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
    let townRenders = 0;
    let toast!: ReturnType<typeof useTownToasts>["toast"];
    let progress!: ReturnType<typeof useTownToasts>["progress"];
    const Town = () => {
      townRenders += 1;
      const toasts = useTownToasts(NO_TRACE);
      toast = toasts.toast;
      progress = toasts.progress;
      return toasts.view;
    };
    const host = document.createElement("div");
    const root = createRoot(host);
    await act(async () => root.render(<Town />));
    const shown = () =>
      [...host.querySelectorAll(".town-toast")].map((note) => note.textContent);
    expect(townRenders).toBe(1);

    const undo: string[] = [];
    await act(async () => {
      toast("ok", "agent-1 finished");
      toast("ok", "agent-2 finished");
      toast("error", "Move failed");
      toast("ok", "Rooms tidied", {
        label: "Undo",
        run: () => undo.push("undo"),
      });
    });
    // At most three; the oldest goes first.
    expect(shown()).toEqual([
      "✓agent-2 finished",
      "!Move failed",
      "✓Rooms tidied" + "Undo",
    ]);
    expect(townRenders).toBe(1);

    await act(async () => advance(2_600));
    expect(shown()).toEqual(["!Move failed", "✓Rooms tidied" + "Undo"]);
    await act(async () => {
      (host.querySelector(".town-toast-action") as HTMLElement).click();
    });
    expect(undo).toEqual(["undo"]);
    expect(shown()).toEqual(["!Move failed"]);
    await act(async () => advance(6_000));
    expect(shown()).toEqual([]);
    expect(townRenders).toBe(1);

    // A move still going on keeps its note, however long and whatever else
    // is said, until it ends.
    let ended!: () => void;
    await act(async () => {
      ended = progress("Moving Desk to Target…");
      for (const name of ["a", "b", "c", "d"]) toast("ok", name);
    });
    expect(shown()).toEqual(["…Moving Desk to Target…", "✓b", "✓c", "✓d"]);
    await act(async () => advance(60_000));
    expect(shown()).toEqual(["…Moving Desk to Target…"]);
    await act(async () => {
      toast("ok", "Desk moved to Target");
      ended();
    });
    expect(shown()).toEqual(["✓Desk moved to Target"]);
    expect(townRenders).toBe(1);

    await act(async () => root.unmount());
    restore();
  });
}
