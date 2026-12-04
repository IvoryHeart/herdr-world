/**
 * Agents' quests for Town's desks and Board's cards, from the service's quest
 * read model (`agent_quest.list`). Each read is qualified by the leaf's own
 * connection and runtime generation, one call per connection.
 */

import { useEffect, useState, useSyncExternalStore } from "react";
import { clock, type Clock } from "../clock";
import { bridge, type ConnectionClient } from "../api";
import type { AgentQuest, Quest } from "../../../server/src/agent/quest";
import type { AgentUsageStop } from "../../../shared/usageStop";
import {
  parseAgentArtefact,
  type AgentArtefact,
} from "../../../shared/agentArtefacts";
import { deskClient } from "./handoffs";
import type { WorldLeafObject } from "./worldObject";

export type { Quest };

/** How often quests are reread while an agent is working. */
export const QUEST_REFRESH_MS = 15_000;
/**
 * How often an idle agent's artefacts are rechecked, so a new link or a
 * deleted file shows within a minute.
 */
const ARTEFACT_REFRESH_MS = 30_000;
/**
 * The least time between reads. Statuses can flip many times a second in a
 * busy World; each flip asks for a read, and they share one.
 */
export const QUEST_MIN_GAP_MS = 5_000;
/** The most agents one read asks about. */
export const QUEST_PANE_LIMIT = 200;

const EMPTY: ReadonlyMap<string, Quest> = new Map();
const NO_STOPS: ReadonlyMap<string, AgentUsageStop> = new Map();
const NO_ARTEFACTS: ReadonlyMap<string, readonly AgentArtefact[]> = new Map();

/** What a desk read gives each agent: its quest and its usage-limit stop. */
export type AgentDeskReads = {
  quests: ReadonlyMap<string, Quest>;
  /** Agents stopped on a usage limit, by leaf ID (see shared/usageStop.ts). */
  stops: ReadonlyMap<string, AgentUsageStop>;
  /** What each agent made, newest first, by leaf ID (shared/agentArtefacts.ts). */
  artefacts: ReadonlyMap<string, readonly AgentArtefact[]>;
};
const EMPTY_READS: AgentDeskReads = {
  quests: EMPTY,
  stops: NO_STOPS,
  artefacts: NO_ARTEFACTS,
};

export const QUEST_SOURCE_LABELS: Record<Quest["source"], string> = {
  todo: "Checklist",
  plan: "Plan",
  goal: "Goal",
  loop: "Loop",
};

/** A short progress label: "2/5", "Loop ×3", or the source's name. */
export function questProgressText(quest: Quest) {
  if (quest.progress.total > 0)
    return `${quest.progress.done}/${quest.progress.total}`;
  if (quest.source === "loop" && quest.iterations)
    return `Loop ×${quest.iterations}`;
  return QUEST_SOURCE_LABELS[quest.source];
}

/** What Town's pennant shows for a quest. */
export function questMark(quest: Quest) {
  return {
    title: quest.title,
    progress: questProgressText(quest),
    done: quest.progress.done,
    total: quest.progress.total,
    status: quest.status,
  };
}

/** The step the agent is on: the active one, else the first not done. */
export function questCurrentStep(quest: Quest) {
  return (
    quest.steps.find((step) => step.status === "active") ??
    quest.steps.find((step) => step.status !== "done") ??
    null
  );
}

const leafClient = (leaf: WorldLeafObject): ConnectionClient | null =>
  deskClient(
    (candidate: WorldLeafObject) =>
      bridge.connection(candidate.connectionId, candidate.generation),
    leaf,
  );

/** A shown quest or usage-limit stop and the session it was read from. */
type ShownQuest = {
  quest: Quest | null;
  stop: AgentUsageStop | null;
  artefacts: readonly AgentArtefact[];
  /** The service's fingerprint of the session, when it binds one. */
  session: string | null;
  /** The World's fingerprint of the pane's session when it was read. */
  leafSession: string | undefined;
};

