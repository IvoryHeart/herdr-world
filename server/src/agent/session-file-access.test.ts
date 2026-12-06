import { afterEach, describe, expect, test } from "bun:test";
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createAgentSessionFileAccess,
  piSessionDirectoryName,
} from "./session-file-access";

import {
  createAgentSessionResolverContext,
  resolveAgentSession,
} from "./session-resolver";

const scratch: string[] = [];
afterEach(() => {
  for (const path of scratch.splice(0))
    rmSync(path, { recursive: true, force: true });
});
function folder() {
  const root = mkdtempSync(join(tmpdir(), "session-host-"));
  scratch.push(root);
  return root;
}
function sshFixture(
  root: string,
  outputs?: number[],
  transform?: (command: string, output: Buffer) => Buffer,
) {
  const commands: string[][] = [];
  const run = async (argv: string[]) => {
    commands.push(argv);
    const command = argv.at(-1)!;
    const child = Bun.spawn(["sh", "-c", command], {
      env: {
        PATH: process.env.PATH ?? "/usr/bin:/bin",
        HOME: root,
        CLAUDE_CONFIG_DIR: join(root, ".claude"),
      },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [rawOutput, stderr, code] = await Promise.all([
      new Response(child.stdout).arrayBuffer().then((one) => Buffer.from(one)),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    const stdout = transform
      ? Buffer.from(transform(command, rawOutput))
      : rawOutput;
    if (command.includes("'cat'") || command.includes("'tail'"))
      outputs?.push(stdout.length);
    return { code, stdout, stderr };
  };
  return { commands, run };
}

function quote(value: string) {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

describe("agent session file access", () => {
  test("reads reported session files through SSH", async () => {
    const root = folder();
    const remotePath = join(root, "pi-session.jsonl");
    writeFileSync(remotePath, '{"type":"session"}\n{"type":"message"}\n');
    const { commands, run } = sshFixture(root);
    const files = createAgentSessionFileAccess({
      sshHost: "operator@example.com",
      shQuote: quote,
      runBinaryProcessWithTimeout: run,
    });
    expect(await files.statFile(remotePath)).toMatchObject({
      path: remotePath,
      size: Buffer.byteLength('{"type":"session"}\n{"type":"message"}\n'),
      identity: expect.stringMatching(/^\d+:\d+$/),
      changeToken: expect.any(String),
    });
    expect(await files.readText(remotePath)).toContain('"type":"message"');
    expect(
      new TextDecoder().decode(await files.readPrefix(remotePath, 20)),
    ).toBe('{"type":"session"}\n{"type":"message"}\n'.slice(0, 20));
    expect(
      new TextDecoder().decode(
        await new Response(
          await files.readDownloadBody(remotePath),
        ).arrayBuffer(),
      ),
    ).toContain('"type":"message"');
    expect(
      commands.every(
        (command) =>
          command[0] === "ssh" &&
          command.includes("BatchMode=yes") &&
          command.includes("StrictHostKeyChecking=yes") &&
          command.at(-2) === "operator@example.com" &&
          command.at(-3) === "--",
      ),
    ).toBe(true);
  });

  test("returns null when a remote session file is missing", async () => {
    const root = folder();
    const fixture = sshFixture(root);
    const files = createAgentSessionFileAccess({
      sshHost: "operator@example.com",
      shQuote: quote,
      runBinaryProcessWithTimeout: fixture.run,
    });
    expect(await files.statFile(join(root, "missing.jsonl"))).toBeNull();
    expect(await files.findPiSessionById("missing")).toBeNull();
  });

  test("measures the SSH host's clock to within the round trip", async () => {
    const hostSeconds = Math.floor((Date.now() - 90_000) / 1000);
    const files = createAgentSessionFileAccess({
      sshHost: "operator@example.com",
      shQuote: quote,
      async runBinaryProcessWithTimeout(argv) {
        expect(argv.at(-1)).toContain("'date' '+%s%N'");
        return { code: 0, stdout: Buffer.from(`${hostSeconds}\n`), stderr: "" };
      },
    });
    const clock = await files.clockOffset!();
    expect(Math.abs(clock.offsetMs + 90_000)).toBeLessThanOrEqual(
      clock.uncertaintyMs + 1000,
    );
    expect(clock.uncertaintyMs).toBeGreaterThanOrEqual(500);
  });

  test("uses nanoseconds when the SSH host's date prints them", async () => {
    const hostMs = Date.now() + 30_000;
    const files = createAgentSessionFileAccess({
      sshHost: "operator@example.com",
      shQuote: quote,
      async runBinaryProcessWithTimeout() {
        return {
          code: 0,
          stdout: Buffer.from(`${hostMs}000000\n`),
          stderr: "",
        };
      },
    });
    const clock = await files.clockOffset!();
    expect(clock.uncertaintyMs).toBeLessThan(100);
    expect(Math.abs(clock.offsetMs - 30_000)).toBeLessThan(100);
  });
});

test("finds a remote Claude session by ID, following linked project folders", async () => {
  const root = folder();
  const id = "8b7109b8-e5d2-4744-ac9a-9a8c7d2dd3dc";
  mkdirSync(join(root, ".claude/projects"), { recursive: true });
  mkdirSync(join(root, "linked"));
  writeFileSync(join(root, "linked", `${id}.jsonl`), "{}\n");
  symlinkSync(join(root, "linked"), join(root, ".claude/projects/example"));
  const { commands, run } = sshFixture(root);
  const files = createAgentSessionFileAccess({
    sshHost: "operator@example.com",
    shQuote: quote,
    runBinaryProcessWithTimeout: run,
  });
  expect(await files.findClaudeSessionById(id)).toMatchObject({
    path: join(root, ".claude/projects/example", `${id}.jsonl`),
  });
  expect(commands.some((argv) => argv.at(-1)!.includes("'find' '-L'"))).toBe(
    true,
  );
  const count = commands.length;
  await expect(files.findClaudeSessionById("../x")).rejects.toThrow(
    "complete Claude session ID",
  );
  expect(commands).toHaveLength(count);
});
describe("incremental remote transcript reads", () => {
  // The "host" is this machine: the remote commands run here, through bash.
  function localHost(outputs: number[], keptTextBytes?: number) {
    return createAgentSessionFileAccess({
      sshHost: "operator@example.com",
      shQuote: quote,
      keptTextBytes,
      runBinaryProcessWithTimeout: sshFixture(folder(), outputs).run,
    });
  }

  test("reads again only what was appended to a remote transcript", async () => {
    const dir = mkdtempSync(join(tmpdir(), "roamgate-remote-read-"));
    const path = join(dir, "session.jsonl");
    const outputs: number[] = [];
    const files = localHost(outputs);
    try {
      const first = `${'{"text":"\u00e9"}\n'.repeat(1000)}`;
      writeFileSync(path, first);
      expect(await files.readText(path)).toBe(first);
      appendFileSync(path, '{"text":"more"}\n');
      expect(await files.readText(path)).toBe(`${first}{"text":"more"}\n`);
      // The second read fetched the checked end and the new line only.
      expect(outputs[1]).toBeLessThan(5000);
      // Rewritten in place: the end no longer matches, so it is read whole.
      const rewritten = first.replaceAll("\u00e9", "e");
      writeFileSync(path, rewritten);
      expect(await files.readText(path)).toBe(rewritten);
      // A rewrite outside the overlap followed by an append still invalidates
      // the prefix; matching the last 4 KB alone cannot detect this.
      const corrected = "X" + rewritten.slice(1) + '{"text":"after edit"}\n';
      writeFileSync(path, corrected);
      expect(await files.readText(path)).toBe(corrected);
      // Cut shorter: read whole too.
      writeFileSync(path, '{"text":"short"}\n');
      expect(await files.readText(path)).toBe('{"text":"short"}\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("keeps remote transcripts within its byte budget", async () => {
    const dir = mkdtempSync(join(tmpdir(), "roamgate-remote-budget-"));
    const a = join(dir, "a.jsonl");
    const b = join(dir, "b.jsonl");
    const outputs: number[] = [];
    // Room for one 6 KB transcript, not two.
    const files = localHost(outputs, 10_000);
    try {
      writeFileSync(a, "a".repeat(6000));
      writeFileSync(b, "b".repeat(6000));
      await files.readText(a);
      await files.readText(b);
      // a was dropped to keep b, so it is read whole again, then kept.
      await files.readText(a);
      expect(outputs[2]).toBe(6000);
      await files.readText(a);
      expect(outputs[3]).toBeLessThan(5000);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

test("a remote Pi directory search names only a safe directory", async () => {
  const fixture = sshFixture(folder());
  const files = createAgentSessionFileAccess({
    sshHost: "operator@example.com",
    shQuote: quote,
    runBinaryProcessWithTimeout: fixture.run,
  });
  expect(await files.findPiSessionForCwd("/a/$(rm -rf ~)")).toBeNull();
  expect(fixture.commands).toEqual([]);
  expect(await files.findPiSessionForCwd("/srv/app")).toBeNull();
  expect(
    fixture.commands.some((argv) =>
      argv.at(-1)!.includes("/sessions/--srv-app--"),
    ),
  ).toBe(true);
});

test("Pi names a directory's sessions after its path", () => {
  expect(piSessionDirectoryName("/home/user/src/my-app.example.com/pi")).toBe(
    "--home-user-src-my-app.example.com-pi--",
  );
  expect(piSessionDirectoryName("relative/path")).toBeNull();
  expect(piSessionDirectoryName('/a/"b')).toBeNull();
  expect(piSessionDirectoryName("/a/$(rm)")).toBeNull();
});

test.each(["duplicate", "substituted-path"] as const)(
  "cached Claude UUID evidence is renewed: %s",
  async (variant) => {
    const id = "44444444-4444-4444-8444-444444444444";
    const root = folder();
    const project = join(root, ".claude/projects/example");
    mkdirSync(project, { recursive: true });
    const path = join(project, `${id}.jsonl`);
    writeFileSync(path, "{}\n");
    let changed = false;
    const fixture = sshFixture(root, undefined, (command, out) => {
      if (
        changed &&
        variant === "substituted-path" &&
        command.includes("'find'")
      )
        return Buffer.from(
          out.toString().replace(path, "/unapproved/private.jsonl"),
        );
      return out;
    });
    const files = createAgentSessionFileAccess({
      sshHost: "synthetic.example",
      shQuote: quote,
      runBinaryProcessWithTimeout: fixture.run,
    });
    const context = createAgentSessionResolverContext();
    const report = async () => ({
      agent: {
        agent: "claude",
        agent_session: {
          agent: "claude",
          source: "herdr:claude",
          kind: "id",
          value: id,
        },
      },
    });
    expect(
      (await resolveAgentSession({ pane_id: "pane" }, report, files, context))
        .path,
    ).toBe(path);
    changed = true;
    if (variant === "duplicate") {
      mkdirSync(join(root, ".claude/projects/other"));
      writeFileSync(
        join(root, ".claude/projects/other", `${id}.jsonl`),
        "{}\n",
      );
    }
    await expect(
      resolveAgentSession({ pane_id: "pane" }, report, files, context),
    ).rejects.toThrow(
      variant === "duplicate"
        ? "Multiple transcripts"
        : "Invalid Claude session lookup path",
    );
  },
);
