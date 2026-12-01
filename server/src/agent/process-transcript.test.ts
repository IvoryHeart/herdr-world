import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CODEX_NO_THREAD,
  CODEX_SEVERAL_THREADS,
  PROCESS_TRANSCRIPT_LIMIT,
  processTranscriptCommand,
  processTranscriptSession,
} from "./process-transcript";
import { createAgentSessionFileAccess } from "./session-file-access";

const ID = "019a0000-0000-7000-8000-000000000001";
const OTHER = "11111111-2222-4333-8444-555555555555";
const rollout = (id = ID) =>
  `/work/demo/rollout-2026-11-20T09-00-00-${id}.jsonl`;
const descriptor = (path: string, access = "w", type = "REG") =>
  `f7\0a${access}\0t${type}\0n${path}\0`;
const evidence = (fds: string, before = "12345", after = before) =>
  Buffer.from(`${before}\0c/config\0${fds}s${after}\0`);

test("only unique writable native sessions name the foreground conversation", () => {
  expect(
    processTranscriptSession("codex", evidence(descriptor(rollout()))),
  ).toEqual({ kind: "path", value: rollout() });
  // Duplicate file handles are one session; read-only history is not a writer.
  expect(
    processTranscriptSession(
      "codex",
      evidence(
        descriptor(rollout(), "u") +
          descriptor(rollout()) +
          descriptor(rollout(OTHER), "r"),
      ),
    ),
  ).toEqual({ kind: "path", value: rollout() });
  // A complete read that names no single thread is unknown, with its reason.
  for (const [fds, reason] of [
    [descriptor(rollout(), "r"), CODEX_NO_THREAD],
    [descriptor(rollout(), "w", "DIR"), CODEX_NO_THREAD],
    [descriptor(rollout()) + descriptor(rollout(OTHER)), CODEX_SEVERAL_THREADS],
    [
      descriptor(rollout()) +
        descriptor(rollout().replace("09-00-00", "10-00-00")),
      CODEX_SEVERAL_THREADS,
    ],
    [descriptor(`${rollout()} (deleted)`), CODEX_NO_THREAD],
    [descriptor("/work/demo/notes.jsonl"), CODEX_NO_THREAD],
  ]) {
    expect(processTranscriptSession("codex", evidence(fds!))).toEqual({
      kind: "unknown",
      reason: reason!,
    });
  }
  const transcript = `/config/projects/-work-demo/${ID}.jsonl`;
  const debug = `/config/debug/${ID}.txt`;
  expect(
    processTranscriptSession("claude", evidence(descriptor(transcript))),
  ).toEqual({ kind: "path", value: transcript });
  expect(
    processTranscriptSession("claude", evidence(descriptor(debug))),
  ).toEqual({ kind: "id", value: ID });
  expect(
    processTranscriptSession(
      "claude",
      evidence(descriptor(debug) + descriptor(transcript)),
    ),
  ).toEqual({ kind: "path", value: transcript });
  expect(
    processTranscriptSession(
      "claude",
      evidence(descriptor(debug) + descriptor(`/config/debug/${OTHER}.txt`)),
    ),
  ).toBeNull();
  expect(
    processTranscriptSession(
      "claude",
      evidence(descriptor(`/work/demo/${ID}.jsonl`)),
    ),
  ).toBeNull();
  expect(
    processTranscriptSession(
      "claude",
      evidence(descriptor(`/work/demo/debug/${ID}.txt`)),
    ),
  ).toBeNull();
});

const THIRD = "019a0000-0000-7000-8000-000000000003";
const lock = (id: string) =>
  `/home/example/.codex/thread-writer-locks/${id}.lock`;
const header = (source: "user" | "subagent") =>
  source === "user" ? "hm\0" : "hs\0";
/** A Codex rollout's first line, as codex-cli 0.172 writes it. */
const meta = (source: "user" | "subagent") =>
  source === "user"
    ? `{"type":"session_meta","payload":{"thread_source":"user","source":"cli"}}`
    : `{"type":"session_meta","payload":{"thread_source":"subagent","parent_thread_id":"${ID}","source":{"subagent":{"thread_spawn":{}}}}}`;

