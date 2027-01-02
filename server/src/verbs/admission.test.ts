import { expect, test } from "bun:test";
import { Type } from "typebox";
import { admitVerb, checkVerbResult } from "./admission";
import { registeredVerb } from "./registry";
import type { Admission, Verb } from "./types";

const admitted = (): Admission => ({
  actor: "cli_verified",
  authorized: () => true,
  capabilities: () => new Set(["world"]),
  preconditions: () => true,
});
const move = registeredVerb("cli", "town desk move")!;

test("core seen and favourite schemas admit native IDs and refuse names or routes", () => {
  const browser: Admission = { ...admitted(), actor: "browser" };
  for (const [method, fields] of [
    ["world.core.seen", { turn: 1, seen: null }],
    ["world.core.favourite", { favourite: true }],
  ] as const) {
    const verb = registeredVerb("rpc", method);
    const params = {
      connection_id: "core-example",
      connection_generation: 3,
      ...fields,
    };
    for (const terminal of ["t19", "t1b", "t1z", "t6kf3jk5"])
      admitVerb(verb, { ...params, terminal }, browser);
    for (const terminal of [
      "t0",
      "t01",
      "t1a",
      "t1l",
      "t1B",
      "box/t1b",
      "reviewer",
      `t1${"b".repeat(200)}`,
    ])
      expect(() => admitVerb(verb, { ...params, terminal }, browser)).toThrow(
        "invalid parameters",
      );
  }
});

test("unknown verbs and denied actors cannot dispatch", () => {
  expect(() => admitVerb(undefined, {}, admitted())).toThrow("unregistered");
  expect(() =>
    admitVerb(
      move,
      { target: "tab:t", herdr: true },
      {
        ...admitted(),
        actor: "assistant",
      },
    ),
  ).toThrow("denied");
});

test("TypeBox rejects invalid inputs and outputs at the service boundary", () => {
  expect(() => admitVerb(move, { target: 7, herdr: true }, admitted())).toThrow(
    "invalid parameters",
  );
  const verb: Verb = { ...move, output: Type.Object({ ok: Type.Boolean() }) };
  expect(() => checkVerbResult(verb, { ok: "yes" })).toThrow("invalid result");
  checkVerbResult(verb, { ok: true });
  expect(() =>
    admitVerb(
      registeredVerb("rpc", "pane.send_keys"),
      { keys: 7 },
      {
        ...admitted(),
        actor: "browser",
        capabilities: () => new Set(["runtime"]),
      },
    ),
  ).toThrow("invalid parameters");
  expect(() =>
    checkVerbResult(registeredVerb("rpc", "workspace.list")!, {
      workspaces: 7,
    }),
  ).toThrow("invalid result");
});

test("acknowledgements stay explicit, including conditional role replacement", () => {
  expect(() => admitVerb(move, { target: "tab:t" }, admitted())).toThrow(
    "--herdr",
  );
  admitVerb(move, { target: "tab:t", herdr: true }, admitted());
  const add = registeredVerb("cli", "group add")!;
  admitVerb(add, { group: "team", agent: "agent" }, admitted());
  expect(() =>
    admitVerb(
      add,
      { group: "team", agent: "agent", replace: true },
      admitted(),
    ),
  ).toThrow("--replace --yes");
  admitVerb(
    add,
    { group: "team", agent: "agent", replace: true, confirmed: true },
    admitted(),
  );
  expect(() =>
    admitVerb(
      add,
      { group: "room", agent: "agent", herdr_target: true },
      admitted(),
    ),
  ).toThrow("--herdr");
  expect(() =>
    admitVerb(
      add,
      { group: "room", agent: "agent", herdr: true, closes_room: true },
      admitted(),
    ),
  ).toThrow("--allow-close-room");
  admitVerb(
    add,
    {
      group: "room",
      agent: "agent",
      herdr: true,
      closes_room: true,
      allow_close_room: true,
    },
    admitted(),
  );
  for (const name of ["group delete", "group import"])
    expect(() =>
      admitVerb(registeredVerb("cli", name), { group: "team" }, admitted()),
    ).toThrow("--yes");
});

test("only an owner browser may supply confirmation", () => {
  const verb = registeredVerb("source", "github.pull-request.merge")!;
  const params = { key: "github:pr:example/project#1", verb: "merge" };
  const browser = {
    ...admitted(),
    actor: "browser" as const,
    capabilities: () => new Set(["github"]),
  };
  expect(() => admitVerb(verb, params, browser)).toThrow("confirmation");
  admitVerb(verb, params, { ...browser, browserConfirmed: true });
  for (const actor of ["cli_verified", "cli_unverified"] as const)
    expect(() =>
      admitVerb(verb, params, { ...browser, actor, browserConfirmed: true }),
    ).toThrow("denied");
});

test("dispatch rechecks current authorization, capabilities and preconditions", () => {
  let authorized = true;
  let available = true;
  let current = true;
  const admission: Admission = {
    actor: "cli_verified",
    authorized: () => authorized,
    capabilities: () => new Set(available ? ["world"] : []),
    preconditions: () => current,
  };
  const params = { target: "tab:t", herdr: true };
  admitVerb(move, params, admission);
  authorized = false;
  expect(() => admitVerb(move, params, admission)).toThrow("revoked");
  authorized = true;
  available = false;
  expect(() => admitVerb(move, params, admission)).toThrow("capability");
  available = true;
  current = false;
  expect(() => admitVerb(move, params, admission)).toThrow("precondition");
});

