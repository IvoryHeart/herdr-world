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
  const { SharedContainersPanel } = await import("./SharedContainersPanel");
  const { fakeClient, listing, running, stopped } = await import(
    "./sharing.fixture"
  );
  type Client = ReturnType<typeof fakeClient>["client"];

  async function show(client: Client) {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => {
      root.render(h(SharedContainersPanel, { client }));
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
    const { client } = fakeClient({
      list: async () => listing([running, stopped]),
    });
    const view = await show(client);
    const rows = view.host.querySelectorAll("li");
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain("Running");
    expect(rows[0]?.textContent).toContain("Stop");
    expect(rows[1]?.textContent).toContain("Stopped");
    expect(rows[1]?.textContent).not.toContain("Stop ");
    expect(view.host.textContent).toContain("Podman: Podman is not installed.");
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
          throw new Error(
            "World's reply about shared containers was not understood.",
          );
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
}
