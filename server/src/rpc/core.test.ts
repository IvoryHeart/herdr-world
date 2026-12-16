import { Database } from "bun:sqlite";
import { afterEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { STARTER_PROFILES } from "../../../shared/agentProfile";
import { tabCardKey } from "../../../shared/terminalColor";
import { shHost } from "../agent/harness-host.fixture";
import { seededProfiles } from "../agent/profile-store";
import { PAIR_BOX } from "../containers/share-container";
import type { CoreHost } from "../herdr-core/host";
import {
  CORE_LAUNCH_FILE_ARG,
  CORE_LAUNCH_FILE_NAME,
  coreLaunchFileArgv,
} from "../herdr-core/launch-file";
import { createCoreRoom, launchCore } from "../herdr-core/operations";
import { coreWorld } from "../herdr-core/testing/core-world";
import { KIND } from "../share/broker/frames";
import { runTerminalState } from "../share/broker/launch";
import { createRunBrokers, type RunBrokers } from "../share/broker/runs";
import { handRelay, READY } from "../share/broker/testing/relay";
import { claudeSharedRun } from "../share/harness/claude";
import { SharedRunRefused } from "../share/run-env";
import { sharedRunProgram } from "../share/shared-run-program";
import { fakeScheduler } from "../share/testing/container";
import { readProfiles, writeProfiles } from "../storage/world-profiles";
import { migrateWorldDatabase, worldMigrations } from "../storage/world-schema";
import { BoardStore, emptyBoardDocument } from "../world/board-store";
import { createMoveSettle } from "../world/move-settle";
import type { BridgeRpcContext } from "./context";
import { handleCoreRpc } from "./core";

/**
 * world.core.* as the browser reaches it: every request names the core
 * connection and the generation it saw, and only the core manager answers.
 */

type World = Awaited<ReturnType<typeof coreWorld>>;
const worlds: World[] = [];
const homes: string[] = [];
afterEach(async () => {
  for (const w of worlds.splice(0)) await w.dispose();
  for (const home of homes.splice(0))
    fs.rmSync(home, { recursive: true, force: true });
});

const host = (over: Partial<CoreHost> = {}): CoreHost => ({
  windows: false,
  // `command -v` finds every harness at a synthetic absolute path.
  run: async (script) => {
    const kind =
      /command -v '([^']+)'/.exec(script.replaceAll("'\\''", "'"))?.[1] ?? "x";
    return { code: 0, stdout: `/opt/example/bin/${kind}\n` };
  },
  ...over,
});

async function call(
  w: World,
  method: string,
  params: Record<string, unknown>,
  options: {
    host?: CoreHost;
    profiles?: unknown;
    services?: Record<string, unknown>;
    coreControl?: Record<string, unknown>;
  } = {},
) {
  const replies: Record<string, unknown>[] = [];
  const errors: string[] = [];
  const invalidations: number[] = [];
  await handleCoreRpc({
    id: "1",
    method,
    params,
    sendReply: (message: Record<string, unknown>) => {
      replies.push(message);
      return true;
    },
    sendError: (_context: string, error: unknown) => {
      errors.push(error instanceof Error ? error.message : String(error));
    },
    services: {
      coreControl: {
        manager: w.core.manager,
        topology: w.topology,
        host: () => options.host ?? host(),
        sharedHost: () => false,
        sharedRunToken: () => undefined,
        ...options.coreControl,
      },
      profiles: () => options.profiles ?? { profile: () => null },
      publishWorldInvalidation: (_id: string, generation: number) => {
        invalidations.push(generation);
      },
      ...options.services,
    },
  } as unknown as BridgeRpcContext);
  return { reply: replies[0], error: errors[0], invalidations };
}

async function world(options?: Parameters<typeof coreWorld>[0]) {
  const w = await coreWorld(options);
  worlds.push(w);
  await w.connect();
  return w;
}

