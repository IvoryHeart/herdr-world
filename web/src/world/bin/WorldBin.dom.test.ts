import { expect, test } from "bun:test";

/*
 * The bin's tray and a stopped bus (owner try 5): a stop lasts while a tray
 * is open, so a page that loads with the bus stopped, its tray shut, lets it
 * go on; a stop that comes while the page is open stays.
 */
if (process.env.WORLD_BIN_DOM !== "1") {
  test("a stopped bus and the bin's tray in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, WORLD_BIN_DOM: "1" },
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
  const { bridge } = await import("../../api");
  const { WorldBin } = await import("./WorldBin");
  type BinState = import("../../../../shared/bin").BinState;

  // The service's bin, as World's bridge serves it: one rider on a trip.
  let revision = 0;
  let stopped = false;
  const calls: string[] = [];
  const state = (): BinState => ({
    epoch: "run",
    revision,
    entries: [
      {
        id: "bin-a",
        connection_id: "host",
        connection_generation: 1,
        workspace_id: "w",
        tab_id: "t",
        pane_id: "pane-a",
        terminal_id: "term-a",
        label: "Agent a",
        view: "town",
        riding: true,
        preserve_tab: false,
      },
    ],
    closing: [],
    outcomes: [],
    bus: {
      speed_kmh: 36,
      route_m: 300,
      trip_ms: 45_000,
      elapsed_ms: 12_000,
      stopped,
      trip: 1,
      next_ms: null,
      next_route_m: 0,
      next_trip_ms: 0,
      next_measured: false,
    },
  });
  let notify: ((control: { type: string }) => void) | null = null;
  bridge.call = (async (method: string) => {
    calls.push(method);
    if (method === "world.bin.resume") {
      stopped = false;
      revision += 1;
    }
    return state();
  }) as typeof bridge.call;
  bridge.onControl = ((callback: (control: { type: string }) => void) => {
    notify = callback;
    return () => (notify = null);
  }) as unknown as typeof bridge.onControl;
  bridge.onStatus = (() => () => {}) as typeof bridge.onStatus;

  const settle = async () => {
    for (let turn = 0; turn < 10; turn += 1)
      await act(async () => {
        await Promise.resolve();
      });
  };
  const mount = async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(createElement(WorldBin, { always: true, bus: true })),
    );
    await settle();
    return async () => {
      await act(async () => root.unmount());
      host.remove();
    };
  };
  const resumes = () =>
    calls.filter((method) => method === "world.bin.resume").length;

  test("a page that loads with the bus stopped and its tray shut lets it go on, once", async () => {
    // Stopped from a tray, then the page reloaded: no tray is open now.
    stopped = true;
    revision = 1;
    const unmount = await mount();
    expect(calls).toContain("world.bin.list");
    expect(resumes()).toBe(1);
    expect(stopped).toBe(false);
    await unmount();
  });

  test("a stop that comes while the page is open stays until its tray closes", async () => {
    calls.length = 0;
    const unmount = await mount();
    expect(resumes()).toBe(0);
    // Pressed on the map (in this page or another): stopped, tray or not.
    stopped = true;
    revision += 1;
    await act(async () => notify?.({ type: "world_bin_changed" }));
    await settle();
    expect(calls).toContain("world.bin.list");
    expect(resumes()).toBe(0);
    expect(stopped).toBe(true);
    await unmount();
  });
}
