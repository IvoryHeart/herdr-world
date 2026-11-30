import { expect, test, afterAll } from "bun:test";
import { bridge, type ConnectionClient } from "../api";
import { __storeTesting, emptyServerSessionState, store } from "../store";
import { refreshNow } from "./refresh";
import type { Workspace } from "../types";
import { gitStatus } from "./testing/syntheticHosts";
import { serveWorldFromRuntimeFakes } from "./testing/worldService";

// World reads each host on its fake runtime client, as the service does.
afterAll(serveWorldFromRuntimeFakes());

// Git status is a service observation (server/src/workspace/status.ts):
// World re-reads the host on `workspace.git_status` and publishes it. Spaces
// never patches its own copy from the event, even while a read overlaps.
test("Spaces shows only the git status World publishes, even when an event overlaps a read", async () => {
  const previous = store.get();
  const original = bridge.connection;
  const at = (branch: string) =>
    ({
      workspace_id: "shared",
      worktree: {
        checkout_path: "/synthetic/repository",
        git_status: gitStatus(branch),
      },
    }) as Workspace;
  const workspace = at("main");
  // The branch the host's checkout reports when World reads it.
  let observed = "main";
  const session = { ...emptyServerSessionState(7), workspaces: [workspace] };
  __storeTesting.replaceState({
    ...previous,
    ...session,
    status: "connected",
    connectionPaused: false,
    catalogueReady: true,
    activeConnectionId: "alpha",
    connectionGeneration: 7,
    connections: ["alpha", "beta"].map((id) => ({
      id,
      label: id,
      source: "test",
      is_default: id === "alpha",
      state: "ready",
      generation: 7,
    })),
    sessionsByConnectionId: { alpha: session, beta: session },
  });
  const listed = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  bridge.connection = ((connectionId: string, generation = 7) =>
    ({
      connectionId,
      generation,
      serverRuntimeGeneration: generation,
      isCurrent: () => true,
      acceptsServerGeneration: (value: unknown) => value === generation,
      call: async (method: string) => {
        if (method === "workspace.list") {
          listed.resolve();
          await release.promise;
          return { workspaces: [at(observed)] };
        }
        if (method === "tab.list") return { tabs: [] };
        if (method === "pane.list") return { panes: [] };
        return { agents: [] };
      },
    }) as ConnectionClient) as typeof bridge.connection;
  const event = (generation: number, branch: string) =>
    __storeTesting.handleHerdrEvent({
      connection_id: "beta",
      connection_generation: generation,
      event: "workspace.git_status",
      data: {
        statuses: [
          {
            checkout_path: "/synthetic/repository",
            git_status: gitStatus(branch),
          },
        ],
      },
    });
  const beta = () =>
    store.get().sessionsByConnectionId.beta?.workspaces[0].worktree?.git_status
      ?.branch;
  const read = () =>
    refreshNow({
      connectionId: "beta",
      generation: 7,
      client: bridge.connection("beta", 7),
    });
  try {
    const refreshing = read();
    await listed.promise;
    event(7, "updated");
    event(6, "retired");
    // The event only asks World to read again; Spaces keeps what it shows.
    expect(beta()).toBe("main");
    expect(store.get().workspaces[0].worktree?.git_status?.branch).toBe("main");
    release.resolve();
    await refreshing;
    // That read published "main"; no browser-held value overrides it.
    expect(beta()).toBe("main");
    // Once World observes the new branch, its next publication shows it.
    observed = "updated";
    await read();
    expect(beta()).toBe("updated");
    expect(store.get().workspaces[0].worktree?.git_status?.branch).toBe("main");
  } finally {
    release.resolve();
    bridge.connection = original;
    __storeTesting.replaceState(previous);
  }
});
