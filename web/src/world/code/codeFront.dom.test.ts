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
  const { useCodeOpen } = await import("./useCodeOpen");
  type CodeProject = import("./codeProjects").CodeProject;
  type IdeInstance = import("./ideClient").IdeInstance;
  type IdeRevealRequest = import("./ideClient").IdeRevealRequest;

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
  // A project in a folder of `api`: a file found in api's own search there.
  const nested = project("api/packages/cart");
  const projects = [api, feature, nested];
  const ready = (target: CodeProject) =>
    ({
      id: `ide-${target.label}`,
      url: `/ide/ide-${target.label}/`,
      connectionId: target.connectionId,
      folder: target.folder,
      state: "ready",
    }) as IdeInstance;

  /** The Code view's state as far as the hooks read it. */
  type Harness = {
    project: CodeProject | null;
    code: ReturnType<typeof useCodeOpen>;
    opened: string[];
    revealed: IdeRevealRequest[];
    setRunning(keys: string[]): void;
    setCanOpen(value: boolean): void;
    setFailed(value: boolean): void;
  };
  const harness = {} as Harness;
  const client = {
    reveal: async (request: IdeRevealRequest) => {
      harness.revealed.push(request);
      return { ok: true as const };
    },
  };
  function CodeStage() {
    const [chosen, setChosen] = useState<string | null>(null);
    const [running, setRunning] = useState<string[]>([]);
    const [canOpen, setCanOpen] = useState(true);
    const [failed, setFailed] = useState(false);
    const shown = projects.find((entry) => entry.key === chosen) ?? api;
    const instance = running.includes(shown.key) ? ready(shown) : undefined;
    front.useShownCodeProject(shown.key);
    const code = useCodeOpen({
      ready: true,
      projects,
      project: shown,
      instance,
      showingFrame: instance !== undefined,
      canOpen,
      desktopFirst: false,
      failed,
      opening: false,
      client,
      choose: setChosen,
      open: async (target) => void harness.opened.push(target.key),
    });
    Object.assign(harness, {
      project: shown,
      code,
      setRunning,
      setCanOpen,
      setFailed,
    });
    return null;
  }

  const root = createRoot(document.createElement("div"));
  harness.opened = [];
  harness.revealed = [];
  await act(async () => root.render(createElement(CodeStage)));

  test("search reads the project Code displays, its fallback included", () => {
    expect(front.shownCodeProject()).toBe(api.key);
  });

  test("a file in another project shows that project, opens its IDE, then opens there at the line", async () => {
    await act(async () =>
      front.openFoundInCode(feature, "/srv/example/feature/src/cart.ts", 12),
    );
    expect(harness.project!.key).toBe(feature.key);
    expect(front.shownCodeProject()).toBe(feature.key);
    expect(harness.opened).toEqual([feature.key]);
    expect(harness.revealed).toEqual([]);
    await act(async () => harness.setRunning([feature.key]));
    expect(harness.revealed).toEqual([
      expect.objectContaining({
        instanceId: "ide-feature",
        connectionId: "local",
        generation: 3,
        path: "/srv/example/feature/src/cart.ts",
        line: 12,
      }),
    ]);
    expect(harness.opened).toEqual([feature.key]);
    expect(harness.code.note).toBeNull();
  });

  test("the same file chosen again opens again in the same page", async () => {
    await act(async () =>
      front.openFoundInCode(feature, "/srv/example/feature/src/cart.ts", 12),
    );
    expect(harness.revealed).toHaveLength(2);
    expect(harness.revealed[1]).toEqual(harness.revealed[0]!);
    expect(harness.opened).toEqual([feature.key]);
  });

  test("a file's path reaches the workbench as it is, without a line when none was found", async () => {
    await act(async () =>
      front.openFoundInCode(feature, "/srv/example/feature/a b/#1.ts"),
    );
    expect(harness.revealed[2]!.path).toBe("/srv/example/feature/a b/#1.ts");
    expect(harness.revealed[2]!.line).toBeUndefined();
  });

  test("a file found in a project stays in it, though another project's folder holds it", async () => {
    await act(async () => harness.setRunning([api.key, feature.key]));
    await act(async () =>
      front.openFoundInCode(api, "/srv/example/api/packages/cart/a.ts", 4),
    );
    expect(harness.project!.key).toBe(api.key);
    expect(harness.revealed[3]).toMatchObject({
      instanceId: "ide-api",
      path: "/srv/example/api/packages/cart/a.ts",
      line: 4,
    });
  });

  test("a project whose IDE can't show here ends the request, leaving the file to the desktop editor", async () => {
    await act(async () => harness.setCanOpen(false));
    await act(async () =>
      front.openFoundInCode(feature, "/srv/example/feature/a.ts"),
    );
    expect(harness.project!.key).toBe(feature.key);
    expect(harness.code.desktop).toMatchObject({
      key: feature.key,
      path: "/srv/example/feature/a.ts",
      auto: false,
    });
    // Nothing waits: an IDE that can open later opens nothing by itself.
    await act(async () => harness.setCanOpen(true));
    expect(harness.opened).toEqual([feature.key]);
    expect(harness.revealed).toHaveLength(4);
  });

  test("a project no longer shown, or searched before its host reconnected, opens nothing", async () => {
    await act(async () =>
      front.openFoundInCode(project("gone"), "/srv/example/gone/a"),
    );
    expect(harness.code.note).toContain("no longer where World saw it");
    await act(async () =>
      front.openFoundInCode({ ...api, generation: 2 }, "/srv/example/api/a.ts"),
    );
    expect(harness.code.note).toContain("connection changed or went stale");
    expect(harness.opened).toEqual([feature.key]);
    expect(harness.revealed).toHaveLength(4);
  });

  test("a file stops waiting when its project's IDE is refused or fails to open", async () => {
    await act(async () =>
      front.openFoundInCode(nested, "/srv/example/api/packages/cart/a.ts", 4),
    );
    expect(harness.opened).toEqual([feature.key, nested.key]);
    await act(async () => harness.setFailed(true));
    // The IDE opened later, by hand, starts without the file.
    await act(async () => harness.setFailed(false));
    await act(async () => harness.setRunning([nested.key]));
    expect(harness.opened).toEqual([feature.key, nested.key]);
    expect(harness.revealed).toHaveLength(4);
  });

  test("unmounting Code leaves no project shown", async () => {
    await act(async () => root.unmount());
    expect(front.shownCodeProject()).toBeNull();
  });
}
