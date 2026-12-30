import { afterEach, expect, test } from "bun:test";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CoreClient } from "../herdr-core/client";
import { memoryStreamPair } from "../herdr-core/stream";
import { FakeCore } from "../herdr-core/testing/fake-core";
import { collectHarnessUsage } from "./collector";
import { createUsageProjection } from "./projection";
import { usageDigest } from "./host";
import {
  commandUsageHost,
  coreUsageHost,
  READ_VERIFIED,
  sshUsageHost,
  type UsageHost,
} from "./host-fs";
import { ACCOUNT_REQUEST } from "./host-account";
import { RemoteUsageReader } from "./remote-reader";
import { usageScope } from "./lifetime";

/** Synthetic values only; the token must never leave its request header. */
const TOKEN_MARKER = "SYNTHETIC_TOKEN_SENTINEL";
const now = Date.now() + 1000;
const resets = Math.floor((now + 3_600_000) / 1000);
const scratch: string[] = [];
afterEach(async () => {
  for (const dir of scratch.splice(0))
    await fs.rm(dir, { recursive: true, force: true });
});

async function write(home: string, name: string, text: string) {
  const path = join(home, name);
  await fs.mkdir(join(path, ".."), { recursive: true });
  await fs.writeFile(path, text);
  return path;
}
const lines = (records: unknown[]) =>
  records.map((r) => JSON.stringify(r)).join("\n") + "\n";
const assistant = (id: string) => ({
  type: "assistant",
  sessionId: "PRIVATE_SESSION",
  timestamp: new Date(now - 500).toISOString(),
  message: {
    id,
    model: "model-a",
    content: "PRIVATE_CONTENT",
    usage: { input_tokens: 10, output_tokens: 3 },
  },
});

/**
 * A host with only `sh` and the plain programs every Unix host has: no Bun,
 * Node or Python on its PATH. Its HOME holds synthetic Claude and Codex logs,
 * a Claude login, a Codex folder without one, and a status-line cache that a
 * remote read must not use.
 */
async function shOnlyHost(options: { curl?: boolean } = {}) {
  const root = await fs.mkdtemp(join(tmpdir(), "usage-sh-host-"));
  scratch.push(root);
  const home = join(root, "home"),
    bin = join(root, "bin");
  await fs.mkdir(bin, { recursive: true });
  for (const tool of [
    "sh",
    "env",
    "find",
    "stat",
    "dd",
    "realpath",
    "readlink",
    "printenv",
    "uname",
    "head",
    "tr",
    "sed",
  ]) {
    const path = Bun.which(tool);
    if (!path) throw new Error(`${tool} is needed for this case`);
    await fs.symlink(path, join(bin, tool));
  }
  // The host's own `curl`, as a fixture: it keeps what it was given (shell
  // builtins only) and answers like the usage endpoint. Like curl, unless
  // `-q` comes first it follows `verbose` (headers to stderr) and
  // `trace-ascii = "<file>"` in the host's `~/.curlrc`.
  const seen = join(root, "curl-seen");
  if (options.curl) {
    await fs.mkdir(seen);
    await fs.writeFile(
      join(bin, "curl"),
      [
        "#!/bin/sh",
        'printf \'%s\\n\' "$@" >"$CURL_SEEN/args"',
        'while IFS= read -r line; do printf \'%s\\n\' "$line"; done >"$CURL_SEEN/headers"',
        'headers() { while IFS= read -r line; do printf \'> %s\\n\' "$line"; done <"$CURL_SEEN/headers"; }',
        'if [ "$1" != -q ] && [ "$1" != --disable ] && [ -f "$HOME/.curlrc" ]; then',
        "  while IFS= read -r option; do",
        "    case $option in",
        "      verbose) headers >&2 ;;",
        '      "trace-ascii = "*) file=${option#trace-ascii = }; file=${file#\\"}; headers >"${file%\\"}" ;;',
        "    esac",
        '  done <"$HOME/.curlrc"',
        "fi",
        `printf '%s\\n200' '${JSON.stringify(ENDPOINT_ANSWER)}'`,
        "",
      ].join("\n"),
      { mode: 0o755 },
    );
  }
  await write(
    home,
    ".claude/projects/synthetic/session.jsonl",
    lines([assistant("a")]),
  );
  await write(
    home,
    ".claude/.credentials.json",
    JSON.stringify({
      claudeAiOauth: { accessToken: TOKEN_MARKER, expiresAt: now + 3_600_000 },
    }),
  );
  await write(
    home,
    ".codex/sessions/2026/12/05/rollout.jsonl",
    lines([
      { type: "session_meta", payload: { id: "PRIVATE_CODEX" } },
      { type: "turn_context", payload: { model: "m" } },
      {
        timestamp: new Date(now - 400).toISOString(),
        type: "event_msg",
        payload: {
          type: "token_count",
          info: {
            total_token_usage: { input_tokens: 7, output_tokens: 2 },
            last_token_usage: { input_tokens: 7, output_tokens: 2 },
          },
          rate_limits: {
            primary: {
              used_percent: 25,
              window_minutes: 300,
              resets_at: resets,
            },
            secondary: null,
          },
        },
      },
    ]),
  );
  await write(
    home,
    ".cache/herdr-world/claude-status-line.json",
    JSON.stringify({
      version: 1,
      at: now - 100,
      windows: [{ window_minutes: 300, used_percent: 99, resets_at: null }],
    }),
  );
  const env = { PATH: bin, HOME: home, CURL_SEEN: seen };
  return { root, home, bin, env, seen };
}

