import { readRuntimeSnapshot } from "../adapters/runtime-ports";
import { herdrRuntimeFixture } from "../adapters/testing/runtime";
import { describe, expect, test } from "bun:test";
import type { ConnectionStatus } from "../connections/types";
import { WorldSnapshotService } from "./snapshot";

type Runtime = ReturnType<typeof herdrRuntimeFixture>;

function status(
  id: string,
  state: ConnectionStatus["state"] = "ready",
  generation = 1,
): ConnectionStatus {
  return {
    id,
    label: id.toUpperCase(),
    source: id === "local" ? "startup-config" : "saved-profile",
    is_default: id === "local",
    state,
    generation,
    ...(state === "error" ? { error: { message: "host unavailable" } } : {}),
  };
}

function runtime(label: string): Runtime {
  return {
    ...herdrRuntimeFixture({
      async call(method) {
        if (method === "workspace.list") {
          return {
            workspaces: [
              {
                workspace_id: "shared-workspace",
                label: `${label} workspace`,
              },
            ],
          };
        }
        if (method === "tab.list") {
          return {
            tabs: [
              {
                tab_id: "shared-tab",
                workspace_id: "shared-workspace",
                label: `${label} tab`,
              },
            ],
          };
        }
        if (method === "pane.list") {
          return {
            panes: [
              {
                pane_id: "shared-pane",
                terminal_id: "shared-terminal",
                workspace_id: "shared-workspace",
                tab_id: "shared-tab",
                agent: "codex",
              },
            ],
          };
        }
        if (method === "agent.list") return { agents: [] };
        throw new Error(`unexpected method: ${method}`);
      },
    }),
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("WorldSnapshotService", () => {
  for (const kind of [undefined, "activity"] as const) {
    test(`Q04 baseline: ${kind ? "activity-dirtied reads are published" : "topology-dirtied reads are rejected"} and follow-up reads progress until clean`, async () => {
      const reads = [deferred<unknown>(), deferred<unknown>()];
      const started = [deferred<void>(), deferred<void>()];
      const invalidated = [deferred<void>(), deferred<void>()];
      const host = runtime("Before event");
      const call = host.herdr.call;
      let workspaceReads = 0;
      let notifications = 0;
      host.herdr.call = async (method) => {
        if (method === "workspace.list") {
          const index = workspaceReads++;
          if (index < reads.length) {
            started[index]!.resolve();
            return reads[index]!.promise;
          }
          return {
            workspaces: [
              { workspace_id: "shared-workspace", label: "After event" },
            ],
          };
        }
        return call(method);
      };
      const service = new WorldSnapshotService<Runtime>(
        {
          list: () => [status("alpha")],
          readyRuntimeLease: (connectionId) => ({
            connectionId,
            generation: 1,
            runtime: host,
            isCurrent: () => true,
          }),
        },
        () => 1,
        () => invalidated[notifications++]?.resolve(),
      );

      for (let index = 0; index < reads.length; index++) {
        const pending = service.snapshot();
        await started[index]!.promise;
        // Events continue during both the original and the follow-up read.
        service.invalidate("alpha", kind);
        service.invalidate("alpha", kind);
        reads[index]!.resolve({
          workspaces: [
            { workspace_id: "shared-workspace", label: "Before event" },
          ],
        });
        const dirty = await pending;
        expect(dirty.connections[0]).toMatchObject(
          kind
            ? {
                state: "ready",
                generation: 1,
                actionable: true,
                snapshot: { workspaces: [{ label: "Before event" }] },
              }
            : {
                state: "ready",
                generation: 1,
                actionable: false,
                snapshot: null,
                snapshot_generation: null,
                snapshot_error: "observation changed during snapshot",
              },
        );
        if (!kind) await invalidated[index]!.promise;
        expect(workspaceReads).toBe(index + 1);
      }

      // Once topology settles, the next requested read restores authority.
      const reconciled = await service.snapshot();
      expect(workspaceReads).toBe(3);
      expect(reconciled.connections[0]).toMatchObject({
        stale: false,
        actionable: true,
        snapshot: { workspaces: [{ label: "After event" }] },
      });
      await service.snapshot();
      expect(workspaceReads).toBe(3);
    });
  }

  for (const kind of [undefined, "activity"] as const) {
    test(`Q04 recovery: ${kind ?? "topology"} events preserve follow-up progress after closure`, async () => {
      const host = runtime("Retained");
      const service = new WorldSnapshotService<Runtime>(
        {
          list: () => [status("alpha")],
          readyRuntimeLease: (connectionId) => ({
            connectionId,
            generation: 1,
            runtime: host,
            isCurrent: () => true,
          }),
        },
        () => 1,
      );
      const before = await service.snapshot();
      const raw = await readRuntimeSnapshot(host.operations);
      let gate: {
        started: ReturnType<typeof deferred<void>>;
        release: ReturnType<typeof deferred<void>>;
      };
      let reads = 0;
      service.readWith(async () => {
        reads++;
        const held = gate;
        held.started.resolve();
        await held.release.promise;
        return raw;
      });
      const hold = () =>
        (gate = { started: deferred<void>(), release: deferred<void>() });
      service.expire("alpha");
      hold();
      const oldRead = service.snapshot();
      await gate!.started.promise;
      service.invalidate("alpha", "subscription-closed");
      const closed = await service.snapshot();
      expect(closed.connections[0]).toMatchObject({
        stale: true,
        actionable: false,
        snapshot: before.connections[0]!.snapshot,
      });
      expect(reads).toBe(1);
      service.invalidate("alpha", "subscription-ready");
      gate!.release.resolve();
      expect((await oldRead).connections[0]!.actionable).toBe(false);
      for (let index = 0; index < 2; index++) {
        hold();
        const pending = service.snapshot();
        await gate!.started.promise;
        service.invalidate("alpha", kind);
        service.invalidate("alpha", kind);
        gate!.release.resolve();
        const result = await pending;
        expect(result.connections[0]!.actionable).toBe(kind === "activity");
        expect(result.connections[0]!.snapshot).toEqual(
          before.connections[0]!.snapshot,
        );
      }
      hold();
      const clean = service.snapshot();
      await gate!.started.promise;
      gate!.release.resolve();
      expect((await clean).connections[0]).toMatchObject({
        stale: false,
        actionable: true,
      });
      expect(reads).toBe(4);
      await service.snapshot();
      expect(reads).toBe(4);
    });
  }

  test("Q04 recovery: closure fences a cached reply gathered before publication", async () => {
    let generation = 1;
    const host = runtime("Retained");
    const service = new WorldSnapshotService<Runtime>({
      list: () => [status("alpha", "ready", generation)],
      readyRuntimeLease: (connectionId) => ({
        connectionId,
        generation,
        runtime: host,
        isCurrent: () => true,
      }),
    });
    await service.snapshot();
    const started = deferred<void>();
    const release = deferred<void>();
    service.publishWith({
      values: async () => {
        started.resolve();
        await release.promise;
        return {};
      },
    });
    const pending = service.snapshot();
    await started.promise;
    service.invalidate("alpha", "subscription-closed");
    release.resolve();
    expect((await pending).connections[0]).toMatchObject({
      stale: true,
      actionable: false,
    });
    // A replacement generation is independent of the retired stream's barrier.
    generation++;
    expect((await service.snapshot()).connections[0]).toMatchObject({
      generation: 2,
      stale: false,
      actionable: true,
    });
  });

  test("fresh observers run once per admitted host read, never for cache, invalidation or retirement", async () => {
    let now = 1,
      current = true;
    const observed: unknown[][] = [];
    const host = runtime("Synthetic");
    const paneRead = host.herdr.call;
    let duringRead = () => {};
    host.herdr.call = async (method) => {
      duringRead();
      if (method === "agent.list")
        return {
          agents: [
            {
              pane_id: "shared-pane",
              terminal_id: "shared-terminal",
              agent: "codex",
              state_change_seq: 11,
            },
          ],
        };
      return paneRead(method);
    };
    const service = new WorldSnapshotService<Runtime>(
      {
        list: () => [status("alpha")],
        readyRuntimeLease: (connectionId) => ({
          connectionId,
          generation: 1,
          runtime: host,
          isCurrent: () => current,
        }),
      },
      () => now,
      undefined,
      undefined,
      undefined,
      (connectionId, generation, panes, at, agents) =>
        observed.push([connectionId, generation, panes, at, agents]),
    );
    await service.snapshot();
    expect(observed).toHaveLength(1);
    expect(observed[0]!.slice(0, 2)).toEqual(["alpha", 1]);
    expect(observed[0]![3]).toBe(1);
    expect(observed[0]![4]).toEqual([
      expect.objectContaining({
        state_change_seq: 11,
        terminal_id: "shared-terminal",
      }),
    ]);
    await service.snapshot();
    expect(observed).toHaveLength(1);
    now = 20_000;
    duringRead = () => {
      service.invalidate("alpha");
    };
    await service.snapshot();
    expect(observed).toHaveLength(1);
    current = false;
    await service.snapshot();
    expect(observed).toHaveLength(1);
  });

  test("expired catalogue observations admit ordinary transport work between hosts", async () => {
    const ids = Array.from({ length: 64 }, (_, index) => `synthetic-${index}`);
    const host = runtime("Synthetic");
    let now = 0;
    const service = new WorldSnapshotService<Runtime>(
      {
        list: () => ids.map((id) => status(id)),
        readyRuntimeLease: (connectionId) => ({
          connectionId,
          generation: 1,
          runtime: host,
          isCurrent: () => true,
        }),
      },
      () => now,
    );
    await service.snapshot();
    now = 20_000;
    let controlRan = false;
    const control = setImmediate(() => {
      controlRan = true;
    });
    try {
      const result = await service.snapshot();
      expect(controlRan).toBe(true);
      expect(
        result.connections.map((connection) => connection.connection_id),
      ).toEqual(ids);
      expect(
        result.connections.every(
          (connection) =>
            connection.actionable && connection.snapshot?.panes.length === 1,
        ),
      ).toBe(true);
    } finally {
      clearImmediate(control);
    }
  });

  test("a host retired during its construction turn cannot publish actionable topology", async () => {
    let current = true;
    const host = runtime("Synthetic");
    const construction = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    const service = new WorldSnapshotService<Runtime>(
      {
        list: () => [status("synthetic")],
        readyRuntimeLease: (connectionId) => ({
          connectionId,
          generation: 1,
          runtime: host,
          isCurrent: () => current,
        }),
      },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      () => {
        construction.resolve();
        return resume.promise;
      },
    );
    const pending = service.snapshot();
    try {
      await construction.promise;
      current = false;
      resume.resolve();
      const result = await pending;
      expect(result.connections[0]?.actionable).toBe(false);
      expect(result.connections[0]?.snapshot).toBe(null);
    } finally {
      resume.resolve();
    }
  });

  test("32-host catalogue preserves healthy background progress with three stalled priority owners", async () => {
    const ids = Array.from(
      { length: 32 },
      (_, index) => `synthetic-host-${index}`,
    );
    const stalledIds = new Set(ids.slice(0, 3));
    const release = deferred<void>();
    const healthyFinished = deferred<void>();
    const started: string[] = [];
    const finished = new Set<string>();
    let active = 0;
    let maximumActive = 0;
    const workspaces = Array.from({ length: 514 }, (_, index) => ({
      workspace_id: `space-${index}`,
      label: `Synthetic space ${index}`,
    }));
    const tabs = workspaces.map(({ workspace_id }) => ({
      workspace_id,
      tab_id: `tab-${workspace_id}`,
    }));
    const panes = tabs.flatMap(({ workspace_id, tab_id }) =>
      Array.from({ length: 17 }, (_, index) => ({
        workspace_id,
        tab_id,
        pane_id: `pane-${workspace_id}-${index}`,
        terminal_id: `terminal-${workspace_id}-${index}`,
        agent: "codex",
        agent_status: "idle",
      })),
    );
    const service = new WorldSnapshotService<Runtime>({
      list: () => ids.map((id) => status(id)),
      readyRuntimeLease: (id) => ({
        connectionId: id,
        generation: 1,
        isCurrent: () => true,
        runtime: {
          ...herdrRuntimeFixture({
            async call(method) {
              if (method === "workspace.list") {
                started.push(id);
                active++;
                maximumActive = Math.max(maximumActive, active);
              }
              if (stalledIds.has(id)) await release.promise;
              const result =
                method === "workspace.list"
                  ? { workspaces }
                  : method === "tab.list"
                    ? { tabs }
                    : method === "pane.list"
                      ? { panes }
                      : await runtime(id).herdr.call(method);
              if (method === "agent.list") {
                active--;
                finished.add(id);
                if (
                  ids
                    .filter((candidate) => !stalledIds.has(candidate))
                    .every((candidate) => finished.has(candidate))
                )
                  healthyFinished.resolve();
              }
              return result;
            },
          }),
        },
      }),
    });
    const pending = service.snapshot({
      priority_connection_ids: ids.slice(0, 8),
    });
    try {
      await healthyFinished.promise;
      expect(maximumActive).toBeLessThanOrEqual(4);
      expect(started).toHaveLength(32);
      expect(new Set(started).size).toBe(32);
      expect(finished.size).toBe(29);
      expect([...stalledIds].some((id) => finished.has(id))).toBe(false);
    } finally {
      release.resolve();
      await pending;
    }
    const result = await service.snapshot({
      priority_connection_ids: ids.slice(0, 8),
    });
    expect(result.connections).toHaveLength(32);
    expect(
      new Set(result.connections.map((connection) => connection.connection_id))
        .size,
    ).toBe(32);
    expect(
      result.connections.every(
        (connection) => connection.actionable && !connection.stale,
      ),
    ).toBe(true);
    expect(started).toHaveLength(32);
    for (const connection of result.connections) {
      expect(connection.snapshot?.workspaces).toHaveLength(512);
      expect(connection.snapshot?.panes).toHaveLength(4096);
      expect(connection.snapshot?.coverage).toMatchObject({
        workspaces: 514,
        tabs: 514,
        panes: 8738,
        agent_panes: 8738,
      });
    }
  });
  test("completion of the open owner releases the fourth slot to healthy background work", async () => {
    const ids = ["open", "stalled-0", "stalled-1", "stalled-2", "healthy"];
    const stalled = deferred<void>();
    const open = deferred<void>();
    const started: string[] = [];
    const healthyStarted = deferred<void>();
    const service = new WorldSnapshotService<Runtime>({
      list: () => ids.map((id) => status(id)),
      readyRuntimeLease: (id) => ({
        connectionId: id,
        generation: 1,
        isCurrent: () => true,
        runtime: {
          ...herdrRuntimeFixture({
            async call(method) {
              if (method === "workspace.list") {
                started.push(id);
                if (id === "healthy") healthyStarted.resolve();
              }
              if (id === "open") await open.promise;
              else if (id.startsWith("stalled")) await stalled.promise;
              return runtime(id).herdr.call(method);
            },
          }),
        },
      }),
    });
    const pending = service.snapshot({ priority_connection_ids: ["open"] });
    try {
      expect(started).toEqual(ids.slice(0, 4));
      open.resolve();
      // Observe actual admission across the cooperative task turn while all
      // stalled peers remain held; microtask draining is no longer sufficient.
      await healthyStarted.promise;
      expect(started).toContain("healthy");
    } finally {
      open.resolve();
      stalled.resolve();
      await pending;
    }
    await healthyStarted.promise;
  });
  test("repeated priority invalidations rotate initial admissions and preserve background progress without refetching cached hosts", async () => {
    const ids = Array.from({ length: 8 }, (_, index) => `host-${index}`);
    const priorityIds = ids.slice(0, 5);
    let now = 0;
    let release = deferred<void>();
    const started: string[] = [];
    const initialPriorities = new Set<string>();
    const initialBackground = new Set<string>();
    const values = new Map(
      ids.map((id) => [
        id,
        {
          ...herdrRuntimeFixture({
            async call(method: string) {
              if (method === "workspace.list") started.push(id);
              await release.promise;
              return runtime(id).herdr.call(method);
            },
          }),
        },
      ]),
    );
    const service = new WorldSnapshotService<Runtime>(
      {
        list: () => ids.map((id) => status(id)),
        readyRuntimeLease: (id) => ({
          connectionId: id,
          generation: 1,
          runtime: values.get(id)!,
          isCurrent: () => true,
        }),
      },
      () => now,
    );
    for (let round = 0; round < ids.length; round++) {
      started.length = 0;
      release = deferred<void>();
      now += 16_000;
      for (const id of priorityIds) service.invalidate(id);
      const first = service.snapshot({ priority_connection_ids: priorityIds });
      const overlapping = service.snapshot({
        priority_connection_ids: [...priorityIds].reverse(),
      });
      try {
        expect(started).toHaveLength(4);
        const foreground = started.filter((id) => priorityIds.includes(id));
        const background = started.filter((id) => !priorityIds.includes(id));
        expect(foreground).toHaveLength(3);
        expect(background).toHaveLength(1);
        for (const id of foreground) initialPriorities.add(id);
        for (const id of background) initialBackground.add(id);
      } finally {
        release.resolve();
        await Promise.all([first, overlapping]);
      }
      expect(started).toHaveLength(ids.length);
      expect(new Set(started).size).toBe(ids.length);
      await service.snapshot({ priority_connection_ids: priorityIds });
      expect(started).toHaveLength(ids.length);
    }
    expect(initialPriorities.size).toBe(priorityIds.length);
    expect(initialBackground.size).toBe(ids.length - priorityIds.length);
  });
  test.each([
    null,
    "alpha",
    [""],
    [3],
    Array.from({ length: 129 }, (_, index) => `host-${index}`),
  ])(
    "rejects malformed or unbounded host scheduling hints before acquiring leases: %j",
    async (hint) => {
      let acquired = 0;
      const service = new WorldSnapshotService<Runtime>({
        list: () => [
          status("alpha"),
          status("beta"),
          ...Array.from({ length: 129 }, (_, index) => status(`host-${index}`)),
        ],
        readyRuntimeLease: () => {
          acquired++;
          return null;
        },
      });
      await expect(
        service.snapshot({ priority_connection_ids: hint }),
      ).rejects.toThrow();
      expect(acquired).toBe(0);
    },
  );

  test("deleted host hints do not prevent healthy aggregate observation", async () => {
    const acquired: string[] = [];
    const service = new WorldSnapshotService<Runtime>({
      list: () => [status("healthy")],
      readyRuntimeLease: (id) => {
        acquired.push(id);
        return {
          connectionId: id,
          generation: 1,
          runtime: runtime(id),
          isCurrent: () => true,
        };
      },
    });
    const result = await service.snapshot({
      priority_connection_ids: ["deleted", "healthy"],
      priorities: [
        { connection_id: "deleted", workspace_id: "shared-workspace" },
      ],
    });
    expect(acquired).toEqual(["healthy"]);
    expect(result.connections[0]?.snapshot?.workspaces).toHaveLength(1);
  });

  test("overlapping browser priorities only promote queued owners", async () => {
    const ids = ["hold-a", "hold-b", "hold-c", "hold-d", "background", "open"];
    const release = deferred<void>();
    const admitted = deferred<void>();
    const hosts = new Map(
      ids.map((id) => [
        id,
        {
          ...herdrRuntimeFixture({
            async call(method: string) {
              if (
                method === "workspace.list" &&
                (id === "open" || id === "background")
              )
                admitted.resolve();
              if (id.startsWith("hold-")) await release.promise;
              return runtime(id).herdr.call(method);
            },
          }),
        },
      ]),
    );
    const service = new WorldSnapshotService<Runtime>({
      list: () => ids.map((id) => status(id)),
      readyRuntimeLease: (id) => ({
        connectionId: id,
        generation: 1,
        runtime: hosts.get(id)!,
        isCurrent: () => true,
      }),
    });
    const first = service.snapshot();
    const tabA = service.snapshot({ priority_connection_ids: ["open"] });
    const tabB = service.snapshot({ priority_connection_ids: ["hold-a"] });
    // Inspect admission through actual reads, not private queue internals.
    const starts: string[] = [];
    for (const id of ["open", "background"]) {
      const host = hosts.get(id)!;
      const call = host.herdr.call;
      host.herdr.call = async (method) => {
        if (method === "workspace.list") starts.push(id);
        return call(method);
      };
    }
    release.resolve();
    await admitted.promise;
    await Promise.all([first, tabA, tabB]);
    expect(starts).toEqual(["open", "background"]);
  });

  test("several open-context hosts are scheduled before stalled peers while retaining bounded background work", async () => {
    const ids = Array.from({ length: 12 }, (_, index) => `host-${index}`);
    const priorityIds = ids.slice(8);
    const release = deferred<void>();
    const started: string[] = [];
    const values = new Map(
      ids.map((id) => [
        id,
        {
          ...herdrRuntimeFixture({
            async call(method: string) {
              if (method === "workspace.list") started.push(id);
              await release.promise;
              return runtime(id).herdr.call(method);
            },
          }),
        },
      ]),
    );
    const service = new WorldSnapshotService<Runtime>({
      list: () => ids.map((id) => status(id)),
      readyRuntimeLease: (id) => ({
        connectionId: id,
        generation: 1,
        runtime: values.get(id)!,
        isCurrent: () => true,
      }),
    });
    const pending = service.snapshot({
      priority_connection_ids: [...priorityIds, priorityIds[0]],
    });
    try {
      expect(started).toHaveLength(4);
      expect(
        started.filter((id) => priorityIds.includes(id)).length,
      ).toBeGreaterThanOrEqual(2);
      expect(started.some((id) => !priorityIds.includes(id))).toBe(true);
    } finally {
      release.resolve();
      const result = await pending;
      expect(result.connections).toHaveLength(12);
      expect(new Set(started).size).toBe(12);
      expect(started).toHaveLength(12);
    }
  });
  test("reserves all watched panes and ancestry beyond ordinary bounds", async () => {
    const panes = Array.from({ length: 4_224 }, (_, index) => ({
      pane_id: `pane-${index}`,
      terminal_id: `terminal-${index}`,
      workspace_id: `workspace-${index}`,
      tab_id: `tab-${index}`,
      focused: index < 4_096,
    }));
    const watched = Array.from({ length: 128 }, (_, index) => ({
      connection_id: "local",
      connection_generation: 1,
      terminal_id: `terminal-${4_096 + index}`,
      label: `Late ${index}`,
    }));
    const value: Runtime = {
      ...herdrRuntimeFixture({
        async call(method) {
          if (method === "workspace.list")
            return {
              workspaces: panes.map(({ workspace_id }) => ({ workspace_id })),
            };
          if (method === "tab.list")
            return {
              tabs: panes.map(({ tab_id, workspace_id }) => ({
                tab_id,
                workspace_id,
              })),
            };
          if (method === "pane.list") return { panes };
          return { agents: [] };
        },
      }),
    };
    const service = new WorldSnapshotService(
      {
        list: () => [status("local")],
        readyRuntimeLease: () => ({
          connectionId: "local",
          generation: 1,
          runtime: value,
          isCurrent: () => true,
        }),
      },
      Date.now,
      undefined,
      undefined,
      () => ({ revision: 7, records: watched }),
    );
    const snapshot = (await service.snapshot()).connections[0]?.snapshot;
    expect(snapshot?.watch_admission).toEqual({
      revision: 7,
      registered: 128,
      missing: 0,
      unresolved: 0,
      matched: 128,
      admitted: 128,
      admission_failed: 0,
    });
    expect(
      snapshot?.panes.filter(
        ({ terminal_id }) => terminal_id === "terminal-4223",
      ),
    ).toHaveLength(1);
    expect(
      snapshot?.workspaces.filter(
        ({ workspace_id }) => workspace_id === "workspace-4223",
      ),
    ).toHaveLength(1);
    expect(
      snapshot?.tabs.filter(({ tab_id }) => tab_id === "tab-4223"),
    ).toHaveLength(1);
  });

  test("classifies one duplicate watched terminal as unresolved once", async () => {
    const value: Runtime = {
      ...herdrRuntimeFixture({
        async call(method) {
          if (method === "workspace.list")
            return { workspaces: [{ workspace_id: "space" }] };
          if (method === "tab.list")
            return { tabs: [{ tab_id: "tab", workspace_id: "space" }] };
          if (method === "pane.list")
            return {
              panes: [
                {
                  pane_id: "a",
                  terminal_id: "duplicate",
                  workspace_id: "space",
                  tab_id: "tab",
                },
                {
                  pane_id: "b",
                  terminal_id: "duplicate",
                  workspace_id: "space",
                  tab_id: "tab",
                },
              ],
            };
          return { agents: [] };
        },
      }),
    };
    const service = new WorldSnapshotService(
      {
        list: () => [status("local")],
        readyRuntimeLease: () => ({
          connectionId: "local",
          generation: 1,
          runtime: value,
          isCurrent: () => true,
        }),
      },
      Date.now,
      undefined,
      undefined,
      () => ({
        revision: 4,
        records: [
          {
            connection_id: "local",
            connection_generation: 1,
            terminal_id: "duplicate",
            label: "Duplicate",
          },
        ],
      }),
    );
    expect(
      (await service.snapshot()).connections[0]?.snapshot?.watch_admission,
    ).toEqual({
      revision: 4,
      registered: 1,
      missing: 0,
      unresolved: 1,
      matched: 0,
      admitted: 0,
      admission_failed: 0,
    });
  });
  test("validates the selected host before any runtime is used", async () => {
    let leases = 0;
    const service = new WorldSnapshotService<Runtime>({
      list: () => [status("local")],
      readyRuntimeLease: () => {
        leases += 1;
        return null;
      },
    });
    for (const hint of [null, "", 3, "unknown"]) {
      await expect(
        service.snapshot({ selected_connection_id: hint }),
      ).rejects.toThrow("selected World connection");
    }
    expect(leases).toBe(0);
    expect((await service.snapshot()).connections).toHaveLength(1);
    expect(leases).toBe(1);
  });

  test("returns all 64 catalogue entries with the selected host before slow peers", async () => {
    const hostIds = Array.from({ length: 64 }, (_, index) => `host-${index}`);
    const release = deferred<void>();
    const started: string[] = [];
    const runtimes = new Map(
      hostIds.map((id) => {
        const base = runtime(id);
        return [
          id,
          {
            ...herdrRuntimeFixture({
              async call(method: string) {
                if (method === "workspace.list") started.push(id);
                if (id !== "host-63") await release.promise;
                return base.herdr.call(method);
              },
            }),
          },
        ] as const;
      }),
    );
    const service = new WorldSnapshotService<Runtime>(
      {
        list: () => hostIds.map((id) => status(id)),
        readyRuntimeLease: (id) => ({
          connectionId: id,
          generation: 1,
          runtime: runtimes.get(id)!,
          isCurrent: () => true,
        }),
      },
      Date.now,
      undefined,
      20,
    );
    try {
      const result = await service.snapshot({
        selected_connection_id: "host-63",
      });
      expect(result.connections).toHaveLength(64);
      expect(
        result.connections.map(({ connection_id }) => connection_id),
      ).toEqual(hostIds);
      expect(started[0]).toBe("host-63");
      expect(started).toHaveLength(5);
      expect(result.connections[63]).toMatchObject({
        actionable: true,
        stale: false,
        snapshot: { workspaces: [{ label: "host-63 workspace" }] },
      });
      expect(
        result.connections
          .slice(0, 63)
          .every(
            ({ actionable, snapshot }) => !actionable && snapshot === null,
          ),
      ).toBe(true);
      expect(JSON.stringify(result).length).toBeLessThan(40_000);
      const repeated = await service.snapshot({
        selected_connection_id: "host-63",
      });
      expect(repeated.connections[63].actionable).toBe(true);
      expect(started).toHaveLength(5);
      expect(JSON.stringify(repeated).length).toBeLessThan(40_000);
    } finally {
      release.resolve();
    }
  });

  test("keeps a slow selected host and unavailable peers non-actionable without inventing children", async () => {
    const release = deferred<void>();
    const selectedRuntime: Runtime = {
      ...herdrRuntimeFixture({
        async call(method) {
          await release.promise;
          return runtime("Selected").herdr.call(method);
        },
      }),
    };
    const service = new WorldSnapshotService<Runtime>(
      {
        list: () => [
          status("selected"),
          status("incompatible", "error"),
          status("offline", "disconnected"),
        ],
        readyRuntimeLease: (id) =>
          id === "selected"
            ? {
                connectionId: id,
                generation: 1,
                runtime: selectedRuntime,
                isCurrent: () => true,
              }
            : null,
      },
      Date.now,
      undefined,
      15,
    );
    try {
      const result = await service.snapshot({
        selected_connection_id: "selected",
      });
      expect(result.connections).toHaveLength(3);
      expect(result.connections[0]).toMatchObject({
        state: "ready",
        snapshot: null,
        stale: false,
        actionable: false,
        snapshot_error: "observation deadline exceeded",
      });
      expect(result.connections[1]).toMatchObject({
        state: "error",
        snapshot: null,
        actionable: false,
      });
      expect(result.connections[2]).toMatchObject({
        state: "disconnected",
        snapshot: null,
        actionable: false,
      });
    } finally {
      release.resolve();
    }
  });

  test("admits a reconnected host only after its new generation is ready", async () => {
    let connected = false;
    const value = runtime("Reconnected");
    const service = new WorldSnapshotService<Runtime>({
      list: () => [
        status(
          "remote",
          connected ? "ready" : "reconnecting",
          connected ? 2 : 1,
        ),
      ],
      readyRuntimeLease: () =>
        connected
          ? {
              connectionId: "remote",
              generation: 2,
              runtime: value,
              isCurrent: () => connected,
            }
          : null,
    });
    const unavailable = await service.snapshot({
      selected_connection_id: "remote",
    });
    expect(unavailable.connections[0]).toMatchObject({
      generation: 1,
      snapshot: null,
      actionable: false,
    });
    connected = true;
    const ready = await service.snapshot({ selected_connection_id: "remote" });
    expect(ready.connections[0]).toMatchObject({
      generation: 2,
      snapshot_generation: 2,
      stale: false,
      actionable: true,
      snapshot: { workspaces: [{ label: "Reconnected workspace" }] },
    });
  });

  test("coalesces overlapping requests for one host without multiplying Herdr calls", async () => {
    const release = deferred<void>();
    const base = runtime("Current");
    let calls = 0;
    const value: Runtime = {
      ...herdrRuntimeFixture({
        async call(method) {
          calls += 1;
          await release.promise;
          return base.herdr.call(method);
        },
      }),
    };
    const service = new WorldSnapshotService<Runtime>({
      list: () => [status("local")],
      readyRuntimeLease: () => ({
        connectionId: "local",
        generation: 1,
        runtime: value,
        isCurrent: () => true,
      }),
    });
    const first = service.snapshot();
    const second = service.snapshot();
    expect(calls).toBe(4);
    release.resolve();
    const [left, right] = await Promise.all([first, second]);
    expect(left.connections[0].snapshot).toEqual(right.connections[0].snapshot);
    expect(left.connections[0].actionable).toBe(true);
  });

  test("promotes a newly selected queued host ahead of inactive work", async () => {
    const release = deferred<void>();
    const started: string[] = [];
    const ids = Array.from({ length: 6 }, (_, index) => `host-${index}`);
    const runtimes = new Map(
      ids.map((id) => [
        id,
        {
          ...herdrRuntimeFixture({
            async call(method: string) {
              if (method === "workspace.list") started.push(id);
              if (id !== "host-0" && id !== "host-5") {
                await release.promise;
              }
              return runtime(id).herdr.call(method);
            },
          }),
        },
      ]),
    );
    const service = new WorldSnapshotService<Runtime>(
      {
        list: () => ids.map((id) => status(id)),
        readyRuntimeLease: (id) => ({
          connectionId: id,
          generation: 1,
          runtime: runtimes.get(id)!,
          isCurrent: () => true,
        }),
      },
      Date.now,
      undefined,
      20,
    );
    try {
      const first = await service.snapshot({
        selected_connection_id: "host-0",
      });
      expect(first.connections[0].actionable).toBe(true);
      expect(started).not.toContain("host-5");
      const initialCount = started.length;
      const secondPending = service.snapshot({
        selected_connection_id: "host-5",
      });
      // All four slots are used once host-0 finishes. A newly queued
      // priority starts as soon as an existing observation releases capacity.
      release.resolve();
      const second = await secondPending;
      expect(second.connections[5].actionable).toBe(true);
      expect(started).toContain("host-5");
      expect(started[initialCount]).toBe("host-5");
    } finally {
      release.resolve();
    }
  });

  test("restores all four slots for an older client after selected work drains", async () => {
    const release = deferred<void>();
    const started: string[] = [];
    let ids = ["selected"];
    const service = new WorldSnapshotService<Runtime>(
      {
        list: () => ids.map((id) => status(id)),
        readyRuntimeLease: (id) => ({
          connectionId: id,
          generation: 1,
          runtime: {
            ...herdrRuntimeFixture({
              async call(method) {
                if (method === "workspace.list") started.push(id);
                if (id !== "selected") await release.promise;
                return runtime(id).herdr.call(method);
              },
            }),
          },
          isCurrent: () => true,
        }),
      },
      Date.now,
      undefined,
      15,
    );
    await service.snapshot({ selected_connection_id: "selected" });
    ids = Array.from({ length: 5 }, (_, index) => `host-${index}`);
    try {
      await service.snapshot();
      expect(started.filter((id) => id !== "selected")).toEqual(
        ids.slice(0, 4),
      );
    } finally {
      release.resolve();
    }
  });

  test("does not reserve a selected slot for a fully cached hinted request", async () => {
    const release = deferred<void>();
    const started: string[] = [];
    let ids = ["selected"];
    const service = new WorldSnapshotService<Runtime>(
      {
        list: () => ids.map((id) => status(id)),
        readyRuntimeLease: (id) => ({
          connectionId: id,
          generation: 1,
          runtime: {
            ...herdrRuntimeFixture({
              async call(method) {
                if (id !== "selected" && method === "workspace.list") {
                  started.push(id);
                }
                if (id !== "selected") await release.promise;
                return runtime(id).herdr.call(method);
              },
            }),
          },
          isCurrent: () => true,
        }),
      },
      Date.now,
      undefined,
      15,
    );
    await service.snapshot();
    await service.snapshot({ selected_connection_id: "selected" });
    ids = [
      "selected",
      ...Array.from({ length: 4 }, (_, index) => `host-${index}`),
    ];
    try {
      await service.snapshot();
      expect(started).toEqual(ids.slice(1));
    } finally {
      release.resolve();
    }
  });

  test("keeps a host slot until its required RPC siblings settle", async () => {
    const release = deferred<void>();
    const started: string[] = [];
    const ids = Array.from({ length: 6 }, (_, index) => `host-${index}`);
    const service = new WorldSnapshotService<Runtime>(
      {
        list: () => ids.map((id) => status(id)),
        readyRuntimeLease: (id) => ({
          connectionId: id,
          generation: 1,
          runtime: {
            ...herdrRuntimeFixture({
              async call(method) {
                if (method === "workspace.list") {
                  started.push(id);
                  throw new Error("synthetic workspace failure");
                }
                await release.promise;
                return runtime(id).herdr.call(method);
              },
            }),
          },
          isCurrent: () => true,
        }),
      },
      Date.now,
      undefined,
      15,
    );
    try {
      await service.snapshot();
      expect(started).toEqual(ids.slice(0, 4));
    } finally {
      release.resolve();
    }
  });

  test("marks an unfinished cached host stale and invalidates once when new data arrives", async () => {
    const release = deferred<void>();
    let gate: Promise<void> | null = null;
    let label = "Before";
    let calls = 0;
    const invalidated: string[] = [];
    const value: Runtime = {
      ...herdrRuntimeFixture({
        async call(method) {
          calls += 1;
          if (gate) await gate;
          return runtime(label).herdr.call(method);
        },
      }),
    };
    const service = new WorldSnapshotService<Runtime>(
      {
        list: () => [status("local")],
        readyRuntimeLease: () => ({
          connectionId: "local",
          generation: 1,
          runtime: value,
          isCurrent: () => true,
        }),
      },
      Date.now,
      (id) => invalidated.push(id),
      15,
    );
    await service.snapshot();
    gate = release.promise;
    label = "After";
    service.invalidate("local");
    const partial = await service.snapshot({ selected_connection_id: "local" });
    expect(partial.connections[0]).toMatchObject({
      snapshot_generation: 1,
      stale: true,
      actionable: false,
      snapshot: { workspaces: [{ label: "Before workspace" }] },
    });
    release.resolve();
    for (let attempt = 0; attempt < 20 && invalidated.length === 0; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    expect(invalidated).toEqual(["local"]);
    gate = deferred<void>().promise;
    const beforeReuse = calls;
    const fresh = await service.snapshot({ selected_connection_id: "local" });
    expect(fresh.connections[0]).toMatchObject({
      stale: false,
      actionable: true,
      snapshot: { workspaces: [{ label: "After workspace" }] },
    });
    expect(invalidated).toEqual(["local"]);
    expect(calls).toBe(beforeReuse);
  });

  test("re-notifies after an invalidated late result with an unchanged digest", async () => {
    const release = deferred<void>();
    let gate: Promise<void> | null = null;
    const invalidated: string[] = [];
    const value: Runtime = {
      ...herdrRuntimeFixture({
        async call(method) {
          if (gate) await gate;
          return runtime("Same").herdr.call(method);
        },
      }),
    };
    const service = new WorldSnapshotService<Runtime>(
      {
        list: () => [status("local")],
        readyRuntimeLease: () => ({
          connectionId: "local",
          generation: 1,
          runtime: value,
          isCurrent: () => true,
        }),
      },
      Date.now,
      (id) => invalidated.push(id),
      15,
    );
    await service.snapshot();
    gate = release.promise;
    service.invalidate("local");
    await service.snapshot();
    service.invalidate("local");
    const coalesced = service.snapshot();
    release.resolve();
    await coalesced;
    for (let attempt = 0; attempt < 20 && invalidated.length === 0; attempt++) {
      await Bun.sleep(0);
    }
    expect(invalidated).toEqual(["local"]);
  });

  test("re-notifies coalesced requests invalidated before their deadlines", async () => {
    const release = deferred<void>();
    const invalidated: string[] = [];
    let calls = 0;
    const value: Runtime = {
      ...herdrRuntimeFixture({
        async call(method) {
          calls += 1;
          await release.promise;
          return runtime("Same").herdr.call(method);
        },
      }),
    };
    const service = new WorldSnapshotService<Runtime>(
      {
        list: () => [status("local")],
        readyRuntimeLease: () => ({
          connectionId: "local",
          generation: 1,
          runtime: value,
          isCurrent: () => true,
        }),
      },
      Date.now,
      (id) => invalidated.push(id),
      1_000,
    );

    const first = service.snapshot();
    await Promise.resolve();
    expect(calls).toBe(4);
    service.invalidate("local");
    const second = service.snapshot();
    release.resolve();
    const [firstResult, secondResult] = await Promise.all([first, second]);

    expect(calls).toBe(4);
    expect(firstResult.connections[0]).toMatchObject({
      actionable: false,
      snapshot_error: "observation changed during snapshot",
    });
    expect(secondResult.connections[0]).toMatchObject({
      actionable: false,
      snapshot_error: "observation changed during snapshot",
    });
    await Bun.sleep(0);
    expect(invalidated).toEqual(["local"]);
  });

  test("re-notifies coalesced requests after a pin invalidates their observation", async () => {
    const release = deferred<void>();
    let gate: Promise<void> | null = null;
    let watchRevision = 0;
    let watched = false;
    const invalidated: string[] = [];
    let calls = 0;
    const value: Runtime = {
      ...herdrRuntimeFixture({
        async call(method) {
          calls += 1;
          if (gate) await gate;
          return runtime("Same").herdr.call(method);
        },
      }),
    };
    const service = new WorldSnapshotService<Runtime>(
      {
        list: () => [status("local")],
        readyRuntimeLease: () => ({
          connectionId: "local",
          generation: 1,
          runtime: value,
          isCurrent: () => true,
        }),
      },
      Date.now,
      (id) => invalidated.push(id),
      1_000,
      () => ({
        revision: watchRevision,
        records: watched
          ? [
              {
                connection_id: "local",
                connection_generation: 1,
                terminal_id: "shared-terminal",
                label: "Synthetic watch",
              },
            ]
          : [],
      }),
    );
    await service.snapshot();
    gate = release.promise;
    service.invalidate("local");
    const first = service.snapshot();
    await Promise.resolve();
    expect(calls).toBe(8);
    watchRevision = 1;
    watched = true;
    service.invalidate("local");
    const second = service.snapshot();
    release.resolve();
    const [firstResult, secondResult] = await Promise.all([first, second]);

    expect(calls).toBe(8);
    // The fenced read is not applied; the host stays live on its admitted read.
    for (const result of [firstResult, secondResult]) {
      expect(result.connections[0]).toMatchObject({
        actionable: true,
        stale: false,
      });
      expect(result.connections[0]!.snapshot_error).toBeUndefined();
    }
    await Bun.sleep(0);
    expect(invalidated).toEqual(["local"]);
    const refreshed = await service.snapshot();
    expect(refreshed.connections[0]).toMatchObject({
      actionable: true,
      snapshot: {
        watch_admission: { revision: 1, registered: 1, admitted: 1 },
      },
    });
  });

  test("a read crossed by a source event keeps the host live on its admitted read", async () => {
    let release = deferred<void>();
    let label = "Admitted";
    let hold = false;
    const invalidated: string[] = [];
    const notified = deferred<void>();
    const service = new WorldSnapshotService<Runtime>(
      {
        list: () => [status("local")],
        readyRuntimeLease: () => ({
          connectionId: "local",
          generation: 1,
          runtime: {
            ...herdrRuntimeFixture({
              async call(method) {
                const seen = label;
                if (hold) await release.promise;
                return runtime(seen).herdr.call(method);
              },
            }),
          },
          isCurrent: () => true,
        }),
      },
      Date.now,
      (id) => {
        invalidated.push(id);
        notified.resolve();
      },
    );
    const admitted = await service.snapshot();
    const workspaceLabel = (result: typeof admitted) =>
      result.connections[0]!.snapshot?.workspaces[0]?.label;
    expect(workspaceLabel(admitted)).toBe("Admitted workspace");

    // The source changes while World reads it: the read began before the
    // event, so the fence keeps it out, and World's copy stays live.
    hold = true;
    label = "Crossed";
    service.invalidate("local");
    const crossed = service.snapshot();
    await Promise.resolve();
    label = "Newest";
    service.invalidate("local");
    release.resolve();
    const fenced = await crossed;
    expect(fenced.connections[0]).toMatchObject({
      stale: false,
      actionable: true,
      snapshot_generation: 1,
    });
    expect(fenced.connections[0]!.snapshot_error).toBeUndefined();
    expect(workspaceLabel(fenced)).toBe("Admitted workspace");
    // The host is re-read; the next read is applied.
    await notified.promise;
    expect(invalidated).toEqual(["local"]);
    hold = false;
    release = deferred<void>();
    expect(workspaceLabel(await service.snapshot())).toBe("Newest workspace");
  });

  test("does not certify a fetch that was invalidated while in flight", async () => {
    const release = deferred<void>();
    let calls = 0;
    const service = new WorldSnapshotService<Runtime>({
      list: () => [status("local")],
      readyRuntimeLease: () => ({
        connectionId: "local",
        generation: 1,
        runtime: {
          ...herdrRuntimeFixture({
            async call(method) {
              calls += 1;
              if (calls <= 4) await release.promise;
              return runtime("Current").herdr.call(method);
            },
          }),
        },
        isCurrent: () => true,
      }),
    });
    const first = service.snapshot();
    service.invalidate("local");
    release.resolve();
    const uncertain = await first;
    // The epoch fence discards the read: nothing it saw is published.
    expect(uncertain.connections[0]).toMatchObject({
      snapshot: null,
      actionable: false,
      snapshot_error: "observation changed during snapshot",
    });
    const refreshed = await service.snapshot();
    expect(refreshed.connections[0].actionable).toBe(true);
    expect(calls).toBe(8);
  });

  test("only admitted reads reach World commands, with their epoch; a settle publishes", async () => {
    const release = deferred<void>();
    let label = "Before";
    let hold = true;
    const service = new WorldSnapshotService<Runtime>({
      list: () => [status("local")],
      readyRuntimeLease: () => ({
        connectionId: "local",
        generation: 1,
        runtime: {
          ...herdrRuntimeFixture({
            async call(method) {
              if (hold) await release.promise;
              return runtime(label).herdr.call(method);
            },
          }),
        },
        isCurrent: () => true,
      }),
    });
    const reads: { epoch: number; labels: unknown[] }[] = [];
    let settle = false;
    service.onAdmittedRead((read) => {
      reads.push({
        epoch: read.epoch,
        labels: read.rooms.map((room) => room.label),
      });
      return settle;
    });
    // A read that began before the change is discarded: it never settles.
    const late = service.snapshot();
    label = "After";
    service.invalidate("local");
    const epoch = service.epoch("local");
    release.resolve();
    await late;
    hold = false;
    expect(reads).toEqual([]);
    const first = await service.snapshot();
    expect(reads).toEqual([{ epoch, labels: ["After workspace"] }]);
    expect(service.rooms("local", 1)?.[0]?.label).toBe("After workspace");
    expect(service.rooms("local", 2)).toBeNull();
    // An unchanged read that settles a command still publishes a revision.
    settle = true;
    service.invalidate("local");
    const settled = await service.snapshot();
    // The invalidation advances once; the settle once more.
    expect(settled.revision).toBe(first.revision + 2);
    settle = false;
    service.invalidate("local");
    expect((await service.snapshot()).revision).toBe(settled.revision + 1);
  });

  test("a reply waiting on a slow host publishes the other host's newest read with the revision and values it produced", async () => {
    const release = deferred<void>();
    const labels: Record<string, string> = { a: "Old", b: "B" };
    let holdB = false;
    const service = new WorldSnapshotService<Runtime>({
      list: () => [status("a"), status("b")],
      readyRuntimeLease: (id) => ({
        connectionId: id,
        generation: 1,
        runtime: {
          ...herdrRuntimeFixture({
            async call(method) {
              if (id === "b" && holdB) await release.promise;
              return runtime(labels[id]!).herdr.call(method);
            },
          }),
        },
        isCurrent: () => true,
      }),
    });
    let settled = false;
    const admitted = deferred<void>();
    service.onAdmittedRead((read) => {
      if (read.connectionId !== "a" || read.rooms[0]?.label !== "New workspace")
        return false;
      settled = true;
      admitted.resolve();
      return true;
    });
    service.publishWith({
      values: () => ({ commands: settled ? ["settled"] : [] }),
    });
    await service.snapshot();
    // The first reply takes host a from its fresh cache, then waits on b.
    holdB = true;
    service.invalidate("b");
    const first = service.snapshot();
    // Meanwhile a changes and another reply's read of a settles a command.
    labels.a = "New";
    service.invalidate("a");
    const second = service.snapshot({ priority_connection_ids: ["a"] });
    await admitted.promise;
    release.resolve();
    for (const reply of [await first, await second]) {
      const a = reply.connections.find((c) => c.connection_id === "a");
      expect(reply).toMatchObject({ commands: ["settled"] });
      expect(a?.snapshot?.workspaces[0]?.label).toBe("New workspace");
    }
    expect((await first).revision).toBeLessThanOrEqual((await second).revision);
  });

  test("a replaced generation cannot publish its late result over the new host", async () => {
    const release = deferred<void>();
    const oldBase = runtime("Old");
    const oldRuntime: Runtime = {
      ...herdrRuntimeFixture({
        async call(method) {
          await release.promise;
          return oldBase.herdr.call(method);
        },
      }),
    };
    const newRuntime = runtime("New");
    let generation = 1;
    const invalidated: string[] = [];
    const service = new WorldSnapshotService<Runtime>(
      {
        list: () => [status("local", "ready", generation)],
        readyRuntimeLease: () => {
          const captured = generation;
          return {
            connectionId: "local",
            generation: captured,
            runtime: captured === 1 ? oldRuntime : newRuntime,
            isCurrent: () => generation === captured,
          };
        },
      },
      Date.now,
      (id) => invalidated.push(id),
      15,
    );
    try {
      const partial = await service.snapshot({
        selected_connection_id: "local",
      });
      expect(partial.connections[0]).toMatchObject({
        actionable: false,
        snapshot: null,
      });
      generation = 2;
      const newer = await service.snapshot({ selected_connection_id: "local" });
      expect(newer.connections[0]).toMatchObject({
        generation: 2,
        snapshot_generation: 2,
        actionable: true,
        snapshot: { workspaces: [{ label: "New workspace" }] },
      });
      release.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(invalidated).toEqual([]);
      const after = await service.snapshot();
      expect(after.connections[0].snapshot?.workspaces[0]?.label).toBe(
        "New workspace",
      );
    } finally {
      release.resolve();
    }
  });
  test("rejects malformed priority hints at the bridge boundary", async () => {
    const service = new WorldSnapshotService<Runtime>({
      list: () => [],
      readyRuntimeLease: () => null,
    });

    await expect(
      service.snapshot({
        priorities: [
          {
            connection_id: "local",
            workspace_id: "workspace",
            pane_id: "",
          },
        ],
      }),
    ).rejects.toThrow("invalid World snapshot priority");
  });

  test("preserves a selected inner candidate and exact topology counts at every bound", async () => {
    const workspaces = Array.from({ length: 513 }, (_, index) => ({
      workspace_id: `workspace-${index}`,
      label: `Workspace ${index}`,
      focused: false,
    }));
    const tabs = Array.from({ length: 2_049 }, (_, index) => ({
      tab_id: `tab-${index}`,
      workspace_id: index === 2_048 ? "workspace-512" : "workspace-0",
      focused: false,
    }));
    const panes = Array.from({ length: 4_097 }, (_, index) => ({
      pane_id: `pane-${index}`,
      terminal_id: `terminal-${index}`,
      workspace_id: index === 4_096 ? "workspace-512" : "workspace-0",
      tab_id: index === 4_096 ? "tab-2048" : "tab-0",
      focused: false,
      ...(index % 2 === 0
        ? { agent: "codex", agent_status: "working" }
        : { agent_status: "idle" }),
    }));
    const service = new WorldSnapshotService<Runtime>({
      list: () => [status("local")],
      readyRuntimeLease: () => ({
        connectionId: "local",
        generation: 1,
        runtime: {
          ...herdrRuntimeFixture({
            async call(method) {
              if (method === "workspace.list") return { workspaces };
              if (method === "tab.list") return { tabs };
              if (method === "pane.list") return { panes };
              if (method === "agent.list") return { agents: [] };
              throw new Error(`unexpected method: ${method}`);
            },
          }),
        },
        isCurrent: () => true,
      }),
    });

    const result = await service.snapshot({
      priorities: [
        {
          connection_id: "local",
          workspace_id: "workspace-512",
          pane_id: "pane-4096",
          terminal_id: "terminal-4096",
        },
      ],
    });
    const snapshot = result.connections[0]?.snapshot;

    expect(snapshot?.workspaces).toHaveLength(512);
    expect(snapshot?.tabs).toHaveLength(2_048);
    expect(snapshot?.panes).toHaveLength(4_096);
    expect(snapshot?.workspaces.at(-1)?.workspace_id).toBe("workspace-512");
    expect(snapshot?.tabs.at(-1)?.tab_id).toBe("tab-2048");
    expect(snapshot?.panes.at(-1)?.pane_id).toBe("pane-4096");
    expect(snapshot?.coverage).toMatchObject({
      workspaces: 513,
      tabs: 2_049,
      panes: 4_097,
      agent_panes: 2_049,
      status: { working: 2_049, unknown: 0 },
    });
    expect(
      snapshot?.coverage.by_workspace.find(
        ({ workspace_id }) => workspace_id === "workspace-512",
      ),
    ).toMatchObject({
      tabs: 1,
      panes: 1,
      agent_panes: 1,
      status: { working: 1 },
    });
  });

  test("preserves attention-requiring agents and their parents before topology caps", async () => {
    const workspaces = Array.from({ length: 514 }, (_, index) => ({
      workspace_id: `workspace-${index}`,
      label: `Workspace ${index}`,
      focused: false,
    }));
    const tabs = Array.from({ length: 2_050 }, (_, index) => ({
      tab_id: `tab-${index}`,
      workspace_id:
        index >= 2_048 ? `workspace-${index - 1_536}` : "workspace-0",
      focused: false,
    }));
    const panes = Array.from({ length: 4_098 }, (_, index) => ({
      pane_id: `pane-${index}`,
      terminal_id: `terminal-${index}`,
      workspace_id:
        index >= 4_096 ? `workspace-${index - 3_584}` : "workspace-0",
      tab_id: index >= 4_096 ? `tab-${index - 2_048}` : `tab-${index % 2_048}`,
      focused: false,
      ...(index >= 4_096
        ? {
            agent: "codex",
            agent_status: index === 4_097 ? "blocked" : "idle",
          }
        : {}),
    }));
    const agents = [
      {
        pane_id: "pane-4096",
        terminal_id: "terminal-4096",
        agent: "codex",
        display_agent: "Idle agent",
      },
      {
        pane_id: "pane-4097",
        terminal_id: "terminal-4097",
        agent: "codex",
        display_agent: "Blocked agent",
      },
    ];
    const service = new WorldSnapshotService<Runtime>({
      list: () => [status("local")],
      readyRuntimeLease: () => ({
        connectionId: "local",
        generation: 1,
        runtime: {
          ...herdrRuntimeFixture({
            async call(method) {
              if (method === "workspace.list") return { workspaces };
              if (method === "tab.list") return { tabs };
              if (method === "pane.list") return { panes };
              if (method === "agent.list") return { agents };
              throw new Error(`unexpected method: ${method}`);
            },
          }),
        },
        isCurrent: () => true,
      }),
    });

    const result = await service.snapshot();
    const snapshot = result.connections[0]?.snapshot;

    expect(snapshot?.workspaces).toHaveLength(512);
    expect(snapshot?.tabs).toHaveLength(2_048);
    expect(snapshot?.panes).toHaveLength(4_096);
    expect(
      snapshot?.workspaces.slice(-2).map(({ workspace_id }) => workspace_id),
    ).toEqual(["workspace-512", "workspace-513"]);
    expect(snapshot?.tabs.slice(-2).map(({ tab_id }) => tab_id)).toEqual([
      "tab-2048",
      "tab-2049",
    ]);
    expect(snapshot?.panes.slice(-2).map(({ pane_id }) => pane_id)).toEqual([
      "pane-4096",
      "pane-4097",
    ]);
    expect(snapshot?.agents).toEqual(agents);
    expect(snapshot?.coverage).toMatchObject({
      workspaces: 514,
      tabs: 2_050,
      panes: 4_098,
      agent_panes: 2,
      status: { blocked: 1, idle: 1 },
    });
  });

  test("does not let one dense space consume another presented space's leaf budget", async () => {
    const workspaces = [
      { workspace_id: "workspace-a", label: "Dense workspace" },
      { workspace_id: "workspace-b", label: "Later workspace" },
    ];
    const tabs = [
      { tab_id: "tab-a", workspace_id: "workspace-a" },
      { tab_id: "tab-b", workspace_id: "workspace-b" },
    ];
    const panes = [
      ...Array.from({ length: 4_096 }, (_, index) => ({
        pane_id: `pane-a-${index}`,
        terminal_id: `terminal-a-${index}`,
        workspace_id: "workspace-a",
        tab_id: "tab-a",
        agent: "codex",
        agent_status: "blocked",
      })),
      ...Array.from({ length: 16 }, (_, index) => ({
        pane_id: `pane-b-${index}`,
        terminal_id: `terminal-b-${index}`,
        workspace_id: "workspace-b",
        tab_id: "tab-b",
        agent: "codex",
        agent_status: "blocked",
      })),
    ];
    const service = new WorldSnapshotService<Runtime>({
      list: () => [status("local")],
      readyRuntimeLease: () => ({
        connectionId: "local",
        generation: 1,
        runtime: {
          ...herdrRuntimeFixture({
            async call(method) {
              if (method === "workspace.list") return { workspaces };
              if (method === "tab.list") return { tabs };
              if (method === "pane.list") return { panes };
              if (method === "agent.list") return { agents: [] };
              throw new Error(`unexpected method: ${method}`);
            },
          }),
        },
        isCurrent: () => true,
      }),
    });

    const result = await service.snapshot();
    const snapshot = result.connections[0]?.snapshot;

    expect(snapshot?.panes).toHaveLength(4_096);
    expect(
      snapshot?.panes.filter(
        ({ workspace_id }) => workspace_id === "workspace-b",
      ),
    ).toHaveLength(16);
    expect(snapshot?.coverage.by_workspace).toEqual([
      expect.objectContaining({ workspace_id: "workspace-a", panes: 4_096 }),
      expect.objectContaining({ workspace_id: "workspace-b", panes: 16 }),
    ]);
  });

  test("does not let one dense space consume another presented space's desk budget", async () => {
    const workspaces = [
      { workspace_id: "workspace-a", label: "Dense workspace" },
      { workspace_id: "workspace-b", label: "Later workspace" },
    ];
    const tabs = [
      ...Array.from({ length: 2_048 }, (_, index) => ({
        tab_id: `tab-a-${index}`,
        workspace_id: "workspace-a",
      })),
      ...Array.from({ length: 8 }, (_, index) => ({
        tab_id: `tab-b-${index}`,
        workspace_id: "workspace-b",
      })),
    ];
    const panes = tabs.map(({ tab_id, workspace_id }) => ({
      pane_id: `pane-${tab_id}`,
      terminal_id: `terminal-${tab_id}`,
      workspace_id,
      tab_id,
      agent: "codex",
      agent_status: "working",
    }));
    const service = new WorldSnapshotService<Runtime>({
      list: () => [status("local")],
      readyRuntimeLease: () => ({
        connectionId: "local",
        generation: 1,
        runtime: {
          ...herdrRuntimeFixture({
            async call(method) {
              if (method === "workspace.list") return { workspaces };
              if (method === "tab.list") return { tabs };
              if (method === "pane.list") return { panes };
              if (method === "agent.list") return { agents: [] };
              throw new Error(`unexpected method: ${method}`);
            },
          }),
        },
        isCurrent: () => true,
      }),
    });

    const result = await service.snapshot();
    const snapshot = result.connections[0]?.snapshot;

    expect(snapshot?.tabs).toHaveLength(2_048);
    expect(
      snapshot?.tabs.filter(
        ({ workspace_id }) => workspace_id === "workspace-b",
      ),
    ).toHaveLength(8);
    expect(snapshot?.coverage.by_workspace).toEqual([
      expect.objectContaining({ workspace_id: "workspace-a", tabs: 2_048 }),
      expect.objectContaining({ workspace_id: "workspace-b", tabs: 8 }),
    ]);
  });

  test("does not discard candidates before view-specific projection", async () => {
    const statuses = Array.from({ length: 129 }, (_, index) =>
      status(`host-${index}`),
    );
    const service = new WorldSnapshotService<Runtime>({
      list: () => statuses,
      readyRuntimeLease: (connectionId) => ({
        connectionId,
        generation: 1,
        runtime: runtime(connectionId),
        isCurrent: () => true,
      }),
    });

    const result = await service.snapshot();

    expect(result.connections).toHaveLength(129);
    expect(result.connections[128]?.snapshot).toMatchObject({
      workspaces: [{ label: "host-128 workspace" }],
      panes: [{ terminal_id: "shared-terminal" }],
    });
  });

  test("keeps colliding native identifiers isolated by connection", async () => {
    const statuses = [status("local"), status("remote")];
    const runtimes = new Map([
      ["local", runtime("Local")],
      ["remote", runtime("Remote")],
    ]);
    const service = new WorldSnapshotService<Runtime>({
      list: () => statuses,
      readyRuntimeLease: (connectionId) => {
        const value = runtimes.get(connectionId);
        return value
          ? {
              connectionId,
              generation: 1,
              runtime: value,
              isCurrent: () => true,
            }
          : null;
      },
    });

    const result = await service.snapshot();

    expect(result.connections).toHaveLength(2);
    expect(
      result.connections.map((connection) => [
        connection.connection_id,
        connection.snapshot?.panes[0]?.pane_id,
        connection.snapshot?.workspaces[0]?.label,
      ]),
    ).toEqual([
      ["local", "shared-pane", "Local workspace"],
      ["remote", "shared-pane", "Remote workspace"],
    ]);
    expect(
      result.connections.every((connection) => connection.actionable),
    ).toBe(true);
  });

  test("retains a failed host as stale without admitting control", async () => {
    let statuses = [status("local"), status("remote")];
    const runtimes = new Map([
      ["local", runtime("Local")],
      ["remote", runtime("Remote")],
    ]);
    const service = new WorldSnapshotService<Runtime>({
      list: () => statuses,
      readyRuntimeLease: (connectionId) => {
        const value = runtimes.get(connectionId);
        return value
          ? {
              connectionId,
              generation: 1,
              runtime: value,
              isCurrent: () => true,
            }
          : null;
      },
    });
    await service.snapshot();
    statuses = [status("local"), status("remote", "error", 2)];
    runtimes.delete("remote");

    const result = await service.snapshot();
    const remote = result.connections.find(
      (connection) => connection.connection_id === "remote",
    );

    expect(remote).toMatchObject({
      state: "error",
      generation: 2,
      snapshot_generation: 1,
      stale: true,
      actionable: false,
      error: { message: "host unavailable" },
    });
    expect(remote?.snapshot?.workspaces[0]?.label).toBe("Remote workspace");
  });

  test("drops a snapshot fetched from a retired generation", async () => {
    let current = true;
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const heldRuntime = runtime("Retired");
    const originalCall = heldRuntime.herdr.call;
    heldRuntime.herdr.call = async (method) => {
      await held;
      return originalCall(method);
    };
    const service = new WorldSnapshotService<Runtime>({
      list: () => [status("remote")],
      readyRuntimeLease: () => ({
        connectionId: "remote",
        generation: 1,
        runtime: heldRuntime,
        isCurrent: () => current,
      }),
    });

    const pending = service.snapshot();
    current = false;
    release();
    const result = await pending;

    expect(result.connections[0]).toMatchObject({
      connection_id: "remote",
      stale: false,
      actionable: false,
      snapshot: null,
      snapshot_error: "connection changed during snapshot",
    });
  });
});
