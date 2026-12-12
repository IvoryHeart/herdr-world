import type { WorldHostHarnesses } from "../../../../shared/hostHarnesses";
import { WORLD_ACT_METHOD } from "../../../../shared/worldActions";
import type { WorldProfiles } from "../../../../shared/worldProfiles";
import { clock } from "../../clock";
/**
 * The Town scale scene as a page-local runtime, so `?scene=town-scale` can
 * be tried and not only looked at. Its three synthetic hosts answer the
 * calls Town's and Board's actions make: rename, close and reorder rooms,
 * reorder desks, read an asking agent's question, answer it, read an
 * agent's latest message, and keep the reviewed record for finished work.
 *
 * Only a page opened with `?scene=town-scale` creates it. Nothing reaches the
 * World service or Herdr, and a reload starts the scene afresh. Any other
 * call is refused with a plain message, as an unknown host would be.
 */

import { bridge, type BridgeControlMsg } from "../../api";
import type { ConnectionClient } from "../../connectionClient";
import {
  DESK_IDLE_WINDOW_MS,
  deskKey,
  type DeskIdentity,
  type DeskRecord,
  type DeskState,
} from "../../../../shared/deskState";
import type { Pane, Tab, Workspace } from "../../types";
import {
  type WorldRuntimeConnection,
  worldRuntimeStore,
} from "../runtimeStore";
import type { WorldFinished } from "../worldFinished";
import type { WorldScenePublication } from "../worldScene";
import {
  publishSceneSnapshot,
  type SyntheticScene,
  syntheticScene,
  townScaleConnections,
} from "./scaleScene";
import {
  previewScene,
  type PreviewScene,
  whenPreviewScene,
} from "./previewSceneSlot";
import type { WorldAsk } from "../worldAsks";
import type { WorldNeedsYou } from "../worldNeedsYou";
import type { HostGrouping } from "../../../../shared/hostGrouping";
import type { TerminalColors } from "../terminalColor";

/** How long an answered agent works before it finishes (idle, unreviewed). */
export const SCENE_ANSWER_WORK_MS = 4_000;

const QUESTION = [
  "The tests need the staging copy migrated first.",
  "Allow running the migration?",
  "❯ 1. Yes",
  "  2. Yes, and don't ask again",
  "  3. No, tell the agent what to do",
  "",
  "Esc to cancel",
].join("\n");
const BLOCKED =
  "CI is failing on the lint step after the rule change.\nShould I revert the rule or fix the code?";

/** A task as the start of a sentence's object: "Add …" → "add …". */
const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/**
 * What an agent last said, by its scene state: the Town scale scene's
 * agents all say the same few things, matching its one permission prompt;
 * the preview's (`own`) each speak of their own task.
 */
function latestText(
  pane: Pane,
  answered: boolean,
  own: boolean,
): string | null {
  const task = own ? pane.task_summary : undefined;
  if (answered)
    return pane.agent_status === "working"
      ? own
        ? "Thanks. Going on with your answer."
        : "Thanks. Running the migration, then the tests."
      : own
        ? "Done with your answer. The change is ready for review."
        : "Migration ran and the tests pass. The change is ready.";
  switch (pane.agent_status) {
    case "working":
      return task
        ? `On it: ${lower(task)}.`
        : "Implementing the change: editing the handler and its tests.";
    case "blocked":
      if (task?.startsWith("Asks:"))
        return `One question before I go on: ${task.slice(5).trim()}`;
      if (task?.startsWith("Out of fuel:"))
        return `${task}. I go on when it resets.`;
      if (task?.startsWith("Blocked:"))
        return `${task
          .slice(8)
          .trim()
          .replace(/^./, (c) => c.toUpperCase())}. I need your go-ahead.`;
      return pane.task_summary?.startsWith("Asks:")
        ? "The tests need the staging copy migrated first. May I run the migration?"
        : "CI is failing on the lint step. I need a decision before I go on.";
    case "done":
      return task
        ? `Finished: ${lower(task)}. Ready for review.`
        : "Finished: the pull request is ready for review.";
    default:
      return null;
  }
}

/** Herdr inserts before the item at `insertIndex`, counted before removal. */
function herdrInsert(
  order: readonly string[],
  id: string,
  insertIndex: number,
) {
  const from = order.indexOf(id);
  if (from < 0 || insertIndex < 0 || insertIndex > order.length)
    throw new Error("invalid_insert_index");
  const next = order.filter((other) => other !== id);
  next.splice(insertIndex > from ? insertIndex - 1 : insertIndex, 0, id);
  return next;
}

