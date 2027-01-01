import { expect, test } from "bun:test";
import {
  CODEX_NO_THREAD,
  CODEX_SEVERAL_THREADS,
} from "../agent/process-transcript";
import { coreHostShell } from "../host-access/host";
import { CoreRpcError, CoreUnavailableError } from "../herdr-core/errors";

import {
  createAgentSessionFileAccess,
  type AgentSessionFileAccess,
} from "../agent/session-file-access";
import {
  createProcessConversations,
  publishedConversation,
  readProcessClaim,
  withProcessSessions,
  type ProcessClaim,
} from "./process-conversations";
import { coreFront, tuiFront } from "./runtime-fronts";
import type { WorldAgentEntry } from "./snapshot-types";

const ID = "019a0000-0000-7000-8000-000000000001";
const rollout = `/home/example/.codex/sessions/2026/11/30/rollout-2026-11-30T09-00-00-${ID}.jsonl`;

type Read =
  | { kind: "id" | "path"; value: string }
  | { kind: "unknown"; reason: string }
  | null;

type Seat = { foreground?: unknown; occupancy?: number; remote?: boolean };

/**
 * The one reader over a herdr-core terminal whose listing `seat` gives,
 * read afresh each time core's view is asked (once before and once after
 * the host read).
 */
const readCore = (
  seat: () => Seat,
  files: AgentSessionFileAccess | undefined,
  harness: string,
) => {
  let last: Seat = {};
  return readProcessClaim(
    coreFront(
      {
        terminal: () => {
          last = seat();
          return { foreground: last.foreground, remote: last.remote };
        },
        occupancy: () => last.occupancy ?? null,
      },
      "t1",
    ),
    files,
    harness,
  );
};

const host = (
  foreground: unknown[],
  session: Read,
  claude: string | null = null,
) => {
  const calls: string[] = [];
  const files = {
    findClaudeSessionForProcess: async (pid: number) => {
      calls.push(`record ${pid}`);
      return claude;
    },
    findAgentSessionForProcess: async (agent: string, pid: number) => {
      calls.push(`files ${agent} ${pid}`);
      return session;
    },
  } as unknown as AgentSessionFileAccess;
  const call = async (method: string, params: Record<string, unknown>) => {
    calls.push(`${method} ${String(params.pane_id)}`);
    return { process_info: { foreground_processes: foreground } };
  };
  return { calls, files, call };
};

test("a TUI pane's foreground harness process names its conversation, or World says why not", async () => {
  // Codex with its rollout: known; with only its lock: empty.
  let fake = host([{ pid: 4242, name: "codex" }], {
    kind: "path",
    value: rollout,
  });
  expect(
    await readProcessClaim(tuiFront(fake.call, "w1:p1"), fake.files, "codex"),
  ).toEqual({
    state: "known",
    session: { kind: "path", value: rollout },
  });
  expect(fake.calls).toEqual(["pane.process_info w1:p1", "files codex 4242"]);
  fake = host([{ pid: 4242, name: "codex" }], { kind: "id", value: ID });
  expect(
    await readProcessClaim(tuiFront(fake.call, "w1:p1"), fake.files, "codex"),
  ).toEqual({
    state: "empty",
    session: { kind: "id", value: ID },
  });
  // Claude's own session record comes first.
  fake = host([{ pid: 4243, name: "claude" }], null, ID);
  expect(
    await readProcessClaim(tuiFront(fake.call, "w1:p1"), fake.files, "claude"),
  ).toEqual({
    state: "known",
    session: { kind: "id", value: ID },
  });
  expect(fake.calls).toEqual(["pane.process_info w1:p1", "record 4243"]);

  const unknown = async (
    harness: string,
    foreground: unknown[],
    session: Read = null,
    files = true,
  ) => {
    const fake = host(foreground, session);
    return readProcessClaim(
      tuiFront(fake.call, "w1:p1"),
      files ? fake.files : undefined,
      harness,
    );
  };
  expect(await unknown("kimi", [{ pid: 4242, name: "kimi" }])).toEqual({
    state: "unknown",
    reason: "kimi keeps no process record World reads",
  });
  expect(await unknown("codex", [{ pid: 4242, name: "zsh" }])).toEqual({
    state: "unknown",
    reason: "no codex process in front",
  });
  expect(
    await unknown("codex", [
      { pid: 4242, name: "codex" },
      { pid: 4244, name: "codex" },
    ]),
  ).toEqual({ state: "unknown", reason: "several codex processes in front" });
  // A gone or reused pid: nothing read.
  expect(await unknown("codex", [{ pid: 4242, name: "codex" }])).toEqual({
    state: "unknown",
    reason: "the process could not be read",
  });
  // Codex keeps every thread it took (evidence.md, 2.4): several with none
  // written last, or none held by the TUI itself (a shared app-server), are
  // the reader's own reason.
  for (const reason of [CODEX_SEVERAL_THREADS, CODEX_NO_THREAD])
    expect(
      await unknown("codex", [{ pid: 4242, name: "codex" }], {
        kind: "unknown",
        reason,
      }),
    ).toEqual({ state: "unknown", reason });
  expect(await unknown("claude", [{ pid: 4242, name: "claude" }])).toEqual({
    state: "unknown",
    reason: "the process names no conversation",
  });
  expect(
    await unknown("codex", [{ pid: 4242, name: "codex" }], null, false),
  ).toEqual({
    state: "unknown",
    reason: "the host cannot be read",
  });
  const failing = await readProcessClaim(
    tuiFront(async () => {
      throw new Error("gone");
    }, "w1:p1"),
    host([], null).files,
    "codex",
  );
  expect(failing).toEqual({
    state: "unknown",
    reason: "the runtime did not list the process",
  });
});

