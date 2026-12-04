import { createHash } from "node:crypto";
import { worldEnv } from "../config/environment";
import {
  advanceArtefacts,
  artefactResult,
  callWorkingDirectories,
  newArtefactFold,
  trimArtefacts,
  type ArtefactFold,
} from "./artefacts";
import {
  advanceQuest,
  newQuestState,
  questResult,
  type QuestState,
} from "./quest";
import { parseSessionArtifacts } from "./session-artifacts";
import { parseSessionCommands } from "./session-commands";
import type { AgentSessionFileAccess } from "./session-file-access";
import { historyEntriesFromTrajectory } from "./session-history";
import { parseSessionImages } from "./session-images";
import { conversationMessagesFromTrajectory } from "./session-messages";
import { parseSessionTitle } from "./session-title";
import { projectAgentTrajectory } from "./session-trajectory";
import type { AtifTrajectory, SessionFile } from "./session-types";
import { isRecord, stringValue } from "./session-utils";
import {
  foldTokenUsage,
  newTokenUsageFold,
  tokenUsageResult,
  tokenUsageToMetrics,
  type TokenUsageFold,
} from "./token-usage";
import {
  foldUsageStop,
  newUsageStopFold,
  type UsageStopFold,
} from "./usage-stop";
import { sessionWorktreeMetadata } from "./worktree-session";
import type { TaskTurn } from "../service/clock";

type JsonRecord = Record<string, unknown>;

/**
 * What a transcript's retired start (the bytes before its live tail) still
 * contributes to the projection: running counts and folds, the few records
 * later records depend on, and nothing that grows with the transcript.
 */
export type TailCheckpoint = {
  /** Records and trajectory steps retired. */
  records: number;
  steps: number;
  turns: number;
  tokens: TokenUsageFold;
  quest: QuestState;
  artefacts: ArtefactFold;
  /** The usage-limit stop the retired records end with, and its context. */
  usage: UsageStopFold;
  /**
   * Records that set a session's ID, folder, model or version and produce
   * no step: the first and the latest of each kind.
   */
  context: JsonRecord[];
  /**
   * Small stand-ins for the records Claude's title, commands and Artifact
   * pages read, and the latest native cwd/branch.
   */
  kept: JsonRecord[];
};

function newTailCheckpoint(): TailCheckpoint {
  return {
    records: 0,
    steps: 0,
    turns: 0,
    tokens: newTokenUsageFold(),
    quest: newQuestState(),
    artefacts: newArtefactFold(),
    usage: newUsageStopFold(),
    context: [],
    kept: [],
  };
}

function contextKind(agent: string, record: JsonRecord) {
  const type = stringValue(record.type);
  if (agent === "codex")
    return type === "session_meta" || type === "turn_context" ? type : null;
  if (agent === "pi" || agent === "omp")
    return type === "session" || type === "model_change" ? type : null;
  if (agent === "kimi") return type === "metadata" ? type : null;
  if (agent === "muse") {
    const kind = stringValue(record.payload_type);
    return kind === "runtime.session.metadata" ||
      kind === "run.model.configured"
      ? kind
      : null;
  }
  return null;
}

/**
 * Projects a transcript's records. With a checkpoint, `records` are the
 * live tail after it: the trajectory, messages and history window cover
 * the tail, step numbers continue after the retired steps, and the quest,
 * artefacts, title, commands, Artifact pages and counts cover the whole
 * transcript. Without one, `records` are the whole transcript. It yields
 * through `turn` between its longer passes, so a long tail never holds the
 * event loop for its whole projection.
 */
