#!/usr/bin/env bun
/**
 * Six World tabs while 30 agents finish (world-busy-service-recovery 2.3).
 *
 * Starts an isolated runtime kit (its own Herdr session, herdr-core server
 * and World, never the live ones) over a data folder seeded with past
 * Apartments residents, reports agents working through Herdr's own agent API
 * as real agents' integrations do, opens six tabs in a private headless
 * Chrome, then makes every agent finish within one minute and records what
 * each tab saw on its World socket. Usage and recipe: docs/load-finishes.md.
 */
import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { appendFile } from "node:fs/promises";
import { availableParallelism, loadavg } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import type { WorldSnapshotResult } from "../../server/src/world/snapshot-types";
import {
  type Kit,
  paths,
  run,
  startKit,
  stopKit,
} from "../runtime-isolated-kit";
import { worldProbe } from "../runtime-isolated-self-test";
import {
  GL_RENDERER,
  type Graphics,
  type LongFrame,
  LoadTab,
  launchChrome,
  type TabSpec,
} from "./chrome";
import { agentStates, allIn, FINISHED } from "./agent-states";
import { seedApartments } from "./seed";
import { type FrameAccount, largest } from "./tab-metrics";

/** World's limits this measurement holds every tab to. */
const LIMITS = {
  /** No reply over 1 MB, counted in bytes. */
  replyBytes: 1_000_000,
  longTaskMs: 50,
  /** A ping answered later than this shows "World is busy". */
  heartbeatMs: 6_000,
};

const TABS: (TabSpec & { open?: "chat" | "apartments" })[] = [
  { id: "town", path: "/town", width: 1440, height: 900, open: "chat" },
  {
    id: "town-in-place",
    path: "/town",
    width: 1440,
    height: 900,
    open: "apartments",
  },
  { id: "board", path: "/board", width: 1440, height: 900 },
  { id: "spaces", path: "/spaces", width: 1440, height: 900 },
  { id: "phone-1", path: "/town", width: 390, height: 844 },
  { id: "phone-2", path: "/town", width: 390, height: 844 },
];

/** World methods a settled tab has no reply pending for. */
const WORLD_READS = ["world.snapshot", "world.desk.get", "world.board.get"];
const CHAT_READS = ["agent_history.get", "agent_conversation.latest"];
const PER_ROOM = 5;

type Agent = {
  pane: string;
  session: string;
  transcript: string;
  fifo: string;
};

type TabResult = {
  id: string;
  open: { largestReply: FrameAccount["largestReply"]; longestTaskMs: number };
  finish: {
    largestReply: FrameAccount["largestReply"];
    longestTaskMs: number;
    longTasks: number;
    /** The longest animation frames, with their script and render time. */
    longFrames: LongFrame[];
    heartbeatMs: number;
    chatReadMs: number | null;
    snapshotReads: number;
    deskReads: number;
    deskControls: number;
    reconnects: number;
    requests: Record<string, number>;
    replyBytes: Record<string, number>;
  };
};

type LoadResult = {
  agents: number;
  residents: number;
  finishWindowMs: number;
  revisions: { from: number; to: number };
  tabs: TabResult[];
  log: { slowSocketCloses: number; disconnects: number; busy: number };
  chrome: string;
  /** The WebGL renderer the tabs drew with. */
  renderer: string;
  runtimes: Kit["versions"];
  /**
   * The machine's one-minute load average as the agents finished, and its
   * CPUs: task times stretch when other work shares the CPUs.
   */
  machine: { cpus: number; load: number };
};

const herdr = (kit: Kit, args: string[]) =>
  run(kit, [kit.binaries.tui, "--session", kit.session, ...args]);

const sessionId = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** Claude transcript records for a synthetic conversation, one per line. */
function records(session: string, from: number, count: number, at: number) {
  return Array.from({ length: count }, (_, k) => {
    const n = from + k;
    const user = n % 2 === 0;
    return `${JSON.stringify({
      type: user ? "user" : "assistant",
      uuid: `${session}-${n}`,
      parentUuid: n ? `${session}-${n - 1}` : null,
      timestamp: new Date(at + n * 60_000).toISOString(),
      sessionId: session,
      cwd: "/srv/example/load",
      message: user
        ? { role: "user", content: `Synthetic question ${n}` }
        : {
            role: "assistant",
            content: [
              {
                type: "text",
                text: `Synthetic answer ${n}. ${"lorem ".repeat(60)}`,
              },
            ],
          },
    })}\n`;
  }).join("");
}