type DeskControlListener = (control: BridgeControlMsg) => void;

/** @internal Why a synthetic scene refuses a change to World's own stores. */
export const SCENE_READ_ONLY =
  "This is a synthetic scene: it changes nothing in World";

export class TownScaleRuntime {
  private connections: WorldRuntimeConnection[];
  private listeners = new Set<() => void>();
  private deskListeners = new Set<DeskControlListener>();
  private desk = new Map<string, DeskRecord>();
  private deskRevision = 1;
  /** Panes answered from the scene: their messages follow the answer. */
  private answered = new Set<string>();
  private messageAt = new Map<string, number>();

  /** The rooms' chosen colours: the preview's; the scale scene has none. */
  colours: TerminalColors = {};
  /** The machines the preview publishes; the scale scene publishes none. */
  hostRecords: readonly unknown[] = [];
  /** The preview's colleges, as World publishes each host's harnesses. */
  harnesses: WorldHostHarnesses[] | undefined;
  /** The preview's Town master; the scale scene keeps World's profiles. */
  private profiles: WorldProfiles | undefined;
  /**
   * How the preview groups its hosts (Studio local), shown instead of
   * World's; the scale scene keeps World's.
   */
  hostGrouping: HostGrouping | undefined;
  private readonly preview: boolean;
  private needed: {
    from: readonly WorldRuntimeConnection[];
    asks: readonly WorldAsk[];
    set: WorldNeedsYou;
  } | null = null;
  private bin: ReturnType<PreviewScene["worldPreviewBin"]> | null = null;
  /** The preview's open questions; none in the scale scene. */
  private asks: readonly WorldAsk[] = [];
  private asksRevision = 1;
  /** What the preview's blocked agents' terminals show, by pane. */
  private screens: ReadonlyMap<string, string> = new Map();

  constructor(
    private readonly now = () => clock.now(),
    private readonly answerWorkMs = SCENE_ANSWER_WORK_MS,
    scene: SyntheticScene = "town-scale",
  ) {
    const loaded = this.now();
    const preview = scene === "world-preview";
    this.preview = preview;
    this.connections = preview ? [] : townScaleConnections(loaded);
    // The preview's data loads before the page first renders (main.tsx,
    // previewSceneSlot.ts); a store made as the page's modules load holds
    // this runtime before it: the scene fills in then and says so.
    if (preview)
      whenPreviewScene((scene) => {
        this.fillPreview(scene, loaded);
        this.emit();
      });
    else this.recordStops(loaded);
  }

  /** The preview's machines, groups, questions, bin and screens. */
  private fillPreview(scene: PreviewScene, loaded: number) {
    this.connections = scene.worldPreviewConnections(loaded);
    this.colours = scene.worldPreviewColours();
    this.hostRecords = scene.worldPreviewHostRecords();
    this.harnesses = scene.worldPreviewHarnesses(loaded);
    this.profiles = scene.worldPreviewProfiles();
    this.hostGrouping = scene.worldPreviewGrouping();
    this.bin = scene.worldPreviewBin(`scene-${loaded}`);
    this.asks = scene.worldPreviewAsks(loaded);
    this.screens = scene.worldPreviewScreens();
    this.recordStops(loaded);
  }

  private recordStops(loaded: number) {
    // Every finished agent has a stop the service saw, so Mark reviewed can
    // name it; each finished a few minutes apart.
    let n = 0;
    for (const connection of this.connections)
      for (const pane of connection.snapshot?.panes ?? [])
        if (pane.agent_status === "done")
          this.recordStop(connection, pane, loaded - (++n % 50) * 60_000);
  }

  get = () => this.connections;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  /** The scene's client for one of its hosts; null for any other host. */
  client(connectionId: string): ConnectionClient | null {
    if (!this.connections.some((c) => c.connectionId === connectionId))
      return null;
    const connection = () =>
      this.connections.find((c) => c.connectionId === connectionId) ?? null;
    const generation = connection()?.generation ?? 1;
    return {
      connectionId,
      generation,
      serverRuntimeGeneration: generation,
      isCurrent: () => connection() !== null,
      acceptsServerGeneration: (value) => value === generation,
      call: async (method, params = {}) =>
        this.call(connectionId, method, params),
    };
  }

