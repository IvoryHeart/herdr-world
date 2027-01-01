import { terminalAttach, type TerminalAttach } from "./attach";
import { expect, test } from "bun:test";
import {
  isWorldOpenNotification,
  isWorldOpenTarget,
  WORLD_LINK_HASH,
  worldOpenLink,
  type WorldOpenTarget,
} from "../../../../shared/worldOpen";
import { parseWorldArgs } from "../../cli/world";
import type { CliActor, LedgerAsk } from "../../world/world-ledger";
import type { WorldSnapshotResult } from "../../world/snapshot";
import { cli } from "./cli";
import { composeFeatures } from "../compose";
import { testFeatureKernel } from "../../testing/features";
import { latestPage, openKey, worldOrigin } from "./register";
import { openRequest, resolveOpen, type OpenSources } from "./resolve";

type Row = Record<string, unknown>;

function connection(
  id: string,
  rows: { workspaces: Row[]; tabs?: Row[]; panes: Row[] },
  state: { stale?: boolean; actionable?: boolean } = {},
) {
  return {
    connection_id: id,
    label: `Host ${id}`,
    source: "herdr",
    is_default: false,
    state: "connected",
    generation: 3,
    snapshot_generation: 3,
    stale: state.stale ?? false,
    actionable: state.actionable ?? true,
    snapshot: { tabs: [], ...rows },
  };
}

const alpha = connection("alpha", {
  workspaces: [
    { workspace_id: "w1", name: "Harbour" },
    { workspace_id: "w2", name: "Lighthouse" },
  ],
  panes: [
    {
      pane_id: "p1",
      tab_id: "t1",
      workspace_id: "w1",
      terminal_id: "term-1",
      agent: "claude",
      agent_id: "agent-1",
      name: "Rowan",
    },
    {
      pane_id: "p2",
      tab_id: "t1",
      workspace_id: "w1",
      terminal_id: "term-2",
      name: "Shell",
    },
    {
      pane_id: "p3",
      tab_id: "t2",
      workspace_id: "w2",
      agent: "codex",
      name: "Juniper",
    },
  ],
});
const beta = connection("beta", {
  workspaces: [{ workspace_id: "w1", name: "Harbour" }],
  panes: [
    {
      pane_id: "p1",
      tab_id: "t9",
      workspace_id: "w1",
      agent: "pi",
      name: "Juniper",
    },
  ],
});
const gone = connection(
  "gamma",
  {
    workspaces: [{ workspace_id: "w7", name: "Attic" }],
    panes: [{ pane_id: "p7", workspace_id: "w7", agent: "kimi", name: "Moss" }],
  },
  { stale: true, actionable: false },
);

const asks: Record<string, Partial<LedgerAsk>> = {
  "ask-open": { question: "Ship the harbour map?" },
  "ask-done": {
    question: "Done?",
    answer: { text: "yes", at: 1, by: "owner" },
  },
  "ask-gone": { question: "Gone?", withdrawn: { at: 1 } },
};

const sources: OpenSources = {
  snapshot: async () =>
    ({
      revision: 1,
      observed_at: 0,
      connections: [alpha, beta, gone],
    }) as unknown as WorldSnapshotResult,
  ask: (id) =>
    asks[id] ? ({ id, options: [], ...asks[id] } as LedgerAsk) : undefined,
  library: async (connectionId) =>
    connectionId === "alpha"
      ? {
          memory: [{ id: "mem-1", path: "/example/project/notes/plan.md" }],
          artefacts: [{ id: "made-1", title: "Harbour map" }],
        }
      : connectionId === "beta"
        ? {
            memory: [{ id: "mem-1", path: "/example/other/plan.md" }],
            artefacts: [],
          }
        : { memory: [], artefacts: [] },
};

const someone: CliActor = { label: "agent", verified: true };
const onAlpha: CliActor = { ...someone, connection_id: "alpha" };
const open = (params: Record<string, unknown>, actor: CliActor = someone) =>
  resolveOpen(openRequest(params), actor, sources);