export async function projectSessionRecords(
  agent: string,
  file: SessionFile,
  records: JsonRecord[],
  fallbackTime: number,
  checkpoint?: TailCheckpoint,
  turn: TaskTurn = async () => undefined,
) {
  const projectionFile = { ...file, mtimeMs: fallbackTime };
  const input = checkpoint?.context.length
    ? [...checkpoint.context, ...records]
    : records;
  let trajectory = projectAgentTrajectory(agent, projectionFile, input);
  await turn();
  const tokens = foldTokenUsage(
    checkpoint ? structuredClone(checkpoint.tokens) : newTokenUsageFold(),
    records,
  );
  if (checkpoint)
    trajectory = continuedTrajectory(trajectory, checkpoint, tokens);
  const messages = conversationMessagesFromTrajectory(
    projectionFile,
    trajectory,
  );
  const claude = agent === "claude";
  const described = checkpoint?.kept.length
    ? [...checkpoint.kept, ...records]
    : records;
  const entries = historyEntriesFromTrajectory(projectionFile, trajectory);
  await turn();
  const artefacts = artefactResult(
    advanceArtefacts(
      checkpoint ? structuredClone(checkpoint.artefacts) : newArtefactFold(),
      trajectory.steps,
      callWorkingDirectories(agent, input),
    ),
  );
  await turn();
  return {
    file,
    trajectory,
    messages,
    entries,
    quest: questResult(
      advanceQuest(
        checkpoint ? structuredClone(checkpoint.quest) : newQuestState(),
        agent,
        trajectory.steps,
        records,
      ),
    ),
    usage_stop: foldUsageStop(
      checkpoint ? structuredClone(checkpoint.usage) : newUsageStopFold(),
      agent,
      records,
    ).stop,
    worktree: sessionWorktreeMetadata(
      agent,
      checkpoint ? [...checkpoint.context, ...described] : records,
    ),
    /** What a Claude session is about (session-title.ts). */
    title: claude ? parseSessionTitle(described) : null,
    /** The pages a Claude session published with its Artifact tool. */
    artifacts: claude ? parseSessionArtifacts(described) : [],
    /** The skills and custom commands a Claude session offers as /name. */
    commands: claude ? parseSessionCommands(described) : [],
    /** The data of the images recent messages carried (session-images.ts). */
    images: claude ? parseSessionImages(records) : {},
    // Relative paths resolve against the cwd recorded for their own call.
    artefacts,
    stats: {
      turns:
        (checkpoint?.turns ?? 0) +
        messages.filter((message) => message.role === "user").length,
      records: (checkpoint?.records ?? 0) + records.length,
      token_usage: tokenUsageResult(tokens),
    },
  };
}

/** A tail's trajectory, numbered and totalled as part of the whole. */
function continuedTrajectory(
  trajectory: AtifTrajectory,
  checkpoint: TailCheckpoint,
  tokens: TokenUsageFold,
): AtifTrajectory {
  if (checkpoint.records === 0) return trajectory;
  const metrics = tokenUsageToMetrics(tokenUsageResult(tokens));
  const steps = trajectory.steps.map((step) => ({
    ...step,
    step_id: step.step_id + checkpoint.steps,
  }));
  return {
    ...trajectory,
    steps,
    final_metrics: {
      ...trajectory.final_metrics,
      total_prompt_tokens: metrics?.prompt_tokens,
      total_completion_tokens: metrics?.completion_tokens,
      total_cached_tokens: metrics?.cached_tokens,
      total_steps: checkpoint.steps + steps.length,
      extra: metrics?.extra,
    },
    extra: {
      ...trajectory.extra,
      source_records: checkpoint.records + checkpoint.context.length,
      /** Steps before this one are not in this trajectory. */
      first_step: checkpoint.steps + 1,
    },
  };
}

/** Whether a projection's trajectory starts after the transcript's start. */
export function isPartialTrajectory(trajectory: AtifTrajectory) {
  return typeof trajectory.extra?.first_step === "number";
}

function keepContext(
  agent: string,
  checkpoint: TailCheckpoint,
  records: readonly JsonRecord[],
) {
  for (const record of records) {
    const kind = contextKind(agent, record);
    if (!kind) continue;
    const same = checkpoint.context.filter(
      (each) => contextKind(agent, each) === kind,
    );
    // The first of a kind names the session; the latest says where it is.
    if (same.length === 2)
      checkpoint.context.splice(checkpoint.context.indexOf(same[1]!), 1);
    checkpoint.context.push(record);
  }
}