const ENDPOINT_ANSWER = {
  five_hour: { utilization: 42, resets_at: "2026-12-05T14:00:00Z" },
  seven_day: { utilization: 63.5, resets_at: "2026-12-08T09:00:00Z" },
};

/** The usage endpoint's answer, and every request World made. */
function accountEndpoint() {
  const requests: { url: string; headers: Record<string, string> }[] = [];
  return {
    requests,
    fetch: async (url: string, init: { headers: Record<string, string> }) => {
      requests.push({ url, headers: { ...init.headers } });
      return new Response(JSON.stringify(ENDPOINT_ANSWER));
    },
  };
}

/** A host whose commands run here by argv, with only the host's PATH. */
function argvHost(
  host: { bin: string; env: Record<string, string> },
  before?: (argv: string[]) => Promise<void> | void,
  commands: string[][] = [],
): UsageHost {
  return {
    // Text reads (a login file, World's fallback) run as the TUI's lines do.
    ...commandUsageHost({
      windows: false,
      run: async (line) => {
        const proc = Bun.spawnSync([join(host.bin, "sh"), "-c", line], {
          env: host.env,
        });
        return {
          code: proc.exitCode ?? 1,
          stdout: Buffer.from(proc.stdout),
          stderr: proc.stderr.toString(),
        };
      },
    }),
    async exec(argv) {
      commands.push(argv);
      await before?.(argv);
      const program = Bun.which(argv[0]!, { PATH: host.bin });
      if (!program) return { code: 127, stdout: Buffer.alloc(0), stderr: "" };
      const proc = Bun.spawnSync([program, ...argv.slice(1)], {
        env: { ...host.env, LC_ALL: "C" },
      });
      return {
        code: proc.exitCode ?? 1,
        stdout: Buffer.from(proc.stdout),
        stderr: proc.stderr.toString(),
      };
    },
  };
}

const read = async (host: UsageHost, fetch = accountEndpoint().fetch) => {
  const reader = new RemoteUsageReader(host, { fetch });
  const owner = usageScope();
  try {
    return await reader.read(
      { now, accounts: ["claude", "codex"] },
      owner.signal,
    );
  } finally {
    owner.dispose();
    await reader.close();
  }
};

/** Rows in a fixed order: a remote host's times have whole seconds. */
const sorted = <T extends { harness: string }>(rows: T[]) =>
  [...rows].sort((a, b) => a.harness.localeCompare(b.harness));

/** What the same collector reads from these files on this computer. */
const local = (home: string) =>
  collectHarnessUsage({ now }, createUsageProjection, {
    fs,
    home,
    env: {},
    join,
    hash: usageDigest,
    statusLine: false,
  });

