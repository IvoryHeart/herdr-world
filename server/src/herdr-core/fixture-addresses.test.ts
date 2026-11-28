import { expect, test } from "bun:test";
import { defaultGuiSettings } from "../config/gui-settings";
import { CoreOperationFence } from "./fence";
import { createCoreFixture, CORE_FIXTURE_CONNECTION_ID } from "./fixture";
import { createCoreHostRuntime } from "./host-runtime";
import { coreWorld, until } from "./testing/core-world";

test("the alphabet preview admits reviewer at t1b, its Terminal and its Files under the original generation", async () => {
  const w = await coreWorld();
  const fixture = createCoreFixture(() => w.service);
  try {
    await expect(fixture.start("unknown")).rejects.toThrow("scenario");
    expect(await fixture.start("alphabet")).toMatchObject({
      running: true,
      terminals: 13,
    });
    await until(
      () => w.core.manager.status(CORE_FIXTURE_CONNECTION_ID).state === "ready",
    );
    const lease = w.lease(CORE_FIXTURE_CONNECTION_ID);
    expect(lease.runtime.core.terminal("t19")).toMatchObject({
      name: "alphabet-boundary",
    });
    expect(lease.runtime.core.terminal("t1b")).toMatchObject({
      name: "reviewer",
      remote: false,
      state: "live",
    });
    const rows = await w.rows(CORE_FIXTURE_CONNECTION_ID);
    const pane = rows.panes.find((p) => p.pane_id === "t1b")!;
    expect(pane).toBeDefined();
    const host = createCoreHostRuntime({
      lease,
      host: null,
      readSettings: async () => defaultGuiSettings(),
    });
    expect(
      await host.operations.readTerminal({ pane_id: "t1b" }),
    ).toMatchObject({ read: { pane_id: "t1b", source: "screen" } });
    const paint: string[] = [];
    const watch = await lease.runtime.watchTerminal(
      CoreOperationFence.admit(lease, "t1b"),
      {
        resize() {},
        data(bytes) {
          paint.push(new TextDecoder().decode(bytes));
        },
        close() {},
      },
    );
    expect(watch.terminal.address).toBe("t1b");
    expect(paint.join("")).toContain("Reviewing the merge plan");
    watch.detach();
    const subject = {
      connectionId: CORE_FIXTURE_CONNECTION_ID,
      generation: lease.generation,
      paneId: "t1b",
      terminalId: "t1b",
      sessionFingerprint: null,
    };
    const binding = await host.agentWorktree.get(subject, { refresh: true });
    expect(binding.state).toBe("resolved");
    const listed = (await host.files.listWorkspaceFiles({
      workspace_id: pane.workspace_id,
      agent_worktree: {
        subject,
        revision: binding.revision,
        candidateId: binding.selectedCandidateId,
      },
    })) as { entries?: Array<{ name: string }> };
    expect(listed.entries?.map((e) => e.name)).toContain("README.md");
    await expect(
      host.agentWorktree.get(
        { ...subject, connectionId: "other-core" },
        { refresh: true },
      ),
    ).rejects.toThrow();
    await expect(
      host.agentWorktree.get(
        { ...subject, generation: lease.generation + 1 },
        { refresh: true },
      ),
    ).rejects.toThrow();
    const fence = CoreOperationFence.admit(lease, "t1b");
    expect(fence.connectionId).toBe(CORE_FIXTURE_CONNECTION_ID);
    fixture.kill();
    await until(() => !lease.isCurrent());
    expect(() => fence.check("dispatch")).toThrow();
    await expect(
      host.operations.readTerminal({ pane_id: "t1b" }),
    ).rejects.toThrow();
    await fixture.start("alphabet");
    await until(
      () => w.core.manager.status(CORE_FIXTURE_CONNECTION_ID).state === "ready",
    );
    expect(w.lease(CORE_FIXTURE_CONNECTION_ID).generation).not.toBe(
      lease.generation,
    );
    expect(
      w.lease(CORE_FIXTURE_CONNECTION_ID).runtime.core.terminal("t1b")?.name,
    ).toBe("reviewer");
  } finally {
    await fixture.remove();
    await w.dispose();
  }
});

