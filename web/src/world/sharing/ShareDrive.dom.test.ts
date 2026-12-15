import { expect, mock, test } from "bun:test";

if (process.env.SHARE_DRIVE_DOM !== "1") {
  test("share driving controls in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, SHARE_DRIVE_DOM: "1" },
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
  /** A stand-in xterm: records its handlers so a test can type into it. */
  class FakeTerminal {
    static last: FakeTerminal | null = null;
    options: Record<string, unknown>;
    cols = 80;
    rows = 24;
    data: ((data: string) => void) | null = null;
    keys: ((event: KeyboardEvent) => boolean) | null = null;
    constructor(options: Record<string, unknown>) {
      this.options = { ...options };
      FakeTerminal.last = this;
    }
    loadAddon() {}
    open() {}
    focus() {}
    write() {}
    dispose() {}
    onData(handler: (data: string) => void) {
      this.data = handler;
      return { dispose: () => undefined };
    }
    onBinary() {
      return { dispose: () => undefined };
    }
    attachCustomKeyEventHandler(handler: (event: KeyboardEvent) => boolean) {
      this.keys = handler;
    }
    /** A key as xterm reports it: dropped while input is disabled. */
    type(text: string) {
      this.keys?.({ type: "keydown", key: text } as KeyboardEvent);
      if (!this.options.disableStdin) this.data?.(text);
    }
  }
  // happy-dom has no ResizeObserver; the float shell only resizes with it.
  Object.assign(globalThis, {
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
  });
  mock.module("@xterm/xterm", () => ({ Terminal: FakeTerminal }));
  mock.module("@xterm/addon-fit", () => ({
    FitAddon: class {
      fit() {}
      proposeDimensions() {
        return { cols: 80, rows: 24 };
      }
    },
  }));
  const { act, createElement: h } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { ShareDriveBarView } = await import("./ShareDriveBar");
  const { ShareDriveGuard } = await import("./ShareDriveGuard");
  const { shareDriveOf } = await import("./shareDriveModel");
  const { drivenBy, driversOf, me, other, runningIn, served, tasksOf } =
    await import("./shareDrive.fixture");
  type ShareReplica = import("./shareReplica").ShareReplica;
  type Commands = Parameters<typeof ShareDriveBarView>[0]["commands"];
  type Gate = Parameters<Parameters<typeof ShareDriveGuard>[0]["children"]>[0];

  const shell = { connectionId: "box", terminal: "term-1", agent: false };
  const agent = { ...shell, agent: true };

  const driveFor = (
    drivers: ReturnType<typeof driversOf>,
    target = shell,
    tasks = tasksOf(),
  ) => {
    const drive = shareDriveOf(
      { tasks, drivers: served(drivers, tasks, target) },
      target,
    );
    if (!drive) throw new Error("not a shared container");
    return drive;
  };

  /** Commands that record what the bar sent and answer from `answers`. */
  function fakeCommands(answers: Partial<Record<string, string | null>> = {}) {
    const calls: { verb: string; args: unknown[] }[] = [];
    const record =
      (verb: string) =>
      async (...args: unknown[]) => {
        calls.push({ verb, args });
        return answers[verb] ?? null;
      };
    const commands: Commands = {
      take: (drive, scopes) => record("take")(drive.revision, scopes),
      release: (drive) => record("release")(drive.revision),
      agree: (drive, to, scopes) => record("agree")(drive.revision, to, scopes),
      withdraw: (drive) => record("withdraw")(drive.revision),
    };
    return { commands, calls };
  }

  async function show(
    drive: ReturnType<typeof driveFor>,
    commands: Commands,
    pending: ReadonlyMap<string, string> = new Map(),
  ) {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => {
      root.render(h(ShareDriveBarView, { drive, commands, pending }));
    });
    const button = (label: string) =>
      [...host.querySelectorAll("button")].find(
        (each) => each.textContent === label,
      );
    return {
      host,
      button,
      click: (label: string) =>
        act(async () => {
          button(label)?.click();
        }),
      close: () => {
        act(() => root.unmount());
        host.remove();
      },
    };
  }

  test("a free shell offers Drive with the reason in words, and Drive sends take with the revision shown", async () => {
    const { commands, calls } = fakeCommands();
    const view = await show(driveFor(driversOf()), commands);
    expect(view.host.textContent).toContain("Nobody is driving.");
    expect(view.host.textContent).toContain("Take this terminal to drive it");
    expect(view.button("Release")).toBeUndefined();
    await view.click("Drive");
    expect(calls).toEqual([
      { verb: "take", args: [0, ["drive:prompt", "drive:approve"]] },
    ]);
    view.close();
  });

  test("the driver sees who drives, as you, and may Release", async () => {
    const { commands, calls } = fakeCommands();
    const view = await show(driveFor(driversOf([drivenBy(me)])), commands);
    expect(view.host.textContent).toContain("driven by Dev A (you)");
    expect(view.button("Drive")).toBeUndefined();
    await view.click("Release");
    expect(calls).toEqual([{ verb: "release", args: [5] }]);
    view.close();
  });

  test("when someone else drives, the bar says who and offers nothing to press", async () => {
    const { commands } = fakeCommands();
    const view = await show(driveFor(driversOf([drivenBy(other)])), commands);
    expect(view.host.textContent).toContain("driven by Dev B");
    expect(view.host.textContent).toContain(
      "Dev B is driving this terminal; one driver at a time.",
    );
    expect(view.host.querySelectorAll("button")).toHaveLength(0);
    view.close();
  });

  test("an agent's owner agrees to a named person with scopes, then withdraws", async () => {
    const { commands, calls } = fakeCommands();
    const tasks = tasksOf([{ ...runningIn("term-1"), helpers: [other] }]);
    const view = await show(driveFor(driversOf(), agent, tasks), commands);
    expect(view.button("Agree")?.hasAttribute("disabled")).toBe(true);
    const select = view.host.querySelector("select");
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(select),
        "value",
      )?.set;
      setter?.call(select, other.world);
      select?.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const approvals = [...view.host.querySelectorAll("input")][1];
    await act(async () => approvals?.click());
    await view.click("Agree");
    expect(calls).toEqual([
      { verb: "agree", args: [0, other, ["drive:prompt"]] },
    ]);
    view.close();
    const withdraw = fakeCommands();
    const agreed = await show(
      driveFor(
        driversOf([
          {
            terminal: "term-1",
            revision: 2,
            agreement: {
              agent: { owner: me, task: "t-aaaa1111", startedAt: 10 },
              to: other,
              scopes: ["drive:prompt"],
            },
          },
        ]),
        agent,
        tasks,
      ),
      withdraw.commands,
    );
    await agreed.click("Withdraw agreement");
    expect(withdraw.calls).toEqual([{ verb: "withdraw", args: [2] }]);
    agreed.close();
  });

  test("with no one else in the share an owner is told why Agree is unavailable", async () => {
    const { commands } = fakeCommands();
    const view = await show(
      driveFor(driversOf(), agent, tasksOf([runningIn("term-1")])),
      commands,
    );
    expect(view.host.textContent).toContain(
      "no one else appears in this share",
    );
    view.close();
  });

  test("a refusal is shown in the service's own sentence; a change in flight disables the buttons", async () => {
    const sentence = "Dev B is driving this terminal; one driver at a time.";
    const { commands } = fakeCommands({ take: sentence });
    const view = await show(driveFor(driversOf()), commands);
    await view.click("Drive");
    expect(view.host.querySelector("[role=alert]")?.textContent).toBe(sentence);
    view.close();
    const busy = await show(
      driveFor(driversOf()),
      commands,
      new Map([[JSON.stringify(["box", "term-1"]), "Taking…"]]),
    );
    expect(busy.host.textContent).toContain("Taking…");
    expect(busy.button("Drive")?.hasAttribute("disabled")).toBe(true);
    busy.close();
  });

  /** The guard over a replica stand-in, recording each gate its child saw. */
  async function guarded(
    replica: ShareReplica,
    load: () => Promise<Awaited<ReturnType<typeof importLoaded>>>,
    target = shell,
  ) {
    const seen: (Gate | "null")[] = [];
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    const source = {
      get: () => replica,
      subscribe: () => () => undefined,
    };
    await act(async () => {
      root.render(
        h(ShareDriveGuard, {
          target,
          source,
          load,
          children: (gate: Gate) => {
            seen.push(gate ?? "null");
            return gate?.bar ?? "plain";
          },
        }),
      );
    });
    return {
      host,
      seen,
      close: () => {
        act(() => root.unmount());
        host.remove();
      },
    };
  }
  const importLoaded = () => import("./shareDriveLoaded");

  test("an ordinary host is untouched: no gate, nothing loaded", async () => {
    let loads = 0;
    const view = await guarded(
      { shareTasks: tasksOf(), shareDrivers: driversOf() },
      () => {
        loads += 1;
        return importLoaded();
      },
      { ...shell, connectionId: "ordinary" },
    );
    expect(view.seen.every((gate) => gate === "null")).toBe(true);
    expect(view.host.textContent).toBe("plain");
    expect(loads).toBe(0);
    view.close();
  });

  test("a shared container's terminal cannot be typed into while its controls load, then follows the driver", async () => {
    const view = await guarded(
      {
        shareTasks: tasksOf(),
        shareDrivers: served(driversOf(), tasksOf(), shell),
      },
      importLoaded,
    );
    const first = view.seen[0];
    expect(first).not.toBe("null");
    expect(first !== "null" && first?.typing).toBe(false);
    expect(first !== "null" && first?.reason).toContain("Checking who drives");
    const last = view.seen[view.seen.length - 1];
    expect(last !== "null" && last?.typing).toBe(false);
    expect(view.host.textContent).toContain("Take this terminal to drive it");
    view.close();
    const driving = await guarded(
      {
        shareTasks: tasksOf(),
        shareDrivers: served(driversOf([drivenBy(me)]), tasksOf(), shell),
      },
      importLoaded,
    );
    const done = driving.seen[driving.seen.length - 1];
    expect(done !== "null" && done?.typing).toBe(true);
    driving.close();
  });

  test("controls that cannot load leave input off and say to reload", async () => {
    const view = await guarded(
      { shareTasks: tasksOf(), shareDrivers: driversOf() },
      () => Promise.reject(new Error("chunk 404")),
    );
    const last = view.seen[view.seen.length - 1];
    expect(last !== "null" && last?.typing).toBe(false);
    expect(last !== "null" && last?.reason).toContain("Reload the page");
    view.close();
  });

  /** The bridge's float verbs, answered by the test; what was sent. */
  async function fakeFloatBridge() {
    const { bridge } = await import("../../api");
    const sent: { method: string; params: unknown }[] = [];
    let opened: (value: unknown) => void = () => undefined;
    const patched = bridge as unknown as Record<string, unknown>;
    patched.call = (method: string, params: unknown) => {
      sent.push({ method, params });
      if (method === "world.float.open")
        return new Promise((resolve) => {
          opened = resolve;
        });
      return Promise.resolve(null);
    };
    patched.onStatus = () => () => undefined;
    patched.onControl = () => () => undefined;
    return {
      sent,
      inputs: () => sent.filter(({ method }) => method === "world.float.input"),
      open: (address: string) =>
        opened({ stream: "stream-1", address, created: false }),
    };
  }

  /** The room's float shell on the shared container `box`, over `replica`. */
  async function floatShell(replica: ShareReplica) {
    const { FloatShellOverlay } = await import(
      "../../components/FloatShellOverlay"
    );
    const { openRoomShell } = await import("../floatShell");
    const bridge = await fakeFloatBridge();
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    const source = { get: () => replica, subscribe: () => () => undefined };
    await act(async () => {
      await openRoomShell({
        runtime: "herdr-core",
        connectionId: "box",
        generation: 4,
        pane: { terminal_id: "t1" },
        workspaceId: "room-1",
        label: "Builder",
      } as unknown as Parameters<typeof openRoomShell>[0]);
      root.render(
        h(FloatShellOverlay, {
          terminalTheme: {},
          terminalFontScale: 1,
          driveSource: source,
        }),
      );
    });
    const term = FakeTerminal.last;
    if (!term) throw new Error("no terminal");
    return {
      host,
      term,
      bridge,
      close: () => {
        act(() => root.unmount());
        host.remove();
      },
    };
  }

  test("a shared float shell sends nothing until World says this person may type, from the first key after Open (R2-D5)", async () => {
    const replica = {
      shareTasks: tasksOf(),
      shareDrivers: served(driversOf([drivenBy(other)]), tasksOf(), shell),
    };
    const view = await floatShell(replica);
    // Closed from the first render, before Open has answered.
    expect(view.term.options.disableStdin).toBe(true);
    await act(async () => {
      view.bridge.open("term-1");
      // The first key, as Open resolves and before any effect ran.
      view.term.data?.("x");
    });
    view.term.type("y");
    await act(async () => undefined);
    expect(view.bridge.inputs()).toEqual([]);
    expect(view.term.options.disableStdin).toBe(true);
    expect(view.host.textContent).toContain(
      "Not sent: Dev B is driving this terminal; one driver at a time.",
    );
    view.close();
  });

  test("a float shell this person drives takes their keys (R2-D5)", async () => {
    const replica = {
      shareTasks: tasksOf(),
      shareDrivers: served(driversOf([drivenBy(me)]), tasksOf(), shell),
    };
    const view = await floatShell(replica);
    await act(async () => view.bridge.open("term-1"));
    await act(async () => view.term.type("y"));
    expect(view.term.options.disableStdin).toBe(false);
    expect(view.bridge.inputs()).toHaveLength(1);
    view.close();
  });
}