describe("world.core.* answers only the core connection it names", () => {
  test("catalog includes the TUI detection and desktop harnesses", async () => {
    const w = await world();
    const result = await call(w, "world.core.catalog", {
      connection_id: "box",
      connection_generation: w.lease().generation,
    });
    expect(result.reply?.result).toMatchObject({
      kinds: expect.arrayContaining([
        "cline",
        "maki",
        "kiro",
        "amp",
        "gemini",
        "pig",
        "dsh-tui",
        "muse",
        "crush",
        "command-code",
        "prime-agent",
        "ollama",
      ]),
    });
  });

  test("a stale generation or a TUI connection is refused, nothing sent", async () => {
    const w = await world();
    const generation = w.lease().generation;
    const stale = await call(w, "world.core.launch", {
      connection_id: "box",
      connection_generation: generation + 1,
      workspace_id: "hc:unplaced",
      shell: true,
    });
    expect(stale.error).toContain("reconnected");
    const tui = await call(w, "world.core.launch", {
      connection_id: "startup-default",
      connection_generation: 0,
      workspace_id: "hc:unplaced",
      shell: true,
    });
    expect(tui.error).toContain("not a herdr-core host");
    expect(w.fake.calls.some((c) => c.method === "terminal.run")).toBe(false);
  });

  test("a shell starts in the main room and the read model is told", async () => {
    const w = await world();
    const generation = w.lease().generation;
    const result = await call(w, "world.core.launch", {
      connection_id: "box",
      connection_generation: generation,
      workspace_id: "hc:unplaced",
      shell: true,
    });
    expect(result.error).toBeUndefined();
    expect(result.reply?.result).toMatchObject({
      status: "started",
      runtime: "herdr-core",
      placed: false,
      terminal_id: "t1",
    });
    expect(result.invalidations).toEqual([generation]);
  });

  describe("a run in a shared container", () => {
    /** The real broker, over a relay and a provider that stand in. */
    const broker = (w: World, listens = true) => {
      const relays: ReturnType<typeof handRelay>[] = [];
      const runBrokers = createRunBrokers({
        start() {
          const relay = handRelay();
          relays.push(relay);
          if (listens) relay.ready();
          else relay.end.stop();
          return relay.end;
        },
        send: async () => Response.json({}),
        scheduler: fakeScheduler(),
        terminal: (at, terminal) =>
          runTerminalState(w.core.manager)(at, terminal),
      });
      brokers.push(runBrokers);
      return { relays, runBrokers };
    };
    const brokers: RunBrokers[] = [];
    afterEach(async () => {
      for (const each of brokers.splice(0)) await each.stop();
    });
    const boxHost = () =>
      host({ runArgv: async (command) => ["into-the-box", ...command] });
    const TOKEN = "test-token-not-real";
    const token = () => ({ kind: "oauth", value: TOKEN });
    const PLACEHOLDER = expect.stringMatching(/^world-run-[0-9a-f]{64}$/);
    const launchClaude = (
      w: World,
      coreControl: Record<string, unknown>,
      services?: Record<string, unknown>,
    ) =>
      call(
        w,
        "world.core.launch",
        {
          connection_id: "box",
          connection_generation: w.lease().generation,
          workspace_id: "hc:unplaced",
          kind: "claude",
          label: "Claude",
          text: "Fix the failing test",
        },
        { coreControl, host: boxHost(), services },
      );
    const runs = (w: World) =>
      w.fake.calls.filter((c) => c.method === "terminal.run");

    test("starts with a placeholder and the relay's address; this World's token goes nowhere", async () => {
      const w = await world({ terminalPut: true });
      const { relays, runBrokers } = broker(w);
      const asked: string[] = [];
      const result = await launchClaude(w, {
        runBrokers,
        sharedHost: (id: string) => id === "box",
        sharedRunToken: (harness: string) => {
          asked.push(harness);
          return token();
        },
      });
      expect(result.error).toBeUndefined();
      expect(new Set(asked)).toEqual(new Set(["claude"]));
      // The relay starts the run with them, under the starter's account.
      const start = relays[0]!.answers.find(({ kind }) => kind === KIND.start);
      expect(JSON.parse(start!.payload.toString()).env).toMatchObject({
        ANTHROPIC_BASE_URL: "http://127.0.0.1:8080",
        CLAUDE_CODE_OAUTH_TOKEN: PLACEHOLDER,
      });
      // Not in anything the core was told, nor in the reply; the placeholder
      // is the run's environment only.
      expect(JSON.stringify([w.fake.calls, w.fake.puts, result])).not.toContain(
        TOKEN,
      );
      expect(JSON.stringify([w.fake.calls, result])).not.toContain(
        "world-run-",
      );
      expect(relays).toHaveLength(1);
      expect(relays[0]!.stopped()).toBe(false);
    });

    test("while World owes the container a stop, no run starts there and a running one loses its way to its model (R2-A2)", async () => {
      const w = await world({ terminalPut: true });
      const { relays, runBrokers } = broker(w);
      let owed = true;
      const launch = () =>
        launchClaude(
          w,
          {
            runBrokers,
            sharedHost: () => true,
            sharedRunToken: token,
          },
          {
            sharing: {
              service: {
                uncontained: (id: string) => owed && id === "box",
                standing: () => () => true,
              },
            },
          },
        );
      const refused = await launch();
      expect(refused.error).toContain("stop the container first");
      // No relay, so nothing in the container has a way to the model.
      expect(relays).toEqual([]);
      owed = false;
      expect((await launch()).error).toBeUndefined();
      expect(relays[0]!.stopped()).toBe(false);
      // A revoke stores what it owes; World tells the runs at once.
      owed = true;
      runBrokers.changed();
      expect(relays[0]!.stopped()).toBe(true);
      expect((await launch()).error).toContain("stop the container first");
      expect(relays).toHaveLength(1);
    });

    test("without a way to its model the run is refused in one sentence, and its token is never passed instead", async () => {
      const refusals: [Record<string, unknown>, string][] = [
        [{}, "World cannot reach the shared container."],
        [
          { listens: false },
          "World couldn't open Claude Code's way to its model in this container, so the run didn't start.",
        ],
      ];
      for (const [how, sentence] of refusals) {
        const w = await world({ terminalPut: true });
        const runsOf = taskRuns();
        const result = await launchOnTask(
          w,
          runsOf.shareTasks,
          {},
          "listens" in how ? broker(w, false).runBrokers : undefined,
        );
        expect(result.error).toBe(sentence);
        expect(runs(w)).toEqual([]);
        // Its claim is given back with the same words.
        expect(runsOf.seen.at(-1)).toEqual(["failed", sentence]);
        expect(JSON.stringify([w.fake.calls, runsOf.seen])).not.toContain(
          TOKEN,
        );
      }
    });

    test("a start that fails keeps no way open", async () => {
      const w = await world({ terminalPut: true });
      const { relays, runBrokers } = broker(w);
      const runsOf = taskRuns(undefined, "/nonexistent/t-aaaa1111");
      const result = await launchOnTask(w, runsOf.shareTasks, {}, runBrokers);
      expect(result.reply?.result).not.toHaveProperty("terminal_id");
      expect(relays[0]!.stopped()).toBe(true);
    });

    test("runs headless under the starter's own account: the terminal only shows it, and nothing of its access or prompt is in core", async () => {
      const w = await world();
      const { relays, runBrokers } = broker(w);
      const result = await launchClaude(w, {
        runBrokers,
        sharedHost: () => true,
        sharedRunToken: token,
      });
      expect(result.error).toBeUndefined();
      const params = runs(w)[0]!.params as {
        argv: string[];
        env: Record<string, string>;
      };
      // The terminal runs the image's viewer as box, with the image's own
      // environment: no placeholder, no address, no prompt (D17).
      expect(params.argv).toEqual([
        ...PAIR_BOX.runView,
        READY.view,
        ...sharedRunProgram(claudeSharedRun, "Fix the failing test").argv,
      ]);
      expect(params.env).toEqual({
        HOME: "/workspace/home",
        PATH: "/usr/local/bin:/usr/bin:/bin",
      });
      expect(JSON.stringify(w.fake.calls)).not.toContain("world-run-");
      expect(JSON.stringify(w.fake.calls)).not.toContain(
        "Fix the failing test",
      );
      expect(w.fake.puts).toEqual([]);
      // The relay, under the starter's account, starts the run itself.
      const own = relays[0]!.answers.filter(({ id }) => id === 0);
      expect(own.map(({ kind }) => kind)).toEqual([
        KIND.start,
        KIND.body,
        KIND.end,
      ]);
      const run = JSON.parse(own[0]!.payload.toString());
      expect(run.argv).toEqual(
        sharedRunProgram(claudeSharedRun, "Fix the failing test").argv,
      );
      expect(run.env).toMatchObject({
        PATH: "/usr/local/bin:/usr/bin:/bin",
        ANTHROPIC_BASE_URL: "http://127.0.0.1:8080",
        CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
        CLAUDE_CODE_OAUTH_TOKEN: PLACEHOLDER,
      });
      expect(own[1]!.payload.toString()).toBe("Fix the failing test");
      expect(
        JSON.stringify(own.map((f) => f.payload.toString())),
      ).not.toContain(TOKEN);
    });

    test("an interactive launch, which would carry the token, is refused and nothing starts", async () => {
      const w = await world({ terminalPut: true });
      const asked: string[] = [];
      const coreControl = {
        sharedHost: () => true,
        sharedRunToken: (harness: string) => {
          asked.push(harness);
          return { kind: "oauth", value: "test-token-not-real" };
        },
      };
      const noPrompt = await call(
        w,
        "world.core.launch",
        {
          connection_id: "box",
          connection_generation: w.lease().generation,
          workspace_id: "hc:unplaced",
          kind: "claude",
          label: "Claude",
          text: "",
        },
        { coreControl },
      );
      expect(noPrompt.error).toBe(
        "A run in a shared container needs a prompt: Claude Code runs there headless, with no interactive session.",
      );
      const withProfile = await call(
        w,
        "world.core.launch",
        {
          connection_id: "box",
          connection_generation: w.lease().generation,
          workspace_id: "hc:unplaced",
          profile_id: STARTER_PROFILES[0]!.id,
          text: "Review it",
        },
        {
          coreControl,
          profiles: {
            profile: () => ({ ...STARTER_PROFILES[0]!, harness: "claude" }),
          },
        },
      );
      expect(withProfile.error).toContain("agent profiles aren't used there");
      expect(asked).toEqual([]);
      expect(runs(w)).toEqual([]);
    });

    test("a container core that can't take a prompt file still runs it: the prompt never goes through core", async () => {
      const w = await world();
      const { relays, runBrokers } = broker(w);
      const result = await launchClaude(w, {
        runBrokers,
        sharedHost: () => true,
        sharedRunToken: token,
      });
      expect(result.error).toBeUndefined();
      expect(runs(w)).toHaveLength(1);
      expect(
        relays[0]!.answers.some(
          ({ id, kind }) => id === 0 && kind === KIND.end,
        ),
      ).toBe(true);
    });

    test("without this World's token nothing starts, and the person is told where to set it", async () => {
      const w = await world();
      const result = await launchClaude(w, { sharedHost: () => true });
      expect(result.error).toContain("Integrations → Vault");
      expect(runs(w)).toEqual([]);
    });

    /** A share's task runs that record what the launch asked and settled. */
    const taskRuns = (refuse?: string, cwd = "/workspace/tasks/t-aaaa1111") => {
      const seen: unknown[] = [];
      return {
        seen,
        shareTasks: {
          runs: {
            claim: async (at: unknown, task: unknown, help: boolean) => {
              seen.push(["claim", at, task, help]);
              if (refuse) throw new SharedRunRefused(refuse);
              return {
                cwd,
                started: async (terminal: string) => {
                  seen.push(["started", terminal]);
                },
                failed: async (reason: string) => {
                  seen.push(["failed", reason]);
                },
              };
            },
          },
        },
      };
    };
    const launchOnTask = (
      w: World,
      shareTasks: unknown,
      extra: Record<string, unknown> = {},
      runBrokers?: RunBrokers,
    ) =>
      call(
        w,
        "world.core.launch",
        {
          connection_id: "box",
          connection_generation: w.lease().generation,
          workspace_id: "hc:unplaced",
          kind: "claude",
          label: "Claude",
          text: "Fix the failing test",
          share_task: "t-aaaa1111",
          ...extra,
        },
        {
          host: boxHost(),
          coreControl: {
            runBrokers,
            sharedHost: () => true,
            sharedRunToken: token,
          },
          services: { shareTasks },
        },
      );

    test("a run on a share task is claimed first, starts in its worktree and names its terminal", async () => {
      const w = await world({ terminalPut: true });
      const runsOf = taskRuns();
      const { relays, runBrokers } = broker(w);
      const result = await launchOnTask(
        w,
        runsOf.shareTasks,
        { help: true },
        runBrokers,
      );
      expect(result.error).toBeUndefined();
      expect(runsOf.seen).toEqual([
        [
          "claim",
          { connection_id: "box", generation: w.lease().generation },
          "t-aaaa1111",
          true,
        ],
        ["started", "t1"],
      ]);
      expect(runs(w)[0]?.params).toMatchObject({
        cwd: "/workspace/tasks/t-aaaa1111",
      });
      // The run itself starts in that worktree too.
      const start = relays[0]!.answers.find(({ kind }) => kind === KIND.start);
      expect(JSON.parse(start!.payload.toString())).toMatchObject({
        cwd: "/workspace/tasks/t-aaaa1111",
        env: { CLAUDE_CODE_OAUTH_TOKEN: PLACEHOLDER },
      });
    });

    test("a launch whose run may not have started keeps the task's claim, bound to its terminal", async () => {
      // share-world R2-E1, as runs start since R2-A1: the terminal was
      // created and handing the run to its relay failed. Nobody knows the
      // run didn't start, so the claim stays: giving it back would let
      // another run start in the same worktree beside it. It is bound to
      // that terminal, so the watch gives it back only once that very
      // terminal ends.
      const w = await world({ terminalPut: true });
      const relays: ReturnType<typeof handRelay>[] = [];
      const runBrokers = createRunBrokers({
        start() {
          const relay = handRelay();
          relays.push(relay);
          relay.ready();
          const write = relay.end.write.bind(relay.end);
          // The relay goes away as World hands it the run.
          relay.end.write = async (bytes) => {
            if (bytes[4] === KIND.start) {
              relay.end.stop();
              throw new Error("the relay went away");
            }
            await write(bytes);
          };
          return relay.end;
        },
        send: async () => Response.json({}),
        scheduler: fakeScheduler(),
        terminal: (at, terminal) =>
          runTerminalState(w.core.manager)(at, terminal),
      });
      brokers.push(runBrokers);
      const runsOf = taskRuns();
      const result = await launchOnTask(w, runsOf.shareTasks, {}, runBrokers);
      expect(runs(w)).toHaveLength(1);
      expect(JSON.stringify(result)).toContain(
        "World couldn't start the run in its terminal.",
      );
      expect(runsOf.seen.map((each) => (each as unknown[])[0])).toEqual([
        "claim",
        "started",
      ]);
      expect((runsOf.seen[1] as unknown[])[1]).toBe(
        (result.reply?.result as { terminal_id?: string } | undefined)
          ?.terminal_id,
      );
      expect(relays[0]!.stopped()).toBe(true);
    });

    test("a refused claim starts nothing and says why", async () => {
      const w = await world({ terminalPut: true });
      const runsOf = taskRuns("Dev A is running this task; one run at a time.");
      const result = await launchOnTask(w, runsOf.shareTasks);
      expect(result.error).toBe(
        "Dev A is running this task; one run at a time.",
      );
      expect(runs(w)).toEqual([]);
    });

    test("a task named on a host that isn't a shared container is refused", async () => {
      const w = await world();
      const result = await call(
        w,
        "world.core.launch",
        {
          connection_id: "box",
          connection_generation: w.lease().generation,
          workspace_id: "hc:unplaced",
          shell: true,
          share_task: "t-aaaa1111",
        },
        { services: { shareTasks: taskRuns().shareTasks } },
      );
      expect(result.error).toBe("A task runs only in its shared container.");
      expect(runs(w)).toEqual([]);
    });

    test("a host that isn't a shared container never receives a token", async () => {
      const w = await world();
      const asked: string[] = [];
      await launchClaude(w, {
        sharedRunToken: (harness: string) => {
          asked.push(harness);
          return { kind: "oauth", value: "test-token-not-real" };
        },
      });
      expect(asked).toEqual([]);
      expect(runs(w)).toHaveLength(1);
      expect(JSON.stringify(runs(w)[0]?.params)).not.toContain(
        "test-token-not-real",
      );
    });
  });

  // The core host's harness files: Pi's user skills in a scratch home, read
  // through core's own file.read and machine.exec.
  const piHome = (skills: string[]) => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "core-pi-home-"));
    homes.push(home);
    for (const name of skills) {
      const dir = path.join(home, ".pi", "agent", "skills", name);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "SKILL.md"), "# skill\n");
    }
    return { home, hostFiles: shHost(home).hostFiles };
  };
  const scout = {
    profiles: {
      profile: () => ({
        ...STARTER_PROFILES[0],
        id: "scout",
        harness: "pi",
        role: "Review carefully",
        skills: ["code-review"],
      }),
    },
  };
  const launchScout = (w: World, options: { host: CoreHost }) =>
    call(
      w,
      "world.core.launch",
      {
        connection_id: "box",
        connection_generation: w.lease().generation,
        workspace_id: "hc:unplaced",
        profile_id: "scout",
        label: "Scout",
        text: "Check the tests",
      },
      { ...scout, ...options },
    );

  test("a saved generic core profile delivers its role and brief through native send, with only its skills", async () => {
    const pi = piHome(["code-review"]);
    const w = await world({
      runStatus: "idle",
      runForeground: "pi",
      hostFiles: pi.hostFiles,
    });
    const result = await launchScout(w, { host: host() });
    expect(result.reply?.result).toMatchObject({
      status: "sent",
      placed: true,
    });
    // Skills attach through Pi's own options; the prompt never names them.
    expect(w.fake.deliveredInput).toEqual([
      expect.objectContaining({
        input: "Review carefully\n\nCheck the tests",
        foreground: "pi",
      }),
    ]);
    const run = w.fake.calls.find((c) => c.method === "terminal.run");
    const argv = (run!.params as { argv: string[] }).argv;
    expect(argv.slice(argv.indexOf("/opt/example/bin/pi") + 1, -2)).toEqual([
      "--no-skills",
      "--skill",
      path.join(pi.home, ".pi", "agent", "skills", "code-review"),
    ]);
    // Read through core's file API: World ran no shell line there.
    const execs = w.fake.calls.filter((c) => c.method === "machine.exec");
    expect(execs.length).toBeGreaterThan(0);
    for (const call of execs)
      expect((call.params as { argv: string[] }).argv[0]).not.toMatch(
        /(^|\/)(sh|bash|bun|node)$/,
      );
  });

  const codexReviewer = async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "core-reviewer-"));
    homes.push(home);
    const w = await world({
      runStatus: "idle",
      runForeground: "codex",
      hostFiles: shHost(home).hostFiles,
    });
    return {
      home,
      w,
      launch: (document: ReturnType<typeof seededProfiles>) =>
        call(
          w,
          "world.core.launch",
          {
            connection_id: "box",
            connection_generation: w.lease().generation,
            workspace_id: "hc:unplaced",
            profile_id: "reviewer",
          },
          {
            profiles: {
              profile: (id: string) =>
                document.profiles.find((p) => p.id === id),
            },
          },
        ),
    };
  };

  test("the fresh factory Codex Reviewer starts on core without code-review", async () => {
    const { w, launch } = await codexReviewer();
    const result = await launch(seededProfiles());
    expect(result.reply?.result).toMatchObject({ status: "started" });
    expect(result.reply?.result).not.toHaveProperty("note");
    const run = w.fake.calls.find((c) => c.method === "terminal.run");
    expect(run?.params).toMatchObject({
      argv: expect.arrayContaining([
        "/opt/example/bin/codex",
        expect.stringContaining("developer_instructions="),
      ]),
    });
  });

  test("core refuses an upgraded customized Codex Reviewer whose required skill is missing", async () => {
    const { home, w, launch } = await codexReviewer();
    const database = path.join(home, "world.sqlite");
    using db = new Database(database);
    migrateWorldDatabase(db, database, worldMigrations.slice(0, 19), 1000);
    const before = seededProfiles();
    const reviewer = before.profiles.find(
      (profile) => profile.id === "reviewer",
    )!;
    reviewer.role = "Review synthetic changes.";
    reviewer.skills = ["code-review"];
    db.transaction(() => writeProfiles(db, before))();
    migrateWorldDatabase(db, database, worldMigrations, 1001);
    const upgraded = readProfiles(db)!;
    expect(
      upgraded.profiles.find((profile) => profile.id === "reviewer"),
    ).toEqual(reviewer);

    const result = await launch(upgraded);
    expect(result.reply?.result).toMatchObject({
      status: "failed",
      message: expect.stringContaining("missing skill code-review"),
    });
    expect(w.fake.calls.some((c) => c.method === "terminal.run")).toBe(false);
  });

  // A Claude profile naming one MCP server, on a core host whose home has it.
  const claudeHome = () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "core-claude-home-"));
    homes.push(home);
    fs.writeFileSync(
      path.join(home, ".claude.json"),
      JSON.stringify({
        mcpServers: {
          github: { command: "example-github", env: { TOKEN: "t" } },
          docs: { type: "http", url: "https://example.com/docs" },
        },
      }),
    );
    return { home, hostFiles: shHost(home).hostFiles };
  };
  const launchReviewer = (w: World) =>
    call(
      w,
      "world.core.launch",
      {
        connection_id: "box",
        connection_generation: w.lease().generation,
        workspace_id: "hc:unplaced",
        profile_id: "reviewer",
        label: "Reviewer",
      },
      {
        host: host(),
        profiles: {
          profile: () => ({
            ...STARTER_PROFILES[0],
            id: "reviewer",
            harness: "claude",
            skills: [],
            mcp_servers: ["github"],
          }),
        },
      },
    );

  test("a Claude launch's per-launch MCP file is kept beside its terminal by core, and the launch reads its path", async () => {
    const claude = claudeHome();
    const w = await world({
      runStatus: "idle",
      runForeground: "claude",
      hostFiles: claude.hostFiles,
      terminalPut: true,
    });
    const result = await launchReviewer(w);
    expect(result.reply?.result).toMatchObject({
      status: "started",
      terminal_id: "t1",
    });
    expect(w.fake.puts).toEqual([
      expect.objectContaining({ terminal: "t1", name: CORE_LAUNCH_FILE_NAME }),
    ]);
    expect(JSON.parse(w.fake.puts[0]!.content)).toEqual({
      mcpServers: {
        github: { command: "example-github", env: { TOKEN: "t" } },
      },
    });
    // The launch waits for one line and puts it where the placeholder is.
    const run = w.fake.calls.find((c) => c.method === "terminal.run");
    const argv = (run!.params as { argv: string[] }).argv;
    const waits = argv.indexOf("world-launch");
    expect(argv.slice(waits - 3, waits)).toEqual(
      coreLaunchFileArgv([]).slice(0, 3),
    );
    expect(argv[argv.indexOf("--mcp-config") + 1]).toBe(CORE_LAUNCH_FILE_ARG);
    expect(argv.join(" ")).not.toContain("example-github");
    const send = w.fake.calls.find((c) => c.method === "terminal.send");
    expect(send?.params).toMatchObject({
      terminal: "t1",
      text: w.fake.puts[0]!.path,
      force: true,
    });
    // Put before send; nothing written on the host itself.
    const order = w.fake.calls.map((c) => c.method);
    expect(order.indexOf("terminal.put")).toBeLessThan(
      order.indexOf("terminal.send"),
    );
    expect(
      fs.existsSync(path.join(claude.home, ".cache", "herdr-world", "launch")),
    ).toBe(false);
  });

  test("when core cannot keep the file, the started terminal is ended and the launch fails", async () => {
    const w = await world({
      runStatus: "idle",
      runForeground: "claude",
      hostFiles: claudeHome().hostFiles,
      terminalPut: "refuse",
    });
    const result = await launchReviewer(w);
    expect(result.reply?.result).toMatchObject({
      status: "failed",
      message: expect.stringContaining(
        "herdr-core could not keep its MCP file, so the agent was ended",
      ),
    });
    expect(
      String(
        (result.reply?.result as { message?: string } | undefined)?.message,
      ),
    ).not.toContain("example-github");
    const order = w.fake.calls.map((c) => c.method);
    expect(order).toContain("terminal.kill");
    expect(order).not.toContain("terminal.send");
  });

  test("a core without terminal.put starts the agent without its servers and says to update hc", async () => {
    const w = await world({
      runStatus: "idle",
      runForeground: "claude",
      hostFiles: claudeHome().hostFiles,
    });
    const result = await launchReviewer(w);
    expect(result.reply?.result).toMatchObject({
      status: "started",
      note: expect.stringContaining("update hc there"),
    });
    const run = w.fake.calls.find((c) => c.method === "terminal.run");
    const argv = (run!.params as { argv: string[] }).argv;
    expect(argv).not.toContain("--mcp-config");
    expect(argv).not.toContain("world-launch");
  });

  test("a profile naming a skill the host lacks starts nothing and says what is missing", async () => {
    const w = await world({
      runStatus: "idle",
      runForeground: "pi",
      hostFiles: piHome([]).hostFiles,
    });
    const result = await launchScout(w, { host: host() });
    expect(result.reply?.result).toMatchObject({ status: "failed" });
    expect(
      String(
        (result.reply?.result as { message?: string } | undefined)?.message,
      ),
    ).toContain("missing skill code-review");
    expect(w.fake.calls.some((c) => c.method === "terminal.run")).toBe(false);
  });

  test("a host whose harness files cannot be read still starts the agent, without its skills, and says so", async () => {
    // Core refuses the reads, or is too old to offer them; the harness
    // itself is found.
    for (const hostFiles of [
      () => {
        throw { kind: "io", message: "permission denied" };
      },
      undefined,
    ]) {
      const w = await world({
        runStatus: "idle",
        runForeground: "pi",
        ...(hostFiles ? { hostFiles } : {}),
      });
      const result = await launchScout(w, { host: host() });
      expect(result.reply?.result).toMatchObject({
        status: "sent",
        note: expect.stringContaining(
          "without its skills (code-review): World could not read this host's harness files.",
        ),
      });
      const run = w.fake.calls.find((c) => c.method === "terminal.run");
      const argv = (run!.params as { argv: string[] }).argv;
      expect(argv).not.toContain("--skill");
      expect(argv).not.toContain("--no-skills");
    }
  });

  test("an agent on a Windows core host starts with its Windows executable", async () => {
    const w = await world();
    const scripts: string[] = [];
    const result = await call(
      w,
      "world.core.launch",
      {
        connection_id: "box",
        connection_generation: w.lease().generation,
        workspace_id: "hc:unplaced",
        kind: "codex",
        label: "Codex",
      },
      {
        host: host({
          windows: true,
          run: async (script) => {
            scripts.push(script);
            return {
              code: 0,
              stdout:
                "banner\r\nherdr-core-executable:C:\\Users\\example\\AppData\\Roaming\\npm\\codex.cmd\r\n",
            };
          },
        }),
      },
    );
    expect(result.error).toBeUndefined();
    expect(result.reply?.result).toMatchObject({ runtime: "herdr-core" });
    // The PowerShell resolver ran, never a POSIX probe.
    expect(scripts).toHaveLength(1);
    expect(scripts[0]).toContain("Get-Command");
    const run = w.fake.calls.find((c) => c.method === "terminal.run");
    expect((run!.params as { argv: string[] }).argv[0]).toBe(
      "C:\\Users\\example\\AppData\\Roaming\\npm\\codex.cmd",
    );
  });

  test("a Windows host without the harness starts nothing", async () => {
    const w = await world();
    const result = await call(
      w,
      "world.core.launch",
      {
        connection_id: "box",
        connection_generation: w.lease().generation,
        workspace_id: "hc:unplaced",
        kind: "claude",
        label: "Claude",
      },
      {
        host: host({
          windows: true,
          run: async () => ({ code: 0, stdout: "\r\n" }),
        }),
      },
    );
    expect(result.reply?.result).toMatchObject({ status: "failed" });
    expect(w.fake.calls.some((c) => c.method === "terminal.run")).toBe(false);
  });

  test("the catalog lists every Herdr harness with this host's readiness", async () => {
    const w = await world();
    const result = await call(w, "world.core.catalog", {
      connection_id: "box",
      connection_generation: w.lease().generation,
    });
    const value = result.reply?.result as {
      kinds: string[];
      readiness: Array<{ kind: string }>;
    };
    expect(value.kinds).toContain("claude");
    expect(value.kinds).toContain("opencode");
    expect(value.readiness.map((r) => r.kind)).toEqual(value.kinds);
  });

  test("the catalog probes the selected core host through its shell", async () => {
    const w = await world();
    const scripts: string[] = [];
    const result = await call(
      w,
      "world.core.catalog",
      {
        connection_id: "box",
        connection_generation: w.lease().generation,
      },
      {
        host: host({
          destination: "host.example",
          run: async (script) => {
            scripts.push(script);
            return {
              code: 0,
              stdout:
                "@@kind codex\n@@found\nLogged in using ChatGPT\n@@exit 0\n@@end\n",
            };
          },
        }),
      },
    );
    expect(result.error).toBeUndefined();
    expect(result.reply?.result).toMatchObject({
      readiness: expect.arrayContaining([
        expect.objectContaining({
          kind: "codex",
          installed: true,
          logged_in: true,
        }),
      ]),
    });
    // One readiness probe through the login shell; harnesses are World's
    // published fact (world.snapshot), never part of the catalog.
    expect(scripts).toHaveLength(1);
    expect(scripts[0]).toContain("shell=${SHELL:-/bin/sh}");
    expect(result.reply?.result).not.toHaveProperty("harnesses");
  });

  test.each([1, 20])(
    "a kill plan names the child that would end with its parent (ordinal %i)",
    async (ordinal) => {
      const w = await world();
      for (let n = 1; n < ordinal; n++) w.fake.create();
      const lead = w.fake.create({ name: "lead" });
      w.fake.create({ parent: lead, die_with_parent: true, name: "helper" });
      await w.synchronize();
      const result = await call(w, "world.core.kill_plan", {
        connection_id: "box",
        connection_generation: w.lease().generation,
        terminals: [lead],
      });
      expect(result.reply?.result).toMatchObject({
        roots: [{ address: lead, name: "lead" }],
        descendants: [{ name: "helper", parent: lead }],
      });
    },
  );
});

