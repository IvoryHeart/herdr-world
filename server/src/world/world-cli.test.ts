import {
  StorageOutcomeUnknown,
  StorageWriteRejected,
} from "../storage/world-protocol";
import { appearanceFor } from "../../../shared/appearance";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BoardStore } from "./board-store";
import type { CallerProcess } from "./caller-identity";
import type { WorldSnapshotResult } from "./snapshot";
import {
  createWorldCli,
  dismissAsk,
  NO_PANE,
  type CliHost,
  type WorldCliResponse,
} from "./world-cli";
import { createWorldCliService } from "./world-cli-service";
import { WorldLedger, type CliActor } from "./world-ledger";
import { WorldCommands } from "./commands";
import { createWorldColours } from "../service/world-colours";
import { createCommandHistory } from "../service/world-command-history";
import { createWorldOrder } from "../service/world-order";

const resultOf = (reply: WorldCliResponse) =>
  (reply as { result?: unknown }).result;

/*
 * Synthetic host "studio": workspace w1 with tabs w1:t1 (agent pane w1:p1,
 * whose shell is pid 100) and w1:t2 (agent pane w1:p2, shell pid 200).
 */
const PANES = [
  {
    pane_id: "w1:p1",
    tab_id: "w1:t1",
    workspace_id: "w1",
    terminal_id: "term_a",
    agent: "claude",
    shell: 100,
  },
  {
    pane_id: "w1:p2",
    tab_id: "w1:t2",
    workspace_id: "w1",
    terminal_id: "term_b",
    agent: "codex",
    shell: 200,
  },
];
const TABS = [
  { tab_id: "w1:t1", workspace_id: "w1", label: "one" },
  { tab_id: "w1:t2", workspace_id: "w1", label: "two" },
];

let root: string;
let calls: { method: string; params: Record<string, unknown> }[];
let tabOrder: string[];

function host(overrides: Partial<CliHost> = {}): CliHost {
  return {
    connection_id: "studio",
    generation: 2,
    local: true,
    async call(method, params) {
      calls.push({ method, params });
      const pane = PANES.find((entry) => entry.pane_id === params.pane_id);
      if (method === "pane.process_info")
        return pane
          ? { process_info: { pane_id: pane.pane_id, shell_pid: pane.shell } }
          : Promise.reject(new Error("pane not found"));
      if (method === "pane.get")
        return pane ? { pane } : Promise.reject(new Error("pane not found"));
      if (method === "tab.list")
        return {
          tabs: tabOrder.map((tab_id) => ({ tab_id, workspace_id: "w1" })),
        };
      if (method === "tab.move" || method === "pane.report_metadata")
        return { type: "ok" };
      throw new Error(`unexpected ${method}`);
    },
    ...overrides,
  };
}

const snapshot = (stale = false, ids = ["studio"]): WorldSnapshotResult => ({
  revision: 1,
  observed_at: 1,
  connections: ids.map((connection_id) => ({
    connection_id,
    label: "Studio",
    source: "test",
    is_default: true,
    state: "ready" as never,
    generation: 2,
    snapshot_generation: 2,
    stale,
    actionable: !stale,
    snapshot: {
      workspaces: [{ workspace_id: "w1", label: "room" }],
      tabs: TABS,
      panes: PANES,
      agents: [],
      coverage: {} as never,
      watch_admission: {} as never,
    },
  })),
});

/** A CLI process whose ancestor is the shell of `pid`'s pane. */
const inPane = (shell: number): CallerProcess[] => [
  { pid: 900, ppid: 800, pgrp: 800 },
  { pid: 800, ppid: shell, pgrp: 800 },
  { pid: shell, ppid: 1, pgrp: shell },
];

function setup(
  options: {
    stale?: boolean;
    hosts?: CliHost[];
    ids?: string[];
    observe?: () => void;
  } = {},
) {
  const board = new BoardStore(join(root, "board.json"));
  const ledger = new WorldLedger(join(root, "ledger.json"), {
    persist: false,
    now: () => 1_000,
  });
  const published = { board: 0, ledger: 0, asks: 0 };
  const world = worldCommands(
    board,
    ledger,
    () => (published.board += 1),
    (options.hosts ?? []).find((each) => each.connection_id === "studio"),
  );
  const cli = createWorldCli({
    appearance: world.appearance,
    board,
    ledger,
    hosts: () => options.hosts ?? [host()],
    defaultConnectionId: () => "studio",
    snapshot: async () => {
      const result = snapshot(options.stale, options.ids);
      options.observe?.();
      return result;
    },
    publishBoard: () => (published.board += 1),
    publishLedger: (_revision, asks) => {
      published.ledger += 1;
      if (asks) published.asks += 1;
    },
    now: () => 1_000,
  });
  /** Pane roots the service searched under, per call. */
  const searched: number[][] = [];
  const run = (
    command: string,
    params: Record<string, unknown> = {},
    pane: string | null = "w1:p1",
    chain: CallerProcess[] | null = inPane(100),
  ) =>
    cli.handle(
      { command, params, caller: pane ? { pane_id: pane } : {} },
      // As /proc would: the caller is found only under the pane's processes.
      chain &&
        ((roots) => {
          searched.push([...roots]);
          return chain.some((entry) => roots.includes(entry.pid))
            ? chain
            : null;
        }),
    );
  /** World reads "studio" again: its commands settle with what it shows. */
  const observe = async () => {
    const read = world.topology("studio", 2)!;
    world.commands.admittedRead({
      connectionId: "studio",
      generation: 2,
      epoch: 0,
      ...read,
    });
    await world.recorded();
  };
  return { board, ledger, published, run, searched, observe };
}

/**
 * World's colour and order commands over the test's Board and ledger
 * (service/world-commands.ts composes the same parts), reading "studio"
 * as the snapshot fixture shows it; an order runs on the host fake.
 */