test("a herdr-core terminal's listed foreground leader names its conversation, or World says why not", async () => {
  const seat =
    (foreground: unknown, occupancy = 1) =>
    () => ({
      foreground,
      occupancy,
    });
  const claude = { pid: 4243, name: "claude", argv: ["claude"] };
  const codex = { pid: 4242, name: "node", argv: ["node", "/opt/bin/codex"] };
  // Claude's own session record; Codex's rollout (its argv names it).
  let fake = host([], null, ID);
  expect(await readCore(seat(claude), fake.files, "claude")).toEqual({
    state: "known",
    session: { kind: "id", value: ID },
  });
  expect(fake.calls).toEqual(["record 4243"]);
  fake = host([], { kind: "path", value: rollout });
  expect(await readCore(seat(codex), fake.files, "codex")).toEqual({
    state: "known",
    session: { kind: "path", value: rollout },
  });
  expect(fake.calls).toEqual(["files codex 4242"]);
  // No harness record for the process: unknown, with the reason.
  fake = host([], null);
  expect(await readCore(seat(claude), fake.files, "claude")).toEqual({
    state: "unknown",
    reason: "the process names no conversation",
  });
  // Nothing is read for a foreground that is not the harness (a shell, a
  // wrapper the harness runs inside), none at all, or a harness without
  // process records.
  fake = host([], null, ID);
  for (const foreground of [
    { pid: 4241, name: "bash", argv: ["bash", "run.sh"] },
    undefined,
    { name: "claude", argv: ["claude"] },
  ])
    expect(await readCore(seat(foreground), fake.files, "claude")).toEqual({
      state: "unknown",
      reason: "no claude process in front",
    });
  expect(
    await readCore(
      seat({ pid: 4244, name: "kimi", argv: ["kimi"] }),
      fake.files,
      "kimi",
    ),
  ).toEqual({
    state: "unknown",
    reason: "kimi keeps no process record World reads",
  });
  // A terminal on another machine core reaches is never read on this host.
  expect(
    await readCore(
      () => ({ foreground: claude, occupancy: 1, remote: true }),
      fake.files,
      "claude",
    ),
  ).toEqual({
    state: "unknown",
    reason: "the terminal runs on another machine",
  });
  expect(fake.calls).toEqual([]);
  expect(await readCore(seat(claude), undefined, "claude")).toEqual({
    state: "unknown",
    reason: "the host cannot be read",
  });
  // Another program in front, or another occupant, by the time the read
  // lands: the read names nothing.
  for (const after of [
    { foreground: { ...claude, pid: 4250 }, occupancy: 1 },
    { foreground: claude, occupancy: 2 },
  ]) {
    let reads = 0;
    expect(
      await readCore(
        () => (reads++ ? after : { foreground: claude, occupancy: 1 }),
        host([], null, ID).files,
        "claude",
      ),
    ).toEqual({
      state: "unknown",
      reason: "the terminal changed while World read it",
    });
  }
  // A new working folder alone is the same program.
  let reads = 0;
  expect(
    await readCore(
      () => ({
        foreground: { ...claude, cwd: reads++ ? "/work/b" : "/work/a" },
        occupancy: 1,
      }),
      host([], null, ID).files,
      "claude",
    ),
  ).toEqual({ state: "known", session: { kind: "id", value: ID } });
});