const failure = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    return error as { code: string; message: string };
  }
  throw new Error("expected a refusal");
};

test("an agent resolves by World name, pane:, tab: or ID, qualified by connection and generation", async () => {
  const rowan: WorldOpenTarget = {
    kind: "agent",
    connection_id: "alpha",
    generation: 3,
    workspace_id: "w1",
    pane_id: "p1",
    terminal_id: "term-1",
    label: "Rowan",
  };
  expect(await open({ kind: "agent", id: "rowan" })).toEqual(rowan);
  expect(await open({ kind: "agent", id: "agent-1" })).toEqual(rowan);
  expect(await open({ kind: "agent", id: "term-1" })).toEqual(rowan);
  // A tab names its agent, not the shell beside it.
  expect(await open({ kind: "agent", id: "tab:t1" })).toEqual(rowan);
  expect(await open({ kind: "agent", id: "Rowan", show: "files" })).toEqual({
    ...rowan,
    show: "files",
  });
  // pane:p1 is on two hosts: the caller's own host wins, else it is refused.
  expect(await open({ kind: "agent", id: "pane:p1" }, onAlpha)).toEqual(rowan);
  const both = await failure(open({ kind: "agent", id: "pane:p1" }));
  expect(both.code).toBe("refused");
  expect(
    await open({ kind: "agent", id: "pane:p1", connection_id: "beta" }),
  ).toMatchObject({ connection_id: "beta", pane_id: "p1", label: "Juniper" });
});

test("an ambiguous name is refused with its matches; an unknown one is not found", async () => {
  const twice = await failure(open({ kind: "agent", id: "Juniper" }));
  expect(twice.code).toBe("refused");
  expect(twice.message).toContain('"Juniper" names 2 agents');
  expect(twice.message).toContain(
    "Host alpha › Lighthouse › Juniper (pane:p3, --connection alpha)",
  );
  expect(twice.message).toContain(
    "Host beta › Harbour › Juniper (pane:p1, --connection beta)",
  );
  // Ambiguity by name is never settled by the caller's host.
  expect(
    (await failure(open({ kind: "agent", id: "Juniper" }, onAlpha))).code,
  ).toBe("refused");
  expect((await failure(open({ kind: "agent", id: "Nobody" }))).code).toBe(
    "not_found",
  );
  expect(
    (await failure(open({ kind: "agent", id: "x", connection_id: "nope" })))
      .code,
  ).toBe("not_found");
});

test("an element on an offline host is refused", async () => {
  const offline = await failure(open({ kind: "agent", id: "Moss" }));
  expect(offline.code).toBe("refused");
  expect(offline.message).toContain("offline");
  expect((await failure(open({ kind: "room", id: "Attic" }))).code).toBe(
    "refused",
  );
});

test("a room resolves by name or workspace:", async () => {
  expect(await open({ kind: "room", id: "lighthouse" })).toEqual({
    kind: "room",
    connection_id: "alpha",
    generation: 3,
    workspace_id: "w2",
    label: "Lighthouse",
  });
  expect((await failure(open({ kind: "room", id: "Harbour" }))).code).toBe(
    "refused",
  );
  expect(
    await open({ kind: "room", id: "workspace:w1" }, onAlpha),
  ).toMatchObject({ connection_id: "alpha", workspace_id: "w1" });
  expect(
    (await failure(open({ kind: "agent", id: "workspace:w1" }))).code,
  ).toBe("usage");
});

test("a question opens while Needs you lists it", async () => {
  expect(await open({ kind: "question", id: "ask-open" })).toEqual({
    kind: "question",
    ask_id: "ask-open",
    label: "Ship the harbour map?",
  });
  expect(
    (await failure(open({ kind: "question", id: "ask-done" }))).message,
  ).toContain("already answered");
  expect((await failure(open({ kind: "question", id: "ask-gone" }))).code).toBe(
    "refused",
  );
  expect((await failure(open({ kind: "question", id: "ask-none" }))).code).toBe(
    "not_found",
  );
});

