import { expect, test } from "bun:test";

/*
 * A new agent's arrival in the World view (owner try 5, item 7): a start
 * this page asked for, once World confirms it, walks its agent from the
 * University's door to its office's, once, by Town's own arrivals; with
 * calm on there is no walk.
 */
if (process.env.ISLES_ARRIVALS_DOM !== "1") {
  test("a new agent's walk from the University in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, ISLES_ARRIVALS_DOM: "1" },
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
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { injectClock } = await import("../../clock");
  const { noteAgentStarted } = await import("../agentStarts");
  const { islandBridges, layoutIslands } = await import("../spatial/islands");
  const { islesArrivalDoors } = await import("./islesWalk");
  const { useIslesArrivals } = await import("./useIslesArrivals");
  type Walks = ReturnType<typeof useIslesArrivals>;
  type Office = Parameters<typeof useIslesArrivals>[0];

  let now = 50_000;
  injectClock({
    monotonic: () => now,
    setTimeout: () => 0,
    clearTimeout: () => {},
  });
  const layout = layoutIslands([
    {
      key: "home",
      label: "home",
      local: true,
      rooms: [{ key: "room-a", desks: 2 }],
    },
    {
      key: "far",
      label: "far",
      local: false,
      rooms: [{ key: "room-b", desks: 1 }],
    },
  ]);
  const bridges = islandBridges(layout);
  // The agent World shows for the new terminal, in the far island's room.
  const office = {
    roster: [
      {
        agent: {
          key: "agent-b",
          roomKey: "room-b",
          currentTerminalRef: {
            connectionId: "far",
            generation: 1,
            nativeId: "term-b",
          },
        },
      },
    ],
  } as unknown as Office;

  const mount = async () => {
    let seen: Walks = [];
    function Probe() {
      seen = useIslesArrivals(office, layout, bridges);
      return null;
    }
    const host = document.createElement("div");
    const root = createRoot(host);
    await act(async () => root.render(createElement(Probe)));
    return {
      walks: () => seen,
      unmount: () => act(async () => root.unmount()),
    };
  };

  test("a confirmed start walks its agent from the University's door to its office's, once; with calm on, none", async () => {
    globalThis.matchMedia = (() => ({ matches: false })) as never;
    noteAgentStarted(
      {
        connectionId: "far",
        generation: 1,
        terminalId: "term-b",
        from: "elsewhere",
      },
      now,
    );
    const one = await mount();
    const [walk] = one.walks();
    expect(one.walks()).toHaveLength(1);
    expect(walk!.key).toBe("agent-b");
    const doors = islesArrivalDoors(layout, "room-b")!;
    expect(walk!.path[0]).toMatchObject(doors.from);
    expect(walk!.path.at(-1)).toMatchObject(doors.to);
    expect(walk!.begin).toBe(now);
    expect(walk!.end).toBeGreaterThan(walk!.begin);
    await one.unmount();
    // Played once: another mount (or Town) does not play it again.
    const again = await mount();
    expect(again.walks()).toEqual([]);
    await again.unmount();
    // A start with calm on (reduced motion): the agent is at its desk.
    globalThis.matchMedia = (() => ({ matches: true })) as never;
    now += 1000;
    noteAgentStarted(
      {
        connectionId: "far",
        generation: 1,
        terminalId: "term-b",
        from: "elsewhere",
      },
      now,
    );
    const calm = await mount();
    expect(calm.walks()).toEqual([]);
    await calm.unmount();
  });
}
