/**
 * A fake shared container for share task tests: it answers World's fixed
 * tasks-file, drivers-file and worktree scripts as the pair-box image would (the same
 * outputs, the same compare-and-swap rule), keeping the files, its
 * repositories and its worktrees in memory. `beforeWrite` lets a test put
 * another World's write between a read and a write; `conflicts` makes the next
 * writes meet one.
 */

import { createHash } from "node:crypto";
import { SHARE_DRIVER_LIMITS } from "../../../../shared/shareDrivers";
import { SHARE_TASK_LIMITS } from "../../../../shared/shareTasks";
import { shareDriversFile } from "../drivers/file";
import type { ShareHost } from "../state-file";
import { shareTasksFile } from "../tasks/file";
import {
  SHARE_WORKTREE_ADD_SCRIPT,
  SHARE_WORKTREE_CHECK_SCRIPT,
  SHARE_WORKTREE_REMOVE_SCRIPT,
} from "../tasks/worktree";

/** The share's files, where the fake keeps each. */
const FILES = [
  { key: "text", form: shareTasksFile, limit: SHARE_TASK_LIMITS.fileBytes },
  {
    key: "drivers",
    form: shareDriversFile,
    limit: SHARE_DRIVER_LIMITS.fileBytes,
  },
] as const;

const digest = (text: string) =>
  createHash("sha256").update(text).digest("hex");

export type FakeContainer = ShareHost & {
  /** The tasks file's text, or null when there is none. */
  text: string | null;
  /** The drivers file's text, or null when there is none. */
  drivers: string | null;
  repositories: Set<string>;
  /** Worktrees by task id, with the branch and repository they came from. */
  worktrees: Map<string, { branch: string; repository: string }>;
  writes: number;
  /** Runs once before the next write is compared; then cleared. */
  beforeWrite: (() => void) | null;
  /** How many of the next writes find the file changed by another World. */
  conflicts: number;
  /** A read or write fails with this exit code while set. */
  failWith: number | null;
  /** Only a file's write fails with this exit code while set. */
  failWrite: number | null;
  /** A write is made but its answer is lost while set. */
  loseWriteAnswer: boolean;
  /** git makes the next worktree, but its answer is lost. */
  loseWorktreeAnswer: boolean;
  /** Task ids whose branch git left without its worktree. */
  partial: Set<string>;
  /** Taking a worktree back fails while set. */
  failRemove: boolean;
};