test("Start changes only the owned fixture when switching to the alphabet scenario", async () => {
  const w = await coreWorld();
  const fixture = createCoreFixture(() => w.service);
  try {
    await fixture.start();
    await until(
      () => w.core.manager.status(CORE_FIXTURE_CONNECTION_ID).state === "ready",
    );
    expect(
      w.lease(CORE_FIXTURE_CONNECTION_ID).runtime.core.terminal("t1")?.name,
    ).toBe("reviewer");
    await fixture.start("alphabet");
    await until(
      () => w.core.manager.status(CORE_FIXTURE_CONNECTION_ID).state === "ready",
    );
    expect(
      w.lease(CORE_FIXTURE_CONNECTION_ID).runtime.core.terminal("t1b")?.name,
    ).toBe("reviewer");
    expect(
      w.lease(CORE_FIXTURE_CONNECTION_ID).runtime.core.terminal("t1"),
    ).toBeUndefined();
  } finally {
    await fixture.remove();
    await w.dispose();
  }
});

/** Each room as World shows it: its name, how it was named, and its desks. */
async function roomsOf(w: Awaited<ReturnType<typeof coreWorld>>) {
  const rows = await w.rows(CORE_FIXTURE_CONNECTION_ID);
  const names = new Map(
    rows.panes.map((pane) => [pane.pane_id, pane.label ?? pane.pane_id]),
  );
  return rows.workspaces.map((row) => [
    row.label,
    row.label_derived_from ?? null,
    rows.panes
      .filter((pane) => pane.workspace_id === row.workspace_id)
      .map((pane) => names.get(pane.pane_id)),
  ]);
}

test("the preview's rooms are Herdr's shared layout; unnamed spaces read as their folders", async () => {
  const w = await coreWorld();
  const fixture = createCoreFixture(() => w.service);
  try {
    await fixture.start();
    await until(
      () => w.core.manager.status(CORE_FIXTURE_CONNECTION_ID).state === "ready",
    );
    expect(await roomsOf(w)).toEqual([
      // The floating sub-agent shows with its space; a linked machine's
      // terminal and the app's mods are not World's desks.
      ["web", null, ["reviewer", "builder", "tests", "scout"]],
      ["api", "folder", ["api-agent"]],
      ["docs", "folder", ["docs-agent"]],
      ["infra", "folder", ["infra-agent"]],
      // Two worktrees in one space, as the document says.
      ["crew", null, ["crew-1", "crew-2"]],
      // Not in the document: each its folder's room, in address order.
      ["example", "folder", ["preview-server", "fixture-shell"]],
      ["example-repo", "folder", ["helper"]],
    ]);
    const rows = await w.rows(CORE_FIXTURE_CONNECTION_ID);
    expect(
      rows.tabs
        .filter((tab) => tab.workspace_id === "hc:space:fx-web")
        .map((tab) => tab.label),
    ).toEqual(["review", "research"]);

    // Herdr's app renames the space and moves scout; World follows on the
    // same connection, without reconnecting.
    const generation = w.lease(CORE_FIXTURE_CONNECTION_ID).generation;
    fixture.editLayout("rename");
    fixture.editLayout("move");
    await until(async () => (await roomsOf(w))[0]?.[0] === "web app");
    await until(
      async () =>
        ((await roomsOf(w))[2]?.[2] as string[] | undefined)?.includes(
          "scout",
        ) === true,
    );
    expect((await roomsOf(w)).slice(0, 3)).toEqual([
      ["web app", null, ["reviewer", "builder", "tests"]],
      ["api", "folder", ["api-agent"]],
      // Desks list in address order; the space keeps its derived name.
      ["docs", "folder", ["scout", "docs-agent"]],
    ]);
    expect(w.lease(CORE_FIXTURE_CONNECTION_ID).generation).toBe(generation);
  } finally {
    await fixture.remove();
    await w.dispose();
  }
});

test.each(["no-layout", "no-layout-windows"])(
  "%s: distinct crew worktrees are distinct folder rooms despite shared labels",
  async (scenario) => {
    const w = await coreWorld();
    const fixture = createCoreFixture(() => w.service);
    try {
      await fixture.start(scenario);
      await until(
        () =>
          w.core.manager.status(CORE_FIXTURE_CONNECTION_ID).state === "ready",
      );
      const rooms = await roomsOf(w);
      expect(rooms).toContainEqual(["crew-1", "folder", ["crew-1"]]);
      expect(rooms).toContainEqual(["crew-2", "folder", ["crew-2"]]);
      // Every room is a folder's: shared labels and captions never group.
      for (const [, derived] of rooms) expect(derived).toBe("folder");
      if (scenario === "no-layout-windows") {
        const rows = await w.rows(CORE_FIXTURE_CONNECTION_ID);
        expect(rows.workspaces.map((room) => room.cwd)).toEqual(
          expect.arrayContaining([
            String.raw`C:\Projects\crew-1`,
            String.raw`\\server.example\share\crew-2`,
          ]),
        );
      }
      expect(() => fixture.editLayout("rename")).toThrow("no shared layout");
    } finally {
      await fixture.remove();
      await w.dispose();
    }
  },
);
