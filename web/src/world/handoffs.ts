import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ConnectionClient } from "../api";
import { connectionClientScopeGeneration } from "../useConnectionClient";
import {
  isLiveNode,
  type WorldLeafObject,
  type WorldObject,
} from "./worldObject";
import { useDeskWatch } from "./useDeskWatch";
import type { DeskReadNotice } from "../../../shared/deskAcquisition";
import { deskReviewStop } from "../../../shared/deskState";

/** Aggregate reads resolve the immutable owner of each observed leaf. */
export type DeskClients =
  | ConnectionClient
  | ((leaf: WorldLeafObject) => ConnectionClient);

export function deskScope(clients: DeskClients): string {
  return typeof clients === "function" ? "aggregate" : clients.connectionId;
}

export function deskClient(
  clients: DeskClients,
  leaf: WorldLeafObject,
): ConnectionClient | null {
  const client = typeof clients === "function" ? clients(leaf) : clients;
  return client.connectionId === leaf.connectionId &&
    connectionClientScopeGeneration(client) === leaf.generation &&
    client.isCurrent()
    ? client
    : null;
}

/** Coalesced host queues retain ownership while an obsolete read settles. */
export class DeskReadQueues {
  private readonly hosts = new Map<
    string,
    { running: boolean; next: (() => Promise<void>) | null }
  >();
  private active = 0;

  constructor(private readonly limit: number) {}

  enqueue(connectionId: string, read: () => Promise<void>) {
    const host = this.hosts.get(connectionId) ?? { running: false, next: null };
    host.next = read;
    this.hosts.set(connectionId, host);
    this.drain();
  }

  private drain() {
    for (const [id, host] of this.hosts) {
      if (this.active >= this.limit) break;
      if (host.running || !host.next) continue;
      const read = host.next;
      host.next = null;
      host.running = true;
      this.active += 1;
      const settled = () => {
        host.running = false;
        this.active -= 1;
        if (!host.next) this.hosts.delete(id);
        this.drain();
      };
      // Read failures are handled by the caller; settlement always frees admission.
      void Promise.resolve().then(read).then(settled, settled);
    }
  }
}

/** Mirrors the service's `TurnReceipt` (server/src/agent/turn-receipt.ts). */
export type TurnReceipt = {
  turn_id: string;
  ask: string | null;
  report: string | null;
  report_truncated?: boolean;
  started_at: string | null;
  ended_at: string | null;
  duration_ms: number | null;
  tool_calls: number;
  commands: number;
  files: string[];
  files_truncated: boolean;
};

// Receipt and screen reads are bounded; triage itself always covers every agent.
export const MAX_POLLED_AGENTS = 40;
const REFRESH_MS = 20_000;
// An idle agent hands something back only right after its turn; older idle
// sessions are history, not work waiting for review.
export const IDLE_WINDOW_MS = 12 * 60 * 60_000;

/** Every live agent in the host filter, including view-only core agents. */
export function operationalAgents(world: WorldObject): WorldLeafObject[] {
  return world.leaves.filter(
    (leaf) => leaf.kind === "agent" && isLiveNode(leaf),
  );
}

/** Agents plus already-qualified asking shells, in the Desk's existing order. */
export function deskAgents(
  world: WorldObject,
  asking: ReadonlyMap<string, unknown>,
) {
  return [
    ...operationalAgents(world),
    ...world.leaves.filter(
      (leaf) =>
        leaf.kind === "terminal" && isLiveNode(leaf) && asking.has(leaf.id),
    ),
  ];
}

const ATTENTION_ORDER: Record<string, number> = {
  blocked: 0,
  done: 1,
  working: 2,
  idle: 3,
};

/**
 * The agents whose transcripts and screens are read, most urgent first, so a
 * bounded read never hides an agent that is waiting on the operator. View-only
 * (core) agents have no transcript or screen read, so they take no slot.
 */