/**
 * Quest reads for a set of agents, without React. Reads may overlap: only
 * the latest one started is applied, so a slow earlier answer never
 * replaces a newer one. A pane that cannot be read just now keeps its last
 * quest only while it is still the same session; a pane reused by another
 * session never shows the previous one's quest.
 */
export class AgentQuestReads {
  private started = 0;
  private shown: ReadonlyMap<string, ShownQuest> = new Map();
  private unanswered: ReadonlySet<string> = new Set();

  constructor(
    private readonly clientFor: (
      leaf: WorldLeafObject,
    ) => ConnectionClient | null = leafClient,
  ) {}

  quests(): ReadonlyMap<string, Quest> {
    return new Map(
      [...this.shown].flatMap(([id, shown]) =>
        shown.quest ? [[id, shown.quest] as const] : [],
      ),
    );
  }

  /** Agents whose session ends with a usage-limit stop, by leaf ID. */
  stops(): ReadonlyMap<string, AgentUsageStop> {
    return new Map(
      [...this.shown].flatMap(([id, shown]) =>
        shown.stop ? [[id, shown.stop] as const] : [],
      ),
    );
  }

  /** What each agent made, by leaf ID; agents with none are left out. */
  artefacts(): ReadonlyMap<string, readonly AgentArtefact[]> {
    return new Map(
      [...this.shown].flatMap(([id, shown]) =>
        shown.artefacts.length ? [[id, shown.artefacts] as const] : [],
      ),
    );
  }

  /** The agents the last applied read could not get an answer for. */
  missed(): ReadonlySet<string> {
    return this.unanswered;
  }

  /** Whether the agent shows something it made, worth rechecking. */
  made(id: string) {
    return Boolean(this.shown.get(id)?.artefacts.length);
  }

  /**
   * Forget the agents that are no longer among the given IDs, without a
   * read. Resolves to whether anything shown went.
   */
  retain(ids: ReadonlySet<string>) {
    const kept = [...this.shown].filter(([id]) => ids.has(id));
    if (kept.length === this.shown.size) return false;
    this.shown = new Map(kept);
    return true;
  }

