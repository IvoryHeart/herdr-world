import { type GuiSettings, repoSettingsKey } from "../config/gui-settings";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CoreTopologyPort } from "./layout";
import { CORE_APP_DOCUMENT } from "./app-layout";
import { FakeCore } from "./testing/fake-core";
import { checkCoreOnlyFirstRun } from "./first-run-fixture";
import { headlessFixture } from "./headless-fixture";

/** The connection the fixture adds; its runtime kind is herdr-core. */
export const CORE_FIXTURE_CONNECTION_ID = "core-fixture";

const ROOT_PREFIX = "hcw-fixture-";

type Profiles = {
  coreList(): Array<{
    id: string;
    state: string;
    type: string;
    core_state_dir: string;
  }>;
  create(value: unknown): Promise<unknown>;
  connect(id: unknown): Promise<unknown>;
  remove(id: unknown): Promise<unknown>;
};

/** Synthetic terminals the fixture holds; see `populate`. */
const FIXTURE_TERMINALS = 12;
/** Folders of the app spaces the desktop app left unnamed (#1103). */
const FIXTURE_UNNAMED_SPACES = ["api", "docs", "infra"] as const;
/** Crew worktrees whose agents all carry the same shared-layout hints. */
const FIXTURE_CREW = ["crew-1", "crew-2"] as const;
/** The labels a crew dispatcher stamps on every agent, whatever its folder. */
const FIXTURE_CREW_LABELS = {
  "herdr.space": "crew",
  "herdr.tab": "main",
  where: "crew / main",
};

type CoreFixtureScenario =
  | "default"
  | "alphabet"
  | "first-run"
  | "headless"
  /** No `herdr-app` document: World groups by working folder. */
  | "no-layout"
  | "no-layout-windows"
  | "migration"
  | "layout-conflict";
const SCENARIOS: readonly CoreFixtureScenario[] = [
  "default",
  "alphabet",
  "first-run",
  "headless",
  "no-layout",
  "no-layout-windows",
  "migration",
  "layout-conflict",
];
/** How long after a start the scout finishes its turn. */
export const FIXTURE_FINISH_MS = 3_000;
/** How often the working builder prints a line, so a watch is visibly live. */
const FIXTURE_TICK_MS = 1_500;
/**
 * The reviewer's desktop pane, as `pane` steps it: Herdr's desktop app
 * attaches every placed pane at its own size; `null` is the pane closed,
 * so core runs the terminal headless.
 */
const FIXTURE_PANE_SIZES: ReadonlyArray<readonly [number, number] | null> = [
  [96, 28],
  [132, 40],
  [72, 24],
  null,
];

const CSI = "\x1b[";
/** A synthetic first screen per agent, so a watch has something to show. */
function screen(program: string, lines: string[]) {
  return `${CSI}1m${program}${CSI}0m ${CSI}2m(fixture: no program runs)${CSI}0m\r\n${lines
    .map((line) => `${line}\r\n`)
    .join("")}`;
}

/**
 * Agents as Herdr's desktop app would leave them: two in its "web" space
 * (one waiting for an answer, one working) with a sub-agent floating over
 * them, one in another tab that finishes soon after World connects, one
 * harness with no status integration, and a plain shell; one idle agent in
 * each of three spaces the app left unnamed, in different folders, which
 * World names from their folders; and two crew agents in their own
 * worktrees that carry the same `crew` hints. Placement is Herdr's shared
 * layout (`fixtureLayout`), never these hints. Returns the terminals the
 * fixture drives and places.
 */
