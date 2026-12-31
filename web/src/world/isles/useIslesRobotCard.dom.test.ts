import { expect, test } from "bun:test";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import type { IslesTarget } from "./islesTargets";
import type { IslesTick } from "./useIslesRobots";
import type { useIslesDelivery } from "./useIslesDelivery";

/*
 * The card a pressed robot opens: a checker's pull request as its truck's
 * card shows it, a tick's state, last run and handler, and nothing once the
 * robot is gone.
 */

if (process.env.ISLES_ROBOT_CARD_DOM !== "1") {
  test("a robot's card in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, ISLES_ROBOT_CARD_DOM: "1" },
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
  }, 30_000);
} else {
  const browser = globalThis.window as unknown as typeof globalThis;
  for (const [key, value] of Object.entries({
    matchMedia: browser.matchMedia.bind(browser),
    HTMLButtonElement: browser.HTMLButtonElement,
    KeyboardEvent: browser.KeyboardEvent,
    CustomEvent: browser.CustomEvent,
    MouseEvent: browser.MouseEvent,
    PointerEvent: browser.PointerEvent ?? browser.MouseEvent,
    FocusEvent: browser.FocusEvent,
    ResizeObserver: browser.ResizeObserver,
    localStorage: browser.localStorage,
    sessionStorage: browser.sessionStorage,
    getComputedStyle: browser.getComputedStyle.bind(browser),
  }))
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true,
    });
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { useIslesRobotCard } = await import("./useIslesRobotCard");
  const { fixturePullRequest } = await import("../testing/pullRequestFixture");

  const tick = {
    key: "tick:t1",
    machine: {
      id: "t1",
      name: "atlas tick",
      room: "shop",
      handler: "agent-1",
      lastRun: { at: 0, outcome: "found", text: "#44 is ready to merge" },
    },
    island: "home",
    at: { x: 0, y: 0, z: 0 },
    out: false,
    words: "Late 4 min",
    alert: "Late 4 min",
  } as IslesTick;
  const office = {
    roster: [{ agent: { key: "agent-1", displayLabel: "auth" } }],
  } as unknown as HerdrOfficeProjection;
  const target = (item: string, name: string) =>
    ({
      key: `robot:${item}`,
      kind: "robot",
      name,
      text: "Checks failed",
      detail: "#9 Fix the cart",
      item,
    }) as IslesTarget;

  async function mounted() {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    let cards!: ReturnType<typeof useIslesRobotCard>;
    const Probe = ({
      items,
      ticks,
    }: {
      items: unknown[];
      ticks: unknown[];
    }) => {
      cards = useIslesRobotCard(
        { sources: { items }, ticks } as unknown as ReturnType<
          typeof useIslesDelivery
        >,
        office,
      );
      return cards.panel;
    };
    const draw = (items: unknown[], ticks: unknown[]) =>
      act(async () => root.render(createElement(Probe, { items, ticks })));
    const press = (pressed: IslesTarget) =>
      act(async () =>
        cards.setCard({ target: pressed, anchor: { x: 9, y: 9 } }),
      );
    const text = () => document.body.textContent ?? "";
    const close = () =>
      act(async () => root.unmount()).then(() => host.remove());
    return { draw, press, text, close, card: () => cards.card };
  }

  test("a tick's card says its state, its last run and who it reports to", async () => {
    const view = await mounted();
    await view.draw([], [tick]);
    expect(view.text()).toBe("");
    await view.press(target("t1", "atlas tick, robot: Late 4 min"));
    expect(view.text()).toContain("atlas tick");
    expect(view.text()).toContain("Late 4 min");
    expect(view.text()).toContain("Found something: #44 is ready to merge");
    expect(view.text()).toContain("auth");
    // Its loop is gone: so is its card.
    await view.draw([], []);
    expect(view.card()).toBeNull();
    expect(view.text()).toBe("");
    await view.close();
  });

  test("a checker's card is its pull request's", async () => {
    const view = await mounted();
    const item = fixturePullRequest(9, { checks: "fail" });
    await view.draw([item], []);
    await view.press(
      target(item.key, "#9 Fix the cart checker: Checks failed"),
    );
    expect(view.text()).toContain("Checks failed");
    expect(view.text()).toContain(item.title);
    await view.close();
  });
}