/**
 * A stand-in for Claude Code: a process named `claude` drawing Claude's
 * working and idle screens, so Herdr detects its state from the screen as
 * it does for real Claude. Each line read from its FIFO is the next state.
 */
const CLAUDE = `#!/bin/sh
fifo="$1"
idle() { printf '\\033[2J\\033[H● %s\\n\\n╭──────────────╮\\n│ > \\n╰──────────────╯\\n  ? for shortcuts\\n' "$1"; }
idle "Synthetic agent ready."
while :; do
  while read -r state; do
    case "$state" in
      working) printf '\\033[2J\\033[H✻ Synthesizing… (3s · ↓ 12 tokens · esc to interrupt)\\n\\n╭──────────────╮\\n│ > \\n╰──────────────╯\\n' ;;
      idle) idle "Synthetic answer." ;;
    esac
  done < "$fifo"
done
`;

/**
 * One pane per agent, five desks to a room. Each runs the stand-in Claude
 * with a session reported as Claude's SessionStart hook reports it, and a
 * transcript World reads for Chat.
 */
async function startAgents(kit: Kit, count: number, at: number) {
  // World's Herdr connection resolves Claude transcripts under $HOME/.claude.
  const projects = join(
    kit.root,
    "home",
    ".claude",
    "projects",
    "-srv-example-load",
  );
  const scratch = join(kit.root, "scratch", "load");
  mkdirSync(projects, { recursive: true });
  mkdirSync(scratch, { recursive: true });
  const claude = join(scratch, "claude");
  writeFileSync(claude, CLAUDE, { mode: 0o755 });
  const panes: string[] = [];
  for (let room = 0; panes.length < count; room += 1) {
    const created = JSON.parse(
      await herdr(kit, [
        "workspace",
        "create",
        "--cwd",
        scratch,
        "--label",
        `load-${room + 1}`,
        "--no-focus",
      ]),
    ).result;
    panes.push(created.root_pane.pane_id);
    for (let desk = 1; desk < PER_ROOM && panes.length < count; desk += 1)
      panes.push(
        JSON.parse(
          await herdr(kit, [
            "tab",
            "create",
            "--workspace",
            created.workspace.workspace_id,
            "--label",
            `desk-${desk + 1}`,
            "--no-focus",
          ]),
        ).result.root_pane.pane_id,
      );
  }
  const agents: Agent[] = [];
  for (const [n, pane] of panes.entries()) {
    const session = sessionId(n + 1);
    const transcript = join(projects, `${session}.jsonl`);
    const fifo = join(scratch, `agent-${n + 1}.fifo`);
    writeFileSync(transcript, records(session, 0, 40, at));
    if (Bun.spawnSync(["mkfifo", "-m", "600", fifo]).exitCode)
      throw new Error(`mkfifo failed: ${fifo}`);
    await herdr(kit, ["pane", "run", pane, `exec ${claude} ${fifo}`]);
    await herdr(kit, [
      "pane",
      "report-agent-session",
      "--source",
      "herdr:claude",
      "--agent",
      "claude",
      "--agent-session-id",
      session,
      pane,
    ]);
    const agent = { pane, session, transcript, fifo };
    await screen(agent, "working");
    agents.push(agent);
  }
  return agents;
}

/** Draws the agent's next screen; resolves once its process read it. */
const screen = (agent: Agent, state: "working" | "idle") =>
  appendFile(agent.fifo, `${state}\n`);

/** Our agents on the kit's Herdr connection, from a fresh read only. */
const states = (
  snapshot: WorldSnapshotResult,
  agents: Agent[],
  generation?: number,
) =>
  agentStates(
    snapshot,
    "startup-default",
    agents.map((agent) => agent.pane),
    generation,
  );

