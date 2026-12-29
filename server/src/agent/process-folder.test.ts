import { afterEach, expect, test } from "bun:test";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
  realpathSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { processFolderReader } from "./process-folder";
import type { HostShell } from "../host-access/host";
import { shTestHost } from "../host-access/testing/hosts";
import { HarnessFolderCache, withFolderLabels } from "../world/harness-folders";
import { readProcessClaim } from "../world/process-conversations";
import type { AgentSessionFileAccess } from "./session-file-access";
import { folderSignIn } from "./harness-readiness";

import { withAgentFolders, candidateFolders } from "./harness-folders";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { force: true, recursive: true });
});
const pid = 431;
const secret = "test-token";
function fixture(os = "Linux", foreign = false) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "folders-probe-")));
  roots.push(home);
  const proc = join(home, "fixture", String(pid));
  const custom = join(home, "a choice");
  const work = join(home, ".claude_work");
  for (const dir of [
    proc,
    custom,
    join(work, "projects"),
    join(work, "sessions"),
  ])
    mkdirSync(dir, { recursive: true });
  writeFileSync(join(work, "settings.json"), "{}");
  const { shell: base, lines } = shTestHost({ HOME: home });
  const replies: string[] = [];
  let start = "17",
    reads = 0;
  const reply = (value: string) => ({
    code: 0,
    stdout: Buffer.from(value),
    stderr: "",
  });
  // All process inputs are synthetic. No command with a system process
  // path, or a real ps invocation, can reach the command runner.
  const shell: HostShell = {
    ...base,
    async exec(argv, timeout) {
      expect(timeout).toBe(3000);
      if (argv[0] === "uname") return reply(os);
      if (argv[0] === "cat")
        return reply("431 (fixture) " + "0 ".repeat(19) + start + " 0");
      if (argv[0] === "sh") {
        reads++;
        const [sh, flag, program, ...args] = argv;
        expect(args[1]).toBe(String(pid));
        expect(args[2]).toBe(
          os === "Linux" ? "^(CLAUDE_CONFIG_DIR)=" : "CLAUDE_CONFIG_DIR",
        );
        const code = program!
          .replaceAll("/proc/", "$HOME/fixture/")
          .replaceAll("ps -", "fixture_ps -");
        const script =
          'fixture_ps() { if [ "$1" = "-o" ]; then id -u; else cat "$HOME/mac"; fi; }\n' +
          (foreign ? "stat() { echo other; }\n" : "") +
          code;
        if (script.includes("/proc/") || /(?:^|\s)ps\s/.test(script))
          throw new Error("unexpected process command");
        const result = await base.exec([sh!, flag!, script, ...args], timeout);
        replies.push(result.stdout.toString());
        return result;
      }
      if (
        !["find", "head", "realpath", "readlink", "id"].includes(argv[0]!) ||
        argv.some((a) => a.includes("/proc/"))
      )
        throw new Error("unexpected fixture command");
      return base.exec(argv, timeout);
    },
  };
  const reader = processFolderReader(shell);
  const read = () => reader.folderOfProcess("claude", pid, "sample", "17");
  return {
    reader,
    read,
    home,
    work,
    custom,
    lines,
    replies,
    reads: () => reads,
    change: () => {
      start = "18";
    },
    linux: (data: string) => writeFileSync(join(proc, "environ"), data),
    mac: (data: string) => writeFileSync(join(home, "mac"), data + "\n"),
  };
}

test("Linux filters NUL records on the host, fences the pid and publishes only the key", async () => {
  const f = fixture();
  f.linux(
    "TOKEN=" +
      secret +
      "\nCLAUDE_CONFIG_DIR=" +
      f.work +
      "\0CLAUDE_CONFIG_DIR=" +
      f.custom +
      "\0OTHER=" +
      secret +
      "\0",
  );
  let now = 0;
  const cache = new HarnessFolderCache(
    "sample",
    4,
    () => now,
    () => true,
  );
  const files = {
    folderCache: cache,
    processFolders: f.reader,
  } as AgentSessionFileAccess;
  const claim = () =>
    readProcessClaim(
      async () => ({ processes: [{ pid, name: "claude", argv: ["claude"] }] }),
      files,
      "claude",
      undefined,
      "terminal",
    );
  const [first, concurrent] = await Promise.all([claim(), claim()]);
  expect(concurrent).toEqual(first);
  expect(first.harness_folder).toMatch(/^[a-f0-9]{12}$/);
  expect(f.replies).toEqual(["CLAUDE_CONFIG_DIR=" + f.custom + "\n"]);
  expect(await claim()).toEqual(first);
  expect(f.reads()).toBe(1);
  const snapshot = withFolderLabels(
    [
      {
        connection_id: "sample",
        generation: 4,
        snapshot_generation: 4,
        state: "ready",
        stale: false,
        snapshot: {
          panes: [
            {
              agent_id: "seat",
              terminal_id: "terminal",
              facts: { kind: "agent" },
            },
          ],
        },
      },
    ] as never,
    [
      {
        agent_id: "seat",
        state: "live",
        harness: "claude",
        seat: { connection_id: "sample", terminal_id: "terminal" },
        harness_folder: first.harness_folder,
      },
    ] as never,
    [],
  );
  expect(JSON.stringify(snapshot)).toContain(first.harness_folder!);
  expect(
    JSON.stringify([f.lines, f.replies, first, snapshot, cache]),
  ).not.toContain(secret);
  expect(JSON.stringify([first, snapshot, cache])).not.toContain(f.custom);
  expect(
    withAgentFolders(cache, first.harness_folder, () =>
      candidateFolders("claude", { home: f.home, env: {} }),
    )[0]?.path,
  ).toBe(f.custom);
  now += 86400001;
  expect(cache.paths("claude")).toEqual([f.custom]);
  cache.retain(new Set());
  now += 86400000;
  expect(cache.paths("claude")).toEqual([]);
  f.change();
  expect(await f.read()).toBeNull();
});