  /**
   * Read the first QUEST_PANE_LIMIT agents among the leaves. Resolves to
   * whether the shown quests changed and whether one of the agents is
   * working, or null when a later read started meanwhile.
   */
  async read(
    leaves: readonly WorldLeafObject[],
    /**
     * The leaf IDs to ask about; the other leaves keep what they show.
     * Without it every agent is asked.
     */
    only?: ReadonlySet<string>,
  ): Promise<{
    changed: boolean;
    working: boolean;
    /** Some agent made artefacts, whose presence is worth rechecking. */
    artefacts?: true;
  } | null> {
    const sequence = ++this.started;
    let working = false;
    // One call per connection and runtime generation, its client resolved
    // once: every leaf in a group shares it.
    const groups = new Map<
      string,
      { client: ConnectionClient; group: WorldLeafObject[] }
    >();
    const refused = new Set<string>();
    const prior = this.shown;
    const next = new Map<string, ShownQuest>();
    const missed = new Set<string>();
    let asked = 0;
    for (const leaf of leaves) {
      // Herdr and herdr-core connections both answer the desk read.
      if (leaf.kind !== "agent") continue;
      if (asked++ >= QUEST_PANE_LIMIT) break;
      if (leaf.status === "working") working = true;
      if (only && !only.has(leaf.id)) {
        const last = prior.get(leaf.id);
        if (last) next.set(leaf.id, last);
        continue;
      }
      const key = `${leaf.connectionId}\0${leaf.generation}`;
      const entry = groups.get(key);
      if (entry) {
        entry.group.push(leaf);
        continue;
      }
      const client = refused.has(key) ? null : this.clientFor(leaf);
      if (client) groups.set(key, { client, group: [leaf] });
      else {
        refused.add(key);
        missed.add(leaf.id);
      }
    }
    // Without an answer, the last quest stays only for the same session:
    // the World's fingerprint must not have changed, and the service's
    // (when it gives one) must match the one the quest was read from.
    const keep = (leaf: WorldLeafObject, session?: string | null) => {
      const last = prior.get(leaf.id);
      if (!last || last.leafSession !== leaf.agentSessionFingerprint) return;
      const same = session
        ? session === last.session
        : last.leafSession !== undefined;
      if (same) next.set(leaf.id, last);
    };
    await Promise.all(
      [...groups.values()].map(async ({ client, group }) => {
        try {
          const reply = (await client.call(
            "agent_quest.list",
            { pane_ids: group.map((leaf) => leaf.pane.pane_id) },
            8_000,
          )) as { quests?: AgentQuest[] } | null;
          if (!client.isCurrent()) {
            group.forEach((leaf) => missed.add(leaf.id));
            return;
          }
          if (!Array.isArray(reply?.quests)) {
            group.forEach((leaf) => {
              keep(leaf);
              missed.add(leaf.id);
            });
            return;
          }
          const byPane = new Map(
            reply.quests.map((entry) => [entry.pane_id, entry]),
          );
          for (const leaf of group) {
            const entry = byPane.get(leaf.pane.pane_id);
            const artefacts = Array.isArray(entry?.artefacts)
              ? entry.artefacts.flatMap((value) => {
                  const artefact = parseAgentArtefact(value);
                  return artefact ? [artefact] : [];
                })
              : [];
            if (!entry) keep(leaf);
            else if (entry.read_failed) keep(leaf, entry.session_fingerprint);
            else if (
              (entry.quest || entry.usage_stop || artefacts.length) &&
              entry.session_binding !== "guessed"
            )
              next.set(leaf.id, {
                quest: entry.quest,
                stop: entry.usage_stop ?? null,
                artefacts,
                session: entry.session_fingerprint ?? null,
                leafSession: leaf.agentSessionFingerprint,
              });
          }
        } catch {
          group.forEach((leaf) => {
            keep(leaf);
            missed.add(leaf.id);
          });
        }
      }),
    );
    if (sequence !== this.started) return null;
    const shownOf = (shown: ReadonlyMap<string, ShownQuest>) =>
      JSON.stringify(
        [...shown].map(([id, { quest, stop, artefacts }]) => [
          id,
          quest,
          stop,
          artefacts,
        ]),
      );
    const changed = shownOf(prior) !== shownOf(next);
    this.shown = next;
    this.unanswered = missed;
    return {
      changed,
      working,
      ...([...next.values()].some((shown) => shown.artefacts.length)
        ? { artefacts: true }
        : {}),
    };
  }
}

/** The page's visibility, which a desk reader follows. */
type DeskPage = {
  hidden(): boolean;
  /** Calls back when the page is shown again; returns the unsubscribe. */
  onShown(callback: () => void): () => void;
};

const documentPage: DeskPage = {
  hidden: () => globalThis.document?.visibilityState === "hidden",
  onShown(callback) {
    const document = globalThis.document;
    if (!document) return () => {};
    const shown = () => {
      if (document.visibilityState === "visible") callback();
    };
    document.addEventListener("visibilitychange", shown);
    return () => document.removeEventListener("visibilitychange", shown);
  },
};

/** What identifies an agent's desk read: a change here asks again. */
const deskKey = (leaf: WorldLeafObject) =>
  [
    leaf.connectionId,
    leaf.generation,
    leaf.pane.pane_id ?? leaf.terminalId,
    leaf.agentSessionFingerprint ?? "",
    leaf.status,
  ].join("\0");