const settled = (tab: LoadTab, revision: number) => () =>
  tab.frames.account.snapshotRevision >= revision &&
  !tab.frames.inFlight().some((method) => WORLD_READS.includes(method));

async function openTab(
  chrome: Awaited<ReturnType<typeof launchChrome>>,
  spec: (typeof TABS)[number],
  base: string,
  cookie: string,
  revision: number,
) {
  const tab = await LoadTab.open(await chrome.page(), spec, base, cookie);
  await tab.until(settled(tab, revision), "first World read");
  if (spec.open === "chat") {
    // The first load desk's agent: its window opens Chat on the transcript.
    await tab.click('button[aria-label*=", load-1, "]');
    await tab.until(
      () =>
        Boolean(tab.frames.account.requests["agent_history.get"]) &&
        !tab.frames.inFlight().includes("agent_history.get"),
      "Chat history read",
    );
  }
  if (spec.open === "apartments") {
    await tab.click('[data-town-place="apartments"]');
    await tab.until(
      () =>
        Boolean(tab.frames.account.requests["world.apartments.list"]) &&
        !tab.frames.inFlight().includes("world.apartments.list"),
      "Apartments page read",
    );
  }
  // The finishes measure updates, not a page's first build: wait until its
  // view has drawn (World's draw receipt, web/src/world/useDrawReadiness.ts).
  const view = DRAWN_VIEWS[spec.path];
  if (view) await tab.evaluate(drawn(view, spec.width, spec.height));
  return tab;
}

/** The views that publish a draw receipt, by path. */
const DRAWN_VIEWS: Record<string, "town" | "board" | undefined> = {
  "/town": "town",
  "/board": "board",
};

/** Resolves once the page's `view` has drawn its scene at its size. */
const drawn = (view: string, width: number, height: number) => `
  new Promise((resolve, reject) => {
    const surface = () => document.querySelector("[data-world-capture-owner]");
    const wait = () =>
      window.__HERDR_WORLD_CAPTURE__
        .wait({ view: ${JSON.stringify(view)}, width: ${width}, height: ${height}, timeoutMs: 60000 })
        .then(resolve, reject);
    if (surface()) return wait();
    const mounted = new MutationObserver(() => {
      if (!surface()) return;
      mounted.disconnect();
      wait();
    });
    mounted.observe(document, { subtree: true, childList: true, attributes: true });
  })`;

/** Service log lines after `offset` that show a slow, lost or busy page. */
function logEvidence(file: string, offset: number) {
  const lines = readFileSync(file, "utf8").slice(offset).split("\n");
  const count = (pattern: RegExp) =>
    lines.filter((l) => pattern.test(l)).length;
  return {
    slowSocketCloses: count(/closing slow websocket/),
    disconnects: count(/client disconnected/),
    busy: count(/World is busy|\bbusy\b/i),
  };
}