test("a Herdr TUI host with only sh reads usage and its own limits through plain commands", async () => {
  const host = await shOnlyHost({ curl: true });
  const probe = Bun.spawnSync(
    ["sh", "-c", "command -v bun || command -v node || command -v python3"],
    { env: host.env },
  );
  expect(probe.exitCode).not.toBe(0);
  const commands: string[] = [];
  const remote = commandUsageHost({
    windows: false,
    run: async (line) => {
      commands.push(line);
      const proc = Bun.spawn([join(host.bin, "sh"), "-c", line], {
        env: host.env,
        stdout: "pipe",
        stderr: "pipe",
      });
      const [code, stdout, stderr] = await Promise.all([
        proc.exited,
        new Response(proc.stdout).arrayBuffer(),
        new Response(proc.stderr).text(),
      ]);
      return { code, stdout: Buffer.from(stdout), stderr };
    },
  });
  const endpoint = accountEndpoint();
  const result = await read(remote, endpoint.fetch);
  const expected = await local(host.home);
  expect(sorted(result.rows)).toEqual(sorted(expected.rows));
  expect(result.rows.reduce((n, r) => n + r.tokens.input, 0)).toBe(17);
  expect(result.sources).toEqual(expected.sources);
  // Codex's limits come from its own logs; Claude's from its own login.
  expect(result.limits).toEqual([
    expect.objectContaining({ harness: "codex", source: "codex-session-log" }),
  ]);
  expect(result.accounts).toEqual([
    expect.objectContaining({ harness: "claude", state: "read" }),
    { harness: "codex", state: "signed-out" },
  ]);
  expect(result.accounts?.[0]).toMatchObject({
    limit: {
      source: "claude-account",
      windows: [
        expect.objectContaining({ window_minutes: 300, used_percent: 42 }),
        expect.objectContaining({ window_minutes: 10080, used_percent: 63.5 }),
      ],
    },
  });
  // The host made the request with its own curl; World never asked.
  expect(endpoint.requests).toEqual([]);
  expect(await fs.readFile(join(host.seen, "headers"), "utf8")).toBe(
    [
      `Authorization: Bearer ${TOKEN_MARKER}`,
      "anthropic-beta: oauth-2025-04-20",
      "Accept: application/json",
      "",
    ].join("\n"),
  );
  const curlArgs = await fs.readFile(join(host.seen, "args"), "utf8");
  expect(curlArgs).toContain("https://api.anthropic.com/api/oauth/usage");
  expect(curlArgs).toContain("--proto\n=https");
  // The token stayed on the host: only curl's stdin held it, never a
  // program's arguments, a command World sent, or the result.
  expect(curlArgs).not.toContain(TOKEN_MARKER);
  expect(commands.join("\n")).not.toContain(TOKEN_MARKER);
  expect(JSON.stringify(result)).not.toContain(TOKEN_MARKER);
  expect(JSON.stringify(result)).not.toContain("PRIVATE_");
  expect(JSON.stringify(result)).not.toContain(host.home);
  for (const line of commands)
    expect(line).not.toMatch(/\b(?:bun|node|python3?)\b/);
});

test("a herdr-core host with only sh reads through machine.exec and file.read, never a command line built from data", async () => {
  const host = await shOnlyHost();
  // Without its login, Claude says so; the read is still not an error.
  await fs.rm(join(host.home, ".claude/.credentials.json"));
  const argvs: string[][] = [];
  const reads: string[] = [];
  const fake = new FakeCore({
    heartbeatMs: 60_000,
    hostFiles: async (method, params) => {
      if (method === "file.read") {
        const path = String(params.path);
        reads.push(path);
        const text = await fs.readFile(path, "utf8").catch(() => null);
        if (text === null) throw { kind: "not_found", message: "no file" };
        const count = text.split("\n").length;
        return { first: 1, last: count, lines: count, text };
      }
      if (method !== "machine.exec") throw { kind: "usage" };
      const argv = params.argv as string[];
      argvs.push(argv);
      const program = Bun.which(argv[0]!, { PATH: host.bin });
      if (!program) throw { kind: "spawn_failed", message: "cannot start" };
      const proc = Bun.spawn([program, ...argv.slice(1)], {
        env: { ...host.env, ...(params.env as Record<string, string>) },
        stdout: "pipe",
        stderr: "pipe",
      });
      const [code, stdout, stderr] = await Promise.all([
        proc.exited,
        new Response(proc.stdout).arrayBuffer(),
        new Response(proc.stderr).arrayBuffer(),
      ]);
      return {
        code,
        signal: null,
        stdout: Buffer.from(stdout).toString("base64"),
        stderr: Buffer.from(stderr).toString("base64"),
        timed_out: false,
        truncated: false,
      };
    },
  });
  fake.revive();
  const [server, world] = memoryStreamPair();
  fake.accept(server);
  const client = await CoreClient.open(world);
  try {
    const result = await read(coreUsageHost(client));
    expect(sorted(result.rows)).toEqual(sorted((await local(host.home)).rows));
    expect(result.limits).toEqual([
      expect.objectContaining({
        harness: "codex",
        source: "codex-session-log",
      }),
    ]);
    expect(result.accounts).toEqual([
      { harness: "claude", state: "signed-out" },
      { harness: "codex", state: "signed-out" },
    ]);
    expect(argvs.length).toBeGreaterThan(0);
    // Never a command line built from data: `sh` runs only World's fixed
    // scripts, every path and value a positional argument.
    for (const argv of argvs) {
      expect(["bun", "node", "python3"]).not.toContain(argv[0]);
      if (argv[0] === "sh")
        expect([READ_VERIFIED, ACCOUNT_REQUEST]).toContain(argv[2]!);
    }
    expect(argvs.some((argv) => argv[2] === READ_VERIFIED)).toBe(true);
    expect(reads).toEqual([]);
  } finally {
    client.close();
  }
});