test("a Library entry resolves on its host: the caller's first, else every current host", async () => {
  expect(await open({ kind: "library", id: "made-1" })).toEqual({
    kind: "library",
    connection_id: "alpha",
    wing: "artefacts",
    entry_id: "made-1",
    label: "Harbour map",
  });
  expect(
    await open({ kind: "library", id: "/example/project/notes/plan.md" }),
  ).toMatchObject({ wing: "memory", entry_id: "mem-1", label: "plan.md" });
  expect((await failure(open({ kind: "library", id: "mem-1" }))).code).toBe(
    "refused",
  );
  expect(await open({ kind: "library", id: "mem-1" }, onAlpha)).toMatchObject({
    connection_id: "alpha",
  });
  expect(
    await open({ kind: "library", id: "mem-1", connection_id: "beta" }),
  ).toMatchObject({ connection_id: "beta" });
});

test("a place's settings resolve by World's name for the place", async () => {
  const target = await open({ kind: "settings", id: "Observatory" });
  expect(target).toEqual({
    kind: "settings",
    place: "observatory",
    label: "for the observatory",
  });
  expect(isWorldOpenTarget(target)).toBe(true);
  expect(worldOpenLink("http://localhost:8787/", target)).toBe(
    "http://localhost:8787/?setting=integrations.agents",
  );
  expect((await failure(open({ kind: "settings", id: "cellar" }))).code).toBe(
    "not_found",
  );
  expect(isWorldOpenTarget({ ...target, place: "cellar" })).toBe(false);
});

test("a view resolves by its name", async () => {
  expect(await open({ kind: "view", id: "Board" })).toEqual({
    kind: "view",
    view: "board",
    label: "Board",
  });
  expect((await failure(open({ kind: "view", id: "office" }))).code).toBe(
    "not_found",
  );
});