test("Codex: the one main thread names the conversation; sub-agent threads do not", () => {
  const home = "/home/example/.codex";
  // A main thread with two sub-agents, each holding its lock and rollout.
  const busy =
    descriptor(lock(ID), "u") +
    descriptor(rollout(ID), "u") +
    header("user") +
    descriptor(lock(OTHER), "u") +
    descriptor(rollout(OTHER), "u") +
    header("subagent") +
    descriptor(lock(THIRD), "u") +
    descriptor(rollout(THIRD), "u") +
    header("subagent");
  expect(processTranscriptSession("codex", evidence(busy))).toEqual({
    kind: "path",
    value: rollout(ID),
    home,
  });
  // Before its first turn the main thread holds only its lock.
  expect(
    processTranscriptSession(
      "codex",
      evidence(
        descriptor(lock(ID), "u") +
          descriptor(lock(OTHER), "u") +
          descriptor(rollout(OTHER), "u") +
          header("subagent"),
      ),
    ),
  ).toEqual({ kind: "id", value: ID, home });
  for (const [fds, reason] of [
    // Two main threads without times: unknown.
    [
      descriptor(lock(ID), "u") + descriptor(lock(THIRD), "u"),
      CODEX_SEVERAL_THREADS,
    ],
    [
      descriptor(rollout(ID)) +
        header("user") +
        descriptor(rollout(THIRD)) +
        header("user"),
      CODEX_SEVERAL_THREADS,
    ],
    // Without headers (macOS lsof) a sub-agent cannot be told apart.
    [
      descriptor(rollout(ID)) + descriptor(rollout(OTHER)),
      CODEX_SEVERAL_THREADS,
    ],
    // Only sub-agents, or a read-only lock: no thread of its own.
    [descriptor(rollout(OTHER)) + header("subagent"), CODEX_NO_THREAD],
    [descriptor(lock(ID), "r"), CODEX_NO_THREAD],
    [
      descriptor("/home/example/.codex/thread-writer-locks/notes.lock", "u"),
      CODEX_NO_THREAD,
    ],
  ])
    expect(processTranscriptSession("codex", evidence(fds!))).toEqual({
      kind: "unknown",
      reason: reason!,
    });
  // A rollout header means nothing to Claude evidence.
  const transcript = `/config/projects/-work-demo/${ID}.jsonl`;
  expect(
    processTranscriptSession(
      "claude",
      evidence(descriptor(transcript) + header("subagent")),
    ),
  ).toEqual({ kind: "path", value: transcript });
});

/** A held lock or rollout written at `second` (GNU stat, nanoseconds). */
const at = (second: number) => `m${1_790_000_000 + second}.000000001\0`;

test("Codex keeps every thread it took: the one written last is current, else unknown", () => {
  const home = "/home/example/.codex";
  const threadA =
    descriptor(lock(ID), "u") +
    at(1) +
    descriptor(rollout(ID), "u") +
    at(2) +
    header("user");
  // `/new` before its first turn: B's lock is newer than A's rollout, but a
  // `/resume A` before its first turn writes nothing and looks the same
  // (codex-cli 0.171–0.172 keep both locks held either way). Unknown.
  const afterNew = threadA + descriptor(lock(THIRD), "u") + at(3);
  expect(processTranscriptSession("codex", evidence(afterNew))).toEqual({
    kind: "unknown",
    reason: CODEX_SEVERAL_THREADS,
  });
  // The first turn in B writes its rollout after everything else: B.
  expect(
    processTranscriptSession(
      "codex",
      evidence(
        afterNew + descriptor(rollout(THIRD), "u") + at(4) + header("user"),
      ),
    ),
  ).toEqual({ kind: "path", value: rollout(THIRD), home });
  // `/resume A` and a turn there: A's rollout is written last, B stays held.
  const resumed =
    descriptor(lock(ID), "u") +
    at(1) +
    descriptor(rollout(ID), "u") +
    at(5) +
    header("user") +
    descriptor(lock(THIRD), "u") +
    at(3) +
    descriptor(rollout(THIRD), "u") +
    at(4) +
    header("user");
  expect(processTranscriptSession("codex", evidence(resumed))).toEqual({
    kind: "path",
    value: rollout(ID),
    home,
  });
  // A sub-agent of B writing last is not a main thread: B's turn still is.
  expect(
    processTranscriptSession(
      "codex",
      evidence(
        afterNew +
          descriptor(rollout(THIRD), "u") +
          at(4) +
          header("user") +
          descriptor(lock(OTHER), "u") +
          at(5) +
          descriptor(rollout(OTHER), "u") +
          at(6) +
          header("subagent"),
      ),
    ),
  ).toEqual({ kind: "path", value: rollout(THIRD), home });
  // A tie, or a held thread without a time, is never guessed.
  for (const fds of [
    threadA + descriptor(lock(THIRD), "u") + at(2),
    threadA + descriptor(rollout(THIRD), "u") + at(2) + header("user"),
    threadA + descriptor(lock(THIRD), "u"),
    threadA + descriptor(rollout(THIRD), "u") + header("user"),
  ])
    expect(processTranscriptSession("codex", evidence(fds))).toEqual({
      kind: "unknown",
      reason: CODEX_SEVERAL_THREADS,
    });
  // Quit, then `codex resume A`: one lock, A.
  expect(
    processTranscriptSession(
      "codex",
      evidence(descriptor(lock(ID), "u") + at(1)),
    ),
  ).toEqual({ kind: "id", value: ID, home });
});