const KEPT_ARTIFACT_RECORDS = 256;

function keepDescribing(
  checkpoint: TailCheckpoint,
  records: readonly JsonRecord[],
) {
  let custom = checkpoint.kept.find((record) => record.type === "custom-title");
  let generated = checkpoint.kept.find((record) => record.type === "ai-title");
  const commands = parseSessionCommands([
    ...checkpoint.kept.filter((record) => isRecord(record.attachment)),
    ...records,
  ]);
  let place = checkpoint.kept.find((record) => record.type === "place");
  const artifactCalls = new Set<string>();
  const artifacts = checkpoint.kept.filter(
    (record) => record.type === "artifact",
  );
  for (const record of artifacts)
    for (const part of (record.message as { content: JsonRecord[] }).content)
      if (part.type === "tool_use") artifactCalls.add(String(part.id));
  for (const record of records) {
    if (record.type === "custom-title") custom = record;
    else if (record.type === "ai-title") generated = record;
    if (
      stringValue(record.cwd) ||
      stringValue(record.gitBranch) ||
      isRecord(record.git)
    )
      place = {
        type: "place",
        cwd: record.cwd,
        gitBranch: record.gitBranch,
        git: record.git,
      };
    const message = isRecord(record.message) ? record.message : null;
    if (!Array.isArray(message?.content)) continue;
    const parts = (message.content as JsonRecord[]).filter((part) => {
      if (part?.type === "tool_use" && part.name === "Artifact") {
        artifactCalls.add(String(part.id));
        return true;
      }
      return (
        part?.type === "tool_result" &&
        artifactCalls.has(String(part.tool_use_id))
      );
    });
    if (parts.length)
      artifacts.push({
        type: "artifact",
        timestamp: record.timestamp,
        message: { content: parts },
      });
  }
  checkpoint.kept = [
    ...[custom, generated, place].filter((record) => record !== undefined),
    ...(commands.length
      ? [
          {
            attachment: {
              type: "skill_listing",
              names: commands.map((command) => command.name),
              content: commands
                .map((command) => `- ${command.name}: ${command.description}`)
                .join("\n"),
            },
          },
        ]
      : []),
    ...artifacts.slice(-KEPT_ARTIFACT_RECORDS),
  ];
}

/** Folds the oldest live-tail records into the checkpoint, then drops them. */
function retireRecords(
  agent: string,
  file: SessionFile,
  checkpoint: TailCheckpoint,
  records: JsonRecord[],
  fallbackTime: number,
) {
  const projectionFile = { ...file, mtimeMs: fallbackTime };
  const input = [...checkpoint.context, ...records];
  const trajectory = projectAgentTrajectory(agent, projectionFile, input);
  advanceQuest(checkpoint.quest, agent, trajectory.steps, records);
  trimArtefacts(
    advanceArtefacts(
      checkpoint.artefacts,
      trajectory.steps,
      callWorkingDirectories(agent, input),
    ),
  );
  foldTokenUsage(checkpoint.tokens, records);
  foldUsageStop(checkpoint.usage, agent, records);
  checkpoint.turns += conversationMessagesFromTrajectory(
    projectionFile,
    trajectory,
  ).filter((message) => message.role === "user").length;
  checkpoint.steps += trajectory.steps.length;
  checkpoint.records += records.length;
  keepContext(agent, checkpoint, records);
  keepDescribing(checkpoint, records);
}

/**
 * The bytes of a transcript World keeps parsed: the tail is cut back to
 * `keep` once it passes `max`, which bounds each read's projection work and
 * memory however long the transcript grows. Every append reprojects the
 * tail in one go; at these sizes that stays well under the 200 ms stall
 * budget (#1668: about 70 ms with six clients and an append every 200 ms).
 * @internal
 */
