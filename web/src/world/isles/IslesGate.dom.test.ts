import { expect, test } from "bun:test";

/*
 * The World view's gate (world-view design D13, D15) in an isolated React
 * DOM: a scene chunk that fails after World was updated asks for a reload;
 * one that fails otherwise offers Retry, which can succeed; and a WebGL
 * context that cannot be made after the probe passed shows the gate's
 * fallback with Town and Retry, not the view's error. happy-dom has no
 * WebGL, so the real stage fails to make its context as a crashed GPU does.
 */
if (process.env.ISLES_GATE_DOM !== "1") {
  test("the World view's gate handles an update, a failed load and a failed context", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, ISLES_GATE_DOM: "1" },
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
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { injectClock } = await import("../../clock");
  const { readWorldObject } = await import("../worldObject");
  const { islesScaleConnections } = await import(
    "../testing/isles-scale/islesScaleFixture"
  );
  const { IslesGate, setIslesGateSeams } = await import("./IslesGate");
  const { setIslesProbe } = await import("./probe");

  // Frames never run: nothing here draws.
  injectClock({
    monotonic: () => 0,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
  });
  setIslesProbe(() => true);
  const connections = islesScaleConnections("town");
  const world = readWorldObject(connections, connections[0]!.connectionId);

  async function mount() {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    let townOpened = 0;
    await act(async () => {
      root.render(
        createElement(IslesGate, {
          world,
          onGoToTown: () => {
            townOpened++;
          },
        }),
      );
    });
    // The chunk's promise and the build check settle.
    for (let n = 0; n < 5; n++) await act(async () => {});
    const gate = () => host.querySelector(".isles-gate");
    const buttons = () =>
      [...host.querySelectorAll<HTMLButtonElement>(".isles-gate button")].map(
        (button) => button.textContent,
      );
    const press = async (label: string) => {
      const button = [
        ...host.querySelectorAll<HTMLButtonElement>(".isles-gate button"),
      ].find((candidate) => candidate.textContent === label)!;
      await act(async () => button.click());
      for (let n = 0; n < 5; n++) await act(async () => {});
    };
    return {
      host,
      gate,
      buttons,
      press,
      townOpened: () => townOpened,
      unmount: () => act(async () => root.unmount()),
    };
  }

  test("a scene chunk gone after a World update says so and reloads", async () => {
    let reloads = 0;
    setIslesGateSeams({
      load: () => Promise.reject(new TypeError("Failed to fetch")),
      updated: async () => true,
      reload: () => {
        reloads++;
      },
    });
    const view = await mount();
    expect(view.gate()?.querySelector("h2")?.textContent).toBe(
      "World was updated",
    );
    expect(view.gate()?.textContent).not.toContain("connection");
    expect(view.buttons()).toEqual(["Open Town", "Reload"]);
    await view.press("Reload");
    expect(reloads).toBe(1);
    await view.press("Open Town");
    expect(view.townOpened()).toBe(1);
    await view.unmount();
  });

  test("a chunk that failed for another reason offers Retry, which can succeed", async () => {
    let attempts = 0;
    function Scene() {
      return createElement("div", { className: "scene-stub" }, "scene");
    }
    setIslesGateSeams({
      load: () =>
        ++attempts === 1
          ? Promise.reject(new TypeError("Failed to fetch"))
          : Promise.resolve(Scene),
      updated: async () => false,
    });
    const view = await mount();
    expect(view.gate()?.querySelector("h2")?.textContent).toBe(
      "The World view could not load",
    );
    expect(view.buttons()).toEqual(["Open Town", "Retry"]);
    await view.press("Retry");
    expect(attempts).toBe(2);
    expect(view.gate()).toBeNull();
    expect(view.host.querySelector(".scene-stub")).not.toBeNull();
    await view.unmount();
  });

  test("a WebGL context that cannot be made after the probe passed shows Town and Retry", async () => {
    // The real scene chunk; its stage fails to make a context.
    setIslesGateSeams(null);
    const view = await mount();
    expect(view.gate()?.querySelector("h2")?.textContent).toBe(
      "The World view stopped drawing",
    );
    expect(view.buttons()).toEqual(["Open Town", "Retry"]);
    expect(view.host.querySelector(".isles-stage canvas")).toBeNull();
    // Retry probes again and tries once more; still no context here.
    await view.press("Retry");
    expect(view.gate()?.querySelector("h2")?.textContent).toBe(
      "The World view stopped drawing",
    );
    await view.unmount();
  });
}