test("a file opens in Code on the host whose deepest folder holds it", async () => {
  const north = connection("north", {
    workspaces: [
      {
        workspace_id: "w1",
        name: "Harbour",
        cwd: "/srv/example",
        worktree: { checkout_path: "/srv/example/harbour" },
      },
      { workspace_id: "w2", name: "Docs", cwd: "/srv/example/docs" },
      { workspace_id: "w3", name: "Home", cwd: "/srv" },
    ],
    panes: [
      {
        pane_id: "p1",
        workspace_id: "w1",
        agent: "claude",
        name: "Rowan",
        cwd: "/srv/example/harbour",
        foreground_cwd: "/srv/example/harbour/web",
      },
    ],
  });
  const south = connection("south", {
    workspaces: [{ workspace_id: "w9", name: "Harbour", cwd: "/srv/example" }],
    panes: [],
  });
  const away = connection(
    "west",
    {
      workspaces: [{ workspace_id: "w5", name: "Attic", cwd: "/srv/attic" }],
      panes: [],
    },
    { stale: true, actionable: false },
  );
  const fileSources: OpenSources = {
    ...sources,
    snapshot: async () =>
      ({
        revision: 1,
        observed_at: 0,
        connections: [north, south, away],
      }) as unknown as WorldSnapshotResult,
  };
  const openFile = (
    id: string,
    actor: CliActor = someone,
    extra: Record<string, unknown> = {},
  ) =>
    resolveOpen(
      openRequest({ kind: "file", id, code: true, ...extra }),
      actor,
      fileSources,
    );
  const onNorth: CliActor = { ...someone, connection_id: "north" };
  // The room's checkout holds it; the agent's deeper folder wins there.
  expect(await openFile("/srv/example/harbour/README.md:12", onNorth)).toEqual({
    kind: "file",
    connection_id: "north",
    generation: 3,
    workspace_id: "w1",
    path: "/srv/example/harbour/README.md",
    line: 12,
    label: "README.md:12",
  });
  expect(await openFile("/srv/example/harbour/web/app.ts", onNorth)).toEqual({
    kind: "file",
    connection_id: "north",
    generation: 3,
    path: "/srv/example/harbour/web/app.ts",
    label: "app.ts",
  });
  // Two hosts hold the folder: the caller's own wins, else it is refused.
  const both = await failure(openFile("/srv/example/notes.md"));
  expect(both.code).toBe("refused");
  expect(both.message).toContain(
    '2 hosts have a folder holding "/srv/example/notes.md"',
  );
  expect(both.message).toContain("--connection south");
  expect(await openFile("/srv/example/notes.md", onNorth)).toMatchObject({
    connection_id: "north",
    workspace_id: "w3",
  });
  expect(
    await openFile("/srv/example/notes.md", someone, {
      connection_id: "south",
    }),
  ).toMatchObject({ connection_id: "south", workspace_id: "w9" });
  // An offline host's file is refused, never moved to another host.
  expect(
    (
      await failure(
        openFile("/srv/attic/box.txt", someone, { connection_id: "west" }),
      )
    ).message,
  ).toContain("offline");
  expect((await failure(openFile("/elsewhere/x.txt"))).code).toBe("not_found");
  // --code is required, the path is absolute, and --code opens files only.
  expect(
    (
      await failure(
        Promise.resolve().then(() =>
          openRequest({ kind: "file", id: "/srv/example/a.ts" }),
        ),
      )
    ).message,
  ).toContain("needs --code");
  expect(
    (
      await failure(
        Promise.resolve().then(() =>
          openRequest({ kind: "file", id: "a.ts:3", code: true }),
        ),
      )
    ).message,
  ).toContain("absolute path");
  expect(
    (
      await failure(
        Promise.resolve().then(() =>
          openRequest({ kind: "room", id: "Harbour", code: true }),
        ),
      )
    ).code,
  ).toBe("usage");
  expect(
    isWorldOpenTarget({
      kind: "file",
      connection_id: "north",
      generation: 3,
      path: "/srv/example/a.ts",
      line: 4,
      label: "a.ts:4",
    }),
  ).toBe(true);
  for (const bad of [
    { path: "a.ts" },
    { path: "/srv/example/a.ts", line: 0 },
    { path: "/srv/\nexample" },
  ])
    expect(
      isWorldOpenTarget({
        kind: "file",
        connection_id: "north",
        generation: 3,
        label: "a.ts",
        ...bad,
      }),
    ).toBe(false);
});

test("the CLI parses kinds, show flags and --print, refusing malformed commands", () => {
  expect(parseWorldArgs("open", ["agent", "Rowan", "--chat"])).toMatchObject({
    command: "open",
    params: { kind: "agent", id: "Rowan", show: "chat" },
  });
  expect(
    parseWorldArgs("open", ["library", "made-1", "--print"]),
  ).toMatchObject({ params: { print: true }, plain: true });
  expect(
    parseWorldArgs("open", ["view", "town", "--print", "--json"]).plain,
  ).toBeUndefined();
  expect(
    parseWorldArgs("open", ["file", "/srv/example/a.ts:7", "--code"]),
  ).toMatchObject({
    params: { kind: "file", id: "/srv/example/a.ts:7", code: true },
  });
  for (const args of [
    [],
    ["planet", "x"],
    ["agent"],
    ["agent", "Rowan", "--chat", "--files"],
    ["room", "Harbour", "--terminal"],
    ["view", "town", "--all", "--print"],
    ["file", "/srv/example/a.ts"],
    ["room", "Harbour", "--code"],
  ])
    expect(() => parseWorldArgs("open", args)).toThrow();
});

const tui = {
  id: "alpha",
  label: "Alpha",
  type: "local",
  control_socket_path: "/run/example/herdr.sock",
  client_socket_path: "/run/example/client.sock",
  auto_connect: true,
} as const;

