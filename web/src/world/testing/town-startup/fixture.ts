import type { StartupSample } from "./types";
import { join } from "node:path";
import {
  shipyardFixtureCatalog,
  shipyardFixtureSnapshot,
} from "../../shipyard/shipyardFixture";
import { publishedConnection } from "../publishedNames";

/** Synthetic service only: no World server, runtime, user data or external network. */
export function startupFixture(assets: string, latencyMs?: number) {
  const workspaces = Array.from({ length: 12 }, (_, i) => ({
    workspace_id: `w${i}`,
    number: i + 1,
    label: `Room ${i + 1}`,
    focused: i === 0,
    pane_count: 12,
    tab_count: 12,
    active_tab_id: `t${i * 12}`,
  }));
  const tabs = Array.from({ length: 144 }, (_, i) => ({
    tab_id: `t${i}`,
    workspace_id: `w${Math.floor(i / 12)}`,
    number: (i % 12) + 1,
    label: `Desk ${i + 1}`,
    focused: i === 0,
    pane_count: 1,
  }));
  const panes = tabs.map((tab, i) => ({
    ...tab,
    pane_id: `p${i}`,
    terminal_id: `term${i}`,
    cwd: "/srv/example",
    agent: "codex",
    agent_name: `Builder ${i + 1}`,
    agent_status: "idle",
    revision: 1,
  }));
  const connection = publishedConnection({
    connection_id: "fixture",
    label: "Example host",
    source: "local",
    is_default: true,
    state: "ready",
    generation: 1,
    snapshot_generation: 1,
    stale: false,
    actionable: true,
    snapshot: { workspaces, tabs, panes, agents: [] },
  } as never);
  const catalog = {
    id: "fixture",
    label: "Example host",
    source: "local",
    is_default: true,
    state: "ready",
    generation: 1,
    server_id: "synthetic",
    navigation_mode: "classic",
  };
  const board = {
    version: 1,
    revision: 1,
    layout: { anchors: {}, offsets: {}, pinned: {}, folded: [], colors: {} },
    notes: [],
    strings: [],
    relations: { spawns: [], groups: [] },
  };
  const catalogReply = shipyardFixtureCatalog("ready", 1);
  catalogReply.repositories = Array.from(
    { length: 5 },
    (_, i) => `example-org/project-${i}`,
  );
  let calls: string[] = [];
  let heavy = Promise.withResolvers<void>();
  let report = Promise.withResolvers<StartupSample>();
  let latencyTimer: ReturnType<typeof setTimeout> | undefined;
  const waitForSource = () => {
    // Simulate the upstream read deadline only in the timing recipe. The CI
    // check holds reads until an observed frame, with no timed release.
    if (latencyMs !== undefined && latencyTimer === undefined)
      latencyTimer = setTimeout(() => heavy.resolve(), latencyMs);
    return heavy.promise;
  };
  const rpc = (method: string) => {
    calls.push(method);
    switch (method) {
      case "connections.list":
      case "bridge.status":
        return {
          connections: [catalog],
          default_connection_id: "fixture",
          core_connections: [],
          terminals: [],
        };
      case "world.snapshot":
        return {
          revision: 1,
          observed_at: 1,
          connections: [connection],
          apartments: { total: 0, reading: false, byHarness: [] },
          ui: { revision: 1, values: {} },
        };
      case "bridge.ui_settings.get":
        return { revision: 1, ui: {} };
      case "workspace.list":
        return { workspaces };
      case "tab.list":
        return { tabs };
      case "pane.list":
        return { panes };
      case "world.board.get":
        return board;
      case "world.apartments.list":
        return { revision: 1, residents: [], verified: true };
      case "world.watches.get":
        return { records: [] };
      case "agent_profiles.list":
        return { profiles: [] };
      default:
        return {};
    }
  };
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request, server) {
      const url = new URL(request.url),
        path = url.pathname;
      if (path === "/ws" && server.upgrade(request)) return;
      if (path === "/__startup_result") {
        const value = await request.json();
        report.resolve({ ...value, calls });
        return new Response("ok");
      }
      if (path === "/__startup_painted") {
        heavy.resolve();
        return new Response("ok");
      }
      if (path === "/api/world/sources") {
        await waitForSource();
        return Response.json({
          observedAt: 1,
          refreshing: false,
          sources: [],
          items: [],
          links: [],
          actions: [],
        });
      }
      if (path === "/api/world/shipyard") {
        if (!url.searchParams.has("repo")) return Response.json(catalogReply);
        await waitForSource();
        return Response.json(
          shipyardFixtureSnapshot("ready", 1, url.searchParams.get("repo")!),
        );
      }
      if (path.startsWith("/api/")) return Response.json({});
      const file = Bun.file(
        join(assets, path === "/town" ? "index.html" : path),
      );
      return (await file.exists())
        ? new Response(file)
        : new Response("not found", { status: 404 });
    },
    websocket: {
      open(socket) {
        socket.send(
          JSON.stringify({
            hello: true,
            bridge_protocol_version: 2,
            default_connection_id: "fixture",
            service_incarnation: "startup-fixture",
            capabilities: {
              connection_id: true,
              connection_runtime_generation: true,
              world_shared_acquisition: true,
            },
          }),
        );
      },
      message(socket, message) {
        const request = JSON.parse(String(message));
        if (!request.method) return;
        socket.send(
          JSON.stringify({
            id: request.id,
            result: rpc(request.method),
            ...(request.connection_id
              ? {
                  connection_id: request.connection_id,
                  connection_generation: 1,
                }
              : {}),
          }),
        );
      },
    },
  });
  return {
    server,
    reset() {
      clearTimeout(latencyTimer);
      latencyTimer = undefined;
      calls = [];
      heavy = Promise.withResolvers<void>();
      report = Promise.withResolvers<StartupSample>();
      return report.promise;
    },
    release: () => {
      clearTimeout(latencyTimer);
      heavy.resolve();
    },
  };
}
