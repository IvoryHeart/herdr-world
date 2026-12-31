import { realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import {
  AGENT_SHARE_LIMIT,
  CHAT_NATIVE_SEND_WINDOW_MS,
  shareOfSend,
  CHAT_NATIVE_SENDS_SETTING_KEY,
  parseChatNativeSends,
  SHARE_CAPTION_LIMIT,
  SHARE_FILES_LIMIT,
  SHARE_ID,
  WORLD_SHARE_PATH,
  type WorldShare,
  type WorldShareSend,
} from "../../../../shared/worldShares";
import type {
  ArtefactShelf,
  ShelvedArtefact,
} from "../../../../shared/agentArtefacts";
import { agentListRecord } from "../../../../shared/agentMetadata";
import { taskSummarySessionFingerprint } from "../../../../shared/worldFacts";
import type { AgentShare } from "../../storage/agent-shares";
import type { CliActor } from "../../world/world-ledger";
import { artefactsKey } from "../artefacts/register";
import { worldOrigin } from "../open/register";
import {
  defineFeature,
  featureKey,
  type FeatureInstance,
  type FeatureKernel,
  type FeatureKey,
} from "../contract";
import { openStoredCopy } from "./opened";
import {
  copySharedFile,
  removeCopies,
  ShareRefusal,
  sweepUploads,
  type ShareStore,
  type StoredCopy,
} from "./store";
import { sharesVerbs } from "./verbs";

/** What `share` reports: each file World now shows in Chat. */
export type ShareResult = {
  agent_id: string;
  shares: (WorldShare & { url: string })[];
};

/** One of the caller's shares, as `share ls` lists it. */
export type ShareListEntry = WorldShare & {
  source: string;
  url: string;
};

export type SharesService = {
  /** A verified agent's `herdr-world share`. */
  share(
    actor: CliActor,
    paths: readonly string[],
    caption: string | null,
  ): Promise<ShareResult>;
  /** The calling agent's shares, newest first, as World publishes them. */
  list(actor: CliActor): ShareListEntry[];
  /** Live agents' shares as World publishes them (`shares`), newest first. */
  published(): WorldShare[];
  /** Calls `listener` when a share is saved or a copy expires. */
  onChange(listener: () => void): () => void;
  /**
   * The live copy of an explicitly shared file, by its ID: never a path, and
   * only while it has not expired and is still the very file World copied.
   * `serve.ts` answers the request from the opened `fd` and closes it.
   */
  copy(
    id: string,
  ): Promise<
    | { share: AgentShare; size: number; fd: number }
    | "missing"
    | "expired"
    | "gone"
  >;
};

export const sharesKey = featureKey<SharesService>("shares");

/** A caption as the one line Chat and `share ls` show. */
const oneLine = (caption: string | null) =>
  caption?.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/gu, " ").trim() ||
  null;

/**
 * The agent session Herdr reports on a pane or agent row, as the Library
 * reads it to stamp a maker (`reportedSessionClaim`): all four parts.
 */
function reportedSession(row: Record<string, unknown>) {
  const session = row.agent_session as Record<string, unknown> | undefined;
  if (!session || typeof session !== "object") return null;
  const parts = ["source", "agent", "kind", "value"] as const;
  if (parts.some((key) => typeof session[key] !== "string" || !session[key]))
    return null;
  const [source, agent, kind, value] = parts.map((key) =>
    String(session[key]),
  ) as [string, string, string, string];
  return { source, agent, kind, value };
}

/** A maker session as the Library stamps it: a sha256 fingerprint. */
const SESSION = /^[a-f0-9]{64}$/u;

const published = (
  agent: string,
  share: AgentShare,
  now: number,
): WorldShare => ({
  id: share.id,
  agent_id: agent,
  name: share.name,
  size: share.size,
  type: share.type,
  kind: share.kind,
  caption: share.caption,
  by: share.by,
  send: share.send,
  shared_at: share.shared_at,
  expires_at: share.expires_at,
  state: now < share.expires_at ? "shared" : "expired",
});