test("world.core.move is refused with why, sends nothing to core and keeps the desk's Board colour and pin", async () => {
  const w = await world();
  const a = await createCoreRoom(w.lease(), w.topology, "a", "/srv/example/a");
  const b = await createCoreRoom(w.lease(), w.topology, "b", "/srv/example/b");
  await launchCore(
    w.lease(),
    { workspaceId: a.workspace_id, kind: "claude", label: "Ada", text: "" },
    {
      topology: w.topology,
      resolveExecutable: async (kind) => `/opt/example/bin/${kind}`,
    },
  );
  await w.synchronize();
  const lease = w.lease();
  const [{ workspaces = [] }, { panes = [] }] = await Promise.all([
    lease.runtime.operations.listWorkspaces(),
    lease.runtime.operations.listTerminals(),
  ]);
  const tab = String(panes.find((row) => row.terminal_id === "t1")!.tab_id);
  const key = tabCardKey(
    "box",
    tab,
    new Set(workspaces.map((row) => String(row.workspace_id))),
  );
  const initial = emptyBoardDocument();
  initial.layout.colors[key] = "teal";
  initial.layout.desk_pins[key] = { cell: null };
  const board = new BoardStore({ read: () => initial, commit: () => {} });
  const services = {
    board: () => board,
    publishBoardChanged: () => {},
    moveSettle: createMoveSettle(),
  };
  const before = w.fake.calls.length;
  const moved = await call(
    w,
    "world.core.move",
    {
      connection_id: "box",
      connection_generation: lease.generation,
      kind: "desk",
      tab_id: tab,
      workspace_id: b.workspace_id,
    },
    { services },
  );
  expect(moved.reply?.result).toMatchObject({
    status: "moved",
  });
  expect(w.fake.calls.slice(before).some((c) => c.method === "doc.set")).toBe(
    true,
  );
  const after = await w.rows();
  const nextTab = String(after.panes.find((p) => p.pane_id === "t1")!.tab_id);
  const nextKey = tabCardKey(
    "box",
    nextTab,
    new Set(after.workspaces.map((w) => String(w.workspace_id))),
  );
  expect(board.get().layout.colors).toEqual({ [nextKey]: "teal" });
  expect(Object.keys(board.get().layout.desk_pins)).toEqual([nextKey]);
});