function populate(
  fake: FakeCore,
  cwd: string,
  root: string,
  alphabet: boolean,
  windowsFolders: boolean,
) {
  if (alphabet) {
    // Allocate through the native boundary, keeping t19 beside reviewer at
    // t1b. Removed earlier shells consumed IDs, exactly as they do in core.
    for (let ordinal = 1; ordinal <= 19; ordinal++) {
      const address = fake.create({ name: "alphabet-boundary", cwd });
      if (ordinal < 19) fake.remove(address);
    }
  }
  // What World itself stamps on what it starts: hints, never placement.
  const space = (tab: string, where: string) => ({
    "herdr.space": "fx-web",
    "herdr.tab": tab,
    where,
  });
  const agent = (
    name: string,
    program: string,
    labels = {},
    args: string[] = [],
  ) =>
    fake.create({
      name,
      argv: [program, ...args],
      keep: true,
      cwd,
      labels,
      foreground: {
        pid: 1,
        name: program,
        argv: [program, ...args],
        cwd,
      },
    });
  const transcript = join(root, "reviewer.jsonl");
  writeFileSync(
    transcript,
    [
      {
        type: "user",
        uuid: "u1",
        parentUuid: null,
        timestamp: "2026-11-11T09:00:00Z",
        message: { role: "user", content: "Review the merge plan." },
      },
      {
        type: "assistant",
        uuid: "a1",
        parentUuid: "u1",
        timestamp: "2026-11-11T09:01:00Z",
        message: {
          role: "assistant",
          content: [
            {
              type: "text",
              text: "The tests pass. Which branch should I merge into?",
            },
          ],
        },
      },
    ]
      .map((record) => JSON.stringify(record))
      .join("\n") + "\n",
  );
  const reviewer = agent(
    "reviewer",
    "claude",
    space("fx-review", "web / review"),
    ["--resume", transcript],
  );
  fake.output(
    reviewer,
    screen("claude", [
      "Reviewing the merge plan for web.",
      "",
      `${CSI}33m?${CSI}0m Which branch should I merge into?`,
      "  1. main",
      "  2. release",
    ]),
  );
  fake.report(reviewer, { state: "working", app: "claude-code" });
  fake.report(reviewer, {
    state: "blocked",
    kind: "question",
    app: "claude-code",
    msg: "Which branch should I merge into?",
  });
  const builder = agent("builder", "codex", space("fx-review", "web / review"));
  fake.output(builder, screen("codex", ["Building the web bundle…"]));
  fake.report(builder, { state: "working", app: "codex" });
  // The builder's own sub-agents (`hc run` inside it): *tests* ends with it,
  // *preview-server* outlives it, so binning the builder names only *tests*.
  const tests = fake.create({
    name: "tests",
    argv: ["claude"],
    cwd,
    parent: builder,
    die_with_parent: true,
    foreground: {
      pid: 1,
      name: "claude",
      argv: ["claude"],
      cwd,
    },
  });
  fake.report(tests, { state: "working", app: "claude-code" });
  const previewServer = fake.create({
    name: "preview-server",
    parent: builder,
    die_with_parent: false,
  });
  const scout = agent(
    "scout",
    "gemini",
    space("fx-research", "web / research"),
  );
  fake.report(scout, { state: "working", app: "gemini" });
  fake.output(scout, screen("gemini", ["Researching cache headers…"]));
  const helper = agent("helper", "opencode");
  fake.output(helper, screen("opencode", ["Waiting for a task."]));
  fake.create({ name: "fixture-shell" });
  const unnamed: string[] = [];
  for (const folder of FIXTURE_UNNAMED_SPACES) {
    const project = join(root, "projects", folder);
    mkdirSync(project, { recursive: true });
    const address = fake.create({
      name: `${folder}-agent`,
      argv: ["codex"],
      keep: true,
      cwd: project,
      foreground: { pid: 1, name: "codex", argv: ["codex"], cwd: project },
    });
    fake.report(address, { state: "idle", app: "codex" });
    unnamed.push(address);
  }
  const crew: string[] = [];
  for (const folder of FIXTURE_CREW) {
    const worktree = windowsFolders
      ? folder === "crew-1"
        ? String.raw`C:\Projects\crew-1`
        : String.raw`\\server.example\share\crew-2`
      : join(root, "worktrees", folder);
    if (!windowsFolders) mkdirSync(worktree, { recursive: true });
    const address = fake.create({
      name: folder,
      argv: ["claude"],
      keep: true,
      cwd: worktree,
      labels: { ...FIXTURE_CREW_LABELS, "herdr.tab": folder },
      foreground: { pid: 1, name: "claude", argv: ["claude"], cwd: worktree },
    });
    fake.report(address, { state: "working", app: "claude-code" });
    crew.push(address);
  }
  // The desktop app shows its placed agents; the unplaced helper has no
  // pane, so core runs it at its headless size.
  for (const placed of [reviewer, builder, scout])
    fake.desktopAttach(placed, ...FIXTURE_PANE_SIZES[0]!);
  return {
    scout,
    reviewer,
    builder,
    tests,
    previewServer,
    helper,
    unnamed,
    crew,
    folder: cwd,
    projects: join(root, "projects"),
  };
}

