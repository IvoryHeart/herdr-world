import { expect, test } from "bun:test";

/*
 * The desktop default (world-view design D13) with an injected probe: the
 * root, unknown paths and invalid views open the World view on the desktop
 * layout when the hardware WebGL2 probe passes, and Town otherwise and on
 * phones; the decision is made once per page load.
 */
if (process.env.WORLD_OPENS_FIRST_DOM !== "1") {
  test("the root opens the World view on a desktop with hardware WebGL2, Town otherwise", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, WORLD_OPENS_FIRST_DOM: "1" },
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
  }, 15_000);
} else {
  const { initializeLayoutPreferences, updateLayoutPreferences } = await import(
    "../../layoutPreferences"
  );
  const { setIslesProbe } = await import("../../world/isles/probe");
  const {
    parseWorldView,
    resetDefaultWorldView,
    worldPathNeedsCanonical,
    worldViewFromPath,
  } = await import("../../world/worldViewRouting");

  initializeLayoutPreferences();
  let asked = 0;
  const probe = (passes: boolean) =>
    setIslesProbe(() => {
      asked++;
      return passes;
    });
  const fresh = (mode: "desktop" | "mobile", passes: boolean) => {
    updateLayoutPreferences({ mode });
    probe(passes);
    resetDefaultWorldView();
    asked = 0;
  };

  test("on the desktop with hardware WebGL2 the root, unknown paths and invalid views open the World view", () => {
    fresh("desktop", true);
    expect(worldViewFromPath("/")).toBe("world");
    expect(worldViewFromPath("/somewhere")).toBe("world");
    expect(parseWorldView(null)).toBe("world");
    expect(parseWorldView("legacy-world")).toBe("world");
    expect(worldPathNeedsCanonical("/")).toBe(true);
    // Named and retired views still open what they name.
    expect(worldViewFromPath("/town")).toBe("town");
    expect(worldViewFromPath("/office")).toBe("town");
    expect(worldViewFromPath("/board")).toBe("board");
    expect(worldViewFromPath("/world")).toBe("world");
    // One probe for the page load.
    expect(asked).toBe(1);
  });

  test("the decision holds for the page load: a later layout or probe never switches it", () => {
    fresh("desktop", true);
    expect(worldViewFromPath("/")).toBe("world");
    updateLayoutPreferences({ mode: "mobile" });
    probe(false);
    expect(worldViewFromPath("/")).toBe("world");
  });

  test("without hardware WebGL2 the root opens Town", () => {
    fresh("desktop", false);
    expect(worldViewFromPath("/")).toBe("town");
    expect(parseWorldView(null)).toBe("town");
    expect(worldViewFromPath("/world")).toBe("world");
  });

  test("on the phone layout the root opens Town, and no probe runs", () => {
    fresh("mobile", true);
    expect(worldViewFromPath("/")).toBe("town");
    expect(worldViewFromPath("/somewhere")).toBe("town");
    expect(asked).toBe(0);
    // By address it is still there (design D14).
    expect(worldViewFromPath("/world")).toBe("world");
  });
}