export function pollingTargets(
  leaves: readonly WorldLeafObject[],
  limit = MAX_POLLED_AGENTS,
): WorldLeafObject[] {
  if (limit <= 0) return [];
  const tiers = new Map<number, WorldLeafObject[]>();
  for (const leaf of leaves) {
    if (leaf.viewOnly !== undefined) continue;
    const priority = ATTENTION_ORDER[leaf.status] ?? 4;
    const tier = tiers.get(priority) ?? [];
    tier.push(leaf);
    tiers.set(priority, tier);
  }
  const admitted: WorldLeafObject[] = [];
  for (const priority of [...tiers.keys()].sort((a, b) => a - b)) {
    const hosts = deskHostGroups(tiers.get(priority)!);
    for (let round = 0; ; round += 1) {
      let found = false;
      for (const host of hosts) {
        const leaf = host[round];
        if (!leaf) continue;
        found = true;
        admitted.push(leaf);
        if (admitted.length >= limit) return admitted;
      }
      if (!found) break;
    }
  }
  return admitted;
}

/** One serial queue per owner; unrelated hosts may read concurrently. */
export function deskHostGroups(
  leaves: readonly WorldLeafObject[],
): WorldLeafObject[][] {
  const hosts = new Map<string, WorldLeafObject[]>();
  for (const leaf of leaves) {
    const group = hosts.get(leaf.connectionId) ?? [];
    group.push(leaf);
    hosts.set(leaf.connectionId, group);
  }
  return [...hosts.values()];
}

/** The agent session a receipt describes. */
export function receiptIdentity(leaf: WorldLeafObject) {
  return JSON.stringify([
    leaf.connectionId,
    leaf.generation,
    leaf.id,
    leaf.agentSessionFingerprint ?? null,
  ]);
}

export function handoffId(
  leaf: WorldLeafObject,
  stoppedAt: number | undefined,
  stopId?: string,
) {
  // Receipt coverage differs between browsers. Only shared observations name
  // the stop; later service stops or native activity must need a fresh mark.
  return JSON.stringify([
    receiptIdentity(leaf),
    deskReviewStop(stopId ?? stoppedAt, leaf.lastActivityAt),
  ]);
}

/** Changes that make a stored receipt worth fetching again. */
export function receiptTrigger(leaf: WorldLeafObject, stopId?: string) {
  return JSON.stringify([
    leaf.status,
    leaf.lastActivityAt ?? null,
    stopId ?? null,
  ]);
}

/** A stored receipt and the agent state it was read for. */
export type StoredReceipt = {
  receipt: TurnReceipt | null;
  trigger: string | null;
};

/** What the Desk knows about one agent's latest stop. */
export type ReceiptState = {
  receipt: TurnReceipt | null;
  /** Read for the agent's present state, so its stop identity can be marked. */
  current: boolean;
};

/** The stored entry after a successful read. */
export function receiptAfterRead(
  receipt: TurnReceipt | null,
  trigger: string | null,
): StoredReceipt {
  return { receipt, trigger };
}

/**
 * The stored entry after a failed read. A first read that fails (for example,
 * a harness whose sessions World cannot read) settles as "no receipt", so the
 * stop can still be marked. A failed refresh keeps the previous receipt but not
 * as current; the periodic refresh retries it, and a second failure for the
 * same state settles as no receipt.
 */
export function receiptAfterError(
  previous: StoredReceipt | undefined,
  trigger: string | null,
  failures = 1,
): StoredReceipt {
  if (!previous) return { receipt: null, trigger };
  // The stored receipt was read for this same state: the stop has not
  // changed, so keep it (and its review identity) while reads fail.
  if (previous.trigger === trigger) return previous;
  // A second failure for the same state means the agent has become
  // unreadable (for example, a rotated transcript). Settle as "no receipt" so
  // the stop can be marked under its own observed identity: reusing the last
  // receipt would give a new stop an older stop's id, and with it that stop's
  // review mark and report.
  return failures >= 2 ? { receipt: null, trigger } : previous;
}

export function receiptStateOf(
  stored: StoredReceipt | undefined,
  leaf: WorldLeafObject,
  polled: boolean,
  stopId?: string,
): ReceiptState {
  if (!polled) return { receipt: null, current: true };
  return {
    receipt: stored?.receipt ?? null,
    current:
      stored !== undefined && stored.trigger === receiptTrigger(leaf, stopId),
  };
}

function isReceipt(value: unknown): value is TurnReceipt {
  return (
    !!value &&
    typeof value === "object" &&
    typeof (value as TurnReceipt).turn_id === "string" &&
    Array.isArray((value as TurnReceipt).files)
  );
}

export function receiptEndedAt(receipt: TurnReceipt | null | undefined) {
  const ended = Date.parse(receipt?.ended_at ?? "");
  return Number.isFinite(ended) ? ended : null;
}

