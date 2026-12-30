import { expect, test } from "bun:test";

if (process.env.CODE_FRONT_DOM !== "1") {
  test("Code opens World's search's files in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, CODE_FRONT_DOM: "1" },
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
  const { act, createElement, useState } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const front = await import("./codeFront");
  type CodeProject = import("./codeProjects").CodeProject;
  type IdeInstance = import("./ideClient").IdeInstance;

  const project = (name: string) =>
    ({
      key: `local\u0000/srv/example/${name}`,
      connectionId: "local",
      generation: 3,
      hostLabel: "This computer",
      folder: `/srv/example/${name}`,
      label: name,
      spaces: [],
      leaves: [],
      stale: false,
    }) as CodeProject;
  const api = project("api");
  const feature = project("feature");
  const projects = [api, feature];
  const ready = (target: CodeProject) =>
    ({
      id: `ide-${target.label}`,
      url: `/ide/ide-${target.label}/`,
      connectionId: target.connectionId,
      folder: target.folder,
      state: "ready",
    }) as IdeInstance;

  /** The Code view's state as far as the hook reads it. */
  type Harness = {
    project: CodeProject | null;
    addresses: Record<string, string>;
    opened: string[];
    setRunning(keys: string[]): void;
    setBlocked(value: boolean): void;
  };
  const harness = {} as Harness;
  function CodeStage() {
    const [chosen, setChosen] = useState<string | null>(null);
    const [running, setRunning] = useState<string[]>([]);
    const [blocked, setBlocked] = useState(false);
    const shown = projects.find((entry) => entry.key === chosen) ?? api;
    const instance = running.includes(shown.key) ? ready(shown) : undefined;
    front.useShownCodeProject(shown.key);
    const addresses = front.useSearchedFileOpening({
      projects,
      project: shown,
      instance,
      showingFrame: instance !== undefined,
      blocked,
      opening: false,
      canOpen: true,
      choose: setChosen,
      open: (target) => harness.opened.push(target.key),
    });
    Object.assign(harness, {
      project: shown,
      addresses,
      setRunning,
      setBlocked,
    });
    return null;
  }

  const root = createRoot(document.createElement("div"));
  harness.opened = [];
  await act(async () => root.render(createElement(CodeStage)));

  test("search reads the project Code displays, its fallback included", () => {
    expect(front.shownCodeProject()).toBe(api.key);
  });

  test("a file in another project shows that project, opens its IDE, then loads it at the line", async () => {
    await act(async () =>
      front.openInCode(feature.key, "/srv/example/feature/src/cart.ts", 12),
    );
    expect(harness.project!.key).toBe(feature.key);
    expect(front.shownCodeProject()).toBe(feature.key);
    expect(harness.opened).toEqual([feature.key]);
    expect(front.pendingCodeFile()).not.toBeNull();
    await act(async () => harness.setRunning([feature.key]));
    const address = harness.addresses["ide-feature"]!;
    const url = new URL(address, "https://world.example.invalid");
    expect(url.pathname).toBe("/ide/ide-feature/");
    expect(url.searchParams.get("folder")).toBe("/srv/example/feature");
    expect(JSON.parse(url.searchParams.get("payload")!)).toEqual([
      [
        "openFile",
        `vscode-remote://${window.location.host}/srv/example/feature/src/cart.ts:12`,
      ],
      ["gotoLineMode", "true"],
    ]);
    expect(front.pendingCodeFile()).toBeNull();
    expect(harness.opened).toEqual([feature.key]);
  });

  test("the same file chosen again loads again", async () => {
    const before = harness.addresses["ide-feature"];
    await act(async () =>
      front.openInCode(feature.key, "/srv/example/feature/src/cart.ts", 12),
    );
    expect(harness.addresses["ide-feature"]).not.toBe(before);
    expect(harness.opened).toEqual([feature.key]);
  });

  test("a project whose IDE can't show here ends the request", async () => {
    await act(async () => harness.setBlocked(true));
    await act(async () => front.openInCode(api.key, "/srv/example/api/a.ts"));
    expect(harness.project!.key).toBe(api.key);
    expect(harness.opened).toEqual([feature.key]);
    expect(front.pendingCodeFile()).toBeNull();
  });

  test("a project no longer shown ends the request", async () => {
    await act(async () =>
      front.openInCode("local\u0000/srv/example/gone", "/srv/example/gone/a"),
    );
    expect(front.pendingCodeFile()).toBeNull();
  });

  test("a file path is encoded in the workbench address", () => {
    const url = new URL(
      front.workbenchFileUrl("/ide/x/", "/srv/a b", "world.example", {
        id: 7,
        projectKey: "k",
        path: "/srv/a b/#1.ts",
      }),
      "https://world.example.invalid",
    );
    expect(JSON.parse(url.searchParams.get("payload")!)).toEqual([
      ["openFile", "vscode-remote://world.example/srv/a%20b/%231.ts"],
    ]);
    expect(url.searchParams.get("folder")).toBe("/srv/a b");
  });

  test("unmounting Code leaves no project shown", async () => {
    await act(async () => root.unmount());
    expect(front.shownCodeProject()).toBeNull();
  });
}