/** What a person changed in Herdr's app while World watched. */
type FixtureLayoutEdits = { webName: string; scoutIn: "web" | "docs" };

const block = (terminal: string) => ({
  type: "block",
  content: { terminal },
});

/**
 * Herdr's shared app layout (`herdr-app`) for the fixture's terminals, in the
 * app's own schema: a named "web" space whose review tab nests a row, a
 * stack with a Files mod and a floating sub-agent, plus a tab-level float,
 * a linked machine's terminal and fields World doesn't know; three spaces
 * the app left unnamed; and one "crew" space holding both crew worktrees.
 * The helper, shells and preview server are not in it: World shows them by
 * their folder.
 */
function fixtureLayout(
  agents: ReturnType<typeof populate>,
  edits: FixtureLayoutEdits,
) {
  const research = edits.scoutIn === "web" ? [block(agents.scout)] : [];
  return {
    spaces: [
      {
        id: "fx-web",
        name: edits.webName,
        folder: agents.folder,
        colour: "teal",
        tabs: [
          {
            id: "fx-review",
            name: "review",
            root: {
              type: "row",
              ratio: [0.6, 0.4],
              children: [
                block(agents.reviewer),
                {
                  type: "stack",
                  active: 0,
                  children: [
                    block(agents.builder),
                    { type: "block", content: { mod: "files", props: {} } },
                    // A newer app's node: kept, never read as a desk.
                    { type: "sheet", content: { note: "release plan" } },
                  ],
                },
              ],
              floating: [
                { id: "fx-float", content: { terminal: agents.tests } },
              ],
            },
            // A linked machine's terminal: shown by the app, never World's desk.
            floating: [{ pane: block("laptop/t3"), rect: { x: 4, y: 2 } }],
          },
          {
            id: "fx-research",
            name: "research",
            root: research.length
              ? { type: "row", children: research }
              : { type: "block", content: { mod: "notes" } },
          },
        ],
      },
      ...FIXTURE_UNNAMED_SPACES.map((folder, index) => ({
        id: `fx-${folder}`,
        name: "",
        folder: join(agents.projects, folder),
        tabs: [
          {
            id: `fx-${folder}-main`,
            name: "",
            root: {
              type: "column",
              children: [
                block(agents.unnamed[index]!),
                ...(folder === "docs" && edits.scoutIn === "docs"
                  ? [block(agents.scout)]
                  : []),
              ],
            },
          },
        ],
      })),
      {
        id: "fx-crew",
        name: "crew",
        folder: "",
        tabs: agents.crew.map((address, index) => ({
          id: `fx-${FIXTURE_CREW[index]}`,
          name: FIXTURE_CREW[index],
          root: block(address),
        })),
      },
    ],
    // A newer app's top-level field: kept in the raw document World reads.
    focus: { space: "fx-web" },
  };
}

export type CoreFixtureStatus = {
  running: boolean;
  connection_id: string;
  terminals: number;
  /** The reviewer's desktop pane: its size, or null when it is closed. */
  pane: { cols: number; rows: number } | null;
  /** Whether the fixture core reports that its programs stop at logout. */
  stops_at_logout: boolean;
  /** Result of the isolated production discovery check in the first-run scenario. */
  first_run_default: string | null;
};

