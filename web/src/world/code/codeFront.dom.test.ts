import { expect, test } from "bun:test";

if (process.env.CODE_FRONT_DOM !== "1") {
  test("Code tells World's search its project and opens its files in an isolated React DOM", async () => {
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
  const { takeCodeOpen } = await import("./codeOpenRequest");

  const api = "local\u0000/srv/example/api";
  const feature = "local\u0000/srv/example/feature";
  let show: (key: string) => void = () => {};
  function CodeStage() {
    const [chosen, setChosen] = useState<string | null>(null);
    show = setChosen;
    front.useShownCodeProject(chosen ?? api);
    return null;
  }

  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(createElement(CodeStage)));

  test("search reads the project Code displays, its fallback included", async () => {
    expect(front.shownCodeProject()).toBe(api);
    await act(async () => show(feature));
    expect(front.shownCodeProject()).toBe(feature);
  });

  test("a found file asks Code to open it at the line on the search's connection and generation", () => {
    front.openInCode(
      { connectionId: "local", generation: 3 },
      "/srv/example/feature/src/cart.ts",
      12,
    );
    expect(takeCodeOpen()).toEqual({
      connectionId: "local",
      generation: 3,
      path: "/srv/example/feature/src/cart.ts",
      line: 12,
      label: "cart.ts:12",
    });
  });

  test("a found file without a line opens at its start", () => {
    front.openInCode(
      { connectionId: "local", generation: 3 },
      "/srv/example/api/a.ts",
    );
    expect(takeCodeOpen()).toEqual({
      connectionId: "local",
      generation: 3,
      path: "/srv/example/api/a.ts",
      label: "a.ts",
    });
  });

  test("unmounting Code leaves no project shown", async () => {
    await act(async () => root.unmount());
    expect(front.shownCodeProject()).toBeNull();
  });
}