test("a remote host keeps its parser cache between reads, reads appended bytes, and drops it on close", async () => {
  const host = await shOnlyHost();
  const path = join(host.home, ".claude/projects/synthetic/session.jsonl");
  const commands: string[][] = [];
  const remote = argvHost(host, undefined, commands);
  const reader = new RemoteUsageReader(remote);
  const owner = usageScope();
  const total = async () =>
    (await reader.read({ now }, owner.signal)).rows.reduce(
      (n, r) => n + (r.harness === "claude" ? r.tokens.input : 0),
      0,
    );
  try {
    expect(await total()).toBe(10);
    // Host facts are read once per reader; each read lists each root once.
    const facts = commands.filter((c) => c[0] === "printenv").length;
    expect(facts).toBe(5);
    expect(
      commands.filter((c) => c[0] === "printenv").map((c) => c[1]),
    ).toEqual([
      "HOME",
      "CLAUDE_CONFIG_DIR",
      "CODEX_HOME",
      "PI_CODING_AGENT_DIR",
      "GEMINI_HOME",
    ]);
    commands.length = 0;
    await fs.appendFile(path, lines([assistant("b")]));
    expect(await total()).toBe(20);
    expect(commands.filter((c) => c[0] === "printenv")).toEqual([]);
    const listings = commands.filter((c) => c[0] === "find");
    expect(listings.filter((c) => c.includes("stat")).length).toBe(2);
    await reader.close();
    await expect(reader.read({ now }, owner.signal)).rejects.toThrow("closed");
  } finally {
    owner.dispose();
    await reader.close();
  }
});

test("a host's curl configuration never prints the token: verbose and trace settings are ignored", async () => {
  const host = await shOnlyHost({ curl: true });
  const trace = join(host.home, "curl-trace");
  await fs.writeFile(
    join(host.home, ".curlrc"),
    `verbose\ntrace-ascii = "${trace}"\n`,
  );
  const answers: string[] = [];
  const base = argvHost(host);
  const remote: UsageHost = {
    ...base,
    async exec(argv, ms) {
      const result = await base.exec(argv, ms);
      answers.push(result.stdout.toString("utf8"), result.stderr);
      return result;
    },
  };
  const endpoint = accountEndpoint();
  const result = await read(remote, endpoint.fetch);
  expect(result.accounts?.[0]).toMatchObject({
    harness: "claude",
    state: "read",
  });
  expect(endpoint.requests).toEqual([]);
  // The host's curl was given the token; nothing the host sent back holds
  // it, and no trace file was written, because `-q` came first.
  expect(await fs.readFile(join(host.seen, "headers"), "utf8")).toContain(
    TOKEN_MARKER,
  );
  expect(answers.join("\n")).not.toContain(TOKEN_MARKER);
  await expect(fs.stat(trace)).rejects.toThrow();
  expect(
    (await fs.readFile(join(host.seen, "args"), "utf8")).split("\n")[0],
  ).toBe("-q");
});

