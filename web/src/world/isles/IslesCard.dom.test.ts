import { expect, test } from "bun:test";

/*
 * A World view card (a truck's, a pier's or a rider's) in an isolated React
 * DOM: it takes focus when it opens, and closing it gives focus back to what
 * opened it, or to the stage when that is gone, so the list and the stage's
 * keys work at once (world-view design D11).
 */
if (process.env.ISLES_CARD_DOM !== "1") {
  test("closing a World view card returns focus to what opened it", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, ISLES_CARD_DOM: "1" },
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
  }, 15_000);
} else {
  const browser = globalThis.window as unknown as typeof globalThis;
  for (const [key, value] of Object.entries({
    HTMLElement: browser.HTMLElement,
    KeyboardEvent: browser.KeyboardEvent,
  }))
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true,
    });
  const { act, createElement, useState } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { IslesCard } = await import("./IslesCard");

  /** A stage and a list entry; Enter on the entry opens the card. */
  function mount() {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    let open: (on: boolean) => void = () => undefined;
    let drop: () => void = () => undefined;
    function Page() {
      const [card, setCard] = useState(false);
      const [entry, setEntry] = useState(true);
      open = setCard;
      drop = () => setEntry(false);
      return createElement(
        "div",
        { className: "isles-overlay", tabIndex: 0 },
        entry
          ? createElement("button", { className: "entry" }, "widgets pier")
          : null,
        card
          ? createElement(IslesCard, {
              title: "widgets",
              label: "widgets pier",
              anchor: { x: 10, y: 10 },
              onClose: () => setCard(false),
              fallback: () => host.querySelector<HTMLElement>(".isles-overlay"),
              children: createElement("p", null, "Stations"),
            })
          : null,
      );
    }
    act(() => root.render(createElement(Page)));
    const escape = () =>
      act(() => {
        document.activeElement!.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        );
      });
    return {
      host,
      open: () => act(() => open(true)),
      close: () => act(() => open(false)),
      drop: () => act(() => drop()),
      escape,
      done: () => {
        act(() => root.unmount());
        host.remove();
      },
    };
  }

  test("Escape gives focus back to the list entry that opened the card", () => {
    const page = mount();
    const entry = page.host.querySelector<HTMLElement>(".entry")!;
    entry.focus();
    page.open();
    const card = page.host.querySelector(".isles-card")!;
    expect(card.contains(document.activeElement)).toBe(true);
    page.escape();
    expect(page.host.querySelector(".isles-card")).toBeNull();
    expect(document.activeElement).toBe(entry);
    page.done();
  });

  test("with its opener gone, focus goes to the stage, not the page", () => {
    const page = mount();
    page.host.querySelector<HTMLElement>(".entry")!.focus();
    page.open();
    page.drop();
    page.escape();
    expect(document.activeElement).toBe(
      page.host.querySelector(".isles-overlay"),
    );
    page.done();
  });

  test("closing it while focus is elsewhere leaves focus there", () => {
    const page = mount();
    const outside = document.createElement("input");
    document.body.append(outside);
    page.host.querySelector<HTMLElement>(".entry")!.focus();
    page.open();
    outside.focus();
    // Closed from outside (its subject went): focus stays in the input.
    page.close();
    expect(page.host.querySelector(".isles-card")).toBeNull();
    expect(document.activeElement).toBe(outside);
    outside.remove();
    page.done();
  });

  for (const phone of [false, true])
    test(`${phone ? "on a phone the card is a bottom sheet above the dock" : "on a desktop the card stands beside its object"}`, () => {
      const real = window.matchMedia;
      window.matchMedia = ((query: string) => ({
        ...real.call(window, query),
        matches: phone && query.includes("max-width: 640px"),
        addEventListener() {},
        removeEventListener() {},
      })) as typeof window.matchMedia;
      try {
        const page = mount();
        page.open();
        const card = page.host.querySelector<HTMLElement>(".isles-card")!;
        expect(card.classList.contains("town-peek-sheet")).toBe(phone);
        // A sheet stands by its class; a card beside its anchor by its place.
        expect(card.style.left === "").toBe(phone);
        expect(card.style.visibility).toBe("");
        // A sheet asks the bin's chip to step aside, until it closes.
        expect("stageSheet" in document.documentElement.dataset).toBe(phone);
        page.close();
        expect("stageSheet" in document.documentElement.dataset).toBe(false);
        page.done();
      } finally {
        window.matchMedia = real;
      }
    });

  test("a view that keeps its phone cards beside their anchor (Town's switch) gets no sheet", async () => {
    const { useRef } = await import("react");
    const { usePeekPlacement } = await import(
      "../spatial/peek/usePeekPlacement"
    );
    const real = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      ...real.call(window, query),
      matches: query.includes("max-width: 640px"),
      addEventListener() {},
      removeEventListener() {},
    })) as typeof window.matchMedia;
    try {
      const got: unknown[] = [];
      function Card({ sheet }: { sheet: boolean }) {
        const card = useRef<HTMLDivElement>(null);
        got.push(usePeekPlacement(card, { x: 10, y: 10 }, [], sheet));
        return createElement("div", { ref: card });
      }
      for (const sheet of [true, false]) {
        got.length = 0;
        const host = document.createElement("div");
        document.body.append(host);
        const root = createRoot(host);
        act(() => root.render(createElement(Card, { sheet })));
        expect(got.at(-1)).toEqual(
          sheet ? { sheet: true } : expect.objectContaining({ left: 28 }),
        );
        expect("stageSheet" in document.documentElement.dataset).toBe(sheet);
        act(() => root.unmount());
        host.remove();
      }
    } finally {
      window.matchMedia = real;
    }
  });
}
