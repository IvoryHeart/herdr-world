import { expect, test } from "bun:test";

if (process.env.SHARE_DIALOG_DOM !== "1") {
  test("share dialog in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, SHARE_DIALOG_DOM: "1" },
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
  const { ShareDialog } = await import("./ShareDialog");
  const { fakeClient, KEY, listing, running } = await import(
    "./sharing.fixture"
  );
  type Client = ReturnType<typeof fakeClient>["client"];

  async function open(
    options: {
      engine?: "docker" | "podman" | null;
      client?: Client;
      onStarted?: (c: unknown) => void;
      onChooseEngine?: (engine: "docker" | "podman") => void;
    } = {},
  ) {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    const { client, calls } = fakeClient();
    /** Shows the dialog with World's engine setting as it is now. */
    const render = (engine: "docker" | "podman" | null) =>
      act(async () => {
        root.render(
          h(ShareDialog, {
            engine,
            info: listing(),
            client: options.client ?? client,
            onChooseEngine: options.onChooseEngine ?? (() => {}),
            onStarted: options.onStarted ?? (() => {}),
            onClose: () => {},
          }),
        );
      });
    await render(options.engine === undefined ? "docker" : options.engine);
    const q = <T extends Element>(selector: string) =>
      host.querySelector<T>(selector) as T;
    const type = async (element: HTMLElement, value: string) => {
      const setter = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(element),
        "value",
      )?.set;
      await act(async () => {
        setter?.call(element, value);
        element.dispatchEvent(new Event("input", { bubbles: true }));
      });
    };
    const submit = () =>
      act(async () => {
        q("form").dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true }),
        );
      });
    return {
      host,
      calls,
      q,
      type,
      submit,
      render,
      close: () => {
        act(() => root.unmount());
        host.remove();
      },
    };
  }

  test("an unset engine is chosen in the dialog itself, and cannot start before", async () => {
    const chosen: string[] = [];
    const view = await open({
      engine: null,
      onChooseEngine: (engine) => chosen.push(engine),
    });
    expect(view.q('[data-field="engine"] [role="alert"]')).not.toBeNull();
    expect(view.q<HTMLButtonElement>('button[type="submit"]').disabled).toBe(
      true,
    );
    await act(async () => {
      view.host
        .querySelector<HTMLInputElement>('input[name="share-engine"]')
        ?.click();
    });
    expect(chosen).toEqual(["docker"]);
    view.close();
  });

  test("the engine in use is shown, per person is disabled with its reason, the shared-account warning is stated", async () => {
    const view = await open({ engine: "podman" });
    const engines = [
      ...view.host.querySelectorAll<HTMLInputElement>(
        'input[name="share-engine"]',
      ),
    ];
    expect(engines.map(({ checked }) => checked)).toEqual([false, true]);
    const radios = view.host.querySelectorAll<HTMLInputElement>(
      'input[name="share-access"]',
    );
    expect(radios[0]?.checked).toBe(true);
    expect(radios[1]?.disabled).toBe(true);
    expect(view.q('[data-field="access"]').textContent).toContain(
      "not available yet",
    );
    expect(view.q('[role="note"]').textContent).toContain(
      "Trusted teammates only",
    );
    expect(view.q('[data-field="harnesses"]').textContent).toContain(
      "Claude Code can run now",
    );
    expect(view.host.textContent).toContain("never as root");
    view.close();
  });

  test("that programs inside have no network by default, and what that costs, is said before it starts", async () => {
    const view = await open();
    const radios = [
      ...view.host.querySelectorAll<HTMLInputElement>(
        'input[name="share-network"]',
      ),
    ];
    expect(radios.map(({ value, checked }) => [value, checked])).toEqual([
      ["none", true],
      ["internet", false],
    ]);
    expect(view.q('[data-field="network"]').textContent).toContain(
      "No network (default)",
    );
    const note = view.q('[data-network-note="none"]');
    expect(note.textContent).toContain("have no network");
    expect(note.textContent).toContain("Installing packages");
    expect(note.textContent).toContain("ask the person who shares it");
    expect(view.q('[data-field="reach"]').textContent).toContain(
      "has no size limit",
    );
    expect(note.closest("details")).toBeNull();
    view.close();
  });

  test("internet access is chosen in the dialog, says what it reaches and what stays shut, and is sent with the start", async () => {
    const view = await open();
    await act(async () => {
      view
        .q<HTMLInputElement>('input[name="share-network"][value="internet"]')
        .click();
    });
    const note = view.q('[data-network-note="internet"]');
    expect(note.className).toBe("share-warning");
    for (const words of [
      "only through World",
      "public addresses",
      "its local network, its tailnet",
      "opens no port",
      "sharer's internet address",
      "git over SSH",
    ])
      expect(note.textContent).toContain(words);
    expect(view.host.querySelector('[data-network-note="none"]')).toBeNull();
    await view.type(view.q("input[aria-label='Share name']"), "pair-box");
    await view.type(view.q("textarea"), `${KEY}\n`);
    await view.submit();
    expect(view.calls).toEqual([
      {
        verb: "start",
        arg: {
          engine: "docker",
          shareId: "pair-box",
          logins: [KEY],
          limits: {},
          network: "internet",
        },
      },
    ]);
    view.close();
  });

  test("agents that cannot run yet are labelled planned or not supported, each with its reason", async () => {
    const view = await open();
    const rows = [
      ...view.host.querySelectorAll('[data-field="harnesses"] li'),
    ].map((row) => [row.getAttribute("data-harness-support"), row.textContent]);
    expect(rows).toEqual([
      ["planned", "Codex: Planned. No adapter yet."],
      [
        "not_supported",
        "Pi: Not supported. World knows no command that makes it run one task and exit.",
      ],
    ]);
    expect(view.q('[data-field="harnesses"]').textContent).not.toContain(
      "Planned: Codex, Pi",
    );
    view.close();
  });

  test("the share name and keys are checked as the person types", async () => {
    const view = await open();
    await view.type(view.q("input[aria-label='Share name']"), "Bad Name");
    expect(
      view.q('[data-field="share-id"] [role="alert"]').textContent,
    ).toContain("lowercase");
    await view.type(view.q("input[aria-label='Share name']"), "pair-box");
    expect(
      view.host.querySelector('[data-field="share-id"] [role="alert"]'),
    ).toBeNull();
    await view.type(view.q("textarea"), "ssh-rsa nope");
    expect(view.q('[data-field="keys"] [role="alert"]').textContent).toContain(
      "Line 1",
    );
    await view.type(view.q("input[aria-label='Memory (MB)']"), "5");
    expect(
      view.q('[data-field="limits"] [role="alert"]').textContent,
    ).toContain("512 to 16384");
    view.close();
  });

  test("an incomplete form sends nothing and names what is missing", async () => {
    const view = await open();
    await view.submit();
    expect(view.calls).toEqual([]);
    expect(view.host.textContent).toContain("Name the share.");
    // The keys are extras now: World logs in with its own.
    expect(view.host.textContent).not.toContain("public key");
    view.close();
  });

  test("start sends the name, keys and limits, and reports the container", async () => {
    const started: unknown[] = [];
    const view = await open({ onStarted: (c) => started.push(c) });
    await view.type(view.q("input[aria-label='Share name']"), "pair-box");
    await view.type(view.q("textarea"), `${KEY}\n`);
    await view.type(view.q("input[aria-label='Processes']"), "128");
    await view.submit();
    expect(view.calls).toEqual([
      {
        verb: "start",
        arg: {
          engine: "docker",
          shareId: "pair-box",
          logins: [KEY],
          limits: { pids: 128 },
          network: "none",
        },
      },
    ]);
    expect(started).toEqual([running]);
    view.close();
  });

  test("Start sends the engine the dialog showed when it was confirmed, even if World's default changes after", async () => {
    const answer = Promise.withResolvers<typeof running>();
    const sent: unknown[] = [];
    const { client } = fakeClient({
      start: (share) => {
        sent.push(share);
        return answer.promise;
      },
    });
    const view = await open({ client });
    await view.type(view.q("input[aria-label='Share name']"), "pair-box");
    await view.type(view.q("textarea"), `${KEY}\n`);
    await view.submit();
    // Another window makes Podman the default while Start is on its way.
    await view.render("podman");
    await act(async () => answer.resolve(running));
    expect(sent).toEqual([
      expect.objectContaining({ engine: "docker", shareId: "pair-box" }),
    ]);
    view.close();
    // A change that arrived before the confirmation is shown, and that is
    // what is sent.
    const shown: unknown[] = [];
    const again = await open({
      client: fakeClient({
        start: async (share) => {
          shown.push(share);
          return running;
        },
      }).client,
    });
    await again.render("podman");
    expect(again.host.textContent).toContain("Podman");
    await again.type(again.q("input[aria-label='Share name']"), "pair-box");
    await again.type(again.q("textarea"), `${KEY}\n`);
    await again.submit();
    expect(shown).toEqual([expect.objectContaining({ engine: "podman" })]);
    again.close();
  });

  test("the service's sentence is shown as it is, and the person can try again", async () => {
    let attempts = 0;
    const { client } = fakeClient({
      start: async () => {
        attempts++;
        throw new Error("A shared container named pair-box already exists.");
      },
    });
    const view = await open({ client });
    await view.type(view.q("input[aria-label='Share name']"), "pair-box");
    await view.type(view.q("textarea"), KEY);
    await view.submit();
    expect(view.q('form > [role="alert"]').textContent).toBe(
      "A shared container named pair-box already exists.",
    );
    expect(view.q<HTMLButtonElement>('button[type="submit"]').disabled).toBe(
      false,
    );
    await view.submit();
    expect(attempts).toBe(2);
    view.close();
  });
}