test("a Codex TUI attached to a shared app-server holds no thread: unknown, never the daemon's", () => {
  // macOS 15.6, codex-cli 0.171: `lsof` on the TUI lists no lock or rollout;
  // the app-server daemon holds every attached TUI's threads.
  expect(
    processTranscriptSession(
      "codex",
      evidence(
        "p4242\0\nf7\0au\0tREG\0n/Users/example/.codex/log/codex-tui.log\0\n",
        "Fri Nov 20 09:00:00 2026",
      ),
    ),
  ).toEqual({ kind: "unknown", reason: CODEX_NO_THREAD });
});

test("macOS lsof field records preserve spaces and newlines in paths", () => {
  const path = rollout().replace("/demo/", "/demo space\n/preview/../");
  expect(
    processTranscriptSession(
      "codex",
      evidence(`p4242\0\n${descriptor(path)}\n`),
    ),
  ).toEqual({ kind: "unknown", reason: CODEX_NO_THREAD });
  const valid = rollout().replace("/demo/", "/demo space\n/");
  expect(
    processTranscriptSession(
      "codex",
      evidence(
        `p4242\0\nf7\0au\0tREG\0n${valid}\0\n`,
        "Fri Nov 20 09:00:00 2026",
      ),
    ),
  ).toEqual({ kind: "path", value: valid });
});

test("gone/reused processes, torn records and bounded lookup failure are no evidence", () => {
  const fd = descriptor(rollout());
  for (const output of [
    evidence(fd, "123", "456"),
    evidence(fd, "", ""),
    evidence(fd).subarray(0, -1),
    evidence(fd.repeat(513)),
    evidence(descriptor("x".repeat(PROCESS_TRANSCRIPT_LIMIT))),
  ]) {
    expect(processTranscriptSession("codex", output)).toBeNull();
  }
  for (const pid of [0, 1, -1, 1.1, NaN, 2 ** 60])
    expect(() => processTranscriptCommand(pid)).toThrow(
      "Expected a process ID",
    );
});

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});
const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;

test.skipIf(process.platform !== "linux" && process.platform !== "darwin")(
  "native process descriptors discover only the live writer, never the newer sibling",
  async () => {
    const root = await mkdtemp(join(tmpdir(), "world-process-chat-"));
    cleanups.push(() => rm(root, { recursive: true, force: true }));
    const path = join(root, rollout().split("/").at(-1)!);
    await writeFile(path, "synthetic\n");
    await writeFile(
      join(root, rollout(OTHER).split("/").at(-1)!),
      "newer but unrelated\n",
    );
    const claudeRoot = join(root, "projects", "-work-demo");
    await mkdir(claudeRoot, { recursive: true });
    const claude = join(claudeRoot, `${ID}.jsonl`);
    await writeFile(claude, "synthetic\n");
    for (const [agent, transcript] of [
      ["codex", path],
      ["claude", claude],
    ] as const) {
      const child = Bun.spawn(
        ["sh", "-c", `exec 3>>${quote(transcript)}; printf ready; read line`],
        { stdin: "pipe", stdout: "pipe", stderr: "pipe" },
      );
      cleanups.push(async () => {
        child.kill();
        await child.exited;
      });
      const reader = child.stdout.getReader();
      await reader.read();
      reader.releaseLock();
      const command = Bun.spawn(
        ["sh", "-c", processTranscriptCommand(child.pid)],
        { stdout: "pipe", stderr: "pipe" },
      );
      const output = Buffer.from(
        await new Response(command.stdout).arrayBuffer(),
      );
      expect(await command.exited).toBe(0);
      expect(processTranscriptSession(agent, output)).toEqual({
        kind: "path",
        value: transcript,
      });
      child.kill();
      await child.exited;
      const gone = Bun.spawn(
        ["sh", "-c", processTranscriptCommand(child.pid)],
        { stdout: "pipe", stderr: "pipe" },
      );
      expect(await gone.exited).toBe(44);
    }
  },
);

