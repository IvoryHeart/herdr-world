import { expect, test } from "bun:test";

/*
 * Carrying a plate in the World view (owner try 5, item 8): Town's drop
 * rules aim it and Town's commands run its drop; an agent's plate onto
 * the bin, rested there till it arms, goes in the bin.
 */
if (process.env.ISLES_CARRY_DOM !== "1") {
  test("carrying a plate in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, ISLES_CARRY_DOM: "1" },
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
  const { mock } = await import("bun:test");
  const binned: string[] = [];
  mock.module("../bin/putInBin", () => ({
    putInBin: async (leaf: { id: string }) => void binned.push(leaf.id),
    binnableAgent: () => true,
  }));
  const { act, createElement, useState } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { injectClock } = await import("../../clock");
  const { useLayer } = await import("../../layerStack");
  const { useIslesCarry } = await import("./useIslesCarry");
  const { townLookFor } = await import("../spatial/look");
  const { moveModel } = await import("../spatial/move/moveModel.fixture");
  const look = townLookFor("claude");
  type Ports = Parameters<typeof useIslesCarry>[1];
  type Hit = ReturnType<Ports["hitAt"]>;
  type Command = Parameters<Ports["drop"]>[0];

  // The fake clock: timers run when the test says.
  const timers = new Map<number, () => void>();
  let nextTimer = 1;
  injectClock({
    setTimeout: (callback: () => void) => {
      timers.set(nextTimer, callback);
      return nextTimer++;
    },
    clearTimeout: (id?: number) => void timers.delete(id ?? 0),
  });
  const runTimers = () =>
    act(async () => {
      const due = [...timers.values()];
      timers.clear();
      for (const callback of due) callback();
    });

  // Town's drag test's office: host a's rooms r1 (d1, d2) and r2 (d3),
  // host b's r3 (d4); agent ag sits at d1.
  const desk = (key: string, hostKey: string, roomKey: string) => [
    key,
    {
      key,
      hostKey,
      roomKey,
      displayLabel: key,
      canOpenInSpaces: true,
      stale: false,
      tabRef: { connectionId: hostKey },
      paneDevices: [],
    },
  ];
  const room = (key: string, hostKey: string, desks: string[]) => [
    key,
    {
      key,
      hostKey,
      displayLabel: key.toUpperCase(),
      desks: desks.map((deskKey) => ({ key: deskKey })),
      omittedDeskCount: 0,
      canOpenInSpaces: true,
      stale: false,
      workspaceRef: { connectionId: hostKey },
    },
  ];
  let model = {
    rooms: new Map([
      room("r1", "a", ["d1", "d2"]),
      room("r2", "a", ["d3"]),
      room("r3", "b", ["d4"]),
    ] as never),
    desks: new Map([
      desk("d1", "a", "r1"),
      desk("d2", "a", "r1"),
      desk("d3", "a", "r2"),
      desk("d4", "b", "r3"),
    ] as never),
    agents: new Map([
      [
        "ag",
        {
          key: "ag",
          hostKey: "a",
          roomKey: "r1",
          displayLabel: "claude",
          canOpenInSpaces: true,
          stale: false,
        },
      ],
    ] as never),
    agentSeats: new Map([["ag", { deskKey: "d1", seat: 0 }]]),
    deskPins: new Set<string>(),
  } as unknown as ReturnType<Ports["model"]>;

  // The plates: what each carries, and what the pointer is over where.
  const sources: Record<string, ReturnType<Ports["pick"]>> = {
    "agent:ag": {
      drag: {
        kind: "agent",
        key: "ag",
        hostKey: "a",
        from: "d1",
        label: "Move claude",
      },
      leaf: { id: "node-ag", label: "claude" } as never,
      look,
    },
    "desk:d1": {
      drag: {
        kind: "desk",
        key: "d1",
        hostKey: "a",
        from: "r1",
        label: "Move d1",
      },
      leaf: null,
    },
  };
  let over: Hit = null;
  const dropped: Command[] = [];
  const carried: (string | null)[] = [];
  const groups: { keys: readonly string[]; roomKey: string }[] = [];
  const answers: (ReadonlyMap<string, string | null> | null)[] = [];
  const opened: string[] = [];
  let closed = false;
  let selection: string[] = [];
  const ports: Ports = {
    pick: (label) => {
      const source = sources[label];
      return source
        ? { ...source, ...(selection.length ? { group: selection } : {}) }
        : null;
    },
    dropGroup: (keys, roomKey) => void groups.push({ keys, roomKey }),
    onRooms: (rooms) => void answers.push(rooms),
    closed: () => closed,
    open: (key) => {
      closed = false;
      opened.push(key);
      openBuilding(true);
    },
    hitAt: () => over,
    model: () => model,
    teams: () => ({ deskTeams: new Map(), groupedDesks: new Set() }),
    drop: (command) => void dropped.push(command),
    onCarry: (carrying) => void carried.push(carrying),
  };

  const host = document.createElement("div");
  for (const label of ["agent:ag", "desk:d1"]) {
    const plate = document.createElement("button");
    plate.setAttribute("data-label", label);
    host.append(plate);
  }
  document.body.append(host);
  let hands!: ReturnType<typeof useIslesCarry>;
  /** The building a rest opened, on the layer stack as a real one is. */
  let openBuilding!: (open: boolean) => void;
  let left = 0;
  function Probe() {
    const [open, setOpen] = useState(false);
    openBuilding = setOpen;
    useLayer(open, () => (left++, setOpen(false)), {
      element: () => null,
      stays: true,
    });
    hands = useIslesCarry(host, ports);
    return null;
  }
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(createElement(Probe)));

  const pointer = (type: string, x: number, y: number, target?: Element) =>
    act(async () => {
      const event = new window.PointerEvent(type, {
        bubbles: true,
        clientX: x,
        clientY: y,
        button: 0,
      });
      (target ?? window).dispatchEvent(event);
    });
  const plate = (label: string) =>
    host.querySelector(`[data-label="${label}"]`)!;
  const ghost = () =>
    document.querySelector(".isles-bin-carry") as HTMLElement | null;
  const carry = async (label: string, aim: Hit) => {
    await pointer("pointerdown", 10, 10, plate(label));
    over = aim;
    await pointer("pointermove", 40, 40);
  };

  test("an agent's plate onto another desk of its host moves it there, as Town's drop does; onto another host's, nothing", async () => {
    await carry("agent:ag", { kind: "desk", key: "d2" });
    expect(ghost()?.textContent).toBe("Move claude to d2");
    expect(ghost()?.hasAttribute("data-valid")).toBe(true);
    // Carried, the agent is its bean beside the label (owner try 6, item 12),
    // in its look: its head its skin, its shirt its shirt.
    const bean = ghost()?.querySelector("svg.isles-carry-bean");
    expect(bean?.querySelector("circle")?.getAttribute("fill")).toBe(look.skin);
    expect(bean?.querySelector("rect")?.getAttribute("fill")).toBe(look.shirt);
    // Held at the press, carried once it moves (owner try 6, item 4).
    expect(carried).toEqual(["held", "carried"]);
    await pointer("pointerup", 40, 40);
    expect(dropped).toEqual([{ kind: "agent", agentKey: "ag", deskKey: "d2" }]);
    expect(ghost()).toBeNull();
    expect(carried).toEqual(["held", "carried", null]);
    dropped.length = 0;
    await carry("agent:ag", { kind: "desk", key: "d4" });
    expect(ghost()?.textContent).toBe("Agents move only within one host");
    expect(ghost()?.hasAttribute("data-valid")).toBe(false);
    await pointer("pointerup", 40, 40);
    expect(dropped).toEqual([]);
  });

  test("a desk's plate onto another room moves it; onto a desk of its room reorders it; rested there, it groups with it", async () => {
    await carry("desk:d1", { kind: "room", key: "r2" });
    expect(ghost()?.textContent).toBe("Move d1 to R2");
    // A desk carries no one: no bean.
    expect(ghost()?.querySelector("svg")).toBeNull();
    await pointer("pointerup", 40, 40);
    await carry("desk:d1", { kind: "desk", key: "d2" });
    expect(ghost()?.textContent).toBe("Put d1 in d2’s place");
    await pointer("pointerup", 40, 40);
    // Rested on d2 for Town's magnet time, it snaps to it and groups.
    await carry("desk:d1", { kind: "desk", key: "d2" });
    expect(timers.size).toBe(1);
    await runTimers();
    expect(ghost()?.textContent).toBe("Group with d2");
    await pointer("pointerup", 40, 40);
    expect(dropped).toEqual([
      { kind: "desk", deskKey: "d1", roomKey: "r2" },
      { kind: "reorder", deskKey: "d1", ontoDeskKey: "d2" },
      { kind: "group", deskKey: "d1", targetDeskKey: "d2" },
    ]);
    dropped.length = 0;
  });

  test("a press that does not move is no carry, and the click is the plate's", async () => {
    let clicked = 0;
    plate("desk:d1").addEventListener("click", () => clicked++);
    await pointer("pointerdown", 10, 10, plate("desk:d1"));
    await pointer("pointermove", 13, 12);
    await pointer("pointerup", 13, 12);
    plate("desk:d1").dispatchEvent(
      new window.MouseEvent("click", { bubbles: true }),
    );
    expect(ghost()).toBeNull();
    expect(dropped).toEqual([]);
    expect(clicked).toBe(1);
    // Held while pressed, then let go: never carried.
    expect(carried.slice(-2)).toEqual(["held", null]);
  });

  test("an agent's plate rested on the bin goes in the bin, not to a desk; let go sooner, nowhere", async () => {
    const bin = document.createElement("div");
    bin.setAttribute("data-bin-drop", "");
    document.body.append(bin);
    document.elementsFromPoint = ((x: number) =>
      x >= 100 ? [bin] : []) as never;
    // Let go before the hold (owner try 6, item 15): nothing happens.
    await carry("agent:ag", { kind: "desk", key: "d2" });
    await pointer("pointermove", 120, 40);
    expect(ghost()?.hasAttribute("data-over")).toBe(false);
    expect(ghost()?.textContent).toBe("Hold to put in the bin");
    await pointer("pointerup", 120, 40);
    await act(async () => {});
    expect(binned).toEqual([]);
    expect(dropped).toEqual([]);
    timers.clear();
    // Rested there till it arms, the drop puts it in.
    await carry("agent:ag", { kind: "desk", key: "d2" });
    await pointer("pointermove", 120, 40);
    await runTimers();
    expect(ghost()?.hasAttribute("data-over")).toBe(true);
    expect(ghost()?.textContent).toBe("Put in the bin");
    await pointer("pointerup", 120, 40);
    await act(async () => {});
    expect(binned).toEqual(["node-ag"]);
    expect(dropped).toEqual([]);
  });

  const at = (x: number, y = 40) => ({ x, y });
  const lift = async (aim: Hit) => {
    over = aim;
    await act(async () => void hands.lift("agent:ag", at(20)));
  };
  const escape = () =>
    act(async () => {
      window.dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });

  test("a desk with nobody at it is carried by the desk itself", async () => {
    dropped.length = 0;
    over = { kind: "room", key: "r2" };
    await act(async () => void hands.lift("desk:d1", at(20)));
    await act(async () => hands.move(at(50)));
    expect(ghost()?.textContent).toContain("d1");
    await act(async () => hands.drop(at(50)));
    expect(dropped).toMatchObject([{ kind: "desk", deskKey: "d1" }]);
  });

  test("an agent's figure is carried by its body, and each room says at once whether it takes it", async () => {
    document.elementsFromPoint = (() => []) as never;
    dropped.length = answers.length = 0;
    await lift(null);
    expect(ghost()?.textContent).toContain("drop on a desk or a room");
    const rooms = answers.at(-1)!;
    expect(rooms.get("r1")).toContain("already");
    expect(rooms.get("r3")).toBeString();
    over = { kind: "desk", key: "d2" };
    await act(async () => hands.move(at(50)));
    expect(ghost()?.textContent).toBe("Move claude to d2");
    await act(async () => hands.drop(at(50)));
    expect(dropped).toEqual([{ kind: "agent", agentKey: "ag", deskKey: "d2" }]);
    // Down again: the rooms go back as they were.
    expect(answers.at(-1)).toBeNull();
    expect(ghost()).toBeNull();
    await act(
      async () => void expect(hands.lift("agent:nobody", at(20))).toBe(false),
    );
  });

  test("Escape ends the drag and nothing under it, and the release then does nothing", async () => {
    let beneath = 0;
    const under = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) beneath++;
    };
    document.body.addEventListener("keydown", under);
    dropped.length = 0;
    await lift({ kind: "desk", key: "d2" });
    await escape();
    expect(ghost()).toBeNull();
    expect(answers.at(-1)).toBeNull();
    await act(async () => hands.drop(at(50)));
    expect(dropped).toEqual([]);
    expect(beneath).toBe(0);
    // A plate's too: its release is not a press on it.
    let clicked = 0;
    plate("agent:ag").addEventListener("click", () => clicked++);
    await carry("agent:ag", { kind: "desk", key: "d2" });
    await escape();
    await pointer("pointerup", 40, 40);
    plate("agent:ag").dispatchEvent(
      new window.MouseEvent("click", { bubbles: true }),
    );
    expect(dropped).toEqual([]);
    expect(clicked).toBe(0);
    document.body.removeEventListener("keydown", under);
  });

  test("resting over a closed building opens it once, and passing over does not", async () => {
    timers.clear();
    opened.length = 0;
    closed = true;
    await lift({ kind: "room", key: "r2" });
    over = null;
    await act(async () => hands.move(at(60)));
    await runTimers();
    expect(opened).toEqual([]);
    over = { kind: "room", key: "r2" };
    await act(async () => hands.move(at(70)));
    await runTimers();
    expect(opened).toEqual(["r2"]);
    // Open now, a desk inside takes the drop.
    over = { kind: "desk", key: "d2" };
    await act(async () => hands.refresh());
    expect(ghost()?.textContent).toBe("Move claude to d2");
    // Escape lets go of the drag first; the building it opened stays open.
    await escape();
    expect(ghost()).toBeNull();
    expect(left).toBe(0);
    await escape();
    expect(left).toBe(1);
  });

  test("the selection comes along and lands in the room, never in the bin", async () => {
    const bin = document.createElement("div");
    bin.setAttribute("data-bin-drop", "");
    document.body.append(bin);
    dropped.length = groups.length = binned.length = 0;
    model = moveModel({
      r1: {
        desks: [
          { key: "d1", agents: ["ag"] },
          { key: "d2", agents: ["mate"] },
          { key: "d4", shells: 1 },
        ],
      },
      r2: { desks: [{ key: "d3", shells: 1 }] },
    });
    selection = ["ag", "mate"];
    await lift({ kind: "desk", key: "d3" });
    expect(ghost()?.textContent).toBe("Move 2 agents to r2");
    await act(async () => hands.drop(at(50)));
    expect(groups).toEqual([{ keys: ["ag", "mate"], roomKey: "r2" }]);
    // Back on their own room: said before the drop, and nothing moves.
    await lift({ kind: "room", key: "r1" });
    expect(ghost()?.textContent).toBe("They are already in r1");
    await act(async () => hands.drop(at(50)));
    // Rested on the bin, several are never put in it.
    document.elementsFromPoint = (() => [bin]) as never;
    await lift(null);
    await runTimers();
    await act(async () => hands.drop(at(50)));
    expect(groups).toHaveLength(1);
    expect(dropped).toEqual([]);
    expect(binned).toEqual([]);
    selection = [];
    bin.remove();
  });
}