  /**
   * The scene's own room and desk edits. Names and order go through World
   * commands for every real host; the scene's hosts are page-local, unknown
   * to the service, so their names and order change here.
   */
  renameRoom(connectionId: string, workspaceId: string, label: string) {
    return this.call(connectionId, "workspace.rename", {
      workspace_id: workspaceId,
      label,
    });
  }

  moveRoom(connectionId: string, workspaceId: string, insertIndex: number) {
    return this.call(connectionId, "workspace.move", {
      workspace_id: workspaceId,
      insert_index: insertIndex,
    });
  }

  moveTab(connectionId: string, tabId: string, insertIndex: number) {
    return this.call(connectionId, "tab.move", {
      tab_id: tabId,
      insert_index: insertIndex,
    });
  }

  /**
   * Who needs you in the preview, shown instead of World's set; the same
   * object until an answer changes the scene's agents or questions.
   */
  private published: {
    needsYou: WorldNeedsYou | undefined;
    finished: WorldFinished | undefined;
    value: WorldScenePublication;
  } | null = null;

  /**
   * What the scene publishes in World's place, read through World's replica
   * (worldScene.ts): the preview's machines, groups,
   * rooms' colours and who needs you. The same object until one changes.
   */
  publication(): WorldScenePublication {
    const needsYou = this.needsYou;
    const finished = this.finished;
    if (
      this.published &&
      this.published.needsYou === needsYou &&
      this.published.finished === finished
    )
      return this.published.value;
    const value: WorldScenePublication = {
      hosts: this.hostRecords.length
        ? (this.hostRecords as Record<string, unknown>[])
        : undefined,
      hostGrouping: this.hostGrouping,
      ...(this.harnesses ? { harnesses: this.harnesses } : {}),
      colours: this.colours,
      needsYou,
      ...(finished ? { finished } : {}),
      profiles: this.profiles,
    };
    this.published = { needsYou, finished, value };
    return value;
  }

  private finishedSet: {
    from: readonly WorldRuntimeConnection[];
    revision: number;
    set: WorldFinished;
  } | null = null;

  /**
   * The preview's finished, unreviewed agents, shown instead of World's, by
   * World's rule (shared/worldFinished.ts): on a live host, an agent Herdr
   * reports done, or idle with a stop seen within Desk's idle window, whose
   * stop is not marked reviewed; oldest finish first. The same object until
   * the scene's agents or reviews change.
   */
  get finished(): WorldFinished | undefined {
    if (!this.preview) return undefined;
    const known = this.finishedSet;
    if (
      known?.from === this.connections &&
      known.revision === this.deskRevision
    )
      return known.set;
    const now = this.now();
    const entries: (WorldFinished["entries"][number] & { at: number })[] = [];
    for (const connection of this.connections) {
      if (connection.stale) continue;
      for (const pane of connection.snapshot?.panes ?? []) {
        const status = pane.agent_status;
        if (status !== "done" && status !== "idle") continue;
        const record = this.desk.get(
          deskKey({
            connection_id: connection.connectionId,
            connection_generation: connection.generation,
            terminal_id: pane.terminal_id,
            agent_session_fingerprint: null,
          }),
        );
        const at = record?.stopped_at;
        if (at == null || record!.reviewed_stop === record!.observed_stop_id)
          continue;
        if (status === "idle" && now - at > DESK_IDLE_WINDOW_MS) continue;
        entries.push({
          pane: { connectionId: connection.connectionId, paneId: pane.pane_id },
          at,
        });
      }
    }
    entries.sort((left, right) => left.at - right.at);
    const set = { entries };
    this.finishedSet = {
      from: this.connections,
      revision: this.deskRevision,
      set,
    };
    return set;
  }

  get needsYou(): WorldNeedsYou | undefined {
    if (!this.preview) return undefined;
    if (
      this.needed?.from !== this.connections ||
      this.needed.asks !== this.asks
    )
      this.needed = {
        from: this.connections,
        asks: this.asks,
        set: previewScene().worldPreviewNeedsYou(this.connections, this.asks),
      };
    return this.needed.set;
  }

