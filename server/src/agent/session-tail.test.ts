import { describe, expect, test } from "bun:test";
import type { AgentSessionFileAccess } from "./session-file-access";
import {
  createSessionProjectionCache,
  readSessionProjection,
  STABLE_STAT_MS,
} from "./session-projection-cache";
import { TAIL_LIMITS, tailLimits } from "./session-tail";
import type { AgentSessionResolved, SessionFile } from "./session-types";

// Synthetic Claude Code records.
const at = (second: number) =>
  new Date(Date.UTC(2026, 9, 22, 10, 0, 0) + second * 1000).toISOString();
let uuid = 0;
const user = (second: number, text: string) => ({
  type: "user",
  uuid: `u${++uuid}`,
  sessionId: "session-1",
  cwd: "/work/example",
  gitBranch: "main",
  timestamp: at(second),
  message: { role: "user", content: text },
});
const said = (second: number, text: string, tokens = 10) => ({
  type: "assistant",
  uuid: `a${++uuid}`,
  sessionId: "session-1",
  cwd: "/work/example",
  timestamp: at(second),
  message: {
    role: "assistant",
    content: [{ type: "text", text }],
    usage: { input_tokens: tokens, output_tokens: 1 },
  },
});
const tool = (
  second: number,
  id: string,
  name: string,
  input: Record<string, unknown>,
) => ({
  type: "assistant",
  uuid: `a${++uuid}`,
  sessionId: "session-1",
  cwd: "/work/example",
  timestamp: at(second),
  message: {
    role: "assistant",
    content: [{ type: "tool_use", id, name, input }],
  },
});
const result = (second: number, id: string, content: string) => ({
  type: "user",
  uuid: `r${++uuid}`,
  sessionId: "session-1",
  cwd: "/work/example",
  timestamp: at(second),
  message: {
    role: "user",
    content: [{ type: "tool_result", tool_use_id: id, content }],
  },
});

/** A long session: titles, skills, a checklist, written files and padding. */
function session(turns: number, padding = 2000) {
  const records: Record<string, unknown>[] = [
    { type: "ai-title", aiTitle: "Early title" },
    {
      type: "attachment",
      attachment: {
        type: "skill_listing",
        names: ["early-skill"],
        content: "- early-skill: from the start",
      },
    },
    tool(0, "todo-1", "TodoWrite", {
      todos: [
        { content: "Read the code", status: "completed" },
        { content: "Write the fix", status: "in_progress" },
      ],
    }),
    result(0, "todo-1", "ok"),
  ];
  for (let turn = 1; turn <= turns; turn++) {
    records.push(user(turn, `Question ${turn}`));
    records.push(
      tool(turn, `write-${turn}`, "Write", {
        file_path: `/work/example/out-${turn % 7}.md`,
        content: "x".repeat(padding),
      }),
    );
    records.push(result(turn, `write-${turn}`, "written"));
    records.push(said(turn, `Answer ${turn}`));
    if (turn === Math.floor(turns / 2))
      records.push({ type: "custom-title", customTitle: "Named mid-way" });
  }
  return records;
}

const encode = (records: readonly Record<string, unknown>[]) =>
  new TextEncoder().encode(
    records.map((record) => JSON.stringify(record)).join("\n") + "\n",
  );

