import { expect, test } from "bun:test";
import type { Order } from "../spatial/move/orders";
import type { IslesHandMove } from "./islesGesture";
import type { IslesTarget } from "./islesTargets";

/* The hands on the World view: selecting, the order's words, and its press. */
if (process.env.ISLES_ORDERS_DOM !== "1") {
  test("orders and selecting in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, ISLES_ORDERS_DOM: "1" },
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
  const { act, createElement, Fragment, useState } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { useIslesOrders } = await import("./useIslesOrders");
  type Point = { x: number; y: number };

  /** Agents at x 10 and 20, a room at 50 that takes them, one at 60 that doesn't. */
  const at = (point: Point): IslesTarget | null => {
    const found = {
      10: { kind: "agent", agent: "writer" },
      20: { kind: "agent", agent: "tester" },
      50: { kind: "house", plot: "cove" },
      60: { kind: "house", plot: "full" },
    }[point.x];
    return (found as IslesTarget | undefined) ?? null;
  };
  const order = (target: IslesTarget | null): Order =>
    target?.plot === "cove"
      ? { kind: "group", keys: [], roomKey: "cove", label: "Move to cove" }
      : { kind: "none", reason: target?.plot ? "No free desk" : null };

  const mount = async () => {
    let hands!: (move: IslesHandMove) => void;
    let hover!: (at: Point | null) => void;
    const stage = {
      cancel: () => hands({ type: "boxCancel" }),
      onHands: (listener: typeof hands) => {
        hands = listener;
        return () => undefined;
      },
      onHover: (listener: typeof hover) => {
        hover = listener;
        return () => undefined;
      },
    };
    const ran: Order[] = [];
    const carried: string[] = [];
    let selection: readonly string[] = [];
    let orders!: ReturnType<typeof useIslesOrders>;
    function Probe() {
      const [selected, select] = useState<readonly string[]>([]);
      selection = selected;
      orders = useIslesOrders(stage, {
        selected,
        select,
        targetAt: at,
        agentAt: (point) => at(point)?.agent ?? null,
        boxed: () => ["tester", "critic"],
        alike: (key) => [key, "pilot"],
        carry: {
          lift: (key) => carried.push(`lift ${key}`) > 0,
          move: () => void carried.push("move"),
          drop: () => void carried.push("drop"),
          cancel: () => void carried.push("cancel"),
          refresh: () => undefined,
        },
        order,
        run: (one) => void ran.push(one),
      });
      return createElement(Fragment, null, orders.marks);
    }
    const host = document.createElement("div");
    const root = createRoot(host);
    await act(async () => root.render(createElement(Probe)));
    return {
      ran,
      carried,
      selection: () => selection,
      placing: () => orders.placing,
      text: () => host.textContent,
      boxes: () => host.querySelectorAll(".isles-select-box").length,
      hand: (move: IslesHandMove) => act(async () => hands(move)),
      hover: (x: number) => act(async () => hover({ x, y: 0 })),
      place: () => act(async () => orders.place()),
      press: async (x: number) => {
        let took = false;
        await act(async () => {
          took = orders.press(at({ x, y: 0 }));
        });
        return took;
      },
      close: () => act(async () => root.unmount()),
    };
  };
  const p = (x: number) => ({ x, y: 0 });

  test("Shift adds and removes, Cmd takes every one alike, a box adds those in it", async () => {
    const view = await mount();
    await view.hand({ type: "tap", at: p(10), add: true });
    await view.hand({ type: "tap", at: p(20), add: true });
    expect(view.selection()).toEqual(["writer", "tester"]);
    await view.hand({ type: "tap", at: p(20), add: true });
    expect(view.selection()).toEqual(["writer"]);
    await view.hand({ type: "box", from: p(0), to: p(30) });
    expect(view.boxes()).toBe(1);
    await view.hand({ type: "boxDrop", from: p(0), to: p(30) });
    expect(view.boxes()).toBe(0);
    expect(view.selection()).toEqual(["writer", "tester", "critic"]);
    await view.hand({ type: "box", from: p(0), to: p(30) });
    await view.hand({ type: "boxCancel" });
    expect(view.boxes()).toBe(0);
    await view.hand({ type: "tap", at: p(10), same: true });
    expect(view.selection()).toEqual(["writer", "pilot"]);
    // A plain press is the view's own.
    await view.hand({ type: "tap", at: p(20) });
    expect(view.selection()).toEqual(["writer", "pilot"]);
    await view.close();
  });

  test("the order is named before the press; with none selected nothing is", async () => {
    const view = await mount();
    await view.hover(50);
    expect(view.text()).toBe("");
    await view.hand({ type: "tap", at: p(10), add: true });
    expect(view.text()).toBe("Move to cove");
    await view.hover(60);
    expect(view.text()).toBe("No free desk");
    await view.hover(0);
    expect(view.text()).toBe("");
    expect(view.ran).toEqual([]);
    await view.hover(50);
    expect(view.text()).toBe("Move to cove");
    await view.hand({ type: "order", at: p(50) });
    expect(view.ran.map(({ kind }) => kind)).toEqual(["group"]);
    // Its words go with the press, not over what it opens.
    expect(view.text()).toBe("");
    await view.close();
  });

  test("a figure's drag drives the carry", async () => {
    const view = await mount();
    await view.hand({ type: "lift", key: "writer", at: p(10), held: false });
    await view.hand({ type: "carry", at: p(30) });
    await view.hand({ type: "drop", at: p(50) });
    await view.hand({ type: "settle" });
    expect(view.carried).toEqual(["lift writer", "move", "drop", "cancel"]);
    await view.close();
  });

  test("on a phone, Move and then a room is two taps; a room that can't take it keeps waiting", async () => {
    const view = await mount();
    expect(await view.press(50)).toBe(false);
    await view.place();
    expect(view.placing()).toBe(false);
    await view.hand({ type: "tap", at: p(10), add: true });
    await view.place();
    expect(view.placing()).toBe(true);
    expect(await view.press(0)).toBe(true);
    expect(view.ran).toEqual([]);
    await view.press(60);
    expect(view.placing()).toBe(true);
    await view.press(50);
    expect(view.placing()).toBe(false);
    expect(view.ran.map(({ kind }) => kind)).toEqual(["none", "group"]);
    expect(await view.press(50)).toBe(false);
    await view.close();
  });
}