  /**
   * The preview's questions, answered as World's asks service answers: an
   * answer reaches the asking agent, which works a moment and finishes; a
   * dismissal only closes the question. Null in the scale scene, whose page
   * reads World's own asks.
   */
  get asksClient() {
    if (!this.preview) return null;
    const open = () => ({ revision: this.asksRevision, asks: this.asks });
    return {
      call: async (method: string, params: Record<string, unknown> = {}) => {
        if (method === "world.asks.get") return open();
        if (method !== "world.ask.answer" && method !== "world.ask.dismiss")
          throw new Error(SCENE_READ_ONLY);
        const ask = this.asks.find((one) => one.id === params.id);
        if (!ask) throw new Error("This question is already closed.");
        this.asks = this.asks.filter((one) => one.id !== ask.id);
        this.asksRevision += 1;
        const { connection_id: connectionId, pane_id: paneId } = ask.actor;
        if (method === "world.ask.answer" && connectionId && paneId)
          await this.call(connectionId, "pane.send_input", { pane_id: paneId });
        this.emit();
        return open();
      },
      onControl: () => () => {},
      onStatus: () => () => {},
    };
  }

  /**
   * The preview's bin, answered as World's bin service answers: Put back and
   * Close now take agents out of it; the bus keeps its timetable. Null in
   * the scale scene, whose page reads World's own bin.
   */
  get binClient() {
    const bin = this.bin;
    if (!bin) return null;
    return {
      call: async (method: string, params: Record<string, unknown> = {}) => {
        const gone =
          method === "world.bin.restore"
            ? [params.id]
            : method === "world.bin.close_now" && Array.isArray(params.ids)
              ? params.ids
              : [];
        if (gone.length) {
          bin.entries = bin.entries.filter((entry) => !gone.includes(entry.id));
          bin.revision += 1;
        }
        return structuredClone(bin);
      },
      onControl: () => () => {},
      onStatus: () => () => {},
    };
  }

  /**
   * World's Board document as a scene sees it: read from World, but every
   * write (a desk pinned or reordered in Town) is refused in the page, so a
   * scene's IDs never reach World's document.
   */
  readonly boardClient = {
    call: async (method: string, params: Record<string, unknown> = {}) =>
      method === "world.board.get"
        ? bridge.call(method, params)
        : { conflict: SCENE_READ_ONLY },
    onControl: (callback: (control: BridgeControlMsg) => void) =>
      bridge.onControl(callback),
    onStatus: (callback: Parameters<typeof bridge.onStatus>[0]) =>
      bridge.onStatus(callback),
  };

  /** The reviewed record, as the service's Desk state client is called. */
  readonly deskClient = {
    call: async (method: string, params: Record<string, unknown> = {}) => {
      if (method === "world.desk.get") return this.deskState();
      if (method === "world.desk.review" || method === "world.desk.open") {
        const key = deskKey(params as DeskIdentity);
        const record = this.desk.get(key);
        if (!record) throw new Error("This scene agent has no stop to review.");
        this.desk.set(
          key,
          method === "world.desk.review"
            ? {
                ...record,
                reviewed_stop:
                  params.reviewed === false ? null : String(params.stop_id),
              }
            : { ...record, opened_at: this.now() },
        );
        this.deskRevision += 1;
        // A review changes the preview's finished set, which it publishes.
        if (this.preview && method === "world.desk.review") this.emit();
        return this.deskState();
      }
      throw new Error(`The scale scene cannot ${method}.`);
    },
    onControl: (listener: DeskControlListener) => {
      this.deskListeners.add(listener);
      return () => void this.deskListeners.delete(listener);
    },
    onStatus: () => () => {},
  };

  private deskState(): DeskState {
    return {
      revision: this.deskRevision,
      records: [...this.desk.values()].map((record) => ({ ...record })),
    };
  }

  private recordStop(
    connection: WorldRuntimeConnection,
    pane: Pane,
    at: number,
  ) {
    const identity: DeskIdentity = {
      connection_id: connection.connectionId,
      connection_generation: connection.generation,
      terminal_id: pane.terminal_id,
      agent_session_fingerprint: null,
    };
    this.desk.set(deskKey(identity), {
      ...identity,
      reviewed_stop: null,
      stopped_at: at,
      observed_stop_id: `scene-stop:${pane.pane_id}:${at}`,
      opened_at: null,
    });
    this.deskRevision += 1;
  }