export function isRecent(receipt: TurnReceipt | null, now: number) {
  const ended = receiptEndedAt(receipt);
  return ended !== null && now - ended <= IDLE_WINDOW_MS;
}

export function formatSpan(ms: number | null) {
  if (ms === null || !Number.isFinite(ms)) return null;
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

/** A clock that ticks on an interval so relative times stay current. */
export function useNow(intervalMs = 15_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/**
 * Latest turn receipt per agent session. The stored receipt is keyed by the
 * session (`receiptIdentity`), so it stays visible while a refresh is in
 * flight; status, activity or shared stop changes (`receiptTrigger`) mark it due.
 * Changed agents are fetched first, and every agent is refreshed on a slow
 * interval so transcript writes that land after a state change are seen.
 * Polling pauses while the page is hidden.
 */
export function useTurnReceipts(
  leaves: WorldLeafObject[],
  clients: DeskClients,
  stopIds: ReadonlyMap<string, string> = new Map(),
) {
  const [receipts, setReceipts] = useState<Map<string, StoredReceipt>>(
    () => new Map(),
  );
  const [tick, setTick] = useState(0);
  const fetched = useRef(new Map<string, string>());
  const due = useRef(new Set<string>());
  const failures = useRef(
    new Map<string, { trigger: string | null; count: number }>(),
  );
  const queues = useMemo(() => new DeskReadQueues(MAX_POLLED_AGENTS), []);
  const targets = pollingTargets(leaves);
  const requestKeys = targets
    .map(
      (leaf) =>
        `${receiptIdentity(leaf)}=${receiptTrigger(leaf, stopIds.get(receiptIdentity(leaf)))}`,
    )
    .join("\n");

  const clientScope = deskScope(clients);
  const receive = useCallback(
    (frame: DeskReadNotice, leaf: WorldLeafObject) => {
      const identity = receiptIdentity(leaf),
        trigger = frame.trigger;
      if (frame.error !== undefined) {
        const previous = failures.current.get(identity);
        const count = previous?.trigger === trigger ? previous.count + 1 : 1;
        failures.current.set(identity, { trigger, count });
        setReceipts((current) =>
          new Map(current).set(
            identity,
            receiptAfterError(current.get(identity), trigger, count),
          ),
        );
        return;
      }
      if (!answersSession(frame.result, leaf)) return;
      failures.current.delete(identity);
      const turn = (frame.result as { turn?: unknown } | null)?.turn;
      setReceipts((current) =>
        new Map(current).set(
          identity,
          receiptAfterRead(isReceipt(turn) ? turn : null, trigger),
        ),
      );
    },
    [],
  );
  const shared = useDeskWatch("receipt", targets, clients, receive, (leaf) =>
    receiptTrigger(leaf, stopIds.get(receiptIdentity(leaf))),
  );

  useEffect(() => {
    fetched.current = new Map();
    due.current = new Set();
    failures.current = new Map();
  }, [shared]);
  useEffect(() => {
    setReceipts(new Map());
    fetched.current = new Map();
    due.current = new Set();
  }, [clientScope]);
  useEffect(() => {
    if (shared) return;
    const refresh = () => {
      if (document.visibilityState !== "hidden") setTick((v) => v + 1);
    };
    const timer = window.setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [shared]);
  useEffect(() => {
    if (tick > 0)
      for (const leaf of targets) due.current.add(receiptIdentity(leaf));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);
  useEffect(() => {
    const live = new Set(targets.map(receiptIdentity));
    for (const key of [...fetched.current.keys()])
      if (!live.has(key)) fetched.current.delete(key);
    for (const key of [...due.current])
      if (!live.has(key)) due.current.delete(key);
    for (const key of [...failures.current.keys()])
      if (!live.has(key)) failures.current.delete(key);
    setReceipts((current) => {
      const kept = new Map([...current].filter(([key]) => live.has(key)));
      return kept.size === current.size ? current : kept;
    });
    if (shared || document.visibilityState === "hidden") return;
    const queue = targets.filter((leaf) => {
      const identity = receiptIdentity(leaf);
      return (
        due.current.has(identity) ||
        fetched.current.get(identity) !==
          receiptTrigger(leaf, stopIds.get(identity))
      );
    });
    let cancelled = false;
    for (const group of deskHostGroups(queue)) {
      queues.enqueue(group[0]!.connectionId, async () => {
        for (const leaf of group) {
          if (cancelled) return;
          const client = deskClient(clients, leaf);
          if (!client) continue;
          // A page hidden mid-queue stops reading; unread agents stay due and
          // are read when it is shown again.
          if (document.visibilityState === "hidden") return;
          const identity = receiptIdentity(leaf);
          const trigger = receiptTrigger(leaf, stopIds.get(identity));
          if (!leaf.pane.agent) {
            fetched.current.set(identity, trigger);
            due.current.delete(identity);
            setReceipts((current) =>
              new Map(current).set(identity, receiptAfterRead(null, trigger)),
            );
            continue;
          }
          try {
            const result = await client.call(
              "agent_turn.get",
              turnRequest(leaf),
            );
            if (cancelled) return;
            if (!client.isCurrent()) continue;
            fetched.current.set(identity, trigger);
            due.current.delete(identity);
            // Only the session this card shows may publish a receipt to it; the
            // next observation names the replacement session.
            failures.current.delete(identity);
            if (!answersSession(result, leaf)) continue;
            const turn = (result as { turn?: unknown } | null)?.turn;
            setReceipts((current) =>
              new Map(current).set(
                identity,
                receiptAfterRead(isReceipt(turn) ? turn : null, trigger),
              ),
            );
          } catch {
            if (cancelled) return;
            if (!client.isCurrent()) continue;
            fetched.current.set(identity, trigger);
            due.current.delete(identity);
            const failed = failures.current.get(identity);
            const count = failed?.trigger === trigger ? failed.count + 1 : 1;
            failures.current.set(identity, { trigger, count });
            setReceipts((current) =>
              new Map(current).set(
                identity,
                receiptAfterError(current.get(identity), trigger, count),
              ),
            );
          }
        }
      });
    }
    return () => {
      cancelled = true;
    };
    // requestKeys captures every identity and trigger; tick marks all due.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clients, queues, requestKeys, tick, shared]);

  const polled = new Set(targets.map(receiptIdentity));
  // Agents outside the polling bound have no receipt rather than a pending one.
  return useCallback(
    (leaf: WorldLeafObject): ReceiptState => {
      const identity = receiptIdentity(leaf);
      return receiptStateOf(
        receipts.get(identity),
        leaf,
        polled.has(identity),
        stopIds.get(identity),
      );
    },
    // requestKeys covers the polled set.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [receipts, requestKeys],
  );
}

/** Fetches one agent's complete closing report for reading in full. */
/** The request for one agent's latest turn, qualified by its session. */
function turnRequest(leaf: WorldLeafObject, fullReport = false) {
  return {
    pane_id: leaf.pane.pane_id,
    workspace_id: leaf.pane.workspace_id,
    tab_id: leaf.pane.tab_id,
    agent: leaf.pane.agent,
    ...(leaf.agentSessionFingerprint
      ? { agent_session_fingerprint: leaf.agentSessionFingerprint }
      : {}),
    ...(fullReport ? { full_report: true } : {}),
  };
}

/** Whether a turn response belongs to the agent session the caller shows. */
export function answersSession(result: unknown, leaf: WorldLeafObject) {
  const response = result as {
    session_changed?: unknown;
    agent_session_fingerprint?: unknown;
  } | null;
  if (!response || response.session_changed === true) return false;
  return (
    !leaf.agentSessionFingerprint ||
    response.agent_session_fingerprint === leaf.agentSessionFingerprint
  );
}

/**
 * Fetches the complete closing report of the stop a card shows. A newer stop
 * or another session yields nothing, so a card never pairs one stop's request
 * and files with another stop's report.
 */
export async function fetchFullReport(
  clients: DeskClients,
  leaf: WorldLeafObject,
  expectedTurnId: string,
): Promise<string | null> {
  const client = deskClient(clients, leaf);
  if (!client) return null;
  const result = await client.call("agent_turn.get", turnRequest(leaf, true));
  if (!client.isCurrent()) return null;
  if (!answersSession(result, leaf)) return null;
  const turn = (result as { turn?: unknown } | null)?.turn;
  return isReceipt(turn) && turn.turn_id === expectedTurnId
    ? turn.report
    : null;
}
