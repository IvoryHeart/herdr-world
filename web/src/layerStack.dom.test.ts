import { expect, test } from "bun:test";

/*
 * Escape typed in a field (owner try 5, X14): a layer that leaves such an
 * Escape to the field (a view's camera level) does not swallow it. The
 * layer holding the field takes it, as a search the camera flew from; a
 * field in no layer keeps it.
 */
if (process.env.LAYER_STACK_DOM !== "1") {
  test("Escape typed in a field in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("./testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, LAYER_STACK_DOM: "1" },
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
  const { act, createElement, Fragment, useRef } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { closeTopLayer, useLayer } = await import("./layerStack");

  const closed: string[] = [];
  let searchOpen = true;
  let levelOpen = false;
  let levelFields: boolean | "own" = false;
  let dragOpen = false;

  function Search() {
    const ref = useRef<HTMLDivElement>(null);
    useLayer(searchOpen, () => closed.push("search"), {
      element: () => ref.current,
    });
    return createElement(
      "div",
      { ref, className: "search" },
      createElement("input", { className: "search-input" }),
    );
  }
  function Level() {
    useLayer(levelOpen, () => closed.push("level"), {
      element: () => document.querySelector(".level"),
      stays: true,
      fromFields: levelFields,
    });
    return null;
  }

  function Drag() {
    useLayer(dragOpen, () => closed.push("drag"), {
      element: () => null,
      stays: true,
      held: true,
    });
    return null;
  }

  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const render = () =>
    act(async () =>
      root.render(
        createElement(
          Fragment,
          null,
          createElement(Search),
          createElement(Level),
          createElement(Drag),
        ),
      ),
    );
  const escape = (target: Element) =>
    act(async () => {
      target.dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });

  test("a held layer stays above one that opens after it: Escape and the on-screen Back end it first", async () => {
    searchOpen = false;
    for (const step of [
      () => escape(document.body),
      () => act(async () => void closeTopLayer()),
    ]) {
      dragOpen = true;
      await render();
      levelOpen = true;
      await render();
      await step();
      expect(closed).toEqual(["drag"]);
      dragOpen = false;
      await render();
      await step();
      expect(closed).toEqual(["drag", "level"]);
      levelOpen = false;
      await render();
      closed.length = 0;
    }
    searchOpen = true;
  });

  test("Escape in a search the camera flew from closes the search, then the camera's level; a field in no layer keeps it", async () => {
    // The search opens; choosing a result takes the camera a level in,
    // above it, while the search keeps focus.
    await render();
    levelOpen = true;
    await render();
    const input = host.querySelector(".search-input")!;
    await escape(input);
    expect(closed).toEqual(["search"]);
    searchOpen = false;
    await render();
    // Focus left the search: the next Escape goes back a level.
    await escape(document.body);
    expect(closed).toEqual(["search", "level"]);
    levelOpen = false;
    await render();
    // A camera level again, and a field in no layer: the field keeps it.
    levelOpen = true;
    await render();
    const loose = document.createElement("textarea");
    document.body.append(loose);
    await escape(loose);
    expect(closed).toEqual(["search", "level"]);
    await escape(document.body);
    expect(closed).toEqual(["search", "level", "level"]);
    // A level with fields of its own takes the Escape typed in those only.
    levelFields = "own";
    levelOpen = false;
    await render();
    levelOpen = true;
    await render();
    closed.length = 0;
    await escape(loose);
    expect(closed).toEqual([]);
    const level = document.createElement("div");
    level.className = "level";
    const own = document.createElement("input");
    level.append(own);
    document.body.append(level);
    await escape(own);
    expect(closed).toEqual(["level"]);
    await act(async () => root.unmount());
  });
}