  private call(
    connectionId: string,
    method: string,
    params: Record<string, unknown>,
  ): unknown {
    const connection = this.connections.find(
      (c) => c.connectionId === connectionId,
    );
    if (!connection?.snapshot) throw new Error("unknown connection");
    // A view asks for a host's actions through World (`world.act`); the
    // scene answers for World on its own hosts.
    if (method === WORLD_ACT_METHOD)
      return this.call(
        connectionId,
        String(params.verb),
        (params.params as Record<string, unknown> | undefined) ?? {},
      );
    const snapshot = connection.snapshot;
    const byNumber = <T extends { number: number }>(items: T[]) =>
      [...items].sort((a, b) => a.number - b.number);
    switch (method) {
      case "workspace.list":
        return { workspaces: byNumber(snapshot.workspaces) };
      case "tab.list":
        return { tabs: byNumber(snapshot.tabs), tab_move_supported: true };
      case "workspace.rename": {
        const label = String(params.label ?? "").trim();
        if (!label) throw new Error("A room needs a name.");
        return this.change(connection, ({ workspaces, tabs, panes }) => ({
          workspaces: workspaces.map((workspace) =>
            workspace.workspace_id === params.workspace_id
              ? { ...workspace, label }
              : workspace,
          ),
          tabs,
          panes,
        }));
      }
      case "workspace.close":
        return this.change(connection, ({ workspaces, tabs, panes }) => {
          const id = params.workspace_id;
          const kept = byNumber(
            workspaces.filter((workspace) => workspace.workspace_id !== id),
          ).map((workspace, index) => ({ ...workspace, number: index + 1 }));
          if (kept.length && !kept.some((workspace) => workspace.focused))
            kept[0] = { ...kept[0]!, focused: true };
          return {
            workspaces: kept,
            tabs: tabs.filter((tab) => tab.workspace_id !== id),
            panes: panes.filter((pane) => pane.workspace_id !== id),
          };
        });
      case "workspace.move":
        return this.change(connection, ({ workspaces, tabs, panes }) => {
          const order = herdrInsert(
            byNumber(workspaces).map((workspace) => workspace.workspace_id),
            String(params.workspace_id),
            Number(params.insert_index),
          );
          return {
            workspaces: workspaces.map((workspace) => ({
              ...workspace,
              number: order.indexOf(workspace.workspace_id) + 1,
            })),
            tabs,
            panes,
          };
        });
      case "tab.move":
        return this.change(connection, ({ workspaces, tabs, panes }) => {
          const moved = tabs.find((tab) => tab.tab_id === params.tab_id);
          if (!moved) throw new Error("unknown tab");
          const order = herdrInsert(
            byNumber(
              tabs.filter((tab) => tab.workspace_id === moved.workspace_id),
            ).map((tab) => tab.tab_id),
            moved.tab_id,
            Number(params.insert_index),
          );
          return {
            workspaces,
            tabs: tabs.map((tab) =>
              tab.workspace_id === moved.workspace_id
                ? { ...tab, number: order.indexOf(tab.tab_id) + 1 }
                : tab,
            ),
            panes,
          };
        });
      case "pane.read": {
        const pane = snapshot.panes.find((p) => p.pane_id === params.pane_id);
        if (!pane) throw new Error("unknown pane");
        const text =
          pane.agent_status !== "blocked"
            ? (latestText(
                pane,
                this.answered.has(pane.pane_id),
                this.preview,
              ) ?? "")
            : (this.screens.get(pane.pane_id) ??
              (pane.task_summary?.startsWith("Asks:") ? QUESTION : BLOCKED));
        return { read: { pane_id: pane.pane_id, text } };
      }
      case "pane.send_input": {
        const pane = snapshot.panes.find((p) => p.pane_id === params.pane_id);
        if (!pane) throw new Error("unknown pane");
        if (pane.agent_status !== "blocked") return { ok: true };
        // The answer lands: the agent works a moment, then finishes its
        // turn. Herdr reports a finished turn as idle once seen, so it
        // waits for review as an idle agent with a recent stop.
        this.answered.add(pane.pane_id);
        this.setPane(
          connectionId,
          pane.pane_id,
          "working",
          this.preview ? "Going on with the answer" : "Running the migration",
        );
        clock.setTimeout(() => {
          const current = this.connections.find(
            (c) => c.connectionId === connectionId,
          );
          const now = current?.snapshot?.panes.find(
            (p) => p.pane_id === pane.pane_id,
          );
          if (!current || !now || now.agent_status !== "working") return;
          this.setPane(connectionId, pane.pane_id, "idle", undefined);
          this.recordStop(current, now, this.now());
          for (const listener of [...this.deskListeners])
            listener({ type: "world_desk_changed" } as BridgeControlMsg);
        }, this.answerWorkMs);
        return { ok: true };
      }
      case "agent_conversation.watch":
      case "agent_conversation.unwatch":
        return { ok: true };
      case "agent_conversation.latest": {
        const pane = snapshot.panes.find((p) => p.pane_id === params.pane_id);
        if (!pane) throw new Error("unknown pane");
        const answered = this.answered.has(pane.pane_id);
        const text = latestText(pane, answered, this.preview);
        const at =
          this.messageAt.get(pane.pane_id) ??
          this.now() - ((pane.pane_id.length * 7) % 40) * 60_000;
        return {
          conversation_version: 1,
          pane_id: pane.pane_id,
          agent: pane.agent || null,
          agent_status: pane.agent_status,
          session_binding: null,
          session_fingerprint: null,
          session_label: null,
          status: "ok",
          unavailable: null,
          latest: text
            ? {
                id: `${pane.pane_id}:${pane.agent_status}:${answered}`,
                role: "assistant",
                kind: "message",
                text,
                sent_at: new Date(at).toISOString(),
              }
            : null,
        };
      }
      case "launcher.catalog":
        // The preview's harnesses, for World's launcher.
        if (this.preview) return previewScene().worldPreviewCatalog(this.now());
        throw new Error(`The scale scene's synthetic hosts cannot ${method}.`);
      default:
        throw new Error(`The scale scene's synthetic hosts cannot ${method}.`);
    }
  }