function local(initial: Uint8Array) {
  const path = "/tmp/example/session.jsonl";
  let bytes = initial;
  let now = 1_000_000;
  let written = now;
  let identity = "1";
  let stated: number | null = null;
  const reads = { range: 0, bytes: 0, text: 0 };
  const stat = () => ({
    path,
    size: stated ?? bytes.length,
    mtimeMs: written,
    identity,
    changeToken: String(written),
  });
  const files: AgentSessionFileAccess = {
    remote: false,
    async statFile() {
      return stat();
    },
    async readText() {
      reads.text++;
      return new TextDecoder().decode(bytes);
    },
    async readRange(_path, start, end) {
      reads.range++;
      const chunk = bytes.slice(start, Math.min(end, bytes.length));
      reads.bytes += chunk.length;
      return chunk;
    },
    async readPrefix(_path, limit) {
      return bytes.subarray(0, limit);
    },
    async readDownloadBody() {
      return "";
    },
    async findCodexSessionByPrefix() {
      return null;
    },
    async findPiSessionById() {
      return null;
    },
    async findCodexSessionById() {
      return null;
    },
  };
  const file: SessionFile = { path, mtimeMs: now, size: bytes.length };
  const resolved: AgentSessionResolved = {
    version: 1,
    agent: "claude",
    pane_id: "p",
    workspace_id: "w",
    tab_id: "t",
    status: "ok",
    detail: "",
    updated_at: new Date(now).toISOString(),
    path,
    session: { source: "herdr", agent: "claude", kind: "path", value: path },
    file,
  };
  const clock = { now: () => now };
  return {
    files,
    resolved,
    clock,
    reads,
    /** Moves time on past the stat-settling margin. */
    settle() {
      now += STABLE_STAT_MS + 1;
    },
    append(more: Uint8Array) {
      const next = new Uint8Array(bytes.length + more.length);
      next.set(bytes);
      next.set(more, bytes.length);
      bytes = next;
      written = ++now;
    },
    replace(next: Uint8Array, nextIdentity = identity) {
      bytes = next;
      identity = nextIdentity;
      written = ++now;
    },
    /** The size the next stat reports, as if the file grew after it. */
    stateSize(size: number | null) {
      stated = size;
    },
    resetReads() {
      reads.range = 0;
      reads.bytes = 0;
      reads.text = 0;
    },
  };
}

const small = {
  ...TAIL_LIMITS,
  keep: 24 * 1024,
  max: 48 * 1024,
  chunk: 8 * 1024,
};