function cleanCaption(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw new ShareRefusal("caption must be text");
  const caption = value.trim();
  if (caption.length > SHARE_CAPTION_LIMIT)
    throw new ShareRefusal(
      `the caption is longer than ${SHARE_CAPTION_LIMIT} characters`,
    );
  return caption || null;
}

/**
 * Whether a connection's runtime, at exactly this generation, runs on this
 * machine (World can read its files); null when it is not current.
 */
function localConnection(
  kernel: FeatureKernel,
  connectionId: string,
  generation: number,
): boolean | null {
  const tui = kernel.connections();
  if (tui?.has(connectionId)) {
    const lease = tui.readyRuntimeLease(connectionId);
    if (!lease?.isCurrent() || lease.generation !== generation) return null;
    return !(lease.runtime as { sshHost?(): string | undefined }).sshHost?.();
  }
  const core = kernel.core();
  if (!core?.has(connectionId)) return null;
  const lease = core.readyRuntimeLease(connectionId);
  if (!lease?.isCurrent() || lease.generation !== generation) return null;
  return (lease.runtime as { local?: boolean }).local === true;
}

const REMOTE =
  "World runs on another computer than this agent, and World copies shared files only from its own computer; open the file in Files instead";
const UNVERIFIED =
  "World could not verify that this runs in an agent's terminal on the computer World runs on. share works only there: an agent on another computer cannot share files yet";
const MOVED =
  "That agent's host or terminal changed while World checked it; nothing was shared. Try again";
const UNSEATED =
  "World has no agent seated in this terminal yet; share is for an agent's own files, so try again once World shows it";

/** The terminal, generation and seated agent a share is admitted for. */
type Seat = {
  connection_id: string;
  generation: number;
  terminal_id: string;
  agent: string;
};

/**
 * `herdr-world share` and the owner's Share to Chat (#1837): copies of the
 * named files in World's upload store, recorded on the agent and published
 * as `shares`. Every view reads that publication; nothing here reads or
 * serves a file nobody named.
 * @internal `store` is a test seam: the upload store and its opener hooks.
 */