async function measureFinishes(options: {
  name: string;
  agents: number;
  residents: number;
  spreadMs: number;
  graphics: Graphics;
  /** Tab whose main thread is CPU-profiled over the finishes, and the file. */
  profile?: { tab: string; file: string };
}): Promise<LoadResult> {
  const at = Date.now();
  let kit: Kit | undefined;
  let probe: Awaited<ReturnType<typeof worldProbe>> | undefined;
  let chrome: Awaited<ReturnType<typeof launchChrome>> | undefined;
  try {
    kit = await startKit(options.name, {
      beforeWorld: (dir) => seedApartments(dir, options.residents, at),
    });
    const base = `http://127.0.0.1:${kit.port}`;
    probe = await worldProbe(kit);
    const agents = await startAgents(kit, options.agents, at - 3_600_000);
    const working = await probe.until(
      (s) => allIn(states(s, agents), ["working"]),
      `${agents.length} working agents`,
      60_000,
    );
    const password = readFileSync(
      join(paths(kit).world, "auth-token"),
      "utf8",
    ).trim();
    const login = await fetch(`${base}/api/login`, {
      method: "POST",
      body: JSON.stringify({ password }),
    });
    const cookie = login.headers.get("set-cookie")?.split(";", 1)[0];
    if (!login.ok || !cookie)
      throw new Error(`World login failed (${login.status})`);
    chrome = await launchChrome(options.graphics);
    const tabs: LoadTab[] = [];
    for (const spec of TABS)
      tabs.push(await openTab(chrome, spec, base, cookie, working.revision));
    const opened = await Promise.all(
      tabs.map(async (tab) => ({
        account: tab.frames.phase(),
        longTasks: await tab.longTasks(0),
        since: await tab.now(),
      })),
    );
    if (process.env.LOAD_RENDERS)
      for (const tab of tabs) await tab.evaluate("window.__renders?.reset()");
    const profiled = tabs.find((tab) => tab.spec.id === options.profile?.tab);
    if (profiled) {
      await profiled.cdp.call("Profiler.enable");
      await profiled.cdp.call("Profiler.start");
    }
    const logFile = join(kit.root, "world.log");
    const logOffset = readFileSync(logFile, "utf8").length;

    // Every agent finishes within the minute, as a burst of real turns ends:
    // its last answer lands in the transcript, then Herdr hears it go idle.
    const started = performance.now();
    await Promise.all(
      agents.map(async (agent, n) => {
        await Bun.sleep(n * options.spreadMs);
        appendFileSync(
          agent.transcript,
          records(agent.session, 40, 2, at - 3_600_000),
        );
        await screen(agent, "idle");
      }),
    );
    // Every agent present on the generation it started working on, and seen
    // finished there: a lost host or pane never ends the run early.
    const generation = states(working, agents)!.generation;
    const finished = await probe.until(
      (s) => allIn(states(s, agents, generation), FINISHED),
      `${agents.length} finished agents`,
      60_000,
    );
    const finishWindowMs = Math.round(performance.now() - started);
    const machine = { cpus: availableParallelism(), load: loadavg()[0]! };
    await Promise.all(
      tabs.map((tab) =>
        tab.until(settled(tab, finished.revision), "finished revision"),
      ),
    );
    if (profiled && options.profile)
      writeFileSync(
        options.profile.file,
        JSON.stringify((await profiled.cdp.call("Profiler.stop")).profile),
      );
    if (process.env.LOAD_RENDERS)
      for (const tab of tabs)
        writeFileSync(
          `${process.env.LOAD_RENDERS}-${tab.spec.id}.json`,
          JSON.stringify(
            await tab.evaluate(
              "({ commits: window.__renders?.commits, counts: [...(window.__renders?.counts ?? [])].sort((a, b) => b[1] - a[1]), changed: Object.fromEntries(window.__renders?.changed ?? []), roots: [...(window.__renders?.roots ?? [])].sort((a, b) => b[1] - a[1]) })",
            ),
          ),
        );
    const results: TabResult[] = [];
    for (const [n, tab] of tabs.entries()) {
      const account = tab.frames.phase();
      const tasks = await tab.longTasks(opened[n]!.since);
      const frames = await tab.longFrames(opened[n]!.since);
      const chat = CHAT_READS.flatMap((m) => account.roundTrips[m] ?? []);
      results.push({
        id: tab.spec.id,
        open: {
          largestReply: opened[n]!.account.largestReply,
          longestTaskMs: largest(opened[n]!.longTasks),
        },
        finish: {
          largestReply: account.largestReply,
          longestTaskMs: largest(tasks),
          longTasks: tasks.filter((ms) => ms > LIMITS.longTaskMs).length,
          longFrames: frames.sort((a, b) => b.ms - a.ms).slice(0, 5),
          heartbeatMs: largest(account.roundTrips["bridge.ping"]),
          chatReadMs: TABS[n]!.open === "chat" ? largest(chat) : null,
          snapshotReads: account.requests["world.snapshot"] ?? 0,
          deskReads: account.requests["world.desk.get"] ?? 0,
          deskControls: account.controls.world_desk_changed ?? 0,
          reconnects: account.sockets,
          requests: account.requests,
          replyBytes: account.replyBytes,
        },
      });
    }
    return {
      agents: agents.length,
      residents: options.residents,
      finishWindowMs,
      revisions: { from: working.revision, to: finished.revision },
      tabs: results,
      log: logEvidence(logFile, logOffset),
      chrome: chrome.version,
      renderer: String(await tabs[0]!.evaluate(GL_RENDERER)),
      runtimes: kit.versions,
      machine,
    };
  } finally {
    probe?.close();
    await chrome?.close();
    if (kit) await stopKit(kit);
  }
}

