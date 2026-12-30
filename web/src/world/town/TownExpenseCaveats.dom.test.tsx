import { expect, test } from "bun:test";

/*
 * The expenses card stands above dialogs, so its action (City hall's Price
 * settings) closes it before Settings appears; a pinned card left open
 * covered the price list (#1918). Runs in its own process with happy-dom.
 */
if (process.env.HERDR_WORLD_EXPENSE_CAVEATS_DOM_TEST !== "1") {
  test("the expenses card closes when its action opens another place", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, HERDR_WORLD_EXPENSE_CAVEATS_DOM_TEST: "1" },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    if (code !== 0) throw new Error(`${stdout}\n${stderr}`);
    expect(code).toBe(0);
  }, 20_000);
} else {
  const browser = globalThis.window as unknown as typeof globalThis;
  for (const [key, value] of Object.entries({
    MouseEvent: browser.MouseEvent,
    PointerEvent: browser.PointerEvent,
    KeyboardEvent: browser.KeyboardEvent,
    getComputedStyle: browser.getComputedStyle.bind(browser),
    requestAnimationFrame: browser.requestAnimationFrame.bind(browser),
    cancelAnimationFrame: browser.cancelAnimationFrame.bind(browser),
  }))
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true,
    });
  const React = await import("react");
  const { act } = React;
  const { createRoot } = await import("react-dom/client");
  const { TownExpenseCaveats } = await import("./TownExpenseCaveats");

  test("a pinned card closes when Price settings is pressed", async () => {
    const runs: string[] = [];
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () =>
      root.render(
        <TownExpenseCaveats
          hosts={[{ id: "studio", label: "studio", detail: "$1.00 est." }]}
          caveats={[]}
          action={{ label: "Price settings", run: () => runs.push("open") }}
        />,
      ),
    );
    const trigger = document.querySelector<HTMLButtonElement>(
      ".town-expenses-caveats",
    )!;
    await act(async () => trigger.click());
    const action = () =>
      [...document.querySelectorAll<HTMLButtonElement>("button")].find(
        (button) => button.textContent === "Price settings",
      );
    expect(action()).toBeDefined();
    await act(async () => action()!.click());
    expect(runs).toEqual(["open"]);
    expect(action()).toBeUndefined();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    // Focus that comes back by a key still previews it.
    await act(async () => trigger.blur());
    await act(async () => trigger.focus());
    expect(action()).toBeDefined();
    await act(async () => root.unmount());
  });
}
