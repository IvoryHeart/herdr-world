import {
  PUBLISHED_SHARE_LIMIT,
  SHARE_CAPTION_LIMIT,
  SHARE_FILES_LIMIT,
  SHARE_ID,
  WORLD_SHARE_PATH,
  type WorldShare,
} from "../../../../shared/worldShares";
import type { AgentShare } from "../../storage/agent-shares";
import type { CliActor } from "../../world/world-ledger";
import { artefactsKey } from "../artefacts/register";
import { worldOrigin } from "../open/register";
import { defineFeature, featureKey, type FeatureKernel } from "../contract";
import {
  copySharedFile,
  removeCopies,
  ShareRefusal,
  storedCopy,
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
  state: "shared" | "expired";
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
  /** The calling agent's shares, newest first. */
  list(actor: CliActor): ShareListEntry[];
  /** Live agents' shares as World publishes them (`shares`), newest first. */
  published(): WorldShare[];
  /** Calls `listener` when a share is saved. */
  onChange(listener: () => void): () => void;
  /**
   * The live copy of an explicitly shared file, by its ID: never a path, and
   * only while it has not expired. `serve.ts` answers the request with it.
   */
  copy(
    id: string,
  ): Promise<{ share: AgentShare; size: number } | "missing" | "expired">;
};

export const sharesKey = featureKey<SharesService>("shares");

