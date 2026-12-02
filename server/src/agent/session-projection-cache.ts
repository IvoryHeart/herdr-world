import { sessionWorktreeMetadata } from "./worktree-session";
import { reportedSessionClaim } from "./agent-claims";
import { taskSummarySessionFingerprint } from "../herdr/task-summary";
import {
  callWorkingDirectories,
  localArtefactStat,
  ownedArtefacts,
  sessionArtefacts,
  withArtefactPresence,
} from "./artefacts";
import { createHash, randomUUID } from "node:crypto";
import { parseSessionTitle } from "./session-title";
import { parseSessionCommands } from "./session-commands";
import { parseSessionArtifacts } from "./session-artifacts";
import { parseSessionImages } from "./session-images";
import type { AgentSessionFileAccess } from "./session-file-access";
import type { AgentSessionResolved, SessionFile } from "./session-types";
import { conversationMessagesFromTrajectory } from "./session-messages";
import { projectAgentTrajectory } from "./session-trajectory";
import {
  allHistoryEntriesFromTrajectory,
  historyEntriesBefore,
  historyEntriesFromTrajectory,
  historyUpdate,
  type HistoryEntry,
} from "./session-history";
import { isRecord } from "./session-utils";
import { summarizeTokenUsage } from "./token-usage";
import { readAntigravitySessionRecords } from "./antigravity-session";
import { questFromSession, type Quest } from "./quest";
import { usageStopFromRecords } from "./usage-stop";
import type { AgentUsageStop } from "../../../shared/usageStop";
import { type Clock, systemClock } from "../service/clock";

function parseJsonl(text: string) {
  const records: Record<string, unknown>[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const record = JSON.parse(line);
      if (isRecord(record)) records.push(record);
    } catch {
      // A writer may not have finished its last JSONL record yet.
    }
  }
  return records;
}

export async function readSessionProjection(
  agent: string,
  file: SessionFile,
  files: AgentSessionFileAccess,
  fallbackTime = file.createdAtMs ?? file.mtimeMs,
  text?: string,
) {
  const records =
    agent === "agy"
      ? await readAntigravitySessionRecords(file.path)
      : parseJsonl(text ?? (await files.readText(file.path)));
  const projectionFile = { ...file, mtimeMs: fallbackTime };
  const trajectory = projectAgentTrajectory(agent, projectionFile, records);
  const messages = conversationMessagesFromTrajectory(
    projectionFile,
    trajectory,
  );
  return {
    file,
    trajectory,
    messages,
    entries: historyEntriesFromTrajectory(projectionFile, trajectory),
    quest: questFromSession(agent, trajectory, records),
    usage_stop: usageStopFromRecords(agent, records),
    worktree: sessionWorktreeMetadata(agent, records),
    /** What a Claude session is about (session-title.ts). */
    title: agent === "claude" ? parseSessionTitle(records) : null,
    /** The pages a Claude session published with its Artifact tool. */
    artifacts: agent === "claude" ? parseSessionArtifacts(records) : [],
    /** The skills and custom commands a Claude session offers as /name. */
    commands: agent === "claude" ? parseSessionCommands(records) : [],
    /** The data of the images recent messages carried (session-images.ts). */
    images: agent === "claude" ? parseSessionImages(records) : {},
    // Relative paths resolve against the cwd recorded for their own call.
    artefacts: sessionArtefacts(
      trajectory,
      callWorkingDirectories(agent, records),
    ),
    stats: {
      turns: messages.filter((message) => message.role === "user").length,
      records: records.length,
      token_usage: summarizeTokenUsage(records),
    },
  };
}

type Projection = Awaited<ReturnType<typeof readSessionProjection>>;

// The whole transcript's entries, built only when someone scrolls back past
// the window, and dropped with the projection.
const allEntries = new WeakMap<Projection, HistoryEntry[]>();
type Cached = {
  projection: Projection;
  signature: string;
  epoch: string;
  revision: number;
  versions: Map<number, HistoryEntry[]>;
  bytes: number;
  fallbackTime: number;
};
// Cache admission only needs a conservative retained-value estimate, not a
// serialized copy. Count shared values again; stop at the budget or deep input.
export function estimateRetainedBytes(
  value: unknown,
  budget: number,
  depth = 0,
): number {
  if (depth > 64 || budget < 0) return Infinity;
  if (typeof value === "string") {
    const bytes = 32 + 2 * value.length;
    return bytes > budget ? Infinity : bytes;
  }
  if (value === null || typeof value !== "object")
    return budget < 16 ? Infinity : 16;

  let bytes = 64;
  if (bytes > budget) return Infinity;
  if (Array.isArray(value)) {
    for (const item of value) {
      bytes += 8 + estimateRetainedBytes(item, budget - bytes - 8, depth + 1);
      if (bytes > budget) return Infinity;
    }
  } else {
    const record = value as Record<string, unknown>;
    for (const key in record) {
      if (!Object.hasOwn(record, key)) continue;
      bytes += 32 + 2 * key.length;
      if (bytes > budget) return Infinity;
      bytes += estimateRetainedBytes(record[key], budget - bytes, depth + 1);
      if (bytes > budget) return Infinity;
    }
  }
  return bytes;
}