  private setPane(
    connectionId: string,
    paneId: string,
    status: string,
    summary: string | undefined,
  ) {
    this.messageAt.set(paneId, this.now());
    const connection = this.connections.find(
      (c) => c.connectionId === connectionId,
    )!;
    this.change(connection, ({ workspaces, tabs, panes }) => {
      const next = panes.map((pane) =>
        pane.pane_id === paneId
          ? {
              ...pane,
              agent_status: status,
              task_summary: summary,
              revision: pane.revision + 1,
            }
          : pane,
      );
      const tabId = next.find((pane) => pane.pane_id === paneId)?.tab_id;
      return {
        workspaces,
        tabs: tabs.map((tab) => {
          if (tab.tab_id !== tabId) return tab;
          const statuses = next
            .filter((pane) => pane.tab_id === tabId && pane.agent)
            .map((pane) => pane.agent_status);
          return {
            ...tab,
            agent_status: statuses.includes("working")
              ? "working"
              : (statuses[0] ?? tab.agent_status),
          };
        }),
        panes: next,
      };
    });
  }

  /** Replace one host's snapshot and tell the page. */
  private change(
    connection: WorldRuntimeConnection,
    next: (snapshot: {
      workspaces: Workspace[];
      tabs: Tab[];
      panes: Pane[];
    }) => { workspaces: Workspace[]; tabs: Tab[]; panes: Pane[] },
  ) {
    const snapshot = connection.snapshot!;
    const changed = next(snapshot);
    const workspaces = changed.workspaces.map((workspace) => ({
      ...workspace,
      tab_count: changed.tabs.filter(
        (tab) => tab.workspace_id === workspace.workspace_id,
      ).length,
    }));
    this.connections = this.connections.map((c) =>
      c === connection
        ? {
            ...c,
            snapshotGeneration: (c.snapshotGeneration ?? 0) + 1,
            snapshot: publishSceneSnapshot({
              ...snapshot,
              ...changed,
              workspaces,
            }),
          }
        : c,
    );
    this.emit();
    return { ok: true };
  }

  private emit() {
    for (const listener of [...this.listeners]) listener();
  }
}

let runtime: TownScaleRuntime | null | undefined;

/**
 * The scene's runtime on a page opened with `?scene=town-scale`, created on
 * first use and kept for the page; null on any other page. Creating it lets
 * the bridge serve the scene's hosts from it.
 */
export function townScaleRuntime(): TownScaleRuntime | null {
  if (runtime !== undefined) return runtime;
  runtime =
    typeof window !== "undefined" && syntheticScene(window.location.search)
      ? new TownScaleRuntime(
          undefined,
          undefined,
          syntheticScene(window.location.search)!,
        )
      : null;
  if (runtime) {
    const scene = runtime;
    bridge.synthetic = (id) => scene.client(id);
  }
  return runtime;
}

// The page's scene, if any, publishes through World's one replica.
worldRuntimeStore.scene.from(townScaleRuntime);