test("launch arguments name the conversation only when nothing else does, on both runtimes", async () => {
  const LAUNCHED = "019a0000-0000-7000-8000-00000000000a";
  const claude = {
    pid: 4243,
    name: "claude",
    argv: ["claude", "--resume", LAUNCHED],
  };
  const launch: ProcessClaim = {
    state: "known",
    session: { kind: "id", value: LAUNCHED },
    source: "launch",
  };
  // Claude's own record outranks its launch ID (after /clear it differs).
  let fake = host([claude], null, ID);
  expect(
    await readProcessClaim(tuiFront(fake.call, "w1:p1"), fake.files, "claude"),
  ).toEqual({ state: "known", session: { kind: "id", value: ID } });
  // Without a record, the launch ID names it: on a TUI pane and on core.
  fake = host([claude], null, null);
  expect(
    await readProcessClaim(tuiFront(fake.call, "w1:p1"), fake.files, "claude"),
  ).toEqual(launch);
  expect(
    await readCore(
      () => ({ foreground: claude, occupancy: 1 }),
      fake.files,
      "claude",
    ),
  ).toEqual(launch);
  // A host World cannot read still has the launch arguments it listed.
  expect(
    await readCore(
      () => ({ foreground: claude, occupancy: 1 }),
      undefined,
      "claude",
    ),
  ).toEqual(launch);
  // A harness without process records: only its launch arguments.
  fake = host([], null);
  for (const [harness, argv] of [
    ["pi", ["pi", "--session-id", LAUNCHED]],
    ["kimi", ["kimi", "--session", LAUNCHED]],
    ["omp", ["omp", "--resume", LAUNCHED]],
  ] as const)
    expect(
      await readCore(
        () => ({
          foreground: { pid: 4250, name: harness, argv },
          occupancy: 1,
        }),
        fake.files,
        harness,
      ),
    ).toEqual(launch);
  expect(fake.calls).toEqual([]);
  // A Codex process that holds several threads stays unknown: its launch
  // thread is not evidence of the current one.
  fake = host([], { kind: "unknown", reason: CODEX_SEVERAL_THREADS });
  expect(
    await readCore(
      () => ({
        foreground: {
          pid: 4242,
          name: "codex",
          argv: ["codex", "resume", LAUNCHED],
        },
        occupancy: 1,
      }),
      fake.files,
      "codex",
    ),
  ).toEqual({ state: "unknown", reason: CODEX_SEVERAL_THREADS });
});

test("a launch claim fills in only where the runtime reports nothing, and is never a disagreement", () => {
  const launch: ProcessClaim = {
    state: "known",
    session: { kind: "id", value: ID },
    source: "launch",
  };
  const bare = { pane_id: "w1:p1", terminal_id: "t1", agent: "pi" };
  const report = { source: "herdr:pi", agent: "pi", kind: "id", value: "p-1" };
  expect(
    withProcessSessions(
      [bare, { ...bare, terminal_id: "t2", agent_session: report }],
      new Map([
        ["t1", launch],
        ["t2", launch],
      ]),
    ),
  ).toEqual([
    { ...bare, agent_session: { kind: "id", value: ID, source: "launch" } },
    { ...bare, terminal_id: "t2", agent_session: report },
  ]);
  const agent: WorldAgentEntry = {
    agent_id: "a-00000001",
    state: "live",
    harness: "pi",
    folder: "/work/demo",
    name: null,
    conversation: { state: "known", item: "pi/p-1" },
    seat: { connection_id: "tui", terminal_id: "t1" },
  };
  const connections = [
    {
      connection_id: "tui",
      snapshot: { panes: [{ terminal_id: "t1", agent_session: report }] },
    },
  ] as never;
  // The runtime's report stands over an older launch ID: no conflict.
  expect(
    publishedConversation(agent, connections, () => launch).conversation,
  ).toEqual({
    state: "known",
    item: "pi/p-1",
    source: "herdr:pi",
  });
  // With no report, the conversation the launch arguments name says so.
  expect(
    publishedConversation(
      { ...agent, conversation: { state: "known", item: `pi/${ID}` } },
      [
        { connection_id: "tui", snapshot: { panes: [{ terminal_id: "t1" }] } },
      ] as never,
      () => launch,
    ).conversation,
  ).toEqual({ state: "known", item: `pi/${ID}`, source: "launch" });
});

