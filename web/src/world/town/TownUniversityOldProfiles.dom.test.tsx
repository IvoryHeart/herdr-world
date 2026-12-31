import { expect, test } from "bun:test";

/*
 * Profiles an earlier World saved have no `mcp_servers` (it came with the
 * University). World reads them with every field present, so Town's
 * University renders them, and the stored bodies stay as they were until a
 * profile is saved. Runs in its own process with happy-dom, so its globals
 * never reach other tests.
 */
if (process.env.HERDR_WORLD_UNIVERSITY_OLD_PROFILES_TEST !== "1") {
  test("Town's University renders profiles saved before MCP servers", async () => {
    const child = Bun.spawn([process.execPath, "test", import.meta.path], {
      env: { ...process.env, HERDR_WORLD_UNIVERSITY_OLD_PROFILES_TEST: "1" },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    if (code !== 0) throw new Error(`${stdout}\n${stderr}`);
    expect(code).toBe(0);
  }, 20_000);
} else {
  const { Window } = await import("happy-dom");
  const browser = new Window({ url: "http://localhost/" });
  for (const [key, value] of Object.entries({
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    Element: browser.Element,
    Node: browser.Node,
    Event: browser.Event,
    MouseEvent: browser.MouseEvent,
    KeyboardEvent: browser.KeyboardEvent,
    CustomEvent: browser.CustomEvent,
    MutationObserver: browser.MutationObserver,
    localStorage: browser.localStorage,
    sessionStorage: browser.sessionStorage,
    IS_REACT_ACT_ENVIRONMENT: true,
  }))
    Object.defineProperty(globalThis, key, { value, configurable: true });

  const { Database } = await import("bun:sqlite");
  const React = await import("react");
  const { act } = React;
  const { createRoot } = await import("react-dom/client");
  const { bridge } = await import("../../api");
  const { refreshProfiles } = await import("../agentProfiles");
  const { seededProfiles } = await import(
    "../../../../server/src/agent/profile-store"
  );
  const { readProfiles, worldProfilesMigration, writeProfiles } = await import(
    "../../../../server/src/storage/world-profiles"
  );
  const { TownUniversity } = await import("./TownUniversity");
  const { UniversityHarness } = await import(
    "../places/university/UniversityCards"
  );
  const { harnessSupports } = await import("../../../../shared/hostHarnesses");
  const { layoutTown, TOWN_SHAPES } = await import("./townLayout");

  test("stored profiles without mcp_servers read with it, render in the University, and are not rewritten", async () => {
    const db = new Database(":memory:");
    try {
      db.exec(
        "CREATE TABLE world_ids(id TEXT PRIMARY KEY NOT NULL CHECK(length(id)>0));",
      );
      db.exec(worldProfilesMigration);
      // World's store as an earlier World wrote it: no mcp_servers.
      const seeded = seededProfiles();
      writeProfiles(db, {
        ...seeded,
        profiles: seeded.profiles.map((profile) => {
          const body: Partial<typeof profile> = { ...profile };
          delete body.mcp_servers;
          return body as typeof profile;
        }),
      });
      const bodies = () =>
        new Map(
          (
            db.query("SELECT id,body FROM agent_profiles").all() as {
              id: string;
              body: string;
            }[]
          ).map((row) => [row.id, row.body]),
        );
      const old = bodies();
      expect(old.size).toBeGreaterThan(0);
      for (const body of old.values())
        expect(body).not.toContain("mcp_servers");

      const stored = readProfiles(db)!;
      for (const profile of stored.profiles) {
        expect(profile.mcp_servers).toEqual([]);
        expect(Array.isArray(profile.skills)).toBe(true);
        expect(Array.isArray(profile.tools)).toBe(true);
      }
      // Another write (an assignment) leaves the old bodies as they were.
      writeProfiles(db, {
        ...stored,
        revision: stored.revision + 1,
        assignments: [
          {
            connection_id: "conn-a",
            terminal_id: "term-1",
            profile_id: stored.profiles[0]!.id,
          },
        ],
      });
      expect(bodies()).toEqual(old);

      // The browser reads World's profiles; Town's University renders them.
      const errors: unknown[] = [];
      const consoleError = console.error;
      console.error = (...args: unknown[]) => errors.push(args);
      (bridge as { call: unknown }).call = async (method: string) =>
        method === "world.profiles.get" ? stored : {};
      await refreshProfiles();
      const { layout } = layoutTown(
        {
          hosts: [{ key: "a", displayOrder: 0 }],
          rooms: [{ key: "a/0", hostKey: "a", order: 0, deskKeys: ["a/0/0"] }],
        },
        TOWN_SHAPES.wide,
      );
      const element = document.createElement("div");
      document.body.append(element);
      const view = createRoot(element as unknown as Element);
      try {
        await act(async () => view.render(<TownUniversity layout={layout} />));
      } finally {
        console.error = consoleError;
      }
      expect(errors).toEqual([]);
      expect(element.textContent).toContain(
        `${stored.profiles.length} saved agents`,
      );
      await act(async () => view.unmount());

      // Its harness's panel lists them with their servers read as none.
      const harness = stored.profiles[0]!.harness;
      const row = {
        harness,
        readiness: null,
        state: "ready" as const,
        supports: harnessSupports(harness),
        skills: [],
        servers: [
          {
            name: "github",
            transport: "stdio" as const,
            scope: "user" as const,
            state: "enabled" as const,
          },
        ],
      };
      const panel = document.createElement("div");
      document.body.append(panel);
      const panelRoot = createRoot(panel as unknown as Element);
      console.error = (...args: unknown[]) => errors.push(args);
      try {
        await act(async () =>
          panelRoot.render(
            <UniversityHarness
              host={{
                connection_id: "conn-a",
                generation: 1,
                read_at: 1,
                harnesses: [row],
              }}
              row={row}
              profiles={stored.profiles}
              world={{ spaces: [], hosts: [] } as never}
              onHired={() => {}}
              onCollege={() => {}}
            />,
          ),
        );
      } finally {
        console.error = consoleError;
      }
      expect(errors).toEqual([]);
      const same = stored.profiles.filter((each) => each.harness === harness);
      expect(same.length).toBeGreaterThan(0);
      for (const each of same) expect(panel.textContent).toContain(each.name);
      expect(panel.textContent).toContain("github");
      expect(panel.textContent).toContain("Not used by a saved agent");
      await act(async () => panelRoot.unmount());
    } finally {
      db.close();
    }
  });
}