test("a hidden environment leaves the fenced native record in a marked sibling authoritative", async () => {
  const f = fixture();
  f.linux(
    "IGNORED=" + "x".repeat(1048576) + "\0CLAUDE_CONFIG_DIR=" + f.custom + "\0",
  );
  const record = join(f.work, "sessions", pid + ".json");
  const save = (procStart: string) =>
    writeFileSync(
      record,
      JSON.stringify({
        pid,
        procStart,
        sessionId: "00000000-0000-4000-8000-000000000001",
      }),
    );
  save("17");
  expect((await f.read())?.path).toBe(f.work);
  expect(f.replies).toEqual([""]);
  save("16");
  expect(await f.read()).toBeNull();
});

test("macOS filters fixture ps output and refuses ambiguous assignments", async () => {
  const f = fixture("Darwin");
  f.mac("claude CLAUDE_CONFIG_DIR=" + f.custom + " TOKEN=" + secret);
  expect((await f.read())?.path).toBe(f.custom);
  f.mac(
    "claude CLAUDE_CONFIG_DIR=" +
      f.custom +
      " CLAUDE_CONFIG_DIR=" +
      f.work +
      " TOKEN=" +
      secret,
  );
  expect(await f.read()).toBeNull();
  expect(JSON.stringify([f.lines, f.replies])).not.toContain(secret);
});

test("a wrapper cannot authorize a process read and a retired generation publishes nothing", async () => {
  const f = fixture();
  const cache = new HarnessFolderCache(
    "sample",
    4,
    () => 0,
    () => false,
  );
  const files = {
    folderCache: cache,
    processFolders: f.reader,
  } as AgentSessionFileAccess;
  await readProcessClaim(
    async () => ({
      processes: [{ pid, name: "bash", argv: ["bash", "claude"] }],
    }),
    files,
    "claude",
    undefined,
    "terminal",
  );
  expect(
    await cache.observe(f.reader, "terminal", "claude", pid, () => true),
  ).toBeNull();
  expect(f.lines).toHaveLength(0);
});

test("sign-in is probed with a positional folder and only the answer is returned", async () => {
  const f = fixture();
  const runner = {
    async exec(argv: string[]) {
      expect(argv[2]).toContain('CLAUDE_CONFIG_DIR="$1"');
      expect(argv[2]).not.toContain(f.home);
      const yes = argv.at(-1) === f.work;
      return {
        code: 0,
        stdout:
          "@@kind claude\n@@found\n" +
          JSON.stringify({ loggedIn: yes, account: secret }) +
          "\n@@exit " +
          (yes ? 0 : 1) +
          "\n@@end\n",
        stderr: "",
      };
    },
  };
  expect(await folderSignIn(runner, "claude", f.work)).toBe("yes");
  expect(await folderSignIn(runner, "claude", f.custom)).toBe("no");
});

test("another user cannot supply a configuration", async () => {
  const f = fixture("Linux", true);
  f.linux("CLAUDE_CONFIG_DIR=" + f.custom + "\0TOKEN=" + secret + "\0");
  expect(await f.read()).toBeNull();
  expect(f.replies).toEqual([""]);
});
test("one generation admits two probes and never adopts results after retirement", async () => {
  let active = 0,
    peak = 0,
    current = true;
  const cache = new HarnessFolderCache(
    "sample",
    4,
    () => 0,
    () => current,
  );
  const reader = {
    async start() {
      return "17";
    },
    async folderOfProcess() {
      active++;
      peak = Math.max(active, peak);
      await Promise.resolve();
      current = false;
      active--;
      return {
        key: "a".repeat(12),
        label: "work",
        default: false,
        found_by: ["agent" as const],
        path: "/example/work",
        display: "",
      };
    },
  };
  const results = await Promise.all(
    [1, 2, 3, 4].map((n) =>
      cache.observe(reader, "t" + n, "claude", pid + n, () => true),
    ),
  );
  expect(peak).toBe(2);
  expect(results).toEqual([null, null, null, null]);
  expect(cache.paths("claude")).toEqual([]);
});