test("an agent on the Herdr TUI names the program that shows its terminal", async () => {
  const { run } = handler(someone);
  // Which Herdr it finds is the machine's; the terminal is the agent's.
  const { attach } = await run({ kind: "agent", id: "Rowan", print: true });
  expect((attach as TerminalAttach).argv.slice(-4)).toEqual([
    ...["terminal", "attach", "term-1", "--takeover"],
  ]);
  expect(
    await run({ kind: "view", id: "desk", print: true }),
  ).not.toHaveProperty("attach");
  const target = await open({ kind: "agent", id: "Rowan" });
  const here = { platform: "linux", herdr: "/opt/herdr" };
  expect(terminalAttach(target, tui, here)).toEqual({
    on_world_host: true,
    argv: [
      "env",
      "HERDR_SOCKET_PATH=/run/example/herdr.sock",
      "HERDR_CLIENT_SOCKET_PATH=/run/example/client.sock",
      "/opt/herdr",
      ...["terminal", "attach", "term-1", "--takeover"],
    ],
  });
  const ssh = {
    id: "alpha",
    label: "Alpha",
    type: "ssh",
    ssh_destination: "studio.example",
    remote_control_socket_path: "",
    remote_client_socket_path: "",
    remote_session: "work",
    auto_connect: true,
  } as const;
  expect(terminalAttach(target, ssh, here)).toEqual({
    on_world_host: false,
    argv: [
      ...["env", "herdr", "--session", "work"],
      ...["terminal", "attach", "term-1", "--takeover"],
    ],
  });
  // herdr-core shows its own terminals; Windows has no such program.
  expect(terminalAttach(target, undefined, here)).toBeNull();
  expect(
    terminalAttach(target, tui, { ...here, platform: "win32" }),
  ).toBeNull();
  expect(
    terminalAttach(target, { ...ssh, remote_platform: "windows" }, here),
  ).toBeNull();
});

const view = { kind: "view", view: "desk", label: "Desk" } as const;
type Delivered = { target: unknown; all: boolean }[];
function handler(actor: CliActor, pages = 2, use: OpenSources = sources) {
  const delivered: Delivered = [];
  const service = {
    sources: use,
    link: (target: unknown) =>
      worldOpenLink("http://localhost:8080", target as typeof view),
    networkLinks: (target: unknown) => [
      worldOpenLink("http://192.0.2.7:8080", target as typeof view),
    ],
    deliver: (target: unknown, all: boolean) => {
      delivered.push({ target, all });
      return { sessions: all ? pages : 1, of: pages };
    },
    profile: () => tui,
    pages: () => pages,
  };
  const run = (params: Record<string, unknown>) =>
    cli[0]!.handlers.open!({
      params,
      actor,
      get: (() => service) as never,
    } as never) as Promise<Record<string, unknown>>;
  return { run, delivered };
}

test("a verified agent opens it; an unverified caller and --print only get the link", async () => {
  const verified = handler(someone);
  const opened = await verified.run({ kind: "view", id: "desk" });
  expect(opened).toMatchObject({ target: view, opened: 1, pages: 2 });
  expect(verified.delivered).toEqual([{ target: view, all: false }]);
  expect(
    await verified.run({ kind: "view", id: "desk", all: true }),
  ).toMatchObject({ opened: 2 });
  expect(
    await verified.run({ kind: "view", id: "desk", print: true }),
  ).toMatchObject({
    opened: 0,
    print_only: "requested",
    network_links: [worldOpenLink("http://192.0.2.7:8080", view)],
  });
  expect(verified.delivered).toHaveLength(2);

  const unverified = handler({ label: "terminal", verified: false });
  expect(await unverified.run({ kind: "view", id: "desk" })).toMatchObject({
    opened: 0,
    pages: 2,
    print_only: "unverified caller",
  });
  // How to show a terminal opens nothing, so this caller may know it too.
  expect(await unverified.run({ kind: "agent", id: "Rowan" })).toMatchObject({
    opened: 0,
    target: { terminal_id: "term-1", generation: expect.any(Number) },
    attach: { on_world_host: true },
  });
  expect(unverified.delivered).toEqual([]);

  const human = cli[0]!.agent!.human!;
  expect(human({ ...opened })).toBe(
    `Opened view Desk in the World page used last (2 open). Link:\n${opened.link}`,
  );
  expect(human({ ...opened, pages: 1 })).toContain("in the World page.");
  expect(human({ ...opened, print_only: "requested" })).toBe(
    opened.link as string,
  );
  expect(human({ ...opened, opened: 0, pages: 0 })).toContain(
    "No World page is open",
  );
});