test("an agent's folder names its conversation only when nothing else does, on both runtimes", async () => {
  const SAVED =
    "/home/example/.pi/agent/sessions/--work--/2026-12-01_p-saved.jsonl";
  const LAUNCHED = "019a0000-0000-7000-8000-00000000000a";
  const searched: string[] = [];
  const files = {
    findAgentSessionForProcess: async () => null,
    findPiSessionForCwd: async (cwd: string) => {
      searched.push(cwd);
      return cwd === "/work" ? { path: SAVED, mtimeMs: 1 } : null;
    },
  } as unknown as AgentSessionFileAccess;
  const folder = { path: "/work", shared: false };
  const directory: ProcessClaim = {
    state: "known",
    session: { kind: "id", value: "p-saved" },
    source: "directory",
  };
  const onCore = (argv: string[] | null) =>
    readProcessClaim(
      coreFront(
        {
          terminal: () => ({
            foreground: argv && { pid: 4260, name: "pi", argv },
          }),
          occupancy: () => (argv ? 1 : 0),
        },
        "t1",
      ),
      files,
      "pi",
      folder,
    );
  const onTui = (argv: string[]) =>
    readProcessClaim(
      tuiFront(
        async () => ({
          process_info: {
            foreground_processes: [{ pid: 4260, name: "pi", argv }],
          },
        }),
        "w1:p1",
      ),
      files,
      "pi",
      folder,
    );
  // The newest session the harness saved for the folder, on either runtime,
  // with or without a process World can see in front.
  expect(await onTui(["pi"])).toEqual(directory);
  expect(await onCore(["pi"])).toEqual(directory);
  expect(await onCore(null)).toEqual(directory);
  // Launch arguments outrank it.
  expect(await onCore(["pi", "--session-id", LAUNCHED])).toEqual({
    state: "known",
    session: { kind: "id", value: LAUNCHED },
    source: "launch",
  });
  expect(searched).toEqual(["/work", "/work", "/work"]);
  // Another folder: none saved there.
  expect(
    await readProcessClaim(onCoreFront(), files, "pi", {
      path: "/elsewhere",
      shared: false,
    }),
  ).toEqual({
    state: "unknown",
    reason: "pi saved no session for this agent's folder",
  });
  // Two agents of the harness in one folder: the folder says nothing of
  // whose session is whose, so neither is named, and nothing is searched.
  searched.length = 0;
  expect(
    await readProcessClaim(onCoreFront(), files, "pi", {
      path: "/work",
      shared: true,
    }),
  ).toEqual({
    state: "unknown",
    reason: "several pi agents work in this folder",
  });
  // A host World cannot read is not searched; Grok, Antigravity and Muse
  // keep their sessions on this machine only, so an SSH host has none.
  expect(
    await readProcessClaim(onCoreFront(), undefined, "pi", folder),
  ).toEqual({ state: "unknown", reason: "the host cannot be read" });
  for (const harness of ["grok", "agy", "muse"])
    expect(
      await readProcessClaim(
        onCoreFront(),
        { ...files, remote: true } as AgentSessionFileAccess,
        harness,
        folder,
      ),
    ).toEqual({
      state: "unknown",
      reason: `${harness} saved no session for this agent's folder`,
    });
  expect(searched).toEqual([]);
});

/** A herdr-core terminal with no process in front. */
const onCoreFront = () =>
  coreFront(
    { terminal: () => ({ foreground: null }), occupancy: () => 0 },
    "t1",
  );