/**
 * The page's one desk reader (#1668). Every view that shows quests, usage
 * stops or artefacts subscribes with its leaves; the reader reads their
 * union and shares one answer. A sweep asks only about the agents whose
 * pane, session or status changed since they were last read, once per
 * change, at most once per QUEST_MIN_GAP_MS; a working agent is asked again
 * every QUEST_REFRESH_MS and one that made something every
 * ARTEFACT_REFRESH_MS. A hidden page reads nothing until it is shown again.
 * Exported for its tests; views use useAgentDeskReads.
 * @internal
 */
export class AgentDeskReader {
  private readonly views = new Map<symbol, readonly WorldLeafObject[]>();
  private readonly listeners = new Set<() => void>();
  /**
   * The key each agent was last read with, when, and whether the read went
   * unanswered (offline host, stale client), by leaf ID.
   */
  private readonly seen = new Map<
    string,
    { key: string; at: number; missed: boolean }
  >();
  /**
   * The key each agent was last shown with, and the agents whose key changed
   * since their last read began. A turn that ends within the gap returns to
   * the key it was read with, yet its quest, artefacts or stop may have
   * changed, so the transition itself is asked about.
   */
  private readonly observed = new Map<string, string>();
  private readonly changed = new Set<string>();
  private shown: AgentDeskReads = EMPTY_READS;
  private timer: number | undefined;
  private reading: Promise<void> | null = null;
  private lastRead = Number.NEGATIVE_INFINITY;
  private stopShown: (() => void) | null = null;

  constructor(
    private readonly reads = new AgentQuestReads(),
    private readonly time: Pick<
      Clock,
      "now" | "setTimeout" | "clearTimeout"
    > = clock,
    private readonly page: DeskPage = documentPage,
  ) {}

  /** The shared answer; the same object until something shown changes. */
  current = () => this.shown;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** A view shows these leaves (replacing what it showed before). */
  show(view: symbol, leaves: readonly WorldLeafObject[]) {
    if (!this.views.size)
      this.stopShown = this.page.onShown(() => this.wake(true));
    this.views.set(view, leaves);
    this.wake(false);
  }

  /** A view no longer shows anything. */
  leave(view: symbol) {
    if (!this.views.delete(view) || this.views.size) return;
    this.stopShown?.();
    this.stopShown = null;
    if (this.timer !== undefined) this.time.clearTimeout(this.timer);
    this.timer = undefined;
  }

  /** The agents the views show, without repeats, first ones first. */
  private agents() {
    const agents = new Map<string, WorldLeafObject>();
    for (const leaves of this.views.values())
      for (const leaf of leaves) {
        if (leaf.kind !== "agent" || agents.has(leaf.id)) continue;
        agents.set(leaf.id, leaf);
        if (agents.size >= QUEST_PANE_LIMIT) return [...agents.values()];
      }
    return [...agents.values()];
  }

  /** The agents to ask now, and when the next one comes due. */
  private due(agents: readonly WorldLeafObject[], now: number) {
    const ask = new Set<string>();
    let next = Number.POSITIVE_INFINITY;
    for (const leaf of agents) {
      const last = this.seen.get(leaf.id);
      if (!last || last.key !== deskKey(leaf) || this.changed.has(leaf.id)) {
        ask.add(leaf.id);
        continue;
      }
      // An unanswered agent is asked again at the working pace.
      const every =
        last.missed || leaf.status === "working"
          ? QUEST_REFRESH_MS
          : this.reads.made(leaf.id)
            ? ARTEFACT_REFRESH_MS
            : null;
      if (every === null) continue;
      if (last.at + every <= now) ask.add(leaf.id);
      else next = Math.min(next, last.at + every);
    }
    return { ask, next };
  }

  private publish() {
    this.shown = {
      quests: this.reads.quests(),
      stops: this.reads.stops(),
      artefacts: this.reads.artefacts(),
    };
    for (const listener of this.listeners) listener();
  }