test("the link carries the target in the notification hash and no token", () => {
  const link = worldOpenLink("https://world.example.test/", view);
  expect(link.startsWith(`https://world.example.test/${WORLD_LINK_HASH}`)).toBe(
    true,
  );
  const carried = JSON.parse(
    decodeURIComponent(link.slice(link.indexOf("=") + 1)),
  );
  expect(isWorldOpenNotification(carried)).toBe(true);
  expect(carried.open).toEqual(view);
  expect(link).not.toContain("token");
  expect(isWorldOpenTarget({ kind: "view", view: "office", label: "x" })).toBe(
    false,
  );
  expect(
    isWorldOpenTarget({
      kind: "agent",
      connection_id: "alpha",
      generation: -1,
      workspace_id: "w1",
      pane_id: "p1",
      label: "Rowan",
    }),
  ).toBe(false);
});

test("World's origin comes from its config; the page seen last is chosen", () => {
  expect(worldOrigin({ publicOrigin: "https://world.example.test" }, 1)).toBe(
    "https://world.example.test",
  );
  expect(worldOrigin({ host: "0.0.0.0", port: 0 }, 9100)).toBe(
    "http://localhost:9100",
  );
  expect(worldOrigin({ host: "::1", port: 9100, tls: {} }, null)).toBe(
    "https://[::1]:9100",
  );
  const [first, second, third] = [{}, {}, {}];
  const seen = new Map<object, number>([
    [first, 20],
    [second, 10],
  ]);
  expect(latestPage([first, second, third], (page) => seen.get(page))).toBe(
    first,
  );
  expect(latestPage([first, second, third], () => undefined)).toBe(third);
  expect(latestPage([], () => undefined)).toBeUndefined();
});

test("open shows the element in the page that saw the owner last, or in every page", async () => {
  const [older, newer, last] = [{}, {}, {}];
  const sent: [object, string][] = [];
  const composed = composeFeatures(
    testFeatureKernel({
      clients: new Set([older, newer, last]) as never,
      send: ((page: object, line: string) => {
        sent.push([page, line]);
        return true;
      }) as never,
      config: { host: "127.0.0.1", port: 9100 } as never,
    }),
  );
  const service = composed.get(openKey);
  // No page has seen the owner yet: the newest connected page.
  expect(service.deliver(view, false)).toEqual({ sessions: 1, of: 3 });
  expect(sent.at(-1)?.[0]).toBe(last);
  expect(JSON.parse(sent.at(-1)![1])).toEqual({
    control: { type: "world_open", target: view },
  });
  // The page the owner used last wins, however old its socket.
  await composed.rpc.get("world.presence.seen")!({
    ws: newer,
    id: "seen",
    method: "world.presence.seen",
    params: {},
    sendReply: () => {},
  } as never);
  service.deliver(view, false);
  expect(sent.at(-1)?.[0]).toBe(newer);
  sent.length = 0;
  expect(service.deliver(view, true)).toEqual({ sessions: 3, of: 3 });
  expect(sent.map(([page]) => page)).toEqual([older, newer, last]);
  expect(service.link(view)).toStartWith(
    `http://127.0.0.1:9100/${WORLD_LINK_HASH}`,
  );
});

const docHost = (id: string, label: string) => ({
  ...connection(id, {
    workspaces: [
      { workspace_id: "w1", name: "Harbour", cwd: "/example/harbour" },
      { workspace_id: "w2", name: "Home", cwd: "/home/example" },
    ],
    panes: [
      {
        pane_id: "p1",
        workspace_id: "w2",
        agent: "claude",
        name: "Rowan",
        cwd: "/srv/example/scratch",
      },
      { pane_id: "p2", workspace_id: "w2", name: "Shell", cwd: "/" },
    ],
  }),
  label,
});
const docSources: OpenSources = {
  ...sources,
  snapshot: async () =>
    ({
      revision: 1,
      observed_at: 0,
      connections: [docHost("alpha", "Alpha"), docHost("beta", "Beta")],
    }) as unknown as WorldSnapshotResult,
};
const openDoc = (params: Record<string, unknown>, actor: CliActor = onAlpha) =>
  resolveOpen(openRequest({ kind: "doc", ...params }), actor, docSources);