test("World reads each agent's folder, its foreground first, and tells when two agents share it", async () => {
  const reads: unknown[] = [];
  const conversations = createProcessConversations({
    now: () => 0,
    reader: () => async (paneId, harness, folder) => {
      reads.push([paneId, harness, folder]);
      return { state: "unknown", reason: "none" };
    },
    isCurrent: () => true,
    changed: () => {},
  });
  conversations.claims("tui", 1, [
    {
      pane_id: "w1:p1",
      terminal_id: "t1",
      agent: "grok",
      cwd: "/identity",
      foreground_cwd: "/work/a",
    },
    { pane_id: "w1:p2", terminal_id: "t2", agent: "muse", cwd: "/work/b" },
    { pane_id: "w1:p3", terminal_id: "t3", agent: "Muse Code", cwd: "/work/b" },
    // Another harness in the same folder does not make it shared.
    { pane_id: "w1:p4", terminal_id: "t4", agent: "pi", cwd: "/work/b" },
    // Claude and Codex are never read by their folder.
    { pane_id: "w1:p5", terminal_id: "t5", agent: "claude", cwd: "/work/b" },
  ]);
  await conversations.settled();
  expect(reads).toEqual([
    ["w1:p1", "grok", { path: "/work/a", shared: false }],
    ["w1:p2", "muse", { path: "/work/b", shared: true }],
    ["w1:p3", "muse", { path: "/work/b", shared: true }],
    ["w1:p4", "pi", { path: "/work/b", shared: false }],
    ["w1:p5", "claude", undefined],
  ]);
});

test("a folder claim fills in only where the runtime reports nothing, is never a disagreement, and is published as one", () => {
  const directory: ProcessClaim = {
    state: "known",
    session: { kind: "id", value: "g-1" },
    source: "directory",
  };
  const bare = { pane_id: "w1:p1", terminal_id: "t1", agent: "grok" };
  const report = {
    source: "herdr:grok",
    agent: "grok",
    kind: "id",
    value: "g-2",
  };
  expect(
    withProcessSessions(
      [bare, { ...bare, terminal_id: "t2", agent_session: report }],
      new Map([
        ["t1", directory],
        ["t2", directory],
      ]),
    ),
  ).toEqual([
    {
      ...bare,
      agent_session: { kind: "id", value: "g-1", source: "directory" },
    },
    { ...bare, terminal_id: "t2", agent_session: report },
  ]);
  const agent: WorldAgentEntry = {
    agent_id: "a-00000001",
    state: "live",
    harness: "grok",
    folder: "/work/demo",
    name: null,
    conversation: { state: "known", item: "grok/g-2" },
    seat: { connection_id: "tui", terminal_id: "t1" },
  };
  expect(
    publishedConversation(
      agent,
      [
        {
          connection_id: "tui",
          snapshot: { panes: [{ terminal_id: "t1", agent_session: report }] },
        },
      ] as never,
      () => directory,
    ).conversation,
  ).toEqual({ state: "known", item: "grok/g-2", source: "herdr:grok" });
  expect(
    publishedConversation(
      { ...agent, conversation: { state: "known", item: "grok/g-1" } },
      [
        { connection_id: "tui", snapshot: { panes: [{ terminal_id: "t1" }] } },
      ] as never,
      () => directory,
    ).conversation,
  ).toEqual({ state: "known", item: "grok/g-1", source: "directory" });
  // Two agents in one folder: World names none, and says why.
  expect(
    publishedConversation(
      { ...agent, conversation: { state: "unknown", item: null } },
      [
        { connection_id: "tui", snapshot: { panes: [{ terminal_id: "t1" }] } },
      ] as never,
      () => ({
        state: "unknown",
        reason: "several grok agents work in this folder",
      }),
    ).conversation,
  ).toEqual({
    state: "unknown",
    item: null,
    reason: "several grok agents work in this folder",
  });
});

test("one reader: a harness process names the same conversation whichever runtime has it in front", async () => {
  for (const [harness, process, read] of [
    ["claude", { pid: 4243, name: "claude" }, null],
    ["codex", { pid: 4242, name: "codex" }, { kind: "path", value: rollout }],
  ] as const) {
    const tui = host([process], read, ID);
    const core = host([], read, ID);
    const viaTui = await readProcessClaim(
      tuiFront(tui.call, "w1:p1"),
      tui.files,
      harness,
    );
    const viaCore = await readCore(
      () => ({ foreground: { ...process, argv: [harness] }, occupancy: 1 }),
      core.files,
      harness,
    );
    expect(viaTui.state).toBe("known");
    expect(viaCore).toEqual(viaTui);
    // The runtime only said which process is in front; the host read the
    // same records for it.
    expect(core.calls).toEqual(tui.calls.slice(1));
  }
});

