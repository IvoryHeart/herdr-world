import { expect, test } from "bun:test";

if (process.env.HERDR_SHARING_DOM !== "1") {
  test("Integrations sharing switch in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, HERDR_SHARING_DOM: "1" },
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
  const { bridge } = await import("../api");
  const { provideSharingControl } = await import("../world/sharingSetting");
  const { publishedInventory, running, wireListing } = await import(
    "../world/sharing/sharing.fixture"
  );
  const { worldRuntimeStore } = await import("../world/runtimeStore");
  // The inventory as World publishes it; the panel shows only that.
  {
    const state = {
      ...worldRuntimeStore.get(),
      shareContainers: publishedInventory([running]),
    };
    Object.assign(worldRuntimeStore, {
      get: () => state,
      subscribe: () => () => {},
    });
  }
  const { IntegrationsSettings } = await import("./IntegrationsSettings");

  // World's published switch, as the World app provides it; a set is the
  // command, recorded here, and the published value changes only when the
  // test publishes it.
  let published: "off" | "on" = "off";
  const listeners = new Set<() => void>();
  const commands: string[] = [];
  provideSharingControl({
    get: () => published,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    set: (value) => void commands.push(value),
  });
  const publish = (value: "off" | "on") => {
    published = value;
    for (const listener of listeners) listener();
  };

  const calls: string[] = [];
  Object.assign(bridge, {
    call: async (method: string) => {
      calls.push(method);
      if (method === "world.containers.list") return wireListing();
      return {};
    },
  });
  globalThis.fetch = Object.assign(
    async () =>
      Response.json({
        observedAt: 1,
        integrations: [
          {
            id: "container:docker",
            kind: "container",
            type: "docker",
            label: "Docker",
            provides: ["containers"],
            state: "connected",
            detail: "Ready",
            settings: [],
            control: "none",
          },
        ],
        vault: {
          backend: "file",
          label: "Vault",
          detail: "No tokens",
          secrets: [],
          harnessTokens: [],
        },
      }),
    { preconnect: globalThis.fetch.preconnect },
  );

  async function show() {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () =>
      root.render(createElement(IntegrationsSettings, { agents: () => null })),
    );
    const tab = (kind: string) =>
      act(async () =>
        host
          .querySelector<HTMLElement>(`[role="tab"][data-kind="${kind}"]`)
          ?.click(),
      );
    return {
      host,
      tab,
      close: async () => {
        await act(async () => root.unmount());
        host.remove();
      },
    };
  }
  const buttons = (host: HTMLElement) =>
    [...host.querySelectorAll("button")].map((b) => b.textContent ?? "");

  test("with sharing off, All and Containers look at no engine and offer no Invite or Accept", async () => {
    publish("off");
    calls.length = 0;
    const view = await show();
    await view.tab("all");
    expect(calls.filter((m) => m === "world.containers.list")).toEqual([]);
    expect(view.host.textContent).not.toContain("Invite a person");
    expect(view.host.textContent).not.toContain("Accept an invitation");
    expect(view.host.textContent).not.toContain("No container engine found");
    await view.tab("container");
    expect(calls.filter((m) => m === "world.containers.list")).toEqual([]);
    expect(view.host.textContent).toContain("Sharing is off");
    expect(view.host.textContent).not.toContain("Invite a person");
    // Turning it on is a World command, not a change made here.
    const turnOn = [...view.host.querySelectorAll("button")].find(
      (b) => b.textContent === "Turn on sharing",
    );
    await act(async () => turnOn?.click());
    expect(commands).toEqual(["on"]);
    expect(view.host.textContent).toContain("Sharing is off");
    await view.close();
  });

  test("with sharing on, the Containers tab lists once; All still lists nothing", async () => {
    publish("on");
    const view = await show();
    await view.tab("all");
    // (Integrations reopens on the tab last shown; from All on, count.)
    calls.length = 0;
    await view.tab("vault");
    await view.tab("all");
    expect(calls.filter((m) => m === "world.containers.list")).toEqual([]);
    expect(buttons(view.host)).not.toContain("Invite a person…");
    await view.tab("container");
    expect(calls.filter((m) => m === "world.containers.list")).toEqual([
      "world.containers.list",
    ]);
    expect(view.host.textContent).toContain("Invite a person");
    expect(view.host.textContent).toContain("Accept an invitation");
    await view.close();
  });
}