describe("live transcript tails", () => {
  test("a local transcript projects as a whole read does", async () => {
    const records = session(30);
    const f = local(encode(records));
    const cache = createSessionProjectionCache(
      f.files,
      { entries: 4, bytes: 64 * 1024 * 1024 },
      "",
      f.clock,
      async () => undefined,
    );
    const live = await cache.get(f.resolved);
    const whole = await readSessionProjection(
      "claude",
      live.file,
      f.files,
      live.file.createdAtMs ?? live.file.mtimeMs,
    );
    expect(f.reads.text).toBe(1);
    expect(live).toEqual(whole);
  });

  test("an append reads only the new bytes and extends the history", async () => {
    const f = local(encode(session(10)));
    const cache = createSessionProjectionCache(
      f.files,
      { entries: 4, bytes: 64 * 1024 * 1024 },
      "",
      f.clock,
      async () => undefined,
    );
    const first = await cache.history(f.resolved, null);
    f.resetReads();
    const appended = encode([user(100, "One more"), said(101, "Done")]);
    f.append(appended);
    const next = await cache.history(f.resolved, {
      epoch: first.update.cursor.epoch,
      revision: first.update.cursor.revision,
    });
    // The two probes (head and read end) and the appended records.
    expect(f.reads.bytes).toBe(2 * TAIL_LIMITS.probe + appended.length);
    expect(f.reads.text).toBe(0);
    expect(next.update.cursor.epoch).toBe(first.update.cursor.epoch);
    expect(next.update.cursor.revision).toBe(first.update.cursor.revision + 1);
    expect(next.projection.entries.at(-1)?.text).toBe("Done");
  });

  test("an unchanged transcript is checked by stat alone once settled", async () => {
    const f = local(encode(session(10)));
    const cache = createSessionProjectionCache(
      f.files,
      { entries: 4, bytes: 64 * 1024 * 1024 },
      "",
      f.clock,
      async () => undefined,
    );
    f.settle();
    await cache.quest(f.resolved);
    f.resetReads();
    for (let sweep = 0; sweep < 3; sweep++) await cache.quest(f.resolved);
    expect(f.reads.range).toBe(0);
    expect(f.reads.text).toBe(0);
  });

  test("a recent unchanged transcript is checked by its head and read end", async () => {
    const f = local(encode(session(10)));
    const cache = createSessionProjectionCache(
      f.files,
      { entries: 4, bytes: 64 * 1024 * 1024 },
      "",
      f.clock,
      async () => undefined,
    );
    const first = await cache.history(f.resolved, null);
    f.resetReads();
    const again = await cache.history(f.resolved, null);
    expect(f.reads.bytes).toBe(2 * TAIL_LIMITS.probe);
    expect(again.update.cursor.revision).toBe(first.update.cursor.revision);
  });

  test("growth while reading waits for the next read; never an error", async () => {
    const base = encode(session(5));
    const f = local(base);
    const cache = createSessionProjectionCache(
      f.files,
      { entries: 4, bytes: 64 * 1024 * 1024 },
      "",
      f.clock,
      async () => undefined,
    );
    await cache.get(f.resolved);
    const more = encode([user(50, "Partly written"), said(51, "Reply")]);
    f.append(more);
    // The stat saw the file mid-way through its next record.
    f.stateSize(base.length + 20);
    const during = await cache.get(f.resolved);
    expect(during.entries.at(-1)?.text).toBe("Answer 5");
    f.stateSize(null);
    const after = await cache.get(f.resolved);
    expect(after.entries.at(-1)?.text).toBe("Reply");
  });

  test("a rewritten transcript is read again from the start in a new epoch", async () => {
    const f = local(encode(session(5)));
    const cache = createSessionProjectionCache(
      f.files,
      { entries: 4, bytes: 64 * 1024 * 1024 },
      "",
      f.clock,
      async () => undefined,
    );
    const first = await cache.history(f.resolved, null);
    // Same size and identity, different first record.
    const rewritten = encode(session(5));
    rewritten[rewritten.indexOf("E".charCodeAt(0))] = "e".charCodeAt(0);
    f.replace(rewritten);
    const next = await cache.history(f.resolved, null);
    expect(next.update.cursor.epoch).not.toBe(first.update.cursor.epoch);
    expect(next.projection.title).toBe("Named mid-way");
    f.replace(encode(session(2)), "2");
    const replaced = await cache.get(f.resolved);
    expect(replaced.stats.turns).toBe(2);
  });

  test("a long transcript keeps a bounded tail and the whole session's quest, artefacts and counts", async () => {
    const records = session(200);
    const bytes = encode(records);
    const f = local(bytes);
    let turns = 0;
    const cache = createSessionProjectionCache(
      f.files,
      { entries: 4, bytes: 64 * 1024 * 1024, tail: small },
      "",
      f.clock,
      async () => {
        turns++;
      },
    );
    const live = await cache.get(f.resolved);
    const whole = await readSessionProjection(
      "claude",
      live.file,
      f.files,
      live.file.createdAtMs ?? live.file.mtimeMs,
    );
    // Read in chunks, yielding between them.
    expect(turns).toBeGreaterThanOrEqual(
      Math.floor(bytes.length / small.chunk) - 1,
    );
    expect(live.trajectory.steps.length).toBeLessThan(
      whole.trajectory.steps.length,
    );
    expect(live.trajectory.steps.at(-1)?.step_id).toBe(
      whole.trajectory.steps.at(-1)?.step_id,
    );
    expect(live.quest).toEqual(whole.quest);
    expect(live.artefacts).toEqual(whole.artefacts);
    expect(live.stats).toEqual(whole.stats);
    expect(live.title).toBe("Named mid-way");
    expect(live.commands).toEqual(whole.commands);
    expect(live.worktree).toEqual(whole.worktree);
    expect(live.messages.at(-1)).toEqual(whole.messages.at(-1));
    expect(live.entries.at(-1)?.text).toBe("Answer 200");
    // A whole-session download still has every step.
    const download = await cache.whole(f.resolved);
    expect(download.trajectory.steps).toEqual(whole.trajectory.steps);

    // Growth past the tail limit retires records and starts a new epoch.
    const first = await cache.history(f.resolved, null);
    f.resetReads();
    const more: Record<string, unknown>[] = [];
    for (let turn = 201; turn <= 230; turn++)
      more.push(
        user(turn, `Question ${turn}`),
        said(turn, `Answer ${turn}`, 5),
      );
    const appended = encode(more);
    f.append(appended);
    const later = await cache.history(f.resolved, {
      epoch: first.update.cursor.epoch,
      revision: first.update.cursor.revision,
    });
    expect(f.reads.bytes).toBe(2 * TAIL_LIMITS.probe + appended.length);
    expect(later.projection.stats).toEqual(
      (
        await readSessionProjection(
          "claude",
          later.projection.file,
          f.files,
          later.projection.file.createdAtMs ?? later.projection.file.mtimeMs,
        )
      ).stats,
    );
    expect(later.projection.entries.at(-1)?.text).toBe("Answer 230");
  });

  test("a tail dropped for memory keeps its desk record and is parsed again when read", async () => {
    const f = local(encode(session(60)));
    const cache = createSessionProjectionCache(
      f.files,
      { entries: 4, bytes: 64 * 1024 * 1024, tails: 1, tail: small },
      "",
      f.clock,
      async () => undefined,
    );
    // Another session key over the same file takes the memory budget.
    const other = {
      ...f.resolved,
      session: { kind: "path", value: "other" },
    } as AgentSessionResolved;
    f.settle();
    const before = await cache.get(f.resolved);
    await cache.get(other);
    f.resetReads();
    expect(await cache.quest(f.resolved)).toEqual(before.quest);
    expect(f.reads.range).toBe(0);
    const again = await cache.get(f.resolved);
    expect(again.stats).toEqual(before.stats);
    expect(again.entries).toEqual(before.entries);
    // The probes, the bytes before the tail start, and the tail.
    expect(f.reads.bytes).toBeLessThanOrEqual(small.max + 3 * small.probe);
  });
});