export const TAIL_LIMITS = tailLimits(worldEnv("TEST_TAIL_KIB"));

/**
 * Testing only: `HERDR_WORLD_TEST_TAIL_KIB=<n>` keeps about n KiB parsed
 * (at least 64), so an ordinary session crosses the kept window and shows
 * how a long transcript reads without a 10 MiB file.
 * @internal
 */
export function tailLimits(testKib?: string) {
  const kib = Number(testKib);
  const keep =
    Number.isFinite(kib) && kib > 0
      ? Math.max(64, Math.floor(kib)) * 1024
      : 6 * 1024 * 1024;
  return {
    keep,
    max: Math.ceil((keep * 5) / 3),
    /** Bytes read and parsed between yields to the event loop. */
    chunk: 1024 * 1024,
    /** Bytes hashed at the start and at the read end to tell an append. */
    probe: 4096,
  };
}

/**
 * A local plain-JSONL transcript read so far: its parsed tail after the
 * retired start, and the hashes that tell a later read whether the file
 * only grew.
 */
export type LiveTail = {
  path: string;
  identity: unknown;
  /** Bytes read: every complete record before this offset is parsed. */
  end: number;
  /** Bytes retired into the checkpoint. */
  base: number;
  /** Hash of the first min(probe, end) bytes, and of the probe before end. */
  head: string;
  edge: string;
  checkpoint: TailCheckpoint;
  /** Null when evicted from memory: the next read reparses [base, end). */
  records: JsonRecord[] | null;
  /** Each record's end offset in the file. */
  ends: number[];
  /** Counts the times records were retired: entry IDs then change. */
  generation: number;
};

export type TailRead = {
  tail: LiveTail;
  /** The file was replaced or rewritten: the tail was read again from 0. */
  reset: boolean;
  /** New records were read. */
  grew: boolean;
  /** Bytes read from the file. */
  bytes: number;
};

const hash = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

function newTail(file: SessionFile): LiveTail {
  return {
    path: file.path,
    identity: file.identity,
    end: 0,
    base: 0,
    head: hash(new Uint8Array()),
    edge: hash(new Uint8Array()),
    checkpoint: newTailCheckpoint(),
    records: [],
    ends: [],
    generation: 0,
  };
}

type RangeReader = Required<Pick<AgentSessionFileAccess, "readRange">>;

const decoder = new TextDecoder("utf-8", { fatal: false });

function parseLine(bytes: Uint8Array) {
  if (bytes.length === 0) return null;
  try {
    const record = JSON.parse(decoder.decode(bytes));
    return isRecord(record) ? record : null;
  } catch {
    // A writer may not have finished its last JSONL record yet.
    return null;
  }
}

/**
 * Reads a local transcript's new bytes into its live tail: only what was
 * appended since `previous` when the file kept its identity and its read
 * start and end are unchanged, else all of it. Reads up to `file.size`, the
 * size the caller stat'ed, so growth during the read waits for the next
 * read; a partial last line is left for it too. Parses in chunks with a
 * `turn` between them, retiring the oldest records past TAIL_LIMITS.max.
 */
