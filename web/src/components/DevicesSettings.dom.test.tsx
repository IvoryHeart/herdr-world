import { expect, test } from "bun:test";

// Devices and password in an isolated React DOM: saving a password renews
// this browser's session, World reconnects and Settings mounts the page
// again; the page that shows then still says what happened (#2008).
if (process.env.DEVICES_SETTINGS_DOM !== "1") {
  test("devices and password in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, DEVICES_SETTINGS_DOM: "1" },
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
  const { DevicesSettings } = await import("./DevicesSettings");
  const { pendingSettingsLink, settleSettingsLink } = await import(
    "../settings/links"
  );
  type Client = import("../signIn").SignInClient;
  type Overview = import("../signIn").SignInOverview;

  const overview = (password: Overview["password"]): Overview => ({
    password,
    devices: [
      {
        id: "d1",
        name: "This laptop",
        how: "computer",
        current: true,
        added_at: 0,
        seen_at: 0,
      },
    ],
    history: [],
  });

  /** A client whose password save waits until the test lets it finish. */
  function client() {
    let password: Overview["password"] = "none";
    let finish: () => void = () => {};
    const saves: string[] = [];
    const fake = {
      overview: async () => overview(password),
      setPassword: (value: string) => {
        saves.push(value);
        return new Promise<{ ok: true }>((resolve) => {
          finish = () => {
            password = "chosen";
            resolve({ ok: true });
          };
        });
      },
    } as unknown as Client;
    return { fake, saves, finish: () => finish() };
  }

  const settle = async () => {
    for (let turn = 0; turn < 5; turn++)
      await act(async () => {
        await Promise.resolve();
      });
  };

  function typeInto(input: HTMLInputElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(input),
      "value",
    )!.set!;
    setter.call(input, value);
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  }

  test("saving a password keeps Devices open and says so after World reconnects", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const { fake, saves, finish } = client();
    await act(async () => {
      root.render(createElement(DevicesSettings, { key: 1, client: fake }));
    });
    await settle();
    expect(host.textContent).toContain(
      "Saving signs out every other device; this one stays signed in.",
    );
    const input = host.querySelector<HTMLInputElement>(
      "#sign-in-new-password",
    )!;
    await act(async () => typeInto(input, "three random words here"));
    await act(async () => {
      host
        .querySelector("form")!
        .dispatchEvent(
          new window.Event("submit", { bubbles: true, cancelable: true }),
        );
    });
    expect(saves).toEqual(["three random words here"]);
    // Settings opens at Devices if the Menu mounts afresh.
    expect(pendingSettingsLink()).toBe("system.devices");

    // The session renews: the page goes, then comes back mounted afresh.
    await act(async () => root.render(null));
    finish();
    await settle();
    await act(async () => {
      root.render(createElement(DevicesSettings, { key: 2, client: fake }));
    });
    await settle();
    expect(host.querySelector('[role="status"]')!.textContent).toBe(
      "Password saved. Every other device is signed out; this one stays signed in.",
    );
    expect(host.textContent).toContain("You can sign in with your password.");

    // Told once: the next time the page opens it starts quiet.
    await act(async () => root.render(null));
    await act(async () => {
      root.render(createElement(DevicesSettings, { key: 3, client: fake }));
    });
    await settle();
    expect(host.querySelector('[role="status"]')!.textContent).toBe("");
    settleSettingsLink();
    await act(async () => root.unmount());
  });

  test("an answer that arrives before World reconnects still reaches the page mounted afresh", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const { fake, finish } = client();
    await act(async () => {
      root.render(createElement(DevicesSettings, { key: 1, client: fake }));
    });
    await settle();
    const input = host.querySelector<HTMLInputElement>(
      "#sign-in-new-password",
    )!;
    await act(async () => typeInto(input, "a long enough password"));
    await act(async () => {
      host
        .querySelector("form")!
        .dispatchEvent(
          new window.Event("submit", { bubbles: true, cancelable: true }),
        );
    });
    // The answer comes first, to the page still mounted...
    finish();
    await settle();
    expect(host.querySelector('[role="status"]')!.textContent).toContain(
      "Password saved.",
    );
    // ...then the session renews and the page mounts afresh.
    await act(async () => root.render(null));
    await act(async () => {
      root.render(createElement(DevicesSettings, { key: 2, client: fake }));
    });
    await settle();
    expect(host.querySelector('[role="status"]')!.textContent).toBe(
      "Password saved. Every other device is signed out; this one stays signed in.",
    );
    settleSettingsLink();
    await act(async () => root.unmount());
  });

  test("once Settings moves on, a page opened later starts quiet", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const { fake, finish } = client();
    await act(async () => {
      root.render(createElement(DevicesSettings, { key: 1, client: fake }));
    });
    await settle();
    const input = host.querySelector<HTMLInputElement>(
      "#sign-in-new-password",
    )!;
    await act(async () => typeInto(input, "yet another long password"));
    await act(async () => {
      host
        .querySelector("form")!
        .dispatchEvent(
          new window.Event("submit", { bubbles: true, cancelable: true }),
        );
    });
    finish();
    await settle();
    // Settings closes with no reconnect; opened later, it says nothing old.
    await act(async () => root.render(null));
    settleSettingsLink();
    await act(async () => {
      root.render(createElement(DevicesSettings, { key: 2, client: fake }));
    });
    await settle();
    expect(host.querySelector('[role="status"]')!.textContent).toBe("");
    await act(async () => root.unmount());
  });

  test("a page still showing hears the confirmation itself", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const { fake, finish } = client();
    await act(async () => {
      root.render(createElement(DevicesSettings, { client: fake }));
    });
    await settle();
    const input = host.querySelector<HTMLInputElement>(
      "#sign-in-new-password",
    )!;
    await act(async () => typeInto(input, "another long password"));
    await act(async () => {
      host
        .querySelector("form")!
        .dispatchEvent(
          new window.Event("submit", { bubbles: true, cancelable: true }),
        );
    });
    finish();
    await settle();
    expect(host.querySelector('[role="status"]')!.textContent).toContain(
      "Password saved.",
    );
    settleSettingsLink();
    await act(async () => root.unmount());
  });
}