/** Where a result breaks World's limits; empty when every limit holds. */
function breaches(result: LoadResult): string[] {
  const found: string[] = [];
  for (const tab of result.tabs) {
    for (const [phase, reply] of [
      ["open", tab.open.largestReply],
      ["finish", tab.finish.largestReply],
    ] as const)
      if (reply.bytes > LIMITS.replyBytes)
        found.push(
          `${tab.id}: ${phase} reply ${reply.method} ${reply.bytes} bytes`,
        );
    if (tab.finish.longestTaskMs > LIMITS.longTaskMs)
      found.push(`${tab.id}: main-thread task ${tab.finish.longestTaskMs} ms`);
    if (tab.finish.heartbeatMs > LIMITS.heartbeatMs)
      found.push(`${tab.id}: heartbeat ${tab.finish.heartbeatMs} ms`);
    if (tab.finish.reconnects)
      found.push(`${tab.id}: ${tab.finish.reconnects} reconnects`);
  }
  if (result.log.slowSocketCloses)
    found.push(`service: ${result.log.slowSocketCloses} slow-socket closes`);
  if (result.log.disconnects)
    found.push(`service: ${result.log.disconnects} page disconnects`);
  if (result.log.busy) found.push(`service: ${result.log.busy} busy lines`);
  return found;
}

const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;

/** The per-tab table the PR and the recipe show. */
function table(result: LoadResult) {
  const rows = result.tabs.map((tab) =>
    [
      tab.id,
      `${kb(tab.open.largestReply.bytes)} ${tab.open.largestReply.method}`,
      `${kb(tab.finish.largestReply.bytes)} ${tab.finish.largestReply.method}`,
      `${tab.open.longestTaskMs} / ${tab.finish.longestTaskMs} ms`,
      `${tab.finish.heartbeatMs} ms`,
      tab.finish.chatReadMs === null ? "—" : `${tab.finish.chatReadMs} ms`,
      tab.finish.snapshotReads,
      `${tab.finish.deskReads} (${tab.finish.deskControls} controls)`,
      tab.finish.reconnects,
    ].join(" | "),
  );
  return [
    `${result.agents} agents finish in ${(result.finishWindowMs / 1000).toFixed(1)} s over ${result.residents} residents; revisions ${result.revisions.from} → ${result.revisions.to}; drawn with ${result.renderer}; machine load ${result.machine.load.toFixed(1)} on ${result.machine.cpus} CPUs`,
    "",
    "| Tab | Largest reply, open | Largest reply, finish | Longest task open / finish | Heartbeat | Chat read | `world.snapshot` reads | Desk reads | Reconnects |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...rows.map((row) => `| ${row} |`),
    "",
    `Service log: ${result.log.slowSocketCloses} slow-socket closes, ${result.log.disconnects} page disconnects, ${result.log.busy} busy lines.`,
  ].join("\n");
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      name: { type: "string", default: "load-finishes" },
      agents: { type: "string", default: "30" },
      residents: { type: "string", default: "5500" },
      "spread-ms": { type: "string", default: "1000" },
      graphics: { type: "string", default: "gpu" },
      json: { type: "string" },
      profile: { type: "string" },
      "profile-out": { type: "string", default: "finishes.cpuprofile" },
    },
  });
  const result = await measureFinishes({
    name: values.name!,
    agents: Number(values.agents),
    residents: Number(values.residents),
    spreadMs: Number(values["spread-ms"]),
    graphics: values.graphics === "software" ? "software" : "gpu",
    profile: values.profile
      ? { tab: values.profile, file: values["profile-out"]! }
      : undefined,
  });
  if (values.json)
    writeFileSync(values.json, `${JSON.stringify(result, null, 2)}\n`);
  console.log(table(result));
  const broken = breaches(result);
  for (const line of broken) console.log(`over limit: ${line}`);
  process.exitCode = broken.length ? 1 : 0;
}
