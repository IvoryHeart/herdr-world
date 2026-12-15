import { expect, test } from "bun:test";

if (process.env.SHARED_CONTAINERS_DOM !== "1") {
  test("shared containers panel in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, SHARED_CONTAINERS_DOM: "1" },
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
  }, 30000);
} else {
  const { act, createElement: h } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { provideContainerEngineControl } = await import("../containerEngine");
  const { SharedContainersPanel } = await import("./SharedContainersPanel");
  const {
    fakeClient,
    fakeWorld,
    KEY,
    listing,
    publishedInventory,
    running,
    stopped,
  } = await import("./sharing.fixture");
  type Client = ReturnType<typeof fakeClient>["client"];

  async function show(
    client: Client,
    source: Parameters<typeof SharedContainersPanel>[0]["source"] = fakeWorld(
      publishedInventory([running]),
    ).source,
  ) {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => {
      root.render(h(SharedContainersPanel, { client, source }));
    });
    const button = (label: string) =>
      [...document.body.querySelectorAll("button")].find((b) =>
        b.textContent?.includes(label),
      );
    const click = (label: string) =>
      act(async () => {
        button(label)?.click();
      });
    return {
      host,
      click,
      button,
      close: () => {
        act(() => root.unmount());
        host.remove();
      },
    };
  }

  test("lists each shared container with its state; Stop only on a running one", async () => {
    const { client } = fakeClient();
    const view = await show(
      client,
      fakeWorld(publishedInventory([running, stopped])).source,
    );
    const rows = view.host.querySelectorAll("li");
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain("Running");
    expect(rows[0]?.textContent).toContain("Stop");
    expect(rows[1]?.textContent).toContain("Stopped");
    expect(rows[1]?.textContent).not.toContain("Stop ");
    expect(view.host.textContent).toContain("Podman: Podman is not installed.");
    view.close();
  });

  test("a second Settings window shows what World published at once, from one inventory and not a list of its own", async () => {
    const at = (state: "running" | "stopped") =>
      publishedInventory([
        { ...running, id: "a".repeat(64), state, status: state },
      ]);
    const world = fakeWorld(at("running"));
    // The verb's own reply carries no rows: the windows show the published one.
    const { client, calls } = fakeClient();
    const first = await show(client, world.source);
    const second = await show(client, world.source);
    expect(first.host.querySelectorAll("li")).toHaveLength(1);
    expect(second.host.querySelectorAll("li")).toHaveLength(1);
    // World publishes the stop another window did: both change, with no call.
    const before = calls.length;
    await act(async () => world.publish(at("stopped")));
    for (const view of [first, second]) {
      expect(view.host.querySelector("li")?.textContent).toContain("Stopped");
      expect(view.host.querySelector("li")?.textContent).not.toContain("Stop ");
    }
    expect(calls.length).toBe(before);
    first.close();
    second.close();
  });

  test("before World publishes an inventory both windows show it pending, never rows of a reply of their own", async () => {
    // A reply carrying rows (an older service, or a stale read) is ignored.
    const conflicting = {
      ...listing([{ ...running, state: "running" as const }]),
    };
    const { client } = fakeClient({ list: async () => conflicting });
    const world = fakeWorld(undefined);
    const first = await show(client, world.source);
    const second = await show(client, world.source);
    for (const view of [first, second]) {
      expect(view.host.querySelectorAll("li")).toHaveLength(0);
      expect(view.host.textContent).toContain(
        "Looking at the container engines",
      );
      expect(view.button("Share…")?.disabled).toBe(true);
    }
    await act(async () => world.publish(publishedInventory([stopped])));
    for (const view of [first, second]) {
      const rows = view.host.querySelectorAll("li");
      expect(rows).toHaveLength(1);
      expect(rows[0]?.dataset.share).toBe(stopped.shareId);
      expect(rows[0]?.textContent).toContain("Stopped");
    }
    first.close();
    second.close();
  });

  test("a build another window started reaches every window from World's publication", async () => {
    const world = fakeWorld(publishedInventory([running]));
    const { client } = fakeClient();
    const first = await show(client, world.source);
    const second = await show(client, world.source);
    for (const view of [first, second])
      expect(view.host.textContent).not.toContain("Building the shared");
    await act(async () =>
      world.publish(publishedInventory([running], { building: "docker" })),
    );
    for (const view of [first, second])
      expect(view.host.textContent).toContain(
        "Building the shared container image with Docker",
      );
    await act(async () => world.publish(publishedInventory([running])));
    for (const view of [first, second])
      expect(view.host.textContent).not.toContain("Building the shared");
    first.close();
    second.close();
  });

  test("a removed container's kept files stay listed with the command that removes them", async () => {
    const world = fakeWorld(publishedInventory([running]));
    const { client } = fakeClient({
      remove: async () => {
        world.publish(
          publishedInventory([], {
            retained: [
              {
                engine: "docker",
                share_id: running.shareId,
                volume: running.name,
                kind: "workspace",
              },
            ],
          }),
        );
      },
    });
    const view = await show(client, world.source);
    await view.click("Remove");
    expect(
      document.body.querySelector('[role="dialog"]')?.textContent,
    ).toContain("stays listed below with the command that removes it");
    await act(async () => {
      [
        ...document.body.querySelectorAll<HTMLButtonElement>(
          '[role="dialog"] button',
        ),
      ]
        .find((b) => b.textContent === "Remove")
        ?.click();
    });
    const kept = view.host.querySelector(
      `[aria-label="Kept container files"] li[data-volume="${running.name}"]`,
    );
    expect(kept?.textContent).toContain("Workspace files kept");
    expect(kept?.textContent).toContain(`docker volume rm ${running.name}`);
    expect(view.host.textContent).not.toContain("Nothing is shared yet");
    view.close();
  });

  test("Stop sends the container's name and the list is read again", async () => {
    const { client, calls } = fakeClient();
    const view = await show(client);
    await view.click("Stop");
    expect(calls.map((c) => c.verb)).toEqual(["list", "stop", "list"]);
    expect(calls[1]?.arg).toBe(running.name);
    view.close();
  });

  test("Start is offered on a stopped container only and starts that one again", async () => {
    const { client, calls } = fakeClient();
    const view = await show(
      client,
      fakeWorld(publishedInventory([running, stopped])).source,
    );
    const starts = [...view.host.querySelectorAll("li button")].filter(
      (button) => button.textContent?.trim() === "Start",
    );
    expect(starts).toHaveLength(1);
    expect(starts[0]?.closest("li")?.dataset.share).toBe(stopped.shareId);
    await act(async () => {
      starts[0]?.dispatchEvent(new Event("click", { bubbles: true }));
    });
    expect(calls.filter(({ verb }) => verb !== "list")).toEqual([
      { verb: "startAgain", arg: stopped.name },
    ]);
    view.close();
  });

  test("Remove asks first, says the volume is kept, and does nothing on Cancel", async () => {
    const { client, calls } = fakeClient();
    const view = await show(client);
    await view.click("Remove");
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain("workspace volume is kept");
    await view.click("Cancel");
    expect(calls.map((c) => c.verb)).toEqual(["list"]);
    await view.click("Remove");
    await act(async () => {
      [
        ...document.body.querySelectorAll<HTMLButtonElement>(
          '[role="dialog"] button',
        ),
      ]
        .find((b) => b.textContent === "Remove")
        ?.click();
    });
    expect(calls.map((c) => c.verb)).toEqual(["list", "remove", "list"]);
    expect(calls[1]?.arg).toBe(running.name);
    view.close();
  });

  test("a failed stop or list is shown as the service worded it", async () => {
    const { client } = fakeClient({
      stop: async () => {
        throw new Error("Docker is not running.");
      },
    });
    const view = await show(client);
    await view.click("Stop");
    expect(view.host.querySelector('[role="alert"]')?.textContent).toBe(
      "Docker is not running.",
    );
    view.close();
    const broken = await show(
      fakeClient({
        list: async () => {
          throw new Error("World's reply about sharing was not understood.");
        },
      }).client,
    );
    expect(broken.host.textContent).toContain("was not understood");
    expect(broken.button("Share…")?.disabled).toBe(true);
    broken.close();
  });

  test("Share… opens the dialog and a started share closes it and reads the list again", async () => {
    const { client, calls } = fakeClient();
    const view = await show(client);
    await view.click("Share…");
    expect(
      document.body.querySelector('[aria-label="Share a container"]'),
    ).not.toBeNull();
    await view.click("Cancel");
    expect(
      document.body.querySelector('[aria-label="Share a container"]'),
    ).toBeNull();
    expect(calls.map((c) => c.verb)).toEqual(["list"]);
    view.close();
  });

  test("Copy in… is offered on a running container only and opens the dialog for it", async () => {
    const { client } = fakeClient();
    const view = await show(
      client,
      fakeWorld(publishedInventory([running, stopped])).source,
    );
    const rows = view.host.querySelectorAll("li");
    expect(rows[0]?.textContent).toContain("Copy in…");
    expect(rows[1]?.textContent).not.toContain("Copy in…");
    await view.click("Copy in…");
    expect(
      document.body.querySelector('[aria-label="Copy into a container"]')
        ?.textContent,
    ).toContain(`Copy into ${running.shareId}`);
    await view.click("Cancel");
    expect(
      document.body.querySelector('[aria-label="Copy into a container"]'),
    ).toBeNull();
    view.close();
  });

  test("Push… and Pull… are offered on a running container only and open the dialog for each direction", async () => {
    const { client } = fakeClient();
    const view = await show(
      client,
      fakeWorld(publishedInventory([running, stopped])).source,
    );
    const rows = view.host.querySelectorAll("li");
    for (const label of ["Push…", "Pull…"]) {
      expect(rows[0]?.textContent).toContain(label);
      expect(rows[1]?.textContent).not.toContain(label);
    }
    await view.click("Push…");
    expect(
      document.body.querySelector('[aria-label="Push into a container"]')
        ?.textContent,
    ).toContain(`Push into ${running.shareId}`);
    await view.click("Cancel");
    await view.click("Pull…");
    expect(
      document.body.querySelector('[aria-label="Pull from a container"]')
        ?.textContent,
    ).toContain(`Pull from ${running.shareId}`);
    await view.click("Cancel");
    view.close();
  });

  test("a started share offers Copy items in now, which opens the dialog for it", async () => {
    const world = fakeWorld(publishedInventory([running]));
    const { client } = fakeClient({ start: async () => running });
    provideContainerEngineControl({
      subscribe: () => () => {},
      get: () => "docker",
      set: () => {},
    });
    const view = await show(client, world.source);
    await view.click("Share…");
    const q = <T extends Element>(selector: string) =>
      document.body.querySelector<T>(selector);
    const type = async (element: Element | null, value: string) => {
      const setter = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(element),
        "value",
      )?.set;
      await act(async () => {
        setter?.call(element, value);
        element?.dispatchEvent(new Event("input", { bubbles: true }));
      });
    };
    await type(q("input[aria-label='Share name']"), "pair-box");
    await type(q("textarea"), KEY);
    await act(async () => {
      q("form")?.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    });
    expect(view.host.textContent).toContain("pair-box is running.");
    // Never said of one that World no longer lists as running.
    await view.click("Stop");
    await act(async () =>
      world.publish(publishedInventory([{ ...running, state: "stopped" }])),
    );
    expect(view.host.textContent).not.toContain("is running.");
    await view.click("Start");
    await act(async () => world.publish(publishedInventory([running])));
    await view.click("Copy items in now");
    expect(q('[aria-label="Copy into a container"]')).not.toBeNull();
    expect(view.host.textContent).not.toContain("Copy items in now");
    view.close();
  });

  test("shows progress while the first look runs; a failed look offers Try again, which recovers", async () => {
    let fail = true;
    let answer: (() => void) | null = null;
    const { client, calls } = fakeClient({
      list: async () => {
        calls.push({ verb: "list" });
        await new Promise<void>((resolve) => {
          answer = resolve;
        });
        if (fail) throw new Error("World could not reach the engines.");
        return listing([running]);
      },
    });
    const view = await show(client);
    expect(view.host.querySelector('[role="status"]')?.textContent).toContain(
      "Looking at the container engines",
    );
    await act(async () => answer?.());
    expect(view.host.querySelector('[role="alert"]')?.textContent).toContain(
      "World could not reach the engines.",
    );
    expect(view.host.textContent).not.toContain("Looking for Docker");
    fail = false;
    await view.click("Try again");
    await act(async () => answer?.());
    expect(calls.filter(({ verb }) => verb === "list")).toHaveLength(2);
    expect(view.host.querySelector('[role="alert"]')).toBeNull();
    expect(view.host.querySelectorAll("li[data-share]")).toHaveLength(1);
    view.close();
  });

  test("with no engine ready, one line says so and how to look again; Accept stays", async () => {
    const { client } = fakeClient();
    // World published that neither engine answered.
    const view = await show(
      client,
      fakeWorld({
        ...publishedInventory([]),
        images: [],
        unavailable: [
          { engine: "docker", reason: "Docker is not installed." },
          { engine: "podman", reason: "Podman is not installed." },
        ],
      }).source,
    );
    const text = view.host.textContent ?? "";
    expect(text).toContain("Neither Docker nor Podman is ready");
    expect(text).not.toContain("Docker is not installed.");
    expect(text).not.toContain("Nothing is shared yet");
    expect(view.button("Share…")?.disabled).toBe(true);
    expect(view.button("look again")).toBeDefined();
    expect(view.button("Accept an invitation")).toBeDefined();
    view.close();
  });

  test("the server renderer renders the real panel's first state", async () => {
    const { renderToString } = await import("react-dom/server");
    const { client } = fakeClient();
    const html = renderToString(
      h(SharedContainersPanel, {
        client,
        source: {
          subscribe: () => () => {},
          get: () => ({}),
        },
      }),
    );
    expect(html).toContain("Shared containers");
    expect(html).toContain("Looking at the container engines");
  });
}
