import { expect, test } from "bun:test";
import { Window } from "happy-dom";

// The greeting's cover check reads layout only when a window, the anchor,
// the card or the screen changes: a burst of World updates re-rendering
// the view around them reads none (#1749).
if (process.env.GREETING_COVER_DOM_TEST !== "1") {
  test("the greeting's cover check in an isolated DOM", async () => {
    const child = Bun.spawn([process.execPath, "test", import.meta.path], {
      env: { ...process.env, GREETING_COVER_DOM_TEST: "1" },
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
  const browser = new Window({
    url: "https://world.example.test",
    width: 1280,
    height: 800,
  });
  // Resize notices are delivered by the test, as a browser would after layout.
  const resizers: (() => void)[] = [];
  const observed = new Set<Element>();
  for (const [key, value] of Object.entries({
    window: browser,
    document: browser.document,
    HTMLElement: browser.HTMLElement,
    Element: browser.Element,
    Node: browser.Node,
    MutationObserver: browser.MutationObserver,
    ResizeObserver: class {
      private readonly mine = new Set<Element>();
      constructor(callback: () => void) {
        resizers.push(() => {
          if (this.mine.size) callback();
        });
      }
      observe(element: Element) {
        this.mine.add(element);
        observed.add(element);
      }
      disconnect() {
        for (const element of this.mine) observed.delete(element);
        this.mine.clear();
      }
    },
  }))
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true,
    });

  const { watchGreetingCover, GREETING_CARD_ESTIMATE } = await import(
    "./townMasterGreeting"
  );

  let reads = 0;
  /** An element whose box is `rect`, counting every layout read of it. */
  const placed = (
    tag: string,
    className: string,
    rect: { left: number; top: number; width: number; height: number },
  ) => {
    const element = document.createElement(tag);
    element.className = className;
    const box = { ...rect };
    element.getBoundingClientRect = () => {
      reads += 1;
      return {
        ...box,
        x: box.left,
        y: box.top,
        right: box.left + box.width,
        bottom: box.top + box.height,
        toJSON: () => box,
      } as DOMRect;
    };
    return { element, box };
  };
  /** Resolves once mutation records made so far have been delivered. */
  const delivered = () =>
    new Promise<void>((resolve) => {
      const probe = new MutationObserver(() => {
        probe.disconnect();
        resolve();
      });
      const mark = document.createElement("i");
      probe.observe(document.body, { childList: true });
      document.body.appendChild(mark);
      mark.remove();
    });

  test("re-renders around the place read no layout; windows opening, moving and closing do", async () => {
    const figure = placed("button", "town-master-figure", {
      left: 260,
      top: 16,
      width: 48,
      height: 48,
    });
    document.body.appendChild(figure.element);
    const answers: boolean[] = [];
    const stop = watchGreetingCover(
      figure.element,
      { current: GREETING_CARD_ESTIMATE },
      (covered) => answers.push(covered),
    );
    expect(answers).toEqual([false]);
    const first = reads;

    // A burst of updates: the view's own nodes come and go, text changes.
    const view = document.body.appendChild(document.createElement("div"));
    for (let n = 0; n < 30; n += 1) {
      const row = view.appendChild(document.createElement("span"));
      row.textContent = `agent ${n} finished`;
      row.className = n % 2 ? "is-idle" : "is-working";
    }
    view.firstChild?.remove();
    await delivered();
    expect(reads).toBe(first);
    expect(answers).toEqual([false]);

    // A Chat window opens elsewhere, then is dragged over the place.
    const chat = placed("section", "world-managed-window", {
      left: 900,
      top: 100,
      width: 300,
      height: 400,
    });
    document.body.appendChild(chat.element);
    await delivered();
    expect(observed.has(chat.element)).toBe(true);
    expect(answers.at(-1)).toBe(false);
    chat.box.left = 200;
    chat.element.setAttribute("style", "left: 200px; top: 100px");
    await delivered();
    expect(answers.at(-1)).toBe(true);

    // Resized away from the place: a resize notice measures again.
    chat.box.top = 600;
    chat.box.height = 100;
    for (const resized of resizers) resized();
    expect(answers.at(-1)).toBe(false);

    // Closed: no longer watched.
    chat.box.top = 0;
    chat.box.height = 800;
    chat.element.remove();
    await delivered();
    expect(observed.has(chat.element)).toBe(false);
    expect(answers.at(-1)).toBe(false);

    // Stopped: nothing is watched and nothing more is read.
    stop();
    expect(observed.size).toBe(0);
    const stopped = reads;
    document.body.appendChild(chat.element);
    browser.dispatchEvent(new browser.Event("resize"));
    await delivered();
    expect(reads).toBe(stopped);
    chat.element.remove();
    figure.element.remove();
    view.remove();
  });

  test("a card that stepped aside keeps its measured size", async () => {
    const figure = placed("button", "town-master-figure", {
      left: 260,
      top: 16,
      width: 48,
      height: 48,
    });
    document.body.appendChild(figure.element);
    const card = { current: GREETING_CARD_ESTIMATE };
    const stop = watchGreetingCover(figure.element, card, () => {});
    const open = document.createElement("div");
    open.className = "town-master-greeting";
    Object.defineProperty(open, "offsetWidth", { value: 360 });
    Object.defineProperty(open, "offsetHeight", { value: 420 });
    document.body.appendChild(open);
    await delivered();
    expect(card.current).toEqual({ width: 360, height: 420 });
    open.remove();
    await delivered();
    expect(card.current).toEqual({ width: 360, height: 420 });
    stop();
    figure.element.remove();
  });
}