export function createShares(
  kernel: FeatureKernel,
  get: <T>(key: FeatureKey<T>) => T,
  store?: ShareStore,
): FeatureInstance<SharesService> {
  const shelf = get(artefactsKey);
  let port: number | null = null;
  /** The copy's link on this World (it opens behind World's login). */
  const linkOf = (id: string) =>
    `${worldOrigin(kernel.config, port)}${WORLD_SHARE_PATH}${id}`;
  const listeners = new Set<() => void>();
  const changed = () => {
    for (const listener of listeners) listener();
  };
  let target: Promise<ShareStore> | null = store
    ? Promise.resolve(store)
    : null;
  const storeOf = () =>
    (target ??= (async () => {
      const upload = await import("../../http/terminal-upload");
      return {
        // The real folder: a copy's path holds no link to follow.
        root: upload.localUploadRoot(await realpath(tmpdir())),
        maxBytes: upload.terminalUploadMaxBytes(),
        retentionMs: upload.terminalUploadRetentionHours() * 60 * 60 * 1000,
        now: () => kernel.clock.now(),
      };
    })());
  const agentsPort = () => {
    const agents = kernel.storage.agents;
    if (!agents) throw new ShareRefusal("World's agent records are not open");
    return agents;
  };
  const all = () => {
    const agents = kernel.storage.agents;
    if (!agents) return [];
    return [...agents.savedShares()].flatMap(([agent, shares]) =>
      shares.map((share) => ({ agent, share })),
    );
  };
  /** The one live agent seated in that terminal now, or null. */
  const seated = (connection_id: string, terminal_id: string) => {
    const found = kernel.storage.agents
      ?.list()
      .filter(
        (record) =>
          record.seat?.connection_id === connection_id &&
          record.seat?.terminal_id === terminal_id,
      );
    return found?.length === 1 ? found[0]!.id : null;
  };
  /**
   * The seat a share is for, checked before any file is opened: a local
   * runtime at exactly this generation and the agent seated there now.
   */
  const admit = (
    connection_id: string,
    generation: number,
    terminal_id: string,
  ): Seat => {
    const local = localConnection(kernel, connection_id, generation);
    if (local === null) throw new ShareRefusal(MOVED);
    if (!local) throw new ShareRefusal(REMOTE);
    const agent = seated(connection_id, terminal_id);
    if (!agent) throw new ShareRefusal(UNSEATED);
    return { connection_id, generation, terminal_id, agent };
  };
  const admitActor = (actor: CliActor) => {
    if (
      !actor.verified ||
      !actor.connection_id ||
      !actor.terminal_id ||
      !Number.isSafeInteger(actor.connection_generation)
    )
      throw new ShareRefusal(UNVERIFIED);
    const local = localConnection(
      kernel,
      actor.connection_id,
      actor.connection_generation!,
    );
    if (local === false) throw new ShareRefusal(UNVERIFIED);
    return admit(
      actor.connection_id,
      actor.connection_generation!,
      actor.terminal_id,
    );
  };
  /** Whether the admitted seat still holds: same runtime, same agent. */
  const holds = (seat: Seat) =>
    localConnection(kernel, seat.connection_id, seat.generation) === true &&
    seated(seat.connection_id, seat.terminal_id) === seat.agent;

  /**
   * The terminal of a pane whose agent is the given maker session now, as
   * World observes the host at exactly this generation; else null. The
   * session is fingerprinted as the Library stamps a maker, so another
   * agent in the same pane is never credited with this one's send.
   */
  const occupied = async (
    connection_id: string,
    generation: number,
    pane_id: string,
    session: string,
  ) => {
    const snapshot = await kernel.observations.worldSnapshots.snapshot();
    const host = snapshot.connections.find(
      (one) =>
        one.connection_id === connection_id &&
        one.generation === generation &&
        one.snapshot_generation === generation &&
        !one.stale &&
        one.actionable,
    );
    const row = host?.snapshot?.panes.find((one) => one.pane_id === pane_id);
    if (!row || typeof row.terminal_id !== "string") return null;
    const current = reportedSession(row);
    const listed = agentListRecord(host?.snapshot?.agents ?? [], row as never);
    if (
      !current ||
      (listed?.agent_session !== undefined &&
        JSON.stringify(reportedSession(listed)) !== JSON.stringify(current)) ||
      taskSummarySessionFingerprint(current) !== session
    )
      return null;
    return row.terminal_id;
  };

  /** Copies, then saves on the admitted agent if its seat still holds. */
  async function save(
    seat: Seat,
    paths: readonly string[],
    caption: string | null,
    by: WorldShare["by"],
    /** For a harness's own send: the maker is still the one in that pane. */
    still: () => Promise<boolean> = async () => true,
    send: WorldShareSend | null = null,
  ): Promise<ShareResult> {
    if (!paths.length) throw new ShareRefusal("name at least one file");
    if (paths.length > SHARE_FILES_LIMIT)
      throw new ShareRefusal(
        `share at most ${SHARE_FILES_LIMIT} files at a time`,
      );
    caption = oneLine(caption);
    const into = await storeOf();
    const copies: StoredCopy[] = [];
    let written;
    try {
      for (const path of paths) copies.push(await copySharedFile(path, into));
      if (!holds(seat) || !(await still()) || !holds(seat))
        throw new ShareRefusal(MOVED);
      const at = into.now();
      const records: AgentShare[] = copies.map((copy) => ({
        id: copy.id,
        name: copy.name,
        size: copy.size,
        type: copy.type,
        kind: copy.kind,
        caption,
        by,
        send,
        shared_at: at,
        expires_at: at + into.retentionMs,
        connection_id: seat.connection_id,
        terminal_id: seat.terminal_id,
        stored: copy.stored,
        stored_id: copy.stored_id,
        source: copy.source,
      }));
      // Saved only while that agent is still the one seated there.
      written = await agentsPort().saveShares({
        connection_id: seat.connection_id,
        terminal_id: seat.terminal_id,
        agent: seat.agent,
        shares: records,
      });
      if (written.full)
        throw new ShareRefusal(
          `this agent already has ${AGENT_SHARE_LIMIT} shared files that have not expired; share again once older ones expire`,
        );
      if (written.agent !== seat.agent) throw new ShareRefusal(MOVED);
    } catch (error) {
      await removeCopies(copies);
      throw error;
    }
    changed();
    const now = kernel.clock.now();
    return {
      agent_id: seat.agent,
      shares: written.shares
        .filter((record) => copies.some((copy) => copy.id === record.id))
        .map((record) => ({
          ...published(seat.agent, record, now),
          url: linkOf(record.id),
        })),
    };
  }

  const sendKey = (id: string, madeAt: string | null) => `${id}\0${madeAt}`;
  /** Sends being copied now, so one send is never copied twice at once. */
  const landing = new Set<string>();
  /** Whether World already shows this send in Chat as a share. */
  const landed = (sent: ShelvedArtefact) =>
    shareOfSend(
      all().map(({ share }) => share),
      sent,
    ) !== null;

  /**
   * Copies a harness's own send (the Library's `native_send` record, read
   * on this computer at exactly its generation) for the agent that made it,
   * only while that agent is the one seated in its pane: the owner's Share
   * to Chat, or the send landing by the owner's setting (#1983).
   */
  async function adoptSend(
    sent: ShelvedArtefact,
    generation: number,
    by: WorldShare["by"],
  ) {
    const connection = sent.made_by.connection_id;
    const pane = sent.made_by.pane_id;
    const maker = sent.made_by.session;
    if (sent.where.type !== "file" || !maker)
      throw new ShareRefusal(
        "World can't tell which agent sent this file; ask the agent to run herdr-world share",
      );
    const key = sendKey(sent.id, sent.made_at);
    if (landing.has(key) || (sent.made_at && landed(sent)))
      throw new ShareRefusal("World already shows this file in Chat");
    landing.add(key);
    try {
      const terminal = await occupied(connection, generation, pane, maker);
      if (!terminal)
        throw new ShareRefusal(
          "The agent that sent this file is no longer in that pane; nothing was shared",
        );
      return await save(
        admit(connection, generation, terminal),
        [sent.where.path],
        sent.caption ?? null,
        by,
        async () =>
          (await occupied(connection, generation, pane, maker)) === terminal,
        sent.made_at ? { artefact: sent.id, made_at: sent.made_at } : null,
      );
    } finally {
      landing.delete(key);
    }
  }
  /** Sends World tried to land and could not verify; they wait for the owner. */
  const refused = new Set<string>();
  const landsInChat = async () =>
    parseChatNativeSends(
      (await kernel.settings.read()).ui[CHAT_NATIVE_SENDS_SETTING_KEY],
    ) === "chat";

  /**
   * With the owner's setting on, each recent send on a shelf World read
   * lands in Chat as a share, if World verifies the agent that made it: a
   * running agent on this computer, seated in that pane now with the same
   * session. Any other send keeps its Share to Chat card (#1983).
   */
  async function landSends(shelf: ArtefactShelf) {
    const now = kernel.clock.now();
    const recent = shelf.artefacts.filter((sent) => {
      const at = sent.made_at ? Date.parse(sent.made_at) : Number.NaN;
      return (
        sent.evidence === "native_send" &&
        sent.gone_maker === null &&
        sent.exists !== false &&
        sent.where.type === "file" &&
        sent.made_by.session &&
        sent.made_by.connection_id === shelf.connection_id &&
        Number.isFinite(at) &&
        Math.abs(now - at) <= CHAT_NATIVE_SEND_WINDOW_MS &&
        !refused.has(sendKey(sent.id, sent.made_at)) &&
        !landing.has(sendKey(sent.id, sent.made_at)) &&
        !landed(sent)
      );
    });
    if (
      !recent.length ||
      stopped ||
      localConnection(
        kernel,
        shelf.connection_id,
        shelf.connection_generation,
      ) !== true ||
      !(await landsInChat().catch(() => false))
    )
      return;
    for (const sent of recent) {
      try {
        // The generation the shelf was read at: only it is ever asked about.
        await adoptSend(sent, shelf.connection_generation, "agent");
      } catch (error) {
        refused.add(sendKey(sent.id, sent.made_at));
        while (refused.size > 256)
          refused.delete(refused.values().next().value!);
        kernel.logger.warn(
          `A harness's own send waits for Share to Chat: ${(error as Error).message}`,
        );
      }
    }
  }
  // The read is not held up by the copies; the promise is for tests.
  const unlisten = shelf.onListed((read) =>
    landSends(read).catch((error) =>
      kernel.logger.warn(
        `World could not land a harness's own send in Chat: ${(error as Error).message}`,
      ),
    ),
  );

  /**
   * While the setting is on, World reads each local host's shelf once a
   * minute (with the store's schedule), so a send lands even when no Chat
   * is open; a Chat or Library read lands it sooner.
   */
  let reading: Promise<void> | null = null;
  const readShelves = async () => {
    if (!(await landsInChat().catch(() => false))) return;
    const hosts = [
      ...(kernel.connections()?.list() ?? []),
      ...(kernel.core()?.list() ?? []),
    ];
    for (const host of hosts) {
      if (stopped) return;
      if (localConnection(kernel, host.id, host.generation) !== true) continue;
      // A host that is not ready, or moved meanwhile, is read next time.
      await shelf.list(host.id, host.generation).catch(() => undefined);
    }
  };

  /**
   * World's own schedule for the store: the retention sweep at start and
   * every hour (or retention) whether or not any runtime uploads, and a new
   * publication when a copy expires, at most a minute late.
   */
  let timer: { cancel(): void } | null = null;
  let stopped = false;
  let nextSweep = 0;
  let expiredKey = "";
  const expiredNow = (now: number) =>
    all()
      .filter(({ share }) => now >= share.expires_at)
      .map(({ share }) => share.id)
      .sort()
      .join(" ");
  const tick = async () => {
    timer = null;
    if (stopped) return;
    const into = await storeOf();
    const now = kernel.clock.now();
    if (now >= nextSweep) {
      nextSweep = now + Math.min(into.retentionMs, 60 * 60 * 1000);
      await sweepUploads(into).catch((error) =>
        kernel.logger.warn(
          `World could not clear expired shared files: ${(error as Error).message}`,
        ),
      );
    }
    const expired = expiredNow(now);
    if (expired !== expiredKey) {
      expiredKey = expired;
      changed();
    }
    reading ??= readShelves().finally(() => {
      reading = null;
    });
    const nextExpiry = Math.min(
      ...all()
        .map(({ share }) => share.expires_at)
        .filter((at) => at > now),
    );
    if (stopped || !kernel.scheduler) return;
    const wake = kernel.scheduler.schedule(
      () => void tick(),
      Math.min(60_000, Math.max(0, Math.min(nextSweep, nextExpiry) - now)),
    );
    wake.unref?.();
    timer = wake;
  };

  const api: SharesService = {
    async share(actor, paths, caption) {
      const seat = admitActor(actor);
      return save(seat, paths, cleanCaption(caption), "agent");
    },
    list(actor) {
      let seat;
      try {
        seat = admitActor(actor);
      } catch (error) {
        if ((error as Error).message === UNSEATED) return [];
        throw error;
      }
      const now = kernel.clock.now();
      return (agentsPort().savedShares().get(seat.agent) ?? []).map(
        (share) => ({
          ...published(seat.agent, share, now),
          source: share.source,
          url: linkOf(share.id),
        }),
      );
    },
    published: () => {
      const now = kernel.clock.now();
      return all()
        .map(({ agent, share }) => published(agent, share, now))
        .sort((a, b) => b.shared_at - a.shared_at || (a.id < b.id ? 1 : -1));
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async copy(id) {
      if (!SHARE_ID.test(id)) return "missing";
      const found = all().find((entry) => entry.share.id === id);
      if (!found) return "missing";
      const { share } = found;
      if (kernel.clock.now() >= share.expires_at) return "expired";
      const opened = await openStoredCopy(
        share.stored,
        share.stored_id,
        (await storeOf()).root,
      );
      return opened ? { share, ...opened } : "gone";
    },
  };

  return {
    api,
    listening: (listened) => {
      port = listened;
      if (!timer && !stopped) void tick();
    },
    stop: {
      quiesce: () => {
        stopped = true;
        unlisten();
        timer?.cancel();
        timer = null;
      },
    },
    rpc: {
      /**
       * The owner's Share to Chat on a file a harness's own send-file tool
       * named: only the send Chat showed (the Library's `sent` record on
       * that exact connection and generation, with the caption and time the
       * card showed), on this computer, for the agent seated in that pane.
       */
      "world.shares.adopt": async ({ id, params, sendReply, sendError }) => {
        try {
          const p = (params ?? {}) as Record<string, unknown>;
          const connection = p.connection_id;
          const generation = p.connection_generation;
          const pane = p.pane_id;
          const path = p.path;
          const caption = p.caption ?? null;
          const madeAt = p.made_at ?? null;
          const maker = p.maker_session;
          if (
            typeof connection !== "string" ||
            !connection ||
            typeof generation !== "number" ||
            !Number.isSafeInteger(generation) ||
            typeof pane !== "string" ||
            !pane ||
            typeof path !== "string" ||
            !path ||
            (caption !== null && typeof caption !== "string") ||
            (madeAt !== null && typeof madeAt !== "string")
          )
            throw new ShareRefusal(
              "A connection, its generation, the pane and the file are required",
            );
          if (typeof maker !== "string" || !SESSION.test(maker))
            throw new ShareRefusal(
              "World can't tell which agent sent this file; ask the agent to run herdr-world share",
            );
          const local = localConnection(kernel, connection, generation);
          if (local === null)
            throw new ShareRefusal(
              "That host changed or went offline; open Chat again",
            );
          if (!local) throw new ShareRefusal(REMOTE);
          const { artefacts } = await shelf.list(connection, generation);
          const sent = artefacts.find(
            (artefact) =>
              artefact.evidence === "native_send" &&
              artefact.gone_maker === null &&
              artefact.made_by.pane_id === pane &&
              artefact.made_by.session === maker &&
              artefact.where.type === "file" &&
              artefact.where.path === path,
          );
          if (!sent)
            throw new ShareRefusal(
              "World found no send-file call for this file in that agent's conversation",
            );
          // A later send or change of the file never stands in for this one.
          if ((sent.caption ?? null) !== caption || sent.made_at !== madeAt)
            throw new ShareRefusal(
              "The agent sent or changed this file again since Chat showed it; share it from its newest card",
            );
          sendReply(
            { id, result: await adoptSend(sent, generation, "owner") },
            "world-shares",
          );
        } catch (error) {
          sendError("world-shares-error", error);
        }
      },
    },
  };
}

export const feature = defineFeature({
  id: sharesKey,
  capability: "world-surfaces/chat",
  requires: [artefactsKey],
  verbs: sharesVerbs,
  create: (kernel, get) => createShares(kernel, get),
});