test("a herdr-core agent on an SSH host is read on that host", async () => {
  const SESSION = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
  const commands: string[][] = [];
  const shell = coreHostShell({
    async hostFiles(method, params) {
      if (method === "file.read") {
        const path = params.path as string;
        if (path === "/config/sessions/4243.json")
          return {
            text: JSON.stringify({
              pid: 4243,
              sessionId: SESSION,
              procStart: "987654",
            }),
            lines: 1,
            last: 1,
          };
        if (path === "/proc/4242/fdinfo/7")
          return { text: "flags:\t02002\n", lines: 1, last: 1 };
        if (path === rollout) return { text: "{}\n", lines: 1, last: 1 };
        throw new CoreRpcError("missing", -32000, "not_found");
      }
      expect(method).toBe("machine.exec");
      expect(params.line).toBeUndefined();
      const argv = params.argv as string[];
      commands.push(argv);
      let text = "";
      let code = 0;
      if (argv[0] === "cat") {
        if (argv.at(-1)!.includes("4245")) code = 1;
        else text = `4242 (example) ${Array(19).fill("0").join(" ")} 987654`;
      } else if (argv[0] === "printenv" || argv[0] === "realpath")
        text = "/config\n";
      else if (argv[0] === "stat")
        text = `81a4 1 1 1 1 1 42 ${argv.includes("-L") ? "/proc/4242/fd/7" : "/"}\n`;
      else if (argv[0] === "find") text = "/proc/4242/fd/7\0";
      else if (argv[0] === "readlink") text = `${rollout}\n`;
      else code = 1;
      return { code, stdout: Buffer.from(text).toString("base64"), stderr: "" };
    },
  });
  const files = createAgentSessionFileAccess({
    shell,
    runBinaryProcessWithTimeout: async () => {
      throw new Error("unexpected SSH");
    },
    shQuote: (s) => s,
  });
  expect(files.remote).toBe(true);
  const seat = (pid: number, name: string) => () => ({
    foreground: { pid, name, argv: [name] },
    occupancy: 1,
  });
  expect(await readCore(seat(4243, "claude"), files, "claude")).toEqual({
    state: "known",
    session: { kind: "id", value: SESSION },
  });
  expect(await readCore(seat(4242, "codex"), files, "codex")).toEqual({
    state: "known",
    session: { kind: "path", value: rollout },
  });
  expect(await readCore(seat(4245, "claude"), files, "claude")).toEqual({
    state: "unknown",
    reason: "the process names no conversation",
  });
  expect(commands.length).toBeGreaterThan(0);
  expect(commands.every((argv) => !["sh", "bash"].includes(argv[0]!))).toBe(
    true,
  );
});

test("a herdr-core host World cannot read says so, not that the process names no conversation", async () => {
  let lost = true;
  const shell = coreHostShell({
    async hostFiles(method, params) {
      // A command queue so full that hc never answers in time.
      if (lost) throw new CoreUnavailableError(`timeout: ${method}`);
      if (method === "file.read")
        throw new CoreRpcError("missing", -32000, "not_found");
      const argv = params.argv as string[];
      const text = argv[0] === "printenv" ? "/config\n" : "";
      return {
        code: text ? 0 : 1,
        stdout: Buffer.from(text).toString("base64"),
        stderr: "",
      };
    },
  });
  const files = createAgentSessionFileAccess({
    shell,
    runBinaryProcessWithTimeout: async () => {
      throw new Error("unexpected SSH");
    },
    shQuote: (s) => s,
  });
  const seat = () => ({
    foreground: { pid: 4243, name: "claude", argv: ["claude"] },
    occupancy: 1,
  });
  expect(await readCore(seat, files, "claude")).toEqual({
    state: "unknown",
    reason: "the host cannot be read",
  });
  // Once the host answers and holds no record, the process names nothing.
  lost = false;
  expect(await readCore(seat, files, "claude")).toEqual({
    state: "unknown",
    reason: "the process names no conversation",
  });
});