function worldCommands(
  board: BoardStore,
  ledger: WorldLedger,
  publishBoard: () => void,
  /** The "studio" host the order runs on (default: the plain fake). */
  studio: CliHost = host(),
) {
  // World's newest read: the tabs in the order Herdr lists them.
  const topology = (id: string, generation: number) =>
    id === "studio" && generation === 2
      ? {
          rooms: [{ workspace_id: "w1", label: "room" }],
          tabs: tabOrder.map(
            (tab_id) => TABS.find((tab) => tab.tab_id === tab_id)!,
          ),
          panes: PANES,
        }
      : null;
  const colours = createWorldColours({
    snapshots: { topology } as never,
    board: () => board,
    publishBoard,
    agents: () => undefined,
  });
  const tui = studio;
  const order = createWorldOrder({
    connectionManager: {
      has: (connection: string) => connection === "studio",
      readyRuntimeLease: (connection: string) =>
        connection === "studio"
          ? {
              generation: 2,
              runtime: {
                tui: { call: (m: string, p: never) => tui.call(m, p) },
              },
              isCurrent: () => true,
            }
          : undefined,
    } as never,
    snapshots: { topology } as never,
    board: () => board,
    publishBoard,
  });
  let id = 0;
  const history = createCommandHistory({
    ledger: () => ledger,
    log: () => {},
    own: (entity, field) => colours.own(entity, field),
    newId: () => `cli-${++id}`,
  });
  const commands = new WorldCommands({
    now: () => 1_000,
    runtime: (connection) => (connection === "studio" ? "herdr" : null),
    rooms: (connection, generation) =>
      topology(connection, generation)?.rooms ?? null,
    own: (entity, field) => colours.own(entity, field),
    ordered: (entity) => order.ordered(entity),
    send: (command) =>
      command.field === "order" ? order.send(command) : colours.send(command),
    acknowledged: () => 0,
    publish: () => {},
    record: (command) => {
      const written = history.record(command);
      records.push(written);
      return written;
    },
    after: () => () => {},
  });
  /** Settles when every history record asked for so far is written. */
  const recorded = () => Promise.all(records);
  const records: Promise<void>[] = [];
  history.bind(commands);
  return { appearance: history.change, commands, topology, recorded };
}