export async function readLiveTail(
  agent: string,
  file: SessionFile,
  files: RangeReader,
  previous: LiveTail | undefined,
  fallbackTime: number,
  turn: TaskTurn,
  limits = TAIL_LIMITS,
): Promise<TailRead> {
  const size = file.size ?? 0;
  let bytes = 0;
  const read = async (start: number, stop: number) => {
    const chunk = await files.readRange(file.path, start, stop);
    bytes += chunk.length;
    return chunk;
  };
  let tail = previous;
  let reset =
    !tail ||
    tail.identity !== file.identity ||
    tail.path !== file.path ||
    size < tail.end;
  let head: Uint8Array = new Uint8Array();
  let edge: Uint8Array = new Uint8Array();
  if (tail && !reset) {
    const headLength = Math.min(limits.probe, tail.end);
    head = await read(0, headLength);
    const edgeStart = Math.max(0, tail.end - limits.probe);
    edge = await read(edgeStart, tail.end);
    reset =
      head.length !== headLength ||
      hash(head) !== tail.head ||
      edge.length !== tail.end - edgeStart ||
      hash(edge) !== tail.edge;
  }
  if (reset || !tail) {
    tail = newTail(file);
    head = new Uint8Array();
    edge = new Uint8Array();
  }
  const live = tail;
  if (!live.records) {
    // Evicted: parse the kept tail again from where the checkpoint ends.
    live.records = [];
    live.ends = [];
    live.end = live.base;
    edge = await read(Math.max(0, live.base - limits.probe), live.base);
  }
  const records = live.records;
  const endBefore = live.end;
  let grew = false;
  let start = live.end;
  let carry: Uint8Array = new Uint8Array();
  const consume = (chunk: Uint8Array, chunkStart: number, lineEnd: number) => {
    const used = chunk.subarray(live.end - chunkStart, lineEnd - chunkStart);
    if (head.length < limits.probe)
      head = concat(head, used.subarray(0, limits.probe - head.length));
    edge =
      used.length >= limits.probe
        ? used.slice(-limits.probe)
        : concat(edge, used).slice(-limits.probe);
    live.end = lineEnd;
  };
  while (start < size) {
    const fresh = await read(start, Math.min(size, start + limits.chunk));
    if (fresh.length === 0) break;
    const chunk = carry.length ? concat(carry, fresh) : fresh;
    const chunkStart = start - carry.length;
    start += fresh.length;
    let from = 0;
    let lineEnd = live.end;
    for (;;) {
      const newline = chunk.indexOf(10, from);
      if (newline < 0) {
        // A whole record on the last line counts, as parseJsonl's did; a
        // partial one waits for the next read.
        const record =
          start >= size && from < chunk.length
            ? parseLine(chunk.subarray(from))
            : null;
        if (record) {
          records.push(record);
          lineEnd = chunkStart + chunk.length;
          live.ends.push(lineEnd);
          from = chunk.length;
          grew = true;
        }
        break;
      }
      const record = parseLine(chunk.subarray(from, newline));
      lineEnd = chunkStart + newline + 1;
      if (record) {
        records.push(record);
        live.ends.push(lineEnd);
        grew = true;
      }
      from = newline + 1;
    }
    if (lineEnd > live.end) consume(chunk, chunkStart, lineEnd);
    carry = chunk.slice(from);
    if (live.end - live.base > limits.max)
      retire(agent, file, live, fallbackTime, limits.keep);
    if (start < size) await turn();
  }
  if (live.end !== endBefore || live.end === 0) {
    live.head = hash(head);
    live.edge = hash(edge);
  }
  return { tail: live, reset: reset || previous !== tail, grew, bytes };
}

function retire(
  agent: string,
  file: SessionFile,
  live: LiveTail,
  fallbackTime: number,
  keep: number,
) {
  const records = live.records!;
  let count = 0;
  while (count < records.length - 1 && live.end - live.ends[count]! > keep)
    count += 1;
  if (count === 0) return;
  retireRecords(
    agent,
    file,
    live.checkpoint,
    records.splice(0, count),
    fallbackTime,
  );
  live.base = live.ends[count - 1]!;
  live.ends.splice(0, count);
  live.generation += 1;
}

function concat(a: Uint8Array, b: Uint8Array) {
  const joined = new Uint8Array(a.length + b.length);
  joined.set(a);
  joined.set(b, a.length);
  return joined;
}

/** What a live tail holds in memory, for cache admission. */
export function liveTailBytes(tail: LiveTail) {
  // Parsed records take about twice their JSON text; the checkpoint is small.
  return tail.records ? 2 * (tail.end - tail.base) : 0;
}