test("a document resolves in a room's folder or an agent's working folder on the caller's host", async () => {
  expect(await openDoc({ id: "/example/harbour/docs/./plan.md" })).toEqual({
    kind: "doc",
    connection_id: "alpha",
    generation: 3,
    workspace_id: "w1",
    path: "/example/harbour/docs/plan.md",
    label: "plan.md",
  });
  // An agent's working folder is read through that agent's room.
  expect(
    await openDoc({ id: "/srv/example/scratch/report.html" }),
  ).toMatchObject({
    workspace_id: "w2",
    path: "/srv/example/scratch/report.html",
  });
  // The caller's own room is preferred when its folder also holds it.
  expect(
    await openDoc(
      { id: "/example/harbour/a.md" },
      { ...onAlpha, workspace_id: "w1" },
    ),
  ).toMatchObject({ workspace_id: "w1" });
  // Without a host of its own, a caller must name one where both hold it.
  const both = await failure(openDoc({ id: "/example/harbour/a.md" }, someone));
  expect(both.code).toBe("refused");
  expect(both.message).toContain("add --connection");
  expect(
    await openDoc(
      { id: "/example/harbour/a.md", connection_id: "beta" },
      someone,
    ),
  ).toMatchObject({ connection_id: "beta" });
});

test("a document outside every folder World shows is refused, and a home or root folder never counts", async () => {
  for (const id of [
    "/etc/passwd",
    "/home/example/.ssh/id_example",
    "/example/harbour/../secrets.txt",
    "/example/harbour-other/a.md",
    "/example/harbour",
  ]) {
    const refused = await failure(openDoc({ id }));
    expect(refused.code).toBe("refused");
    expect(refused.message).toContain("never a whole disk or home folder");
    expect(refused.message).toContain("on Alpha");
  }
  expect((await failure(openDoc({ id: "notes/plan.md" }))).code).toBe("usage");
});

test("open doc takes a relative path from the caller's folder and keeps spaces", () => {
  expect(
    parseWorldArgs("open", ["doc", "notes/../notes and plans.md"]).params,
  ).toMatchObject({
    kind: "doc",
    id: `${process.cwd()}/notes and plans.md`,
  });
  expect(
    parseWorldArgs("open", ["doc", "/example/harbour/a.md", "--print"]),
  ).toMatchObject({
    params: { kind: "doc", id: "/example/harbour/a.md", print: true },
    plain: true,
  });
});

test("a verified agent opens a document; an unverified caller gets only its link", async () => {
  const target = {
    kind: "doc",
    connection_id: "alpha",
    generation: 3,
    workspace_id: "w1",
    path: "/example/harbour/plan.md",
    label: "plan.md",
  } as const;
  expect(isWorldOpenTarget(target)).toBe(true);
  expect(isWorldOpenTarget({ ...target, path: "/example/harbour/../x" })).toBe(
    false,
  );
  expect(isWorldOpenTarget({ ...target, path: "plan.md" })).toBe(false);
  const verified = handler(onAlpha, 2, docSources);
  expect(await verified.run({ kind: "doc", id: target.path })).toMatchObject({
    target,
    opened: 1,
  });
  expect(verified.delivered).toEqual([{ target, all: false }]);
  const unverified = handler(
    { label: "terminal", verified: false, connection_id: "alpha" },
    2,
    docSources,
  );
  expect(await unverified.run({ kind: "doc", id: target.path })).toMatchObject({
    opened: 0,
    print_only: "unverified caller",
  });
  expect(unverified.delivered).toEqual([]);
});