function signature(file: SessionFile, text?: string) {
  return JSON.stringify([
    file.path,
    file.mtimeMs,
    file.size,
    file.identity,
    file.changeToken,
    file.sessionId,
    file.createdAtMs,
    file.modelName,
    file.agentVersion,
    file.cwd,
    text === undefined
      ? undefined
      : createHash("sha256").update(text).digest("hex"),
  ]);
}
/**
 * How old a local transcript's change and modification times must be, when
 * its content is read, for those times to vouch for that content later. A
 * filesystem can give two quick same-size writes identical times; any write
 * after this margin gets a later time, so an unchanged stat means unchanged
 * content (as Git treats "racily clean" index entries).
 * @internal
 */
export const STABLE_STAT_MS = 2_000;
function settledBefore(file: SessionFile, readAt: number) {
  const changed = Number(file.changeToken);
  return (
    Number.isFinite(changed) &&
    changed < readAt - STABLE_STAT_MS &&
    file.mtimeMs < readAt - STABLE_STAT_MS
  );
}
function sessionKey(resolved: AgentSessionResolved) {
  return JSON.stringify([
    resolved.agent,
    resolved.session?.kind,
    resolved.session?.value,
  ]);
}

// One instance per connection. Pending work coalesces, while completed payloads
// are LRU bounded (including the small revision history). Oversize sessions are
// served but not retained. Changed files still require a full provider projection.
export function createSessionProjectionCache(
  files: AgentSessionFileAccess,
  limits: { entries: number; bytes: number; quests?: number } = {
    entries: 16,
    bytes: 32 * 1024 * 1024,
  },
  /** The immutable connection these sessions are read through. */
  connectionId = "",
  clock: Pick<Clock, "now"> = systemClock,
) {
  const cache = new Map<string, Cached>();
  // The room each artefact's maker session was in when World first saw it,
  // so a later move does not reassign where it was made, and another agent
  // recreating the same path keeps its own (bounded, references only).
  const origins = new Map<string, string | null>();
  const pending = new Map<string, Promise<Cached>>();
  // Quests are small, so many more are kept than projections: an agent's
  // quest can be shown without rereading a transcript that has not changed.
  const quests = new Map<
    string,
    {
      signature: string;
      quest: Quest | null;
      usage_stop: AgentUsageStop | null;
      artefacts: Projection["artefacts"];
    }
  >();
  // A session file's paging identity, kept even when its projection is too
  // large to retain, so its epoch and revision stay stable across reads.
  type Identity = Pick<
    Cached,
    "signature" | "epoch" | "revision" | "fallbackTime"
  > & { identity: unknown; size: number; createdAtMs: number | undefined };
  const identities = new Map<string, Identity>();
  // Local transcripts whose content was read after their times settled: the
  // stat that vouches for that read and the signature it gave (references
  // only). Desk reads of every agent then stat an unchanged transcript
  // instead of reading and hashing all of it (#1603).
  const settled = new Map<string, { stat: string; signature: string }>();
  let retainedBytes = 0;
  async function readSnapshot(
    resolved: AgentSessionResolved,
    stat?: SessionFile,
  ) {
    const file = resolved.file;
    if (!file) throw new Error("Session file unavailable");
    const readAt = clock.now();
    const current = stat ?? (await files.statFile(file.path));
    if (!current)
      throw new Error("Session file disappeared; refresh to resolve it again");
    const descriptor = { ...file, ...current };
    if (files.remote || resolved.agent === "agy")
      return {
        file: descriptor,
        text: undefined,
        signature: signature(descriptor),
      };
    const key = `${sessionKey(resolved)}:${descriptor.path}`;
    const known = settled.get(key);
    if (known && known.stat === signature(descriptor))
      return { file: descriptor, text: undefined, signature: known.signature };
    // Local files can be rewritten within one timestamp tick without any stat
    // field changing. Read once to validate content, reusing the text if a
    // new projection is needed.
    const text = await files.readText(descriptor.path);
    const value = signature(descriptor, text);
    settled.delete(key);
    if (settledBefore(descriptor, readAt)) {
      settled.set(key, { stat: signature(descriptor), signature: value });
      while (settled.size > (limits.quests ?? 256))
        settled.delete(settled.keys().next().value!);
    }
    return { file: descriptor, text, signature: value };
  }
  type Snapshot = Awaited<ReturnType<typeof readSnapshot>>;
  function remove(key: string) {
    const old = cache.get(key);
    if (old) retainedBytes -= old.bytes;
    cache.delete(key);
  }
  function invalidate(resolved: AgentSessionResolved) {
    const prefix = `${sessionKey(resolved)}:`;
    for (const key of cache.keys()) if (key.startsWith(prefix)) remove(key);
    for (const key of quests.keys())
      if (key.startsWith(prefix)) quests.delete(key);
    for (const key of identities.keys())
      if (key.startsWith(prefix)) identities.delete(key);
    for (const key of settled.keys())
      if (key.startsWith(prefix)) settled.delete(key);
    for (const key of pending.keys())
      if (key.startsWith(prefix)) pending.delete(key);
  }
  async function load(
    resolved: AgentSessionResolved,
    initial?: Snapshot,
  ): Promise<Cached> {
    const file = resolved.file;
    if (!file) throw new Error("Session file unavailable");
    const key = `${sessionKey(resolved)}:${file.path}`;
    const running = pending.get(key);
    if (running) return running;
    const isCurrent = () => pending.get(key) === task;
    const task: Promise<Cached> = (async () => {
      const old = cache.get(key);
      // Re-stat even if resolution came from a provider's descriptor cache.
      let snapshot = initial ?? (await readSnapshot(resolved));
      let current = snapshot.file;
      if (old?.signature === snapshot.signature) {
        if (isCurrent() && cache.get(key) === old) {
          cache.delete(key);
          cache.set(key, old);
        }
        return old;
      }
      let projection: Projection | undefined;
      const base: Identity | undefined = old
        ? {
            signature: old.signature,
            epoch: old.epoch,
            revision: old.revision,
            fallbackTime: old.fallbackTime,
            identity: old.projection.file.identity,
            size: old.projection.file.size ?? 0,
            createdAtMs: old.projection.file.createdAtMs,
          }
        : identities.get(key);
      const isReset = () =>
        !base ||
        base.identity !== current.identity ||
        (current.size ?? 0) < base.size;
      let fallbackTime = current.createdAtMs ?? current.mtimeMs;
      for (let attempt = 0; attempt < 3; attempt++) {
        // Keep synthetic timestamps stable on append, but respect explicit
        // corrections (including removal) of the descriptor's creation time.
        fallbackTime =
          !isReset() && base && base.createdAtMs === current.createdAtMs
            ? base.fallbackTime
            : (current.createdAtMs ?? current.mtimeMs);
        projection = await readSessionProjection(
          resolved.agent,
          current,
          files,
          fallbackTime,
          snapshot.text,
        );
        const after = await files.statFile(file.path);
        if (!after) throw new Error("Session file disappeared while reading");
        if (signature({ ...file, ...after }) === signature(current)) break;
        projection = undefined;
        snapshot = await readSnapshot(resolved, after);
        current = snapshot.file;
      }
      if (!projection)
        throw new Error(
          "Session file changed while reading; retry on the next refresh",
        );
      const reset = isReset();
      // An unretained projection read again unchanged keeps its revision.
      const revision = reset
        ? 1
        : base!.signature === snapshot.signature
          ? base!.revision
          : base!.revision + 1;
      const versions =
        reset || !old
          ? new Map<number, HistoryEntry[]>()
          : new Map(old.versions);
      versions.set(revision, projection.entries);
      while (versions.size > 4) versions.delete(versions.keys().next().value!);
      const value: Cached = {
        projection,
        signature: snapshot.signature,
        epoch: reset ? randomUUID() : base!.epoch,
        revision,
        versions,
        bytes: 0,
        fallbackTime,
      };
      value.bytes = estimateRetainedBytes(
        [projection, ...versions.values()],
        limits.bytes,
      );
      if (!isCurrent()) return value;
      identities.delete(key);
      identities.set(key, {
        signature: value.signature,
        epoch: value.epoch,
        revision,
        fallbackTime,
        identity: current.identity,
        size: current.size ?? 0,
        createdAtMs: current.createdAtMs,
      });
      while (identities.size > (limits.quests ?? 256))
        identities.delete(identities.keys().next().value!);
      quests.delete(key);
      quests.set(key, {
        signature: value.signature,
        quest: projection.quest,
        usage_stop: projection.usage_stop,
        artefacts: projection.artefacts,
      });
      while (quests.size > (limits.quests ?? 256))
        quests.delete(quests.keys().next().value!);
      remove(key);
      if (value.bytes <= limits.bytes && limits.entries > 0) {
        cache.set(key, value);
        retainedBytes += value.bytes;
        while (cache.size > limits.entries || retainedBytes > limits.bytes)
          remove(cache.keys().next().value!);
      }
      return value;
    })();
    pending.set(key, task);
    try {
      return await task;
    } catch (error) {
      if (pending.get(key) === task) remove(key);
      throw error;
    } finally {
      if (pending.get(key) === task) pending.delete(key);
    }
  }
  function everyEntry(cached: Cached) {
    let entries = allEntries.get(cached.projection);
    if (!entries) {
      entries = allHistoryEntriesFromTrajectory(
        { ...cached.projection.file, mtimeMs: cached.fallbackTime },
        cached.projection.trajectory,
      );
      allEntries.set(cached.projection, entries);
    }
    return entries;
  }
  /**
   * What Town and Board show at the agent's desk: its quest, its usage-limit
   * stop and the artefacts it made, reusing the projection while its source
   * is unchanged.
   */
  const record = async (
    resolved: AgentSessionResolved,
  ): Promise<{
    quest: Quest | null;
    usage_stop: AgentUsageStop | null;
    artefacts: Projection["artefacts"];
  }> => {
    const file = resolved.file;
    if (!file) throw new Error("Session file unavailable");
    const key = `${sessionKey(resolved)}:${file.path}`;
    const known = quests.get(key);
    const snapshot = known ? await readSnapshot(resolved) : undefined;
    if (known && snapshot && known.signature === snapshot.signature)
      return {
        quest: known.quest,
        usage_stop: known.usage_stop,
        artefacts: known.artefacts,
      };
    const { projection } = await load(resolved, snapshot);
    return {
      quest: projection.quest,
      usage_stop: projection.usage_stop,
      artefacts: projection.artefacts,
    };
  };
  return {
    invalidate,
    async get(resolved: AgentSessionResolved) {
      return (await load(resolved)).projection;
    },
    /**
     * The desk record with each file artefact's presence checked on every
     * read, so a deleted file shows as gone; remote hosts are not probed.
     * Each artefact is named on this connection and stamped with its maker:
     * this pane, harness and reported session, in the room that session was
     * in when World first saw it make the artefact. The room is remembered
     * per maker session, so another agent recreating the same path keeps its
     * own room.
     */
    async desk(
      resolved: AgentSessionResolved,
      maker: {
        pane_id: string;
        agent: string | null;
        /** The pane as the runtime lists it (its room and reported session). */
        info?: Record<string, unknown>;
      },
    ) {
      const room =
        typeof maker.info?.workspace_id === "string" && maker.info.workspace_id
          ? maker.info.workspace_id
          : null;
      const reported = reportedSessionClaim(maker.info ?? null, Date.now());
      const session = reported
        ? taskSummarySessionFingerprint(reported.value)
        : null;
      const found = await record(resolved);
      const present = await withArtefactPresence(
        found.artefacts,
        files.remote ? null : localArtefactStat,
      );
      const artefacts = ownedArtefacts(present, connectionId, (id) => {
        // Keyed by the transcript actually read: a reported session can
        // outlive its transcript (a stale Codex report), and must not carry
        // one session's room to the next.
        const origin = JSON.stringify([
          id,
          maker.pane_id,
          sessionKey(resolved),
        ]);
        if (!origins.has(origin) && room !== null) {
          origins.set(origin, room);
          if (origins.size > 4096) origins.delete(origins.keys().next().value!);
        }
        return {
          connection_id: connectionId,
          pane_id: maker.pane_id,
          agent: maker.agent ?? "",
          workspace_id: origins.get(origin) ?? room,
          session,
        };
      });
      return { ...found, artefacts };
    },
    /** The session's quest, reusing its unchanged projection. */
    async quest(resolved: AgentSessionResolved) {
      return (await record(resolved)).quest;
    },
    /** The page before an entry, for scrolling back past the window. */
    async older(
      resolved: AgentSessionResolved,
      beforeId: string,
      limit: number,
    ) {
      const cached = await load(resolved);
      return {
        epoch: cached.epoch,
        page: historyEntriesBefore(everyEntry(cached), beforeId, limit),
      };
    },
    /** One entry, in the window or older. */
    async entry(resolved: AgentSessionResolved, entryId: string) {
      const cached = await load(resolved);
      const find = (entries: readonly HistoryEntry[]) =>
        entries.find((entry) => entry.id === entryId);
      return find(cached.projection.entries) ?? find(everyEntry(cached));
    },
    async history(resolved: AgentSessionResolved, cursor: unknown) {
      const cached = await load(resolved);
      return {
        projection: cached.projection,
        update: historyUpdate(
          { epoch: cached.epoch, revision: cached.revision },
          cached.projection.entries,
          cursor,
          cached.versions,
        ),
      };
    },
  };
}
export type SessionProjectionCache = ReturnType<
  typeof createSessionProjectionCache
>;