test("core room reads are browser-only and grant no other actor authority", () => {
  const verb = registeredVerb("rpc", "world.core.worktree.list")!;
  expect(verb.recovery).toBe("read");
  for (const actor of [
    "cli_verified",
    "cli_unverified",
    "assistant",
    "reconciler",
    "automation",
  ] as const) {
    expect(() =>
      admitVerb(
        verb,
        {
          connection_id: "box",
          connection_generation: 1,
          workspace_id: "w1",
        },
        { ...admitted(), actor },
      ),
    ).toThrow("denied");
  }
});

test("Town core moves require a scoped destination and a local native pane ID", () => {
  const verb = registeredVerb("rpc", "world.core.move");
  const browser: Admission = { ...admitted(), actor: "browser" };
  const target = { connection_id: "core-example", connection_generation: 3 };
  for (const pane_id of ["t1", "t1b", "t6kf3jk5"])
    admitVerb(
      verb,
      { ...target, kind: "pane", pane_id, tab_id: "desk" },
      browser,
    );
  admitVerb(
    verb,
    { ...target, kind: "desk", tab_id: "desk", workspace_id: "room" },
    browser,
  );
  for (const fields of [
    { kind: "pane", pane_id: "remote/t1", tab_id: "desk" },
    { kind: "pane", pane_id: "agent-name", tab_id: "desk" },
    { kind: "pane", pane_id: "t1" },
    { kind: "desk", tab_id: "desk" },
    { kind: "room", tab_id: "desk", workspace_id: "room" },
  ])
    expect(() => admitVerb(verb, { ...target, ...fields }, browser)).toThrow(
      "invalid parameters",
    );
});

test("world.command admits every entity and setting a view changes through World", () => {
  const browser: Admission = { ...admitted(), actor: "browser" };
  const verb = registeredVerb("rpc", "world.command");
  const on = { connection_id: "conn-example", generation: 2 };
  const command = (
    entity: object,
    field: string,
    expected: unknown,
    value: unknown,
    options?: object,
  ) => ({
    id: "cmd-1",
    entity,
    field,
    expected,
    value,
    ...(options ? { options } : {}),
  });
  // A desk or agent moved in Town, a cleared colour, a renamed agent, a
  // host's order, a pin, and both World settings.
  for (const params of [
    command({ kind: "tab", ...on, tab_id: "t1" }, "placement", "w1", "w2", {
      allow_close_room: true,
      inherited_color: true,
    }),
    command({ kind: "pane", ...on, pane_id: "p1" }, "placement", "t1", "w2", {
      allow_close_room: false,
    }),
    command({ kind: "room", ...on, room_id: "w1" }, "colour", "teal", ""),
    command(
      { kind: "agent", ...on, agent_id: "p1" },
      "name",
      "agent",
      "reviewer",
    ),
    command({ kind: "host", ...on }, "order", "a,b", "b,a", {
      spots_follow: true,
    }),
    command({ kind: "tab", ...on, tab_id: "t1" }, "pinned", "false", "true"),
    command(
      { kind: "setting", key: "runtimeGrouping" },
      "value",
      null,
      "runtime",
    ),
    command({ kind: "setting", key: "agentOrder" }, "value", null, [
      "conn-example/p1",
    ]),
  ])
    admitVerb(verb, params, browser);
  for (const params of [
    command({ kind: "tab", ...on }, "placement", "w1", "w2"),
    command({ kind: "desk", ...on, tab_id: "t1" }, "placement", "w1", "w2"),
    command(
      { kind: "tab", connection_id: "conn-example", tab_id: "t1" },
      "name",
      "a",
      "b",
    ),
    command({ kind: "tab", ...on, tab_id: "t1" }, "name", "a", 3),
    command(
      { kind: "setting", key: "agentOrder" },
      "value",
      null,
      "conn-example/p1",
    ),
    command({ kind: "setting", key: "theme" }, "value", null, "dark"),
  ])
    expect(() => admitVerb(verb, params, browser)).toThrow(
      "invalid parameters",
    );
});

test("tmux browser verbs admit qualified reads and opt-in, refusing malformed targets", () => {
  const browser: Admission = { ...admitted(), actor: "browser" };
  const screen = registeredVerb("rpc", "world.runtime.screen");
  const target = {
    connection_id: "fixture-tmux",
    generation: 3,
    pane: "%0",
    occupant: "process-A",
  };
  expect(screen?.recovery).toBe("read");
  admitVerb(screen, target, browser);
  for (const invalid of [
    { ...target, generation: -1 },
    { ...target, generation: 1.5 },
    { ...target, occupant: "" },
    { ...target, pane: "x".repeat(513) },
    { connection_id: "fixture-tmux", pane: "%0" },
  ])
    expect(() => admitVerb(screen, invalid, browser)).toThrow(
      "invalid parameters",
    );
  const enabled = registeredVerb("rpc", "connections.runtime_enabled");
  for (const value of [true, false])
    admitVerb(enabled, { id: "fixture-tmux", enabled: value }, browser);
  expect(() =>
    admitVerb(enabled, { id: "fixture-tmux", enabled: "yes" }, browser),
  ).toThrow("invalid parameters");
  const fixture = registeredVerb("rpc", "connections.runtime_fixture");
  for (const action of ["add", "restart"])
    admitVerb(fixture, { action }, browser);
  expect(() => admitVerb(fixture, { action: "type" }, browser)).toThrow(
    "invalid parameters",
  );
});