test("a command that ran past its time on the host, or an SSH host that failed, says the host cannot be read", async () => {
  const seat = () => ({
    foreground: { pid: 4243, name: "claude", argv: ["claude"] },
    occupancy: 1,
  });
  const unreadable = {
    state: "unknown",
    reason: "the host cannot be read",
  } as const;
  // herdr-core: hc ended the command at its time on the host (-1).
  let slow = true;
  const core = createAgentSessionFileAccess({
    shell: coreHostShell({
      async hostFiles(method, params) {
        if (method === "file.read")
          throw new CoreRpcError("missing", -32000, "not_found");
        const argv = params.argv as string[];
        if (argv[0] === "printenv")
          return {
            code: 0,
            stdout: Buffer.from("/config\n").toString("base64"),
          };
        if (slow) return { code: 124, timed_out: true, stdout: "", stderr: "" };
        return { code: 1, stdout: "", stderr: "" };
      },
    }),
    runBinaryProcessWithTimeout: async () => {
      throw new Error("unexpected SSH");
    },
    shQuote: (s) => s,
  });
  expect(await readCore(seat, core, "claude")).toEqual(unreadable);
  slow = false;
  expect(await readCore(seat, core, "claude")).toEqual({
    state: "unknown",
    reason: "the process names no conversation",
  });
  // A Herdr TUI host over SSH: a refused session (255), then one that
  // could not run at all.
  let failure: "refused" | "thrown" | null = "refused";
  const ssh = createAgentSessionFileAccess({
    sshHost: "host.example",
    shQuote: (text) => `'${text}'`,
    async runBinaryProcessWithTimeout(argv) {
      const line = argv.at(-1)!;
      if (line.includes("'printenv'"))
        return { code: 0, stdout: Buffer.from("/config\n"), stderr: "" };
      if (failure === "thrown") throw new Error("ssh exited");
      if (failure === "refused")
        return { code: 255, stdout: Buffer.alloc(0), stderr: "refused" };
      return { code: 1, stdout: Buffer.alloc(0), stderr: "" };
    },
  });
  expect(await readCore(seat, ssh, "claude")).toEqual(unreadable);
  failure = "thrown";
  expect(await readCore(seat, ssh, "claude")).toEqual(unreadable);
  failure = null;
  expect(await readCore(seat, ssh, "claude")).toEqual({
    state: "unknown",
    reason: "the process names no conversation",
  });
});

test("claims are read on a changed listing or after 5 s, kept per generation, and come before Herdr's report", async () => {
  let now = 0;
  const reads: string[] = [];
  const landed: Promise<unknown>[] = [];
  const changed: string[] = [];
  let current = 1;
  let answer: ProcessClaim = {
    state: "known",
    session: { kind: "id", value: ID },
  };
  const conversations = createProcessConversations({
    now: () => now,
    reader: (id, generation) => (paneId, harness) => {
      reads.push(`${id}@${generation} ${paneId} ${harness}`);
      const read = Promise.resolve(answer);
      landed.push(read.then(() => undefined));
      return read;
    },
    isCurrent: (_id, generation) => generation === current,
    changed: (id, generation) => changed.push(`${id}@${generation}`),
  });
  const pane = (fields: Record<string, unknown> = {}) => ({
    pane_id: "w1:p1",
    terminal_id: "t1",
    agent: "codex",
    agent_status: "idle",
    ...fields,
  });
  const settle = async () => {
    await Promise.all(landed.splice(0));
  };
  expect(conversations.claims("tui", 1, [pane()]).size).toBe(0);
  await settle();
  expect(changed).toEqual(["tui@1"]);
  expect(conversations.claims("tui", 1, [pane()])).toEqual(
    new Map([["t1", answer]]),
  );
  expect(reads).toEqual(["tui@1 w1:p1 codex"]);
  // A new status reads again; the same claim is no change.
  conversations.claims("tui", 1, [pane({ agent_status: "working" })]);
  await settle();
  expect([reads.length, changed.length]).toEqual([2, 1]);
  now += 5_000;
  answer = { state: "unknown", reason: "no codex process in front" };
  conversations.claims("tui", 1, [pane({ agent_status: "working" })]);
  await settle();
  expect([reads.length, changed]).toEqual([3, ["tui@1", "tui@1"]]);
  expect(conversations.claim("tui", "t1")).toEqual(answer);
  // A harness without process records is never read while it reports its
  // own conversation (only its launch arguments or folder could name one);
  // one World reads nothing of is never read.
  const report = {
    source: "herdr:kimi",
    agent: "kimi",
    kind: "id",
    value: "k1",
  };
  expect(
    conversations.claims("tui", 1, [
      pane({ agent: "kimi", agent_session: report }),
    ]).size,
  ).toBe(0);
  expect(
    conversations.claims("tui", 1, [
      pane({ agent: "grok", agent_session: { ...report, agent: "grok" } }),
      pane({ agent: "gemini", terminal_id: "t9" }),
    ]).size,
  ).toBe(0);
  expect(reads).toHaveLength(3);
  // A read from a replaced generation is dropped.
  now += 5_000;
  conversations.claims("tui", 1, [pane()]);
  current = 2;
  await settle();
  expect(changed).toHaveLength(2);
  expect(withProcessSessions([pane()], new Map([["t1", answer]]))).toEqual([
    pane(),
  ]);
  // The process's own record stands in for Herdr's report when they agree.
  expect(
    withProcessSessions(
      [pane({ agent_session: { kind: "id", value: ID, source: "herdr" } })],
      new Map([["t1", { state: "empty", session: { kind: "id", value: ID } }]]),
    ),
  ).toEqual([
    pane({ agent_session: { kind: "id", value: ID, source: "process" } }),
  ]);
  // They disagree: the terminal reports no conversation, so the agent binds
  // neither until they agree.
  expect(
    withProcessSessions(
      [pane({ agent_session: { kind: "id", value: "reported" } })],
      new Map([["t1", { state: "empty", session: { kind: "id", value: ID } }]]),
    ),
  ).toEqual([pane()]);
});

