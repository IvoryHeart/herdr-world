import { expect, test } from "bun:test";

/*
 * The one connection-state notice (#1869) as a view shows it: World's
 * published "Reconnecting…" with the next try and a Reconnect button, the
 * button asking World to try now, "Can't reach" with the reason, and the
 * notice leaving by itself when World publishes the host again. Runs in its
 * own process with happy-dom, so its globals never reach other tests.
 */
if (process.env.HERDR_WORLD_HOST_NOTICE_DOM_TEST !== "1") {
  test("the host connection notice shows World's published connection state", async () => {
    const child = Bun.spawn([process.execPath, "test", import.meta.path], {
      env: { ...process.env, HERDR_WORLD_HOST_NOTICE_DOM_TEST: "1" },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    if (code !== 0) throw new Error(`${stdout}\n${stderr}`);
    expect(code).toBe(0);
  }, 20_000);
} else {
  const { Window } = await import("happy-dom");
  const browser = new Window({ url: "http://localhost/" });
  for (const [key, value] of Object.entries({
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    Element: browser.Element,
    Node: browser.Node,
    Event: browser.Event,
    MouseEvent: browser.MouseEvent,
    IS_REACT_ACT_ENVIRONMENT: true,
  }))
    Object.defineProperty(globalThis, key, { value, configurable: true });

  const React = await import("react");
  const { act } = React;
  const { createRoot } = await import("react-dom/client");
  const { spyOn } = await import("bun:test");
  const { worldRuntimeStore } = await import("./runtimeStore");
  const { HostConnectionNotice } = await import("./HostConnectionNotice");
  type Connection = import("./runtimeStore").WorldRuntimeConnection;
  type Authority = import("../../../shared/worldFacts").WorldHostAuthority;

  const listeners = new Set<() => void>();
  const real = worldRuntimeStore.get();
  const host = (state: Connection["state"], authority: Authority) =>
    ({
      connectionId: "ssh:buildbox",
      label: "buildbox",
      source: "ssh",
      isDefault: false,
      state,
      generation: 1,
      snapshotGeneration: 1,
      stale: state !== "ready",
      actionable: state === "ready",
      authority,
      snapshot: null,
    }) satisfies Connection;
  let published = { ...real, connections: [] as Connection[] };
  spyOn(worldRuntimeStore, "get").mockImplementation(() => published);
  spyOn(worldRuntimeStore, "subscribe").mockImplementation((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  });
  const publish = async (connection: Connection) => {
    published = { ...real, connections: [connection] };
    await act(async () => {
      for (const listener of listeners) listener();
    });
  };

  test("reconnecting, Reconnect, down with its reason, then connected", async () => {
    await publish(
      host("reconnecting", {
        state: "reconnecting",
        retry_at: 4_102_444_800_000,
        reason: "ssh tunnel did not create local socket(s)",
        reconnect: true,
      }),
    );
    const tried: string[] = [];
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container as unknown as Element);
    await act(async () => {
      root.render(
        React.createElement(HostConnectionNotice, {
          connectionId: "ssh:buildbox",
          reconnect: async (id) => {
            tried.push(id);
          },
        }),
      );
    });
    const notice = () => container.querySelector(".host-connection-notice");
    expect(notice()?.getAttribute("data-state")).toBe("reconnecting");
    expect(notice()?.textContent).toMatch(
      /^Reconnecting… Next try at .+\. Last error: ssh tunnel did not create local socket\(s\)\.Reconnect$/,
    );
    expect(container.textContent).not.toContain("can't be displayed");

    const button = container.querySelector("button")!;
    expect(button.getAttribute("aria-label")).toBe("Reconnect buildbox");
    await act(async () => {
      button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(tried).toEqual(["ssh:buildbox"]);

    await publish(
      host("error", {
        state: "offline-stale",
        reason: "Permission denied (publickey)",
        reconnect: true,
      }),
    );
    expect(notice()?.getAttribute("data-state")).toBe("down");
    expect(notice()?.textContent).toBe(
      "Can't reach buildbox Permission denied (publickey).Reconnect",
    );

    // World publishes the host again: the notice leaves by itself.
    await publish(host("ready", { state: "ready", actions: {} }));
    expect(notice()).toBeNull();
    await act(async () => root.unmount());
  });

  test("a browser cut off from World offers no Reconnect", async () => {
    await publish(host("reconnecting", { state: "reconnecting" }));
    const container = document.createElement("div");
    const root = createRoot(container as unknown as Element);
    await act(async () => {
      root.render(
        React.createElement(HostConnectionNotice, {
          connectionId: "ssh:buildbox",
          compact: true,
        }),
      );
    });
    expect(container.querySelector("button")).toBeNull();
    expect(container.textContent).toBe("Reconnecting…");
    expect(
      container.querySelector(".host-connection-notice")?.getAttribute("title"),
    ).toBe("Trying now.");
    await act(async () => root.unmount());
  });
}