  /**
   * Plan the next sweep. Agents that went drop at once; a changed agent is
   * asked as soon as the gap allows; otherwise the reader sleeps until the
   * next refresh comes due.
   */
  private wake(shownAgain: boolean) {
    if (!this.views.size) return;
    const agents = this.agents();
    const ids = new Set(agents.map((leaf) => leaf.id));
    for (const id of this.seen.keys()) if (!ids.has(id)) this.seen.delete(id);
    for (const id of this.observed.keys())
      if (!ids.has(id)) {
        this.observed.delete(id);
        this.changed.delete(id);
      }
    for (const leaf of agents) {
      const key = deskKey(leaf);
      const before = this.observed.get(leaf.id);
      if (before !== undefined && before !== key) this.changed.add(leaf.id);
      this.observed.set(leaf.id, key);
    }
    if (this.reads.retain(ids)) this.publish();
    if (this.reading) return;
    if (this.timer !== undefined) this.time.clearTimeout(this.timer);
    this.timer = undefined;
    if (this.page.hidden()) return;
    const now = this.time.now();
    const { ask, next } = this.due(agents, now);
    const gap = shownAgain ? now : this.lastRead + QUEST_MIN_GAP_MS;
    const at = Math.max(ask.size ? now : next, gap);
    if (!Number.isFinite(at)) return;
    if (at <= now) this.reading = this.sweep();
    else this.timer = this.time.setTimeout(() => this.wake(false), at - now);
  }

  /** @internal Resolves when the sweep under way (if any) has finished. */
  async settled() {
    while (this.reading) await this.reading;
  }

  private async sweep() {
    const agents = this.agents();
    const started = this.time.now();
    const { ask } = this.due(agents, started);
    this.lastRead = started;
    const keys = new Map(agents.map((leaf) => [leaf.id, deskKey(leaf)]));
    // This read covers the transitions seen so far; later ones ask again.
    const covered = [...ask].filter((id) => this.changed.delete(id));
    const result = await this.reads.read(agents, ask);
    this.reading = null;
    if (!result) for (const id of covered) this.changed.add(id);
    if (result) {
      const missed = this.reads.missed();
      for (const id of ask) {
        const key = keys.get(id);
        if (key !== undefined)
          this.seen.set(id, { key, at: started, missed: missed.has(id) });
      }
      if (result.changed) this.publish();
    }
    this.wake(false);
  }
}

let pageReader: AgentDeskReader | null = null;

/**
 * Quests by leaf ID for the given agents. An agent is read again when its
 * pane, session or status changes (at most once per QUEST_MIN_GAP_MS for the
 * page), and every QUEST_REFRESH_MS while it works (checklists change
 * mid-turn). A
 * read asks for the first QUEST_PANE_LIMIT agents only: a dense World has
 * millions of panes, and render does no work per leaf. A session found only
 * by guessing from the pane's folder may be another agent's, so it shows no
 * quest.
 */
export function useAgentQuests(
  leaves: readonly WorldLeafObject[],
  active = true,
): ReadonlyMap<string, Quest> {
  return useAgentDeskReads(leaves, active).quests;
}

/**
 * Quests, usage-limit stops and artefacts by leaf ID, from the page's one
 * desk reader (AgentDeskReader), shared by every view that calls it: an
 * agent that stops on its limit changes status, which reads it again.
 */
export function useAgentDeskReads(
  leaves: readonly WorldLeafObject[],
  active = true,
): AgentDeskReads {
  pageReader ??= new AgentDeskReader();
  const reader = pageReader;
  const shown = useSyncExternalStore(reader.subscribe, reader.current);
  const [view] = useState(() => Symbol("desk reads"));
  useEffect(() => {
    if (!active) return;
    reader.show(view, leaves);
  }, [reader, view, leaves, active]);
  useEffect(() => {
    if (!active) return;
    return () => reader.leave(view);
  }, [reader, view, active]);
  return active ? shown : EMPTY_READS;
}