test.skipIf(process.platform !== "linux")(
  "a native Codex process with sub-agents names its main thread by lock and header",
  async () => {
    const root = await mkdtemp(join(tmpdir(), "world-process-codex-"));
    cleanups.push(() => rm(root, { recursive: true, force: true }));
    const home = join(root, "codex-home");
    await mkdir(join(home, "thread-writer-locks"), { recursive: true });
    const main = join(root, rollout(ID).split("/").at(-1)!);
    const sub = join(root, rollout(OTHER).split("/").at(-1)!);
    await writeFile(main, `${meta("user")}\n{"type":"event"}\n`);
    await writeFile(sub, `${meta("subagent")}${" ".repeat(8000)}\n`);
    const locks = [ID, OTHER].map((id) =>
      join(home, "thread-writer-locks", `${id}.lock`),
    );
    const child = Bun.spawn(
      [
        "sh",
        "-c",
        `exec 3<>${quote(locks[0]!)} 4>>${quote(main)} 5<>${quote(locks[1]!)} 6>>${quote(sub)}; printf ready; read line`,
      ],
      { stdin: "pipe", stdout: "pipe", stderr: "pipe" },
    );
    cleanups.push(async () => {
      child.kill();
      await child.exited;
    });
    const reader = child.stdout.getReader();
    await reader.read();
    reader.releaseLock();
    const command = Bun.spawn(
      ["sh", "-c", processTranscriptCommand(child.pid)],
      { stdout: "pipe", stderr: "pipe" },
    );
    const output = Buffer.from(
      await new Response(command.stdout).arrayBuffer(),
    );
    expect(await command.exited).toBe(0);
    expect(processTranscriptSession("codex", output)).toEqual({
      kind: "path",
      value: main,
      home,
    });
  },
);

test.skipIf(process.platform !== "linux")(
  "a native Codex process holding two threads names the one whose rollout was written last",
  async () => {
    const root = await mkdtemp(join(tmpdir(), "world-process-codex-new-"));
    cleanups.push(() => rm(root, { recursive: true, force: true }));
    const home = join(root, "codex-home");
    await mkdir(join(home, "thread-writer-locks"), { recursive: true });
    const [first, second] = [ID, THIRD].map((id) => ({
      lock: join(home, "thread-writer-locks", `${id}.lock`),
      rollout: join(root, rollout(id).split("/").at(-1)!),
    }));
    for (const thread of [first!, second!]) {
      await writeFile(thread.lock, "");
      await writeFile(thread.rollout, `${meta("user")}\n`);
    }
    const child = Bun.spawn(
      [
        "sh",
        "-c",
        `exec 3<>${quote(first!.lock)} 4>>${quote(first!.rollout)} 5<>${quote(second!.lock)} 6>>${quote(second!.rollout)}; printf ready; read line`,
      ],
      { stdin: "pipe", stdout: "pipe", stderr: "pipe" },
    );
    cleanups.push(async () => {
      child.kill();
      await child.exited;
    });
    const reader = child.stdout.getReader();
    await reader.read();
    reader.releaseLock();
    const read = async () => {
      const command = Bun.spawn(
        ["sh", "-c", processTranscriptCommand(child.pid)],
        { stdout: "pipe", stderr: "pipe" },
      );
      const output = Buffer.from(
        await new Response(command.stdout).arrayBuffer(),
      );
      expect(await command.exited).toBe(0);
      return processTranscriptSession("codex", output);
    };
    // Times are set, never waited for: locks first, then each rollout.
    const set = async (path: string, second: number) =>
      utimes(path, 1_790_000_000 + second, 1_790_000_000 + second);
    await set(first!.lock, 1);
    await set(second!.lock, 2);
    await set(first!.rollout, 3);
    await set(second!.rollout, 4);
    expect(await read()).toEqual({
      kind: "path",
      value: second!.rollout,
      home,
    });
    await set(first!.rollout, 5);
    expect(await read()).toEqual({
      kind: "path",
      value: first!.rollout,
      home,
    });
    await set(second!.rollout, 5);
    expect(await read()).toEqual({
      kind: "unknown",
      reason: CODEX_SEVERAL_THREADS,
    });
  },
);

test("SSH discovery runs against the captured agent host and fails closed", async () => {
  let result = { code: 0, stdout: evidence(descriptor(rollout())), stderr: "" };
  const files = createAgentSessionFileAccess({
    sshHost: "agent@example.com",
    shQuote: quote,
    async runBinaryProcessWithTimeout(argv, timeout) {
      expect(argv).toContain("agent@example.com");
      expect(argv.at(-1)).toContain("pid=4242");
      expect(timeout).toBe(3000);
      return result;
    },
  });
  expect(await files.findAgentSessionForProcess!("codex", 4242)).toEqual({
    kind: "path",
    value: rollout(),
  });
  result = {
    code: 1,
    stdout: evidence(descriptor(rollout())),
    stderr: "permission denied",
  };
  expect(await files.findAgentSessionForProcess!("codex", 4242)).toBeNull();
});