test("a host without curl: World asks itself, the token only in the request's header", async () => {
  const host = await shOnlyHost();
  const commands: string[][] = [];
  const endpoint = accountEndpoint();
  const result = await read(
    argvHost(host, undefined, commands),
    endpoint.fetch,
  );
  expect(result.accounts).toEqual([
    expect.objectContaining({ harness: "claude", state: "read" }),
    { harness: "codex", state: "signed-out" },
  ]);
  // The host was asked first and had no curl.
  expect(commands.some((argv) => argv[2] === ACCOUNT_REQUEST)).toBe(true);
  expect(endpoint.requests).toEqual([
    {
      url: "https://api.anthropic.com/api/oauth/usage",
      headers: expect.objectContaining({
        Authorization: `Bearer ${TOKEN_MARKER}`,
      }),
    },
  ]);
  expect(JSON.stringify(commands)).not.toContain(TOKEN_MARKER);
  expect(JSON.stringify(result)).not.toContain(TOKEN_MARKER);
});

test("a host's Codex login is asked on the host with its account ID; an API-key login is skipped", async () => {
  const host = await shOnlyHost({ curl: true });
  await fs.rm(join(host.home, ".claude/.credentials.json"));
  const auth = join(host.home, ".codex/auth.json");
  await fs.writeFile(
    auth,
    JSON.stringify(
      {
        tokens: { access_token: TOKEN_MARKER, account_id: "ACCOUNT_MARKER" },
      },
      null,
      2,
    ),
  );
  const endpoint = accountEndpoint();
  const commands: string[][] = [];
  const result = await read(
    argvHost(host, undefined, commands),
    endpoint.fetch,
  );
  // The fixture answers in Claude's shape: Codex reads no windows from it.
  expect(result.accounts).toEqual([
    { harness: "claude", state: "signed-out" },
    { harness: "codex", state: "failed" },
  ]);
  expect(endpoint.requests).toEqual([]);
  expect(await fs.readFile(join(host.seen, "headers"), "utf8")).toBe(
    [
      `Authorization: Bearer ${TOKEN_MARKER}`,
      "ChatGPT-Account-Id: ACCOUNT_MARKER",
      "Accept: application/json",
      "",
    ].join("\n"),
  );
  expect(await fs.readFile(join(host.seen, "args"), "utf8")).toContain(
    "https://chatgpt.com/backend-api/wham/usage",
  );
  expect(JSON.stringify(commands)).not.toContain(TOKEN_MARKER);

  await fs.writeFile(auth, JSON.stringify({ OPENAI_API_KEY: "sk-synthetic" }));
  expect((await read(argvHost(host), endpoint.fetch)).accounts?.[1]).toEqual({
    harness: "codex",
    state: "none",
  });
});

test("a transcript swapped for a link after its check is never read through the link", async () => {
  const host = await shOnlyHost();
  const path = join(host.home, ".claude/projects/synthetic/session.jsonl");
  const outside = join(host.root, "outside.jsonl");
  await fs.writeFile(
    outside,
    lines([
      {
        ...assistant("x"),
        message: {
          ...assistant("x").message,
          usage: { input_tokens: 99, output_tokens: 0 },
        },
      },
    ]),
  );
  let swapped = false;
  const remote = argvHost(host, async (argv) => {
    // Right after the collector verified the file, before its bytes.
    if (argv[2] === READ_VERIFIED && argv[4] === path && !swapped) {
      swapped = true;
      await fs.rm(path);
      await fs.symlink(outside, path);
    }
  });
  const result = await read(remote);
  expect(swapped).toBe(true);
  const claude = result.rows.filter((r) => r.harness === "claude");
  expect(claude.reduce((n, r) => n + r.tokens.input, 0)).not.toBe(99);
  expect(claude).toEqual([]);
  expect(result.sources.find((s) => s.harness === "claude")?.state).not.toBe(
    "available",
  );
});

test("a whole-file read larger than one command's output is fetched in bounded ranges", async () => {
  const host = await shOnlyHost();
  // A 9 MiB Gemini conversation: one JSON document, parsed whole.
  await write(
    host.home,
    ".gemini/tmp/example/chats/session-example.json",
    JSON.stringify({
      sessionId: "synthetic-session",
      padding: "x".repeat(9 << 20),
      messages: [
        {
          id: "response-a",
          type: "gemini",
          model: "m",
          timestamp: new Date(now - 1).toISOString(),
          tokens: { input: 14, output: 0 },
        },
      ],
    }),
  );
  const ranges: number[] = [];
  const inner = argvHost(host, (argv) => {
    if (argv[2] === READ_VERIFIED) ranges.push(Number(argv[7]));
  });
  // Like herdr-core: output over 8 MiB is cut, and a cut answer fails.
  const remote: UsageHost = {
    ...inner,
    async exec(argv, timeoutMs) {
      const result = await inner.exec(argv, timeoutMs);
      return result.stdout.length > 8 << 20
        ? { code: 1, stdout: result.stdout.subarray(0, 8 << 20), stderr: "" }
        : result;
    },
  };
  const result = await read(remote);
  const gemini = result.rows.filter((r) => r.harness === "gemini");
  expect(gemini.reduce((n, r) => n + r.tokens.input, 0)).toBe(14);
  expect(sorted(result.rows)).toEqual(sorted((await local(host.home)).rows));
  expect(ranges.length).toBeGreaterThanOrEqual(3);
  for (const count of ranges) expect(count).toBeLessThanOrEqual(1024);
});