test("each agent's published conversation carries its source or the reason World cannot tell", () => {
  const seat = { connection_id: "tui", terminal_id: "t1" };
  const agent = (
    state: WorldAgentEntry["state"],
    item: string | null,
    conversation: WorldAgentEntry["conversation"]["state"] = item
      ? "known"
      : "unknown",
  ): WorldAgentEntry => ({
    agent_id: "a-00000001",
    state,
    harness: "codex",
    folder: "/work/demo",
    name: null,
    conversation: { state: conversation, item },
    seat: state === "live" || state === "unresolved" ? seat : null,
  });
  const connections = (session?: Record<string, unknown>) =>
    [
      {
        connection_id: "tui",
        snapshot: {
          panes: [
            {
              terminal_id: "t1",
              ...(session ? { agent_session: session } : {}),
            },
          ],
        },
      },
    ] as never;
  const empty: ProcessClaim = {
    state: "empty",
    session: { kind: "id", value: ID },
  };
  expect(
    publishedConversation(
      agent("live", `codex/${ID}`),
      connections({ kind: "id", value: ID, source: "herdr:codex" }),
      () => ({ state: "unknown", reason: "no codex process in front" }),
    ).conversation,
  ).toEqual({ state: "known", item: `codex/${ID}`, source: "herdr:codex" });
  expect(
    publishedConversation(
      agent("live", `codex/${ID}`),
      connections(),
      () => empty,
    ).conversation,
  ).toEqual({ state: "empty", item: `codex/${ID}`, source: "process" });
  expect(
    publishedConversation(agent("live", null), connections(), () => ({
      state: "unknown",
      reason: "several codex processes in front",
    })).conversation,
  ).toEqual({
    state: "unknown",
    item: null,
    reason: "several codex processes in front",
  });
  expect(
    publishedConversation(agent("away", null), connections(), () => null)
      .conversation.reason,
  ).toBe("no terminal runs it now");
  expect(
    publishedConversation(agent("unresolved", null), connections(), () => null)
      .conversation.reason,
  ).toBe("World cannot tell which terminal runs it");
  // Herdr names one conversation and the process another: both are shown,
  // the conversation is in conflict and no offer stands.
  const other = "019a0000-0000-7000-8000-000000000002";
  expect(
    publishedConversation(
      { ...agent("live", null), offer: { agent_id: "a-2", name: null } },
      connections({ kind: "id", value: other, source: "herdr:codex" }),
      () => ({ state: "known", session: { kind: "id", value: ID } }),
    ),
  ).toEqual({
    ...agent("live", null),
    conversation: {
      state: "conflict",
      item: null,
      reason: "Herdr and the agent's process name different conversations",
      sources: [
        { source: "herdr:codex", item: `codex/${other}` },
        { source: "process", item: `codex/${ID}` },
      ],
    },
  });
  // After Codex `/new` the process holds both threads and none was written
  // last: the recorded conversation is not shown as the current one.
  expect(
    publishedConversation(agent("live", `codex/${ID}`), connections(), () => ({
      state: "unknown",
      reason: CODEX_SEVERAL_THREADS,
    })).conversation,
  ).toEqual({ state: "unknown", item: null, reason: CODEX_SEVERAL_THREADS });
  // An away agent keeps its last conversation; a conflict stays as it is.
  for (const entry of [
    agent("away", `codex/${ID}`),
    agent("live", `codex/${ID}`, "conflict"),
  ])
    expect(publishedConversation(entry, connections(), () => empty)).toBe(
      entry,
    );
});