beforeEach(() => {
  root = join(tmpdir(), `world-cli-${crypto.randomUUID()}`);
  mkdirSync(root, { recursive: true });
  calls = [];
  tabOrder = ["w1:t1", "w1:t2"];
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("caller identity", () => {
  test("a pane whose process runs there is verified, with its agent", async () => {
    const { run } = setup();
    expect(await run("whoami")).toMatchObject({
      ok: true,
      result: {
        label: "claude in w1:p1",
        verified: true,
        connection_id: "studio",
        terminal_id: "term_a",
      },
    });
  });

  test("a spoofed HERDR_PANE_ID from another pane is unverified", async () => {
    const { run } = setup();
    // The process runs in w1:p2 (shell 200) but claims w1:p1.
    const reply = await run("whoami", {}, "w1:p1", inPane(200));
    expect(reply).toMatchObject({
      ok: true,
      result: { label: "unverified w1:p1", verified: false },
    });
    // An unknown process, or a remote Herdr, cannot be checked either.
    expect((await run("whoami", {}, "w1:p1", null)).actor?.verified).toBe(
      false,
    );
    const remote = setup({ hosts: [host({ local: false })] });
    expect((await remote.run("whoami")).actor?.verified).toBe(false);
  });

  test("a caller naming no pane is unverified, and nothing is searched", async () => {
    const { run, searched } = setup();
    expect((await run("whoami", {}, null)).actor).toEqual({
      label: NO_PANE,
      verified: false,
    });
    expect(searched).toEqual([]);
    // A claim is searched for only under that pane's own processes.
    await run("whoami");
    expect(searched).toEqual([[100]]);
  });

  test("a pane claim must look like a Herdr pane ID", async () => {
    const { run } = setup();
    for (const claim of ["x".repeat(80), "w1:p1\nfake", "<b>w1</b>:p1", "w1"])
      expect(await run("whoami", {}, claim, null)).toMatchObject({
        ok: false,
        code: "usage",
      });
  });

  test("`me` needs a verified pane; spawn claims too", async () => {
    const { run } = setup();
    const spoofed = await run(
      "colour set",
      { target: "me", colour: "teal" },
      "w1:p1",
      inPane(200),
    );
    expect(spoofed).toMatchObject({ ok: false, code: "refused" });
    expect(
      await run("spawned-by", { parent: "w1:p2" }, "w1:p1", inPane(200)),
    ).toMatchObject({ ok: false, code: "refused" });
    expect(calls.some((call) => call.method === "pane.report_metadata")).toBe(
      false,
    );
  });
});

describe("Board and colour changes", () => {
  test("failed ledger persistence restores the previous colour and appearance binding", async () => {
    const { board, ledger, run } = setup();
    const target = {
      connection_id: "studio",
      kind: "tab" as const,
      native_id: "w1:t1",
      color_key: "studio:w1:t1",
      witness: ["old-terminal"],
    };
    board.patch([
      {
        op: "appearance.set",
        target,
        fields: { color: "pink", status: "Previous occupant" },
      },
    ]);
    const before = board.get();
    ledger.update = () => {
      throw new StorageWriteRejected("Synthetic ledger write failure");
    };
    expect(
      await run("colour set", { target: "me", colour: "teal" }),
    ).toMatchObject({ ok: false });
    expect(board.get().appearance).toEqual(before.appearance);
    expect(board.get().layout.colors).toEqual(before.layout.colors);
  });

  test("asynchronous definite ledger refusal restores the Board", async () => {
    const { board, ledger, run } = setup();
    const before = board.get();
    Object.defineProperty(ledger, "update", {
      value: () =>
        Promise.reject(
          new StorageWriteRejected("Synthetic rolled-back operation"),
        ),
    });
    expect(
      await run("colour set", { target: "me", colour: "teal" }),
    ).toMatchObject({ ok: false });
    expect(board.get().layout.colors).toEqual(before.layout.colors);
  });

  test("an unknown ledger outcome at acceptance sends nothing, then or after", async () => {
    const { board, ledger, run } = setup();
    Object.defineProperty(ledger, "update", {
      value: () =>
        Promise.reject(
          new StorageOutcomeUnknown("Synthetic commit acknowledgement lost"),
        ),
    });
    const before = board.get();
    // World records a command before it commits it: nothing is written.
    expect(
      await run("colour set", { target: "me", colour: "teal" }),
    ).toMatchObject({ ok: false, code: "refused" });
    expect(
      await run("colour set", { target: "me", colour: "blue" }),
    ).toMatchObject({ ok: false, code: "refused" });
    expect(board.get()).toEqual(before);
  });

  test("colour observation from a retired host cannot authorize a binding", async () => {
    const options: { hosts: CliHost[]; observe?: () => void } = {
      hosts: [host()],
    };
    options.observe = () => {
      options.hosts = [];
    };
    const { board, run } = setup(options);
    expect(
      await run(
        "colour set",
        { target: "tab:w1:t1", colour: "pink" },
        null,
        null,
      ),
    ).toMatchObject({ ok: false, code: "unavailable" });
    expect(board.get().revision).toBe(0);
  });

  test("CLI colour editing binds the current occupant and undo never restores an old occupant's colour", async () => {
    const { board, ledger, run } = setup();
    const target = {
      connection_id: "studio",
      kind: "tab" as const,
      native_id: "w1:t1",
      color_key: "studio:w1:t1",
      witness: ["old-terminal"],
    };
    board.patch([
      {
        op: "appearance.set",
        target,
        fields: { color: "pink", status: "Previous occupant" },
      },
    ]);
    expect(
      await run("colour set", { target: "me", colour: "teal" }),
    ).toMatchObject({ ok: true });
    expect(
      appearanceFor(board.get().appearance, { ...target, witness: ["term_a"] })
        ?.status,
    ).toBeUndefined();
    expect(
      appearanceFor(board.get().appearance, { ...target, witness: ["term_a"] }),
    ).not.toBeNull();
    await run("undo", { id: ledger.get().changes[0]!.id });
    expect(board.get().layout.colors[target.color_key]).toBeUndefined();
  });
  test("an older colour undo cannot erase a replacement occupant's equal-colour edit", async () => {
    const { board, ledger, run } = setup();
    await run("colour set", { target: "me", colour: "teal" });
    const old = ledger.get().changes[0]!.id;
    board.patch([
      {
        op: "appearance.set",
        target: {
          connection_id: "studio",
          kind: "tab",
          native_id: "w1:t1",
          color_key: "studio:w1:t1",
          witness: ["replacement-terminal"],
        },
        fields: { color: "teal" },
      },
    ]);
    expect(await run("undo", { id: old })).toMatchObject({
      ok: false,
      code: "refused",
    });
    expect(board.get().layout.colors["studio:w1:t1"]).toBe("teal");
  });

  test("colour set and reset write the tab's key, recorded and undoable", async () => {
    const { board, ledger, published, run } = setup();
    const set = await run("colour set", { target: "me", colour: "teal" });
    expect(set.ok).toBe(true);
    expect(board.get().layout.colors["studio:w1:t1"]).toBe("teal");
    const change = ledger.get().changes[0]!;
    // One World command, recorded under the caller, committed to World's store.
    expect(resultOf(set)).toEqual(change);
    expect(change).toMatchObject({
      command: "tab colour",
      actor: { label: "claude in w1:p1", verified: true },
      world_command: {
        entity: { kind: "tab", connection_id: "studio", tab_id: "w1:t1" },
        field: "colour",
        expected: "",
        value: "teal",
        state: "stored",
      },
    });
    expect(published.board).toBe(1);
    await run("undo", { id: change.id });
    expect(board.get().layout.colors["studio:w1:t1"]).toBeUndefined();
    expect(ledger.get().changes[0]!.undone_by).toBe(
      ledger.get().changes[1]!.id,
    );
    expect(await run("undo", { id: change.id })).toMatchObject({
      ok: false,
      code: "refused",
    });
    // A workspace has its own key; unknown colours are refused.
    await run("colour set", { target: "workspace:w1", colour: "red" });
    expect(board.get().layout.colors["studio:w1"]).toBe("red");
    expect(
      await run("colour set", { target: "tab:w1:t2", colour: "mauve" }),
    ).toMatchObject({ ok: false, code: "usage" });
  });

  test("pin, move and unpin a card", async () => {
    const { board, run } = setup();
    await run("board card pin", { target: "tab:w1:t2", x: 10, y: 20 });
    expect(board.get().layout.pinned["studio:w1:t2"]).toEqual({ x: 10, y: 20 });
    await run("board card move", { target: "tab:w1:t2", x: 5, y: -5 });
    expect(board.get().layout.pinned["studio:w1:t2"]).toEqual({ x: 15, y: 15 });
    await run("board card unpin", { target: "tab:w1:t2" });
    expect(board.get().layout.pinned["studio:w1:t2"]).toBeUndefined();
    expect(
      await run("board card unpin", { target: "tab:w1:t2" }),
    ).toMatchObject({ ok: false, code: "refused" });
    // An elastic card moves by its offset.
    await run("board card move", { target: "tab:w1:t1", x: 30, y: 0 });
    expect(board.get().layout.offsets["studio:w1:t1"]).toEqual({ x: 30, y: 0 });
  });

  test("group and ungroup by terminal, and undo a group", async () => {
    const { board, ledger, run } = setup();
    await run("board card group", { target: "me", with: "tab:w1:t2" });
    expect(
      board.get().relations.groups[0]?.members.map((member) => member.ref),
    ).toEqual([
      { connection_id: "studio", terminal_id: "term_b" },
      { connection_id: "studio", terminal_id: "term_a" },
    ]);
    expect(board.get().relations.group_changes!.at(-1)!.sender).toEqual({
      label: "claude in w1:p1",
      basis: "inferred",
      via: "cli",
    });
    await run("undo", { id: ledger.get().changes[0]!.id });
    expect(board.get().relations.groups).toEqual([]);
    expect(board.get().relations.group_changes!.at(-1)!.sender).toEqual({
      label: "claude in w1:p1",
      basis: "inferred",
      via: "cli",
    });
    await run("board card group", { target: "me", with: "pane:w1:p2" });
    await run("board card ungroup", { target: "me" });
    expect(board.get().relations.groups).toEqual([]);
    expect(await run("board card ungroup", { target: "me" })).toMatchObject({
      ok: false,
      code: "refused",
    });
  });

  test("unknown targets, stale hosts and bad input are refused", async () => {
    expect(
      await setup().run("colour set", { target: "tab:w9:t9", colour: "red" }),
    ).toMatchObject({ ok: false, code: "not_found" });
    expect(
      await setup({ stale: true }).run("colour set", {
        target: "tab:w1:t1",
        colour: "red",
      }),
    ).toMatchObject({ ok: false, code: "unavailable" });
    expect(await setup().run("merge")).toMatchObject({
      ok: false,
      code: "usage",
    });
  });
});

describe("Herdr changes", () => {
  test("a desk move needs --herdr, goes through World's order command and is undone through it once World saw it", async () => {
    const { ledger, run, observe } = setup();
    expect(
      await run("town desk move", { target: "tab:w1:t2", onto: "tab:w1:t1" }),
    ).toMatchObject({ ok: false, code: "refused" });
    expect(calls.some((call) => call.method === "tab.move")).toBe(false);
    // Already there: nothing sent.
    expect(
      await run("town desk move", {
        target: "tab:w1:t2",
        last: true,
        herdr: true,
      }),
    ).toMatchObject({ ok: true });
    expect(calls.some((call) => call.method === "tab.list")).toBe(false);
    await run("town desk move", {
      target: "tab:w1:t2",
      onto: "tab:w1:t1",
      herdr: true,
    });
    // World checks Herdr's order again, then moves the tab on its host.
    expect(
      calls
        .filter((call) => call.method.startsWith("tab."))
        .map(({ method, params }) => [method, params]),
    ).toEqual([
      ["tab.list", {}],
      ["tab.move", { tab_id: "w1:t2", insert_index: 0 }],
    ]);
    // One World command, recorded under the caller.
    const change = ledger.get().changes.at(-1)!;
    expect(change).toMatchObject({
      command: "room order",
      actor: { pane_id: "w1:p1" },
      world_command: {
        entity: { kind: "room", connection_id: "studio", room_id: "w1" },
        field: "order",
        expected: JSON.stringify(["w1:t1", "w1:t2"]),
        value: JSON.stringify(["w1:t2", "w1:t1"]),
      },
    });
    expect(change.undo).toBeNull();
    // Not seen yet: nothing to take back.
    expect(await run("undo", { id: change.id })).toMatchObject({
      ok: false,
      code: "refused",
    });
    // World reads the order Herdr now lists; the move settles.
    tabOrder = ["w1:t2", "w1:t1"];
    await observe();
    expect(ledger.change(change.id)?.world_command?.state).toBe("observed");
    calls = [];
    const undone = await run("undo", { id: change.id });
    expect(undone).toMatchObject({ ok: true });
    // The inverse order, checked against Herdr's and moved on its host.
    expect(
      calls
        .filter((call) => call.method.startsWith("tab."))
        .map(({ method, params }) => [method, params]),
    ).toEqual([
      ["tab.list", {}],
      ["tab.move", { tab_id: "w1:t1", insert_index: 0 }],
    ]);
    const undo = ledger.get().changes.at(-1)!;
    expect(undo).toMatchObject({
      actor: { pane_id: "w1:p1" },
      world_command: {
        field: "order",
        expected: JSON.stringify(["w1:t2", "w1:t1"]),
        value: JSON.stringify(["w1:t1", "w1:t2"]),
      },
    });
    expect(ledger.change(change.id)?.undone_by).toBe(undo.id);
    tabOrder = ["w1:t1", "w1:t2"];
    await observe();
    calls = [];
    // Undone once only.
    expect(await run("undo", { id: change.id })).toMatchObject({
      ok: false,
      code: "refused",
    });
    // The order changed by hand since the undo: undoing it is refused.
    tabOrder = ["w1:t2", "w1:t1"];
    await observe();
    expect(await run("undo", { id: undo.id })).toMatchObject({
      ok: false,
      code: "refused",
    });
    expect(calls.some((call) => call.method === "tab.move")).toBe(false);
  });

  test("spawned-by stamps the verified caller's pane", async () => {
    const { run } = setup();
    expect((await run("spawned-by", { parent: "w1:p2" })).ok).toBe(true);
    expect(
      calls.find((call) => call.method === "pane.report_metadata")?.params,
    ).toMatchObject({
      pane_id: "w1:p1",
      tokens: { spawned_by: "w1:p2", spawned_by_terminal: "term_b" },
    });
  });
});

describe("questions and results", () => {
  test("ask ls preserves dismissed states and withdrawal precedence, with stable ties and bounded ages", async () => {
    const { run, ledger } = setup();
    const actor = resultOf(await run("whoami")) as CliActor;
    await ledger.update((doc) => {
      const base = {
        at: 500,
        actor,
        question: "First line\r\nPrivate detail",
        options: [],
        owner_only: true,
      };
      doc.asks = [
        { ...base, id: "q-dismissed", dismissed: { at: 600, by: "owner" } },
        {
          ...base,
          id: "q-answer",
          answer: { at: 600, by: "owner", text: "Yes" },
          withdrawn: { at: 700 },
        },
        { ...base, id: "q-future", at: 2000 },
      ];
    });
    expect(resultOf(await run("ask ls"))).toEqual([
      { id: "q-future", state: "open", age_ms: 0, question: "First line" },
      {
        id: "q-answer",
        state: "withdrawn",
        age_ms: 500,
        question: "First line",
      },
      {
        id: "q-dismissed",
        state: "dismissed",
        age_ms: 500,
        question: "First line",
      },
    ]);
  });

  test("ask ls reads only the caller's questions, newest first, across closure", async () => {
    const { run, ledger, published } = setup();
    const first = resultOf(
      await run("ask", { question: "Proceed?\nMore detail" }),
    ) as { id: string };
    const second = resultOf(
      await run("ask", { question: "Which option?" }),
    ) as { id: string };
    const peer = resultOf(
      await run("ask", { question: "Peer's question?" }, "w1:p2", inPane(200)),
    ) as { id: string };
    await ledger.update((doc) => {
      doc.asks.find((ask) => ask.id === first.id)!.at = 100;
      doc.asks.find((ask) => ask.id === second.id)!.at = 900;
    });
    const before = structuredClone(ledger.get());
    const notices = { ...published };
    const runtimeCalls = calls.length;
    expect(await run("ask ls")).toMatchObject({
      ok: true,
      result: [
        {
          id: second.id,
          state: "open",
          age_ms: 100,
          question: "Which option?",
        },
        { id: first.id, state: "open", age_ms: 900, question: "Proceed?" },
      ],
    });
    expect(ledger.get()).toEqual(before);
    expect(published).toEqual(notices);
    expect(
      calls
        .slice(runtimeCalls)
        .every((call) =>
          ["pane.get", "pane.process_info"].includes(call.method),
        ),
    ).toBe(true);
    await run(
      "ask answer",
      { id: second.id, answer: "Yes" },
      "w1:p2",
      inPane(200),
    );
    await run("ask withdraw", { id: first.id });
    expect(await run("ask ls")).toMatchObject({
      ok: true,
      result: [
        { id: second.id, state: "answered" },
        { id: first.id, state: "withdrawn" },
      ],
    });
    expect(resultOf(await run("ask ls", {}, "w1:p2", inPane(200)))).toEqual([
      { id: peer.id, state: "open", age_ms: 0, question: "Peer's question?" },
    ]);
    expect(await run("ask ls", {}, null, null)).toMatchObject({
      ok: false,
      code: "refused",
    });
    expect(await run("ask ls", {}, "w1:p1", inPane(200))).toMatchObject({
      ok: false,
      code: "refused",
    });
  });

  test("reserved question words create no records, publication or alerts", async () => {
    const { run, ledger, published } = setup();
    const before = structuredClone(ledger.get());
    for (const question of [
      "ls",
      "list",
      "get",
      "answer",
      "withdraw",
      "help",
      "acknowledge",
      " LIST ",
    ]) {
      expect(await run("ask", { question })).toMatchObject({
        ok: false,
        code: "usage",
        error: expect.stringContaining("herdr-world ask"),
      });
    }
    expect(ledger.get()).toEqual(before);
    expect(published).toEqual({ board: 0, ledger: 0, asks: 0 });
    expect(calls.some((call) => call.method === "notification.show")).toBe(
      false,
    );
  });

  test("withdrawal releases an already held service read without an answer", async () => {
    const { run, ledger } = setup();
    const asked = await run("ask", { question: "Wait for a decision?" });
    const id = (resultOf(asked) as { id: string }).id;
    const observed = Promise.withResolvers<void>();
    const original = ledger.ask.bind(ledger);
    ledger.ask = (key) => {
      const entry = original(key);
      if (entry && !entry.withdrawn) observed.resolve();
      return entry;
    };
    const waiting = run("ask get", { id, wait_ms: 1000 });
    await observed.promise;
    await run("ask withdraw", { id });
    expect(await waiting).toMatchObject({
      ok: true,
      result: { withdrawn: { at: 1000 } },
    });
    expect(
      (resultOf(await run("ask get", { id })) as { answer?: unknown }).answer,
    ).toBeUndefined();
  });

  test("withdrawal survives session replacement in the same verified terminal", async () => {
    const current = host();
    const originalCall = current.call.bind(current);
    let session = "original-session";
    current.call = async (method, params) => {
      const result = await originalCall(method, params);
      return method === "pane.get"
        ? {
            pane: {
              ...(result as { pane: object }).pane,
              agent_session: {
                source: "reported",
                agent: "claude",
                kind: "id",
                value: session,
              },
            },
          }
        : result;
    };
    const { run, ledger } = setup({ hosts: [current] });
    const asked = await run("ask", {
      question: "Which design?",
      key: "example:design",
    });
    const id = (resultOf(asked) as { id: string }).id;
    expect(ledger.ask(id)?.actor).toMatchObject({
      connection_generation: 2,
      workspace_id: "w1",
      agent_session_id: "original-session",
      agent_session_fingerprint: expect.any(String),
    });
    session = "replacement-session";
    expect(await run("ask withdraw", { id })).toMatchObject({
      ok: true,
      result: { withdrawn: { at: 1000 } },
    });
    expect(ledger.openAsks().asks).toHaveLength(0);
  });

  /** A host whose Herdr names the agents in its panes (`agent.get`). */
  const naming = (overrides: Partial<CliHost> = {}) => {
    const base = host(overrides);
    return {
      ...base,
      call: async (method: string, params: Record<string, unknown>) =>
        method === "agent.get"
          ? {
              agent: {
                name: params.target === "w1:p1" ? "dispatch" : "reviewer",
              },
            }
          : base.call(method, params),
    };
  };

  test("an ask carries its asker's name; an unverified claim is placed at its one local pane", async () => {
    const { run, ledger } = setup({ hosts: [naming()] });
    const verified = await run(
      "ask",
      { question: "Ship?" },
      "w1:p2",
      inPane(200),
    );
    expect(
      ledger.ask((resultOf(verified) as { id: string }).id)?.actor,
    ).toMatchObject({ verified: true, pane_id: "w1:p2", name: "reviewer" });
    // A plain shell World cannot verify (e.g. behind a dev proxy).
    const claimed = await run(
      "ask",
      { question: "Which?\nMore." },
      "w1:p1",
      null,
    );
    expect(claimed).toMatchObject({ ok: true, actor: { verified: false } });
    expect(ledger.ask((resultOf(claimed) as { id: string }).id)?.actor).toEqual(
      {
        label: "unverified w1:p1",
        verified: false,
        connection_id: "studio",
        connection_generation: 2,
        pane_id: "w1:p1",
        tab_id: "w1:t1",
        terminal_id: "term_a",
        workspace_id: "w1",
        agent: "claude",
        name: "dispatch",
      },
    );
    // Still unverified: no cause keys, and its allowance is the shared one.
    expect(
      await run("ask", { question: "Again?", key: "k" }, "w1:p1", null),
    ).toMatchObject({ ok: false, code: "refused" });
  });

  test("concurrent asks keep one ask per cause and the shared allowance while Herdr is slow", async () => {
    const quick = naming();
    const slow = {
      ...quick,
      call: async (method: string, params: Record<string, unknown>) => {
        await new Promise((resolve) => setImmediate(resolve));
        return quick.call(method, params);
      },
    };
    const { run, ledger } = setup({ hosts: [slow] });
    const request = { question: "Ship?", key: "crew:7:ready" };
    const keyed = await Promise.all([run("ask", request), run("ask", request)]);
    expect(
      new Set(keyed.map((reply) => (resultOf(reply) as { id: string }).id))
        .size,
    ).toBe(1);
    const unverified = await Promise.all(
      Array.from({ length: 21 }, (_, index) =>
        run("ask", { question: `Which ${index}?` }, "w1:p1", null),
      ),
    );
    expect(unverified.filter((reply) => reply.ok)).toHaveLength(20);
    expect(unverified.filter((reply) => !reply.ok)).toMatchObject([
      { code: "question_cap" },
    ]);
    expect(
      ledger.openAsks().asks.filter((ask) => !ask.actor.verified),
    ).toHaveLength(20);
  });

  test("an unverified claim is never placed on a remote, unknown or ambiguous pane", async () => {
    const bare = {
      label: "unverified w1:p1",
      verified: false,
      pane_id: "w1:p1",
    };
    for (const hosts of [
      [naming({ local: false })],
      [naming(), naming({ connection_id: "second" })],
    ]) {
      const { run, ledger } = setup({ hosts });
      const asked = await run("ask", { question: "Where?" }, "w1:p1", null);
      expect(ledger.ask((resultOf(asked) as { id: string }).id)?.actor).toEqual(
        bare,
      );
    }
    const { run, ledger } = setup({ hosts: [naming()] });
    const asked = await run("ask", { question: "Where?" }, "w9:p9", null);
    expect(ledger.ask((resultOf(asked) as { id: string }).id)?.actor).toEqual({
      label: "unverified w9:p9",
      verified: false,
      pane_id: "w9:p9",
    });
  });

  for (const failure of [
    "timeout",
    "unavailable",
    "unsupported",
    "misleading-error",
    "malformed",
    "wrong-pane",
    "missing-terminal",
  ])
    for (const unknownFirst of [false, true])
      test(`an unverified ask remains unplaced with a matching host and ${failure}; unknown first=${unknownFirst}`, async () => {
        const uncertain = naming({
          connection_id: "second",
          call: async () => {
            if (failure === "misleading-error")
              throw new Error("unavailable: previous pane_not_found response");
            if (failure === "malformed") return { pane: null };
            if (failure === "wrong-pane")
              return { pane: { ...PANES[0], pane_id: "w9:p9" } };
            if (failure === "missing-terminal")
              return { pane: { pane_id: "w1:p1" } };
            throw new Error(
              failure === "unsupported" ? "method_not_found" : failure,
            );
          },
        });
        const candidates = unknownFirst
          ? [uncertain, naming()]
          : [naming(), uncertain];
        const { run, ledger } = setup({ hosts: candidates });
        const asked = await run("ask", { question: "Where?" }, "w1:p1", null);
        expect(asked).toMatchObject({ ok: true, actor: { verified: false } });
        expect(
          ledger.ask((resultOf(asked) as { id: string }).id)?.actor,
        ).toEqual({
          label: "unverified w1:p1",
          verified: false,
          pane_id: "w1:p1",
        });
      });

  test("a malformed sole-local pane reply cannot place an unverified ask", async () => {
    for (const pane of [
      { ...PANES[0], pane_id: "w9:p9" },
      { pane_id: "w1:p1" },
      [],
    ]) {
      const { run, ledger } = setup({
        hosts: [host({ call: async () => ({ pane }) })],
      });
      const asked = await run("ask", { question: "Where?" }, "w1:p1", null);
      expect(ledger.ask((resultOf(asked) as { id: string }).id)?.actor).toEqual(
        { label: "unverified w1:p1", verified: false, pane_id: "w1:p1" },
      );
    }
  });

  for (const remote of [false, true])
    test(`confirmed absence permits unique local placement; other host remote=${remote}`, async () => {
      let reads = 0;
      const absent = naming({
        connection_id: "second",
        local: !remote,
        call: async () => {
          reads++;
          throw new Error(remote ? "timeout" : "pane_not_found: no such pane");
        },
      });
      const { run, ledger } = setup({ hosts: [naming(), absent] });
      const asked = await run("ask", { question: "Where?" }, "w1:p1", null);
      expect(
        ledger.ask((resultOf(asked) as { id: string }).id)?.actor,
      ).toMatchObject({
        verified: false,
        connection_id: "studio",
        connection_generation: 2,
        terminal_id: "term_a",
        name: "dispatch",
      });
      expect(reads).toBe(remote ? 0 : 1);
    });

  test("the owner dismisses without answering: waits end and a keyed cause stays closed until withdrawn", async () => {
    const { run, ledger } = setup();
    const request = {
      question: "Ship?",
      key: "crew:7:ready",
      owner_only: true,
    };
    const id = (resultOf(await run("ask", request)) as { id: string }).id;
    const waiting = run("ask get", { id, wait_ms: 1000 });
    dismissAsk(ledger, id, "owner", 1_000);
    expect(await waiting).toMatchObject({
      ok: true,
      result: { id, dismissed: { at: 1000, by: "owner" } },
    });
    expect(ledger.openAsks().asks).toEqual([]);
    expect(resultOf(await run("ask get", { id })) as object).not.toHaveProperty(
      "answer",
    );
    // A keyed repeat returns the dismissed ask, as it does an answered one.
    expect(await run("ask", request)).toMatchObject({
      ok: true,
      result: { id, dismissed: { by: "owner" } },
    });
    expect(
      await run("ask answer", { id, answer: "yes" }, "w1:p2", inPane(200)),
    ).toMatchObject({ ok: false, code: "refused" });
    const revision = ledger.get().revision;
    dismissAsk(ledger, id, "owner", 2_000);
    expect(ledger.ask(id)?.dismissed).toEqual({ at: 1000, by: "owner" });
    expect(ledger.get().revision).toBe(revision + 1);
    // The asker's withdrawal releases the key; a recurrence asks afresh.
    expect(await run("ask withdraw", { id })).toMatchObject({
      ok: true,
      result: { withdrawn: { at: 1000 }, dismissed: { by: "owner" } },
    });
    const next = (resultOf(await run("ask", request)) as { id: string }).id;
    expect(next).not.toBe(id);
    // Answered or unknown questions cannot be dismissed.
    ledger.update((document) => {
      document.asks.find((entry) => entry.id === next)!.answer = {
        text: "Ship",
        at: 1,
        by: "owner",
      };
    });
    expect(() => dismissAsk(ledger, next, "owner", 1)).toThrow(
      "already answered",
    );
    expect(() => dismissAsk(ledger, "q-none", "owner", 1)).toThrow(
      "no question q-none",
    );
  });

  test("World's pages dismiss a question through world.ask.dismiss", async () => {
    const path = join(root, "service-ledger.json");
    const serviceLedger = new WorldLedger(path);
    const lines: string[] = [];
    const board = new BoardStore(join(root, "board.json"));
    const service = createWorldCliService({
      board: () => board,
      ledger: () => serviceLedger,
      now: Date.now,
      connections: () => ({
        list: () => [],
        readyRuntimeLease: () => null,
        defaultId: () => null,
      }),
      snapshots: () => null,
      townMoveQueues: new Map(),
      publishBoard: () => {},
      broadcast: (line) => lines.push(line),
    });
    const ledger = new WorldLedger(path, { persist: false });
    expect(ledger.openAsks().asks).toEqual([]);
    const asked = await service.http(
      new Request("http://127.0.0.1/api/world/cli", {
        method: "POST",
        body: JSON.stringify({
          command: "ask",
          params: { question: "Ship?" },
        }),
      }),
      { address: "127.0.0.1", port: 40000 },
      8787,
      () => true,
    );
    const { result } = (await asked.json()) as { result: { id: string } };
    expect(
      await service.rpc("world.ask.dismiss", { id: result.id }),
    ).toMatchObject({
      asks: [],
    });
    expect(lines.at(-1)).toContain('"asks":true');
    await expect(service.rpc("world.ask.dismiss", {})).rejects.toThrow(
      "a dismissal needs a question ID",
    );
    await expect(
      service.rpc("world.ask.answer", { id: result.id, answer: "Ship" }),
    ).rejects.toThrow("dismissed by the owner");
  });

  test("a cause is asked once, only its verified asker can withdraw, and recurrence is fresh", async () => {
    const { run, ledger, published } = setup();
    const request = {
      question: "READY #7: should this ship?",
      key: "crew:7:ready",
      owner_only: true,
    };
    const first = await run("ask", request);
    const id = (resultOf(first) as { id: string }).id;
    expect(await run("ask", request)).toMatchObject({
      ok: true,
      result: { id },
    });
    expect(ledger.openAsks().asks).toHaveLength(1);
    expect(published.asks).toBe(1);
    expect(
      await run("ask withdraw", { id }, "w1:p2", inPane(200)),
    ).toMatchObject({ ok: false, code: "refused" });
    expect(await run("ask withdraw", { id }, null, null)).toMatchObject({
      ok: false,
      code: "refused",
    });
    expect(await run("ask withdraw", { id })).toMatchObject({
      ok: true,
      result: { withdrawn: { at: 1000 } },
    });
    expect(ledger.openAsks().asks).toEqual([]);
    const revision = ledger.get().revision;
    await run("ask withdraw", { id });
    expect(ledger.get().revision).toBe(revision);
    expect(
      await run("ask answer", { id, answer: "yes" }, "w1:p2", inPane(200)),
    ).toMatchObject({ ok: false, code: "refused" });
    const next = await run("ask", request);
    expect((resultOf(next) as { id: string }).id).not.toBe(id);
  });

  test("withdraw by cause key recovers only the asking occupant's retained question", async () => {
    const { run, ledger } = setup();
    const request = { question: "Ship?", key: "demo:ready", owner_only: true };
    const first = await run("ask", request);
    const id = (resultOf(first) as { id: string }).id;
    const sibling = await run("ask", request, "w1:p2", inPane(200));
    const other = (resultOf(sibling) as { id: string }).id;
    expect(await run("ask withdraw", { key: request.key })).toMatchObject({
      ok: true,
      result: { id, withdrawn: { at: 1000 } },
    });
    expect(ledger.openAsks().asks.map((ask) => ask.id)).toEqual([other]);
    const revision = ledger.get().revision;
    expect(await run("ask withdraw", { key: request.key })).toMatchObject({
      ok: true,
      result: { id },
    });
    expect(await run("ask withdraw", { key: "absent" })).toMatchObject({
      ok: false,
      code: "not_found",
    });
    expect(ledger.get().revision).toBe(revision);
    expect(
      await run("ask withdraw", { key: request.key }, null, null),
    ).toMatchObject({ ok: false, code: "refused" });
    const next = await run("ask", request);
    const nextId = (resultOf(next) as { id: string }).id;
    expect(nextId).not.toBe(id);
    expect(await run("ask withdraw", { key: request.key })).toMatchObject({
      ok: true,
      result: { id: nextId },
    });
    expect(ledger.ask(other)!.withdrawn).toBeUndefined();
  });

  test("a keyed repeat returns its retained answer without reopening the question", async () => {
    const { run, ledger, published } = setup();
    const request = { question: "Ship?", key: "demo:ready", owner_only: true };
    const first = await run("ask", request);
    const id = (resultOf(first) as { id: string }).id;
    ledger.update((document) => {
      document.asks[0]!.answer = { text: "Wait", at: 1000, by: "owner" };
    });
    const before = published.asks;
    expect(await run("ask", request)).toMatchObject({
      ok: true,
      result: { id, answer: { text: "Wait" } },
    });
    expect(published.asks).toBe(before);
    expect(ledger.openAsks().asks).toEqual([]);
  });

  test("an ask waits for its answer; owner-only questions refuse agents", async () => {
    const { ledger, published, run } = setup();
    const ask = await run("ask", {
      question: "Ship it?",
      options: ["yes", "no"],
      owner_only: true,
    });
    const id = (resultOf(ask) as { id: string }).id;
    expect(await run("ask get", { id })).toMatchObject({
      ok: true,
      result: { question: "Ship it?", options: ["yes", "no"] },
    });
    expect(
      await run("ask answer", { id, answer: "yes" }, "w1:p2", inPane(200)),
    ).toMatchObject({ ok: false, code: "refused" });
    const open = await run("ask", { question: "Which host?" });
    const openId = (resultOf(open) as { id: string }).id;
    expect(
      await run(
        "ask answer",
        { id: openId, answer: "studio" },
        "w1:p2",
        inPane(200),
      ),
    ).toMatchObject({
      ok: true,
      result: { answer: { text: "studio", by: "codex in w1:p2" } },
    });
    expect(ledger.get().asks[0]!.answer).toBeUndefined();
    // Pages fetch only the open questions, and only when one changed.
    expect(ledger.openAsks().asks.map((entry) => entry.id)).toEqual([id]);
    expect(published.asks).toBe(3);
  });

  test("answers survive cause withdrawal and keyed repeats do not ask the owner twice", async () => {
    const { run, ledger } = setup();
    const request = { question: "Which host?", key: "example:host" };
    const first = await run("ask", request);
    const id = (resultOf(first) as { id: string }).id;
    await run("ask answer", { id, answer: "studio" }, "w1:p2", inPane(200));
    expect(await run("ask", request)).toMatchObject({ result: { id } });
    expect(ledger.get().asks).toHaveLength(1);
    await run("ask withdraw", { id });
    expect(ledger.ask(id)).toMatchObject({
      answer: { text: "studio" },
      withdrawn: { at: 1000 },
    });
  });

  test("results are kept with their task, status and PR", async () => {
    const { run } = setup();
    await run("result", {
      task: "FM-1",
      summary: "Fixed it",
      pr: 12,
      status: "done",
    });
    await run("result", { task: "FM-2", summary: "Stuck", status: "blocked" });
    expect(
      await run("result", { task: "FM-3", summary: "x", status: "maybe" }),
    ).toMatchObject({ ok: false, code: "usage" });
    expect(await run("result ls", { task: "FM-1" })).toMatchObject({
      ok: true,
      result: [
        {
          task: "FM-1",
          summary: "Fixed it",
          pr: 12,
          status: "done",
          actor: { label: "claude in w1:p1" },
        },
      ],
    });
  });

  test("history filters by actor", async () => {
    const { run } = setup();
    await run("colour set", { target: "me", colour: "teal" });
    await run("colour set", { target: "tab:w1:t2", colour: "red" }, null, null);
    const mine = await run("history", { actor: "w1:p1" });
    expect((resultOf(mine) as unknown[]).length).toBe(1);
    const owner = await run("history", { actor: NO_PANE });
    expect(resultOf(owner)).toMatchObject([
      { summary: "Set tab colour to “red”" },
    ]);
  });
});

describe("review fixes", () => {
  test("undo refuses when the card changed since, and goes last first", async () => {
    const { board, ledger, run } = setup();
    await run("board card pin", { target: "tab:w1:t2", x: 10, y: 20 });
    await run("board card pin", { target: "tab:w1:t2", x: 30, y: 40 });
    const [first, second] = ledger.get().changes;
    expect(await run("undo", { id: first!.id })).toMatchObject({
      ok: false,
      code: "refused",
    });
    expect(board.get().layout.pinned["studio:w1:t2"]).toEqual({ x: 30, y: 40 });
    await run("undo", { id: second!.id });
    expect(board.get().layout.pinned["studio:w1:t2"]).toEqual({ x: 10, y: 20 });
    await run("undo", { id: first!.id });
    expect(board.get().layout.pinned["studio:w1:t2"]).toBeUndefined();
  });

  test("undoing an ungroup rebuilds the group it left", async () => {
    const { board, ledger, run } = setup();
    await run("board card group", { target: "me", with: "tab:w1:t2" });
    await run("board card ungroup", { target: "me" });
    expect(board.get().relations.groups).toEqual([]);
    await run("undo", { id: ledger.get().changes[1]!.id });
    expect(
      board
        .get()
        .relations.groups[0]?.members.map((m) =>
          typeof m.ref === "string" ? undefined : m.ref.terminal_id,
        )
        .sort(),
    ).toEqual(["term_a", "term_b"]);
  });

  test("a question is never answered by its asker or an unverified caller", async () => {
    const { run } = setup();
    const ask = await run("ask", { question: "Merge order?" });
    const id = (resultOf(ask) as { id: string }).id;
    expect(await run("ask answer", { id, answer: "mine" })).toMatchObject({
      ok: false,
      code: "refused",
    });
    expect(
      await run("ask answer", { id, answer: "x" }, "w1:p2", null),
    ).toMatchObject({ ok: false, code: "refused" });
    expect(
      await run("ask answer", { id, answer: "x" }, null, null),
    ).toMatchObject({ ok: false, code: "refused" });
  });

  test("open questions are capped per caller", async () => {
    const { run } = setup();
    for (let index = 0; index < 20; index += 1)
      expect((await run("ask", { question: `q${index}` })).ok).toBe(true);
    expect(await run("ask", { question: "one more" })).toMatchObject({
      ok: false,
      code: "question_cap",
    });
  });

  test("unverified callers share one allowance, whatever pane they claim", async () => {
    const { run } = setup();
    for (let index = 0; index < 20; index += 1)
      expect(
        (await run("ask", { question: `q${index}` }, `w9:p${index}`, null)).ok,
      ).toBe(true);
    expect(
      await run("ask", { question: "one more" }, "w9:p99", null),
    ).toMatchObject({ ok: false, code: "question_cap" });
    expect(
      await run("ask", { question: "one more" }, null, null),
    ).toMatchObject({ ok: false, code: "question_cap" });
    // A verified pane still has its own.
    expect((await run("ask", { question: "mine" })).ok).toBe(true);
  });

  test("`me` never resolves on another host, and points must be numbers", async () => {
    const other = host({ connection_id: "laptop" });
    const { run } = setup({
      hosts: [host(), other],
      ids: ["studio", "laptop"],
    });
    expect(
      await run("colour set", {
        target: "me",
        colour: "red",
        connection: "laptop",
      }),
    ).toMatchObject({ ok: false, code: "refused" });
    expect(
      await run("board card pin", { target: "me", x: "10", y: null }),
    ).toMatchObject({ ok: false, code: "usage" });
  });

  test("a Herdr failure is unavailable, not the caller's fault", async () => {
    const failing = host({
      call: async (method, params) => {
        if (method === "tab.list") throw new Error("socket closed: synthetic");
        return host().call(method, params);
      },
    });
    const { run } = setup({ hosts: [failing] });
    expect(
      await run("town desk move", {
        target: "tab:w1:t2",
        onto: "tab:w1:t1",
        herdr: true,
      }),
    ).toMatchObject({ ok: false, code: "unavailable" });
  });
});