test("BSD stat's dialect reads the same numbers; a Windows host is not read", async () => {
  const host = await shOnlyHost();
  const used: string[] = [];
  // A host whose `stat` only knows `-f` (BSD, macOS): translated to GNU here.
  const bsd: UsageHost = {
    ...commandUsageHost({ windows: false, run: async () => ({}) as never }),
    async exec(argv) {
      let args = argv;
      if (argv[2] === READ_VERIFIED) {
        // With no path BSD stat inspects stdin. GNU stat spells that "-".
        // A named /dev/fd entry can have its own identity on macOS.
        used.push(argv.slice(9).join(" "));
        expect(argv.slice(8)).toEqual(["stat", "-L", "-f", "%d %i"]);
        args = [...argv.slice(0, 10), "-c", "%d %i", "-"];
      } else if (argv.includes("stat")) {
        const at = argv.indexOf("stat");
        used.push(argv[at + 1]!);
        if (argv[at + 1] === "-c")
          return { code: 1, stdout: Buffer.alloc(0), stderr: "illegal option" };
        expect(argv[at + 2]).toBe("%Xp %z %m %d %i %N");
        args = [
          ...argv.slice(0, at + 1),
          "-c",
          "%f %s %Y %d %i %n",
          ...argv.slice(at + 3),
        ];
      }
      const program = Bun.which(args[0]!, { PATH: host.bin })!;
      const proc = Bun.spawnSync([program, ...args.slice(1)], {
        env: host.env,
      });
      return {
        code: proc.exitCode ?? 1,
        stdout: Buffer.from(proc.stdout),
        stderr: proc.stderr.toString(),
      };
    },
  };
  const result = await read(bsd);
  expect(sorted(result.rows)).toEqual(sorted((await local(host.home)).rows));
  expect(used).toContain("-f");
  expect(used).toContain("-L -f %d %i");

  // A different regular file after verification must still fail closed.
  const swapped = await read({
    ...bsd,
    exec(argv, timeout) {
      if (argv[2] === READ_VERIFIED) argv[5] = "0 0";
      return bsd.exec(argv, timeout);
    },
  });
  expect(swapped.rows).toEqual([]);
  expect(swapped.sources.find((s) => s.harness === "claude")?.state).toBe(
    "partial",
  );

  let runs = 0;
  const windows = commandUsageHost({
    windows: true,
    run: async () => {
      runs++;
      throw new Error("not reached");
    },
  });
  await expect(read(windows)).rejects.toThrow("Windows");
  expect(runs).toBe(0);
});

test("a TUI host's commands go over its own connection's SSH, never this computer's shell", async () => {
  const argvs: string[][] = [];
  const run = async (argv: string[]) => {
    argvs.push(argv);
    return { code: 0, stdout: Buffer.from("Linux\n"), stderr: "" };
  };
  expect(sshUsageHost({ sshHost: null }, "linux", run)).toBeUndefined();
  const host = sshUsageHost({ sshHost: "devbox.example" }, "linux", run)!;
  expect(host.windows).toBe(false);
  expect((await host.exec(["uname", "-s"], 1000)).stdout.toString()).toBe(
    "Linux\n",
  );
  expect(argvs).toHaveLength(1);
  expect(argvs[0]![0]).toBe("ssh");
  expect(argvs[0]).toContain("devbox.example");
  expect(argvs[0]!.at(-1)).toContain("env LC_ALL=C 'uname' '-s' </dev/null");
  expect(
    sshUsageHost({ sshHost: "devbox.example" }, "windows", run)!.windows,
  ).toBe(true);
});