describe("live tails under memory pressure and retirement", () => {
  test("another session's read never evicts a tail that is being read", async () => {
    const f = local(encode(session(20)));
    let held: { from: number; reached: () => void } | null = null;
    let release = () => {};
    const files: AgentSessionFileAccess = {
      ...f.files,
      async readRange(path, start, end) {
        const hold = held;
        if (hold && start >= hold.from) {
          held = null;
          hold.reached();
          await new Promise<void>((resolve) => {
            release = resolve;
          });
        }
        return f.files.readRange!(path, start, end);
      },
    };
    const cache = createSessionProjectionCache(
      files,
      { entries: 4, bytes: 64 * 1024 * 1024, tails: 1, tail: small },
      "",
      f.clock,
      async () => undefined,
    );
    const other = {
      ...f.resolved,
      session: { kind: "path", value: "other" },
    } as AgentSessionResolved;
    await cache.get(f.resolved);
    const from = (await f.files.statFile(f.resolved.path!))!.size!;
    f.append(encode([user(21, "Question 21"), said(21, "Answer 21")]));
    // A's read waits on its appended bytes while B is read and kept.
    const reached = new Promise<void>((resolve) => {
      held = { from, reached: resolve };
    });
    const first = cache.get(f.resolved);
    await reached;
    await cache.get(other);
    release();
    const read = await first;
    expect(read.entries.at(-1)?.text).toBe("Answer 21");
    expect((await cache.get(f.resolved)).entries).toEqual(read.entries);
  });

  test("a read's result stays whole when another session's read evicts its tail as it returns", async () => {
    const f = local(encode(session(20)));
    const other = {
      ...f.resolved,
      session: { kind: "path", value: "other" },
    } as AgentSessionResolved;
    // How many turns B's first read takes, so the last one can be held.
    let turns = 0;
    const counted = createSessionProjectionCache(
      f.files,
      { entries: 4, bytes: 64 * 1024 * 1024, tails: 1, tail: small },
      "",
      f.clock,
      async () => {
        turns++;
      },
    );
    await counted.get(other);
    const last = turns;
    expect(last).toBeGreaterThan(0);
    let holdAt = 0;
    let reached = () => {};
    let release = () => {};
    let onStat: (() => void) | null = null;
    const files: AgentSessionFileAccess = {
      ...f.files,
      async statFile(path) {
        const notify = onStat;
        onStat = null;
        const stat = await f.files.statFile(path);
        notify?.();
        return stat;
      },
    };
    const cache = createSessionProjectionCache(
      files,
      { entries: 4, bytes: 64 * 1024 * 1024, tails: 1, tail: small },
      "",
      f.clock,
      async () => {
        if (++turns !== holdAt) return;
        reached();
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      },
    );
    // A is read, then read again once its stat is settled: unchanged.
    const before = await cache.get(f.resolved);
    f.settle();
    await cache.get(f.resolved);
    // B's first read waits at its last turn, just before it is kept.
    turns = 0;
    holdAt = last;
    const held = new Promise<void>((resolve) => {
      reached = resolve;
    });
    const second = cache.get(other);
    await held;
    // A's unchanged read finishes as B is kept and evicts A's tail.
    onStat = () => release();
    const history = await cache.history(f.resolved, null);
    expect(history.projection.entries).toEqual(before.entries);
    expect(history.update.mode).toBe("snapshot");
    expect((await second).entries).toEqual(before.entries);
    // Read again, A is parsed anew and still whole.
    expect((await cache.get(f.resolved)).entries).toEqual(before.entries);
  });

  test("a usage-limit stop survives the retirement of its record", async () => {
    const resetsAt = Math.floor(Date.UTC(2026, 9, 22, 15, 0, 0) / 1000);
    const records = [
      ...session(4),
      {
        type: "assistant",
        timestamp: at(10),
        isApiErrorMessage: true,
        error: "rate_limit",
        apiError: "usage_limit_reached",
        apiErrorParams: { rate_limit_info: { resetsAt } },
        message: {
          model: "<synthetic>",
          content: [{ type: "text", text: "SYNTHETIC" }],
        },
      },
    ];
    // Progress and user records after the refusal, enough to retire it.
    for (let index = 0; index < 40; index++)
      records.push(
        {
          type: "progress",
          timestamp: at(11 + index),
          data: { text: "y".repeat(2000) },
        } as never,
        user(11 + index, `Still there? ${index}`),
      );
    const f = local(encode(records));
    const cache = createSessionProjectionCache(
      f.files,
      { entries: 4, bytes: 64 * 1024 * 1024, tail: small },
      "",
      f.clock,
      async () => undefined,
    );
    const live = await cache.get(f.resolved);
    const whole = await readSessionProjection(
      "claude",
      live.file,
      f.files,
      live.file.createdAtMs ?? live.file.mtimeMs,
    );
    expect(live.trajectory.extra?.first_step).toBeGreaterThan(1);
    expect(whole.usage_stop?.resets_at).toBe(resetsAt * 1000);
    expect(live.usage_stop).toEqual(whole.usage_stop);
    expect(await cache.quest(f.resolved)).toEqual(whole.quest);
    // A later answer still ends the stop.
    f.append(encode([said(60, "Back again")]));
    expect((await cache.get(f.resolved)).usage_stop).toBeNull();
  });
});

describe("tail limits", () => {
  test("keep 6 MiB and fold past 10 MiB unless the testing switch is set", () => {
    expect(tailLimits()).toEqual(TAIL_LIMITS);
    expect(tailLimits()).toMatchObject({ keep: 6 << 20, max: 10 << 20 });
    expect(tailLimits("not a number").keep).toBe(6 << 20);
    expect(tailLimits("0").keep).toBe(6 << 20);
    expect(tailLimits("12")).toMatchObject({ keep: 64 << 10 });
    expect(tailLimits("300")).toMatchObject({
      keep: 300 << 10,
      max: 500 << 10,
    });
  });
});