export function fakeContainer(
  options: { text?: string | null; repositories?: string[] } = {},
): FakeContainer {
  const box: FakeContainer = {
    text: options.text ?? null,
    drivers: null,
    repositories: new Set(options.repositories ?? []),
    worktrees: new Map(),
    writes: 0,
    beforeWrite: null,
    conflicts: 0,
    failWith: null,
    failWrite: null,
    loseWriteAnswer: false,
    loseWorktreeAnswer: false,
    partial: new Set(),
    failRemove: false,
    async run(script) {
      const file = FILES.find((each) => script === each.form.script.read);
      if (!file) throw new Error("unknown script");
      if (box.failWith !== null)
        return { code: box.failWith, stdout: "busy\n" };
      const text = box[file.key];
      if (text === null) return { code: 0, stdout: "absent\n" };
      return {
        code: 0,
        stdout: `${digest(text)}\n${text.slice(0, file.limit + 1)}`,
      };
    },
    async runInput(script, input) {
      if (box.failWith !== null)
        return { code: box.failWith, stdout: "busy\n" };
      const file = FILES.find((each) => script === each.form.script.write);
      if (file) {
        if (box.failWrite !== null) return { code: box.failWrite, stdout: "" };
        const newline = input.indexOf("\n");
        const expected = input.slice(0, newline);
        const framed = input.indexOf("\n", newline + 1);
        const [bytes = "", want = ""] = input
          .slice(newline + 1, framed)
          .split(" ");
        const hook = box.beforeWrite;
        box.beforeWrite = null;
        hook?.();
        if (box.conflicts > 0) {
          box.conflicts -= 1;
          return { code: 0, stdout: "conflict\n" };
        }
        const before = box[file.key];
        const current = before === null ? "absent" : digest(before);
        if (current !== expected) return { code: 0, stdout: "conflict\n" };
        const body = Buffer.from(input.slice(framed + 1));
        const text = body.subarray(0, Number(bytes)).toString();
        if (framed < 0 || digest(text) !== want)
          return { code: 0, stdout: "incomplete\n" };
        box[file.key] = text;
        box.writes += 1;
        if (box.loseWriteAnswer) return { code: 0, stdout: "" };
        return { code: 0, stdout: `written\n${digest(text)}\n` };
      }
      const [repository = "", id = ""] = input.split("\n");
      if (script === SHARE_WORKTREE_ADD_SCRIPT) {
        if (!box.repositories.has(repository))
          return { code: 0, stdout: "no-repository\n" };
        if (box.worktrees.has(id))
          return { code: 0, stdout: "failed\nfatal: already exists\n" };
        box.worktrees.set(id, { branch: `share/${id}`, repository });
        if (box.loseWorktreeAnswer) {
          box.loseWorktreeAnswer = false;
          return { code: 255, stdout: "" };
        }
        return { code: 0, stdout: "created\n" };
      }
      if (script === SHARE_WORKTREE_CHECK_SCRIPT)
        return {
          code: 0,
          stdout: box.worktrees.has(id)
            ? "complete\n"
            : box.partial.has(id)
              ? "partial\n"
              : "absent\n",
        };
      if (script === SHARE_WORKTREE_REMOVE_SCRIPT) {
        if (box.failRemove) return { code: 0, stdout: "failed\n" };
        box.worktrees.delete(id);
        box.partial.delete(id);
        return { code: 0, stdout: "removed\n" };
      }
      throw new Error("unknown script");
    },
  };
  return box;
}

/** A scheduler the test fires by hand; firing awaits the work it ran. */
export function fakeScheduler() {
  const timers = new Set<{ delay: number; run(): void }>();
  return {
    delays: () => [...timers].map((timer) => timer.delay),
    schedule(callback: () => void, delay: number) {
      // The watch returns its reads from the callback; firing awaits them.
      const timer = { delay, run: callback };
      timers.add(timer);
      return { cancel: () => timers.delete(timer) };
    },
    /** Fires every timer, or only those set for `delay`. */
    async fire(delay?: number) {
      const due = [...timers].filter(
        (timer) => delay === undefined || timer.delay === delay,
      );
      for (const timer of due) timers.delete(timer);
      await Promise.all(due.map((timer) => timer.run()));
    },
  };
}

/** One read or compare-and-swap write a gated host saw. */
export type GatedAccess =
  | { kind: "read"; digest: string }
  | { kind: "write"; expected: string; answer: string };

/**
 * Hold the first `callers` reads of `file` on `host` until all of them have
 * read, so each caller has the same digest before any writes; then record
 * every read's digest and every write's expected digest and answer, of that
 * file only. Works on the fake container and on a real script host alike.
 */
export function gateReads<H extends ShareHost>(
  host: H,
  file: { script: { read: string; write: string } },
  callers = 2,
) {
  const log: GatedAccess[] = [];
  const read = host.run.bind(host);
  const write = host.runInput.bind(host);
  let waiting = callers;
  let open: () => void = () => {};
  const allRead = new Promise<void>((resolve) => {
    open = resolve;
  });
  host.run = async (script, timeoutMs) => {
    const answer = await read(script, timeoutMs);
    if (script !== file.script.read) return answer;
    log.push({ kind: "read", digest: answer.stdout.split("\n")[0]! });
    if (waiting > 0) {
      waiting -= 1;
      if (waiting === 0) open();
      await allRead;
    }
    return answer;
  };
  host.runInput = async (script, input, timeoutMs) => {
    const answer = await write(script, input, timeoutMs);
    if (script !== file.script.write) return answer;
    log.push({
      kind: "write",
      expected: input.slice(0, input.indexOf("\n")),
      answer: answer.stdout.split("\n")[0]!,
    });
    return answer;
  };
  return log;
}