/**
 * A testing switch for previews: an in-process herdr-core double (synthetic
 * terminals, no programs, private directory) that a person can start and
 * kill to watch a core connection go live, stale and back, without
 * installing core. World's real provider connects to it like any core.
 */
export function createCoreFixture(
  profiles: () => Profiles,
  {
    finishMs = FIXTURE_FINISH_MS,
    topology,
    migrate,
  }: {
    finishMs?: number;
    topology?: () => CoreTopologyPort | null;
    migrate?: () => Promise<void>;
  } = {},
) {
  let fake: FakeCore | null = null;
  let root: string | null = null;
  let socket: string | null = null;
  const stateDir = () => (root ? join(root, "state") : null);
  /**
   * Whether a profile under the fixture's ID is the fixture's own: only the
   * local core profile this fixture created at its private directory in this
   * process. Nothing else proves ownership (an earlier run's directory is
   * deleted with it), so any other profile under that ID is the user's and is
   * never adopted or removed; the person removes a stale one in Settings.
   */
  const ownership = (
    profile: ReturnType<Profiles["coreList"]>[number] | undefined,
  ): "none" | "current" | "foreign" => {
    if (!profile) return "none";
    const dir = stateDir();
    return profile.type === "local" && dir && profile.core_state_dir === dir
      ? "current"
      : "foreign";
  };
  const fixtureProfile = (service: Profiles) =>
    service.coreList().find((item) => item.id === CORE_FIXTURE_CONNECTION_ID);
  let scout: string | null = null;
  let agents: ReturnType<typeof populate> | null = null;
  let finish: ReturnType<typeof setTimeout> | null = null;
  let ticker: ReturnType<typeof setInterval> | null = null;
  let ticks = 0;
  let paneStep = 0;
  let scenario: CoreFixtureScenario = "default";
  let edits: FixtureLayoutEdits = { webName: "web", scoutIn: "web" };
  /** Crew desks core added on request, numbered after crew-1 and crew-2. */
  let arrivals = 0;
  /** Writes the shared layout as Herdr's app would, with a doc event. */
  const writeLayout = () => {
    if (
      !fake ||
      !agents ||
      scenario === "no-layout" ||
      scenario === "no-layout-windows" ||
      scenario === "migration"
    )
      return;
    fake.setDocument(CORE_APP_DOCUMENT, fixtureLayout(agents, edits));
  };
  const runningLayout = () => {
    if (!fake?.isRunning || !agents)
      throw new Error("start the fixture core first");
    if (scenario === "no-layout" || scenario === "no-layout-windows")
      throw new Error(
        "this scenario has no shared layout; start the default one to edit it",
      );
  };
  let headless: Awaited<ReturnType<typeof headlessFixture>> | null = null;
  let firstRunDefault: string | null = null;
  const status = (): CoreFixtureStatus => {
    const size = FIXTURE_PANE_SIZES[paneStep];
    return {
      running: fake?.isRunning ?? false,
      connection_id: CORE_FIXTURE_CONNECTION_ID,
      terminals: fake
        ? FIXTURE_TERMINALS + (scenario === "alphabet" ? 1 : 0)
        : 0,
      pane: fake && size ? { cols: size[0], rows: size[1] } : null,
      stops_at_logout: fake?.logout?.keeps_running_after_logout === false,
      first_run_default: firstRunDefault,
    };
  };
  const runningScout = () => {
    if (!fake?.isRunning || !scout)
      throw new Error("start the fixture core first");
    return scout;
  };
  const finishScout = () => {
    const finishing = scout;
    const word = (
      fake?.terminal(finishing ?? "")?.status as { state?: unknown } | null
    )?.state;
    if (!finishing || word !== "working") return;
    if (finish) clearTimeout(finish);
    finish = setTimeout(() => {
      finish = null;
      if (fake?.isRunning)
        fake.report(finishing, { state: "idle", app: "gemini" });
    }, finishMs);
  };
  const stop = () => {
    if (finish) clearTimeout(finish);
    finish = null;
    if (ticker) clearInterval(ticker);
    ticker = null;
    if (fake?.isRunning) fake.kill(socket ?? undefined);
    socket = null;
  };
  return {
    status,
    async migrateLayout() {
      if (scenario !== "migration" || !fake?.isRunning)
        throw new Error("Start the migration fixture first.");
      await migrate?.();
      return status();
    },
    armLayoutConflict() {
      if (!fake) throw new Error("Start the fixture first.");
      const current = fake;
      current.onCall = (method) => {
        if (method !== "doc.set") return;
        current.onCall = null;
        const { value } = current.document(CORE_APP_DOCUMENT);
        const document = value as {
          spaces: Array<{ id: string; name: string }>;
          concurrentEditor?: string;
        };
        const foreign = document.spaces.find((s) => s.id === "fx-infra");
        if (foreign) foreign.name = "Infra edited elsewhere";
        document.concurrentEditor = "preserved";
        current.setDocument(CORE_APP_DOCUMENT, document);
      };
      return status();
    },
    /** Synthetic preview settings, never persisted or applied to user repos. */
    settingsFor(connectionId: string, settings: GuiSettings): GuiSettings {
      if (
        connectionId !== CORE_FIXTURE_CONNECTION_ID ||
        !root ||
        ownership(fixtureProfile(profiles())) !== "current"
      )
        return settings;
      const repo = join(root, "example-repo");
      const key = repoSettingsKey(repo, undefined, CORE_FIXTURE_CONNECTION_ID)!;
      return {
        ...settings,
        repositories: {
          ...settings.repositories,
          [key]: {
            worktree_directory: join(root, "worktrees"),
            worktree_hooks_enabled: true,
          },
        },
      };
    },
    async start(value: unknown = "default"): Promise<CoreFixtureStatus> {
      if (!SCENARIOS.includes(value as CoreFixtureScenario))
        throw new Error("unknown core fixture scenario");
      const wanted = value as CoreFixtureScenario;
      const service = profiles();
      const existing = fixtureProfile(service);
      const owner = ownership(existing);
      if (owner === "foreign")
        throw new Error(
          `the connection with ID ${CORE_FIXTURE_CONNECTION_ID} is not this fixture's; remove it in Settings first`,
        );
      if (fake && scenario !== wanted) {
        await this.remove();
        return this.start(wanted);
      }
      if (!fake || !root) {
        // Short: Unix socket paths are limited to about 100 bytes.
        root = mkdtempSync(join(tmpdir(), ROOT_PREFIX));
        chmodSync(root, 0o700);
        fake = new FakeCore({ name: "fixture-host" });
        fake.revive();
        const repo = join(root, "example-repo");
        mkdirSync(repo);
        writeFileSync(
          join(repo, "README.md"),
          "# Example core workspace\n\nFiles, worktrees and Ranger share this disposable repository.\n",
        );
        writeFileSync(
          join(repo, "paseo.json"),
          JSON.stringify({
            worktree: {
              setup: "printf 'Setup hook ran\\n'",
              opened: "printf 'Opened hook ran\\n'",
              teardown: "printf 'Teardown hook ran\\n'",
              removed: "printf 'Removed hook ran\\n'",
            },
          }),
        );
        for (const args of [
          ["init", "-q", "-b", "main"],
          ["add", "."],
          [
            "-c",
            "user.name=Example",
            "-c",
            "user.email=dev@example.com",
            "commit",
            "-q",
            "-m",
            "Example workspace",
          ],
        ]) {
          const result = Bun.spawnSync(["git", "-C", repo, ...args], {
            env: {
              PATH: process.env.PATH ?? "/usr/bin:/bin",
              HOME: root,
              XDG_CONFIG_HOME: root,
              GIT_CONFIG_NOSYSTEM: "1",
            },
          });
          if (result.exitCode !== 0)
            throw new Error(
              "Cannot create disposable core fixture repository: Git is required.",
            );
        }
        paneStep = 0;
        arrivals = 0;
        scenario = wanted;
        agents = populate(
          fake,
          repo,
          root,
          scenario === "alphabet",
          scenario === "no-layout-windows",
        );
        edits = { webName: "web", scoutIn: "web" };
        writeLayout();
        if (scenario === "migration" && topology?.()) {
          const helper = agents.helper;
          await topology()!.update(fake.coreId, (current) => ({
            ...current,
            // A fresh testing core reuses synthetic addresses. Its absent
            // document case must not inherit a previous fixture's acknowledgement.
            app_migration: undefined,
            rooms: [
              {
                id: "legacy-review",
                label: "Review",
                tabs: [
                  { id: "legacy-helper", label: "Helper", terminals: [helper] },
                ],
              },
              { id: "legacy-empty", label: "Empty", tabs: [] },
            ],
          }));
        }
        if (scenario === "layout-conflict") this.armLayoutConflict();
        if (scenario === "headless")
          headless = await headlessFixture(fake, root, agents);
        scout = agents.scout;
        fake.onTyped = () => {
          if (fake && agents)
            fake.report(agents.reviewer, {
              state: "working",
              app: "claude-code",
            });
        };
      } else if (!fake.isRunning) {
        // A new core process: same terminals at the same addresses.
        fake.revive();
      }
      socket ??= await fake.listen(join(root, "state"), join(root, "run"));
      if (scenario === "first-run")
        firstRunDefault = await checkCoreOnlyFirstRun(root, socket);
      if (owner !== "current")
        await service.create({
          id: CORE_FIXTURE_CONNECTION_ID,
          label: "Fixture core",
          type: "local",
          runtime: "herdr-core",
          core_session: "default",
          core_state_dir: join(root, "state"),
          auto_connect: true,
        });
      else if (["disconnected", "error"].includes(existing?.state ?? ""))
        await service.connect(CORE_FIXTURE_CONNECTION_ID);
      // The builder keeps printing while it works, so a watch is live.
      ticker ??= setInterval(() => {
        if (fake?.isRunning && agents)
          fake.output(
            agents.builder,
            `${CSI}32m✓${CSI}0m step ${++ticks} compiled ${CSI}2m(${new Date().toISOString().slice(11, 19)})${CSI}0m\r\n`,
          );
      }, FIXTURE_TICK_MS);
      // Scout finishes its turn while World watches: done until seen.
      finishScout();
      return status();
    },
    /** Scout works again and finishes another turn soon after. */
    turn(): CoreFixtureStatus {
      const running = runningScout();
      const word = (
        fake!.terminal(running)?.status as { state?: unknown } | null
      )?.state;
      if (word !== "working")
        fake!.report(running, { state: "working", app: "gemini" });
      finishScout();
      return status();
    },
    /**
     * What Herdr's phone or desktop app writes when a person marks scout
     * unread (`herdr.seen=<turn - 1>`) or pins it (`herdr.pinned`): the
     * shared labels another client changes, as the app's label contract says.
     */
    otherApp(change: "unread" | "pin"): CoreFixtureStatus {
      const running = runningScout();
      const record = fake!.terminal(running)!;
      if (change === "unread") {
        const turn = typeof record.turn === "number" ? record.turn : 0;
        if (turn < 1) throw new Error("scout has not finished a turn yet");
        fake!.label(running, { "herdr.seen": String(turn - 1) });
      } else {
        const pinned = Boolean(record.labels?.["herdr.pinned"]);
        fake!.label(running, { "herdr.pinned": pinned ? "" : "1" });
      }
      return status();
    },
    /**
     * What a person does in Herdr's app while World stays connected: rename
     * the "web" space (web ↔ web app), or move scout between web's research
     * tab and the unnamed docs space. Each is a new `herdr-app` version and
     * a doc event, as the app writes it.
     */
    editLayout(change: "rename" | "move"): CoreFixtureStatus {
      runningLayout();
      edits =
        change === "rename"
          ? { ...edits, webName: edits.webName === "web" ? "web app" : "web" }
          : { ...edits, scoutIn: edits.scoutIn === "web" ? "docs" : "web" };
      writeLayout();
      return status();
    },
    /**
     * Core itself adds a crew desk (a dispatcher starting an agent with the
     * crew labels) or removes one, as `hc rm` would. World keeps the shared
     * layout current from these observed changes alone.
     */
    crew(change: "arrive" | "leave"): CoreFixtureStatus {
      if (!fake?.isRunning || !agents || !root)
        throw new Error("start the fixture core first");
      if (change === "leave") {
        const leaving = agents.crew.find((address) => fake!.terminal(address));
        if (!leaving) throw new Error("no starting crew desk is left");
        fake.remove(leaving);
        return status();
      }
      const folder = `crew-${3 + arrivals++}`;
      const worktree = join(root, "worktrees", folder);
      mkdirSync(worktree, { recursive: true });
      const address = fake.create({
        name: folder,
        argv: ["claude"],
        keep: true,
        cwd: worktree,
        labels: { ...FIXTURE_CREW_LABELS, "herdr.tab": folder },
        foreground: { pid: 1, name: "claude", argv: ["claude"], cwd: worktree },
      });
      fake.report(address, { state: "working", app: "claude-code" });
      return status();
    },
    replaceReviewer(): CoreFixtureStatus {
      if (!fake?.isRunning) throw new Error("Start fixture core first.");
      fake.replaceWithShell(agents!.reviewer);
      return status();
    },
    /**
     * What core 0.1.21 reports from a Linux host whose systemd lingering is
     * off (programs stop when the account's last login ends), and back to
     * kept running. World reads it on its next liveness check (within 10 s).
     */
    logout(): CoreFixtureStatus {
      if (!fake?.isRunning) throw new Error("Start fixture core first.");
      fake.logout = {
        keeps_running_after_logout:
          fake.logout?.keeps_running_after_logout === false,
        logout_linger_user: "example-user",
      };
      return status();
    },
    loseReply(): CoreFixtureStatus {
      if (!fake?.isRunning) throw new Error("Start fixture core first.");
      fake.onTyped = () => stop();
      return status();
    },
    /**
     * The reviewer's desktop pane changes, as a person resizing or closing
     * it in Herdr's desktop app would: 96x28, 132x40, 72x24, closed
     * (headless), and round again. Watches follow; World never sizes it.
     */
    pane(): CoreFixtureStatus {
      if (!fake?.isRunning || !agents)
        throw new Error("start the fixture core first");
      paneStep = (paneStep + 1) % FIXTURE_PANE_SIZES.length;
      const size = FIXTURE_PANE_SIZES[paneStep];
      if (size) fake.desktopAttach(agents.reviewer, size[0], size[1]);
      else fake.desktopDetach(agents.reviewer);
      return status();
    },
    /** Like `kill -9` of core: connections end, the socket goes, the lock stays. */
    kill(): CoreFixtureStatus {
      stop();
      return status();
    },
    async remove(): Promise<CoreFixtureStatus> {
      stop();
      await headless?.stop();
      headless = null;
      const service = profiles();
      const existing = fixtureProfile(service);
      const owner = ownership(existing);
      if (owner === "current") await service.remove(CORE_FIXTURE_CONNECTION_ID);
      if (root) rmSync(root, { recursive: true, force: true });
      fake = null;
      root = null;
      socket = null;
      scout = null;
      agents = null;
      firstRunDefault = null;
      if (owner === "foreign")
        throw new Error(
          `the connection with ID ${CORE_FIXTURE_CONNECTION_ID} is not this fixture's; it was left in place`,
        );
      return status();
    },
    dispose(): void {
      stop();
      void headless?.stop();
      if (root) rmSync(root, { recursive: true, force: true });
    },
  };
}

export type CoreFixture = ReturnType<typeof createCoreFixture>;