const published = (agent: string, share: AgentShare): WorldShare => ({
  id: share.id,
  agent_id: agent,
  name: share.name,
  size: share.size,
  type: share.type,
  kind: share.kind,
  caption: share.caption,
  by: share.by,
  shared_at: share.shared_at,
  expires_at: share.expires_at,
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

/** Whether a connection's runtime runs on this machine (World can read its files). */
function localConnection(
  kernel: FeatureKernel,
  connectionId: string,
  generation?: number,
): boolean | null {
  const tui = kernel.connections();
  if (tui.has(connectionId)) {
    const lease = tui.readyRuntimeLease(connectionId);
    if (!lease?.isCurrent()) return null;
    if (generation !== undefined && lease.generation !== generation)
      return null;
    return !(lease.runtime as { sshHost?(): string | undefined }).sshHost?.();
  }
  const core = kernel.core();
  if (!core.has(connectionId)) return null;
  const lease = core.readyRuntimeLease(connectionId);
  if (!lease?.isCurrent()) return null;
  if (generation !== undefined && lease.generation !== generation) return null;
  return (lease.runtime as { local?: boolean }).local === true;
}

const REMOTE =
  "World runs on another computer than this agent, and World copies shared files only from its own computer; open the file in Files instead";

/**
 * `herdr-world share` and the owner's Share to Chat (#1837): copies of the
 * named files in World's upload store, recorded on the agent and published
 * as `shares`. Every view reads that publication; nothing here reads or
 * serves a file nobody named.
 */
export const feature = defineFeature({
  id: sharesKey,
  capability: "world-surfaces/chat",
  requires: [artefactsKey],
  verbs: sharesVerbs,
  create(kernel, get) {
    const shelf = get(artefactsKey);
    let port: number | null = null;
    /** The copy's link on this World (it opens behind World's login). */
    const linkOf = (id: string) =>
      `${worldOrigin(kernel.config, port)}${WORLD_SHARE_PATH}${id}`;
    const listeners = new Set<() => void>();
    const changed = () => {
      for (const listener of listeners) listener();
    };
    let store: ShareStore | null = null;
    const storeOf = async (): Promise<ShareStore> => {
      if (store) return store;
      const upload = await import("../../http/terminal-upload");
      store = {
        root: upload.localUploadRoot(),
        maxBytes: upload.terminalUploadMaxBytes(),
        retentionMs: upload.terminalUploadRetentionHours() * 60 * 60 * 1000,
        now: () => kernel.clock.now(),
      };
      return store;
    };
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

    /** Copies, then saves on the agent seated in that terminal. */
    async function save(
      seat: { connection_id: string; terminal_id: string },
      paths: readonly string[],
      caption: string | null,
      by: WorldShare["by"],
    ): Promise<ShareResult> {
      if (!paths.length) throw new ShareRefusal("name at least one file");
      if (paths.length > SHARE_FILES_LIMIT)
        throw new ShareRefusal(
          `share at most ${SHARE_FILES_LIMIT} files at a time`,
        );
      const target = await storeOf();
      const copies: StoredCopy[] = [];
      try {
        for (const path of paths)
          copies.push(await copySharedFile(path, target));
      } catch (error) {
        await removeCopies(copies);
        throw error;
      }
      const at = target.now();
      const records: AgentShare[] = copies.map((copy) => ({
        id: copy.id,
        name: copy.name,
        size: copy.size,
        type: copy.type,
        kind: copy.kind,
        caption,
        by,
        shared_at: at,
        expires_at: at + target.retentionMs,
        connection_id: seat.connection_id,
        terminal_id: seat.terminal_id,
        stored: copy.stored,
        source: copy.source,
      }));
      let written;
      try {
        written = await agentsPort().saveShares({
          connection_id: seat.connection_id,
          terminal_id: seat.terminal_id,
          shares: records,
        });
      } catch (error) {
        await removeCopies(copies);
        throw error;
      }
      if (!written.agent) {
        await removeCopies(copies);
        throw new ShareRefusal(
          "World has no agent seated in this terminal yet; share is for an agent's own files, so try again once World shows it",
        );
      }
      changed();
      const agent = written.agent;
      return {
        agent_id: agent,
        shares: records.map((record) => ({
          ...published(agent, record),
          url: linkOf(record.id),
        })),
      };
    }

    const api: SharesService = {
      async share(actor, paths, caption) {
        if (
          !actor.verified ||
          !actor.connection_id ||
          !actor.terminal_id ||
          localConnection(kernel, actor.connection_id) !== true
        )
          throw new ShareRefusal(
            "World could not verify that this runs in an agent's terminal on the computer World runs on. share works only there: an agent on another computer cannot share files yet",
          );
        return save(
          {
            connection_id: actor.connection_id,
            terminal_id: actor.terminal_id,
          },
          paths,
          cleanCaption(caption),
          "agent",
        );
      },
      list(actor) {
        if (!actor.verified || !actor.connection_id || !actor.terminal_id)
          throw new ShareRefusal(
            "World could not verify the calling agent's terminal",
          );
        const agent = kernel.storage.agents
          ?.list()
          .find(
            (record) =>
              record.seat?.connection_id === actor.connection_id &&
              record.seat?.terminal_id === actor.terminal_id,
          );
        if (!agent) return [];
        const now = kernel.clock.now();
        return (agentsPort().savedShares().get(agent.id) ?? []).map(
          (share) => ({
            ...published(agent.id, share),
            state: now < share.expires_at ? "shared" : "expired",
            source: share.source,
            url: linkOf(share.id),
          }),
        );
      },
      published: () =>
        all()
          .map(({ agent, share }) => published(agent, share))
          .sort((a, b) => b.shared_at - a.shared_at || (a.id < b.id ? 1 : -1))
          .slice(0, PUBLISHED_SHARE_LIMIT),
      onChange(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      async copy(id) {
        if (!SHARE_ID.test(id)) return "missing";
        const found = all().find((entry) => entry.share.id === id);
        if (!found) return "missing";
        const { share } = found;
        const info =
          kernel.clock.now() < share.expires_at
            ? await storedCopy(share.stored, (await storeOf()).root)
            : null;
        return info ? { share, size: info.size } : "expired";
      },
    };

    return {
      api,
      listening: (listened) => {
        port = listened;
      },
      rpc: {
        /**
         * The owner's Share to Chat on a file a harness's own send-file
         * tool named: only a file that agent's transcript shows it sent
         * (the Library's `sent` record on that exact connection and
         * generation) and only on this computer.
         */
        "world.shares.adopt": async ({ id, params, sendReply, sendError }) => {
          try {
            const p = (params ?? {}) as Record<string, unknown>;
            const connection = p.connection_id;
            const generation = p.connection_generation;
            const pane = p.pane_id;
            const path = p.path;
            if (
              typeof connection !== "string" ||
              !connection ||
              typeof generation !== "number" ||
              !Number.isSafeInteger(generation) ||
              typeof pane !== "string" ||
              !pane ||
              typeof path !== "string" ||
              !path
            )
              throw new ShareRefusal(
                "A connection, its generation, the pane and the file are required",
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
                artefact.where.type === "file" &&
                artefact.where.path === path,
            );
            if (!sent)
              throw new ShareRefusal(
                "World found no send-file call for this file in that agent's conversation",
              );
            const snapshot =
              await kernel.observations.worldSnapshots.snapshot();
            const row = snapshot.connections
              .find((one) => one.connection_id === connection)
              ?.snapshot?.panes.find((one) => one.pane_id === pane);
            const terminal =
              typeof row?.terminal_id === "string" ? row.terminal_id : null;
            if (!terminal)
              throw new ShareRefusal("World does not show that agent now");
            sendReply(
              {
                id,
                result: await save(
                  { connection_id: connection, terminal_id: terminal },
                  [path],
                  sent.caption ?? null,
                  "owner",
                ),
              },
              "world-shares",
            );
          } catch (error) {
            sendError("world-shares-error", error);
          }
        },
      },
    };
  },
});
