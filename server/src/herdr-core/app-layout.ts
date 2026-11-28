/**
 * Herdr's shared app layout (`herdr-app`, herdr-app `mirror.rs`/`layout.rs`):
 * the machine's spaces, their tabs and which terminals each tab shows. World
 * reads it with `doc.get` on the connection that observes the core and never
 * writes it in this stage. The raw JSON is kept beside a bounded projection,
 * so the write stage can edit the exact document it read.
 *
 * A document that cannot be read, or whose known structure is malformed, is
 * unavailable, never absent: only a successful read of `null` is absent.
 */

export const CORE_APP_DOCUMENT = "herdr-app";

/**
 * Core's own value cap is 1 MiB; World refuses anything larger.
 * @internal exported for tests.
 */
export const CORE_APP_LAYOUT_LIMITS = {
  bytes: 1 << 20,
  spaces: 256,
  tabs: 4096,
  /** Nested layout nodes, counted across the whole document. */
  nodes: 65_536,
  depth: 64,
} as const;

export type CoreAppTab = {
  id: string;
  /** The app's explicit name; empty when the app shows its ordinal. */
  name: string;
  /** Local terminal addresses in layout order (blocks, then floats). */
  terminals: string[];
  /** Linked machines' references (`machine/address`): shown, never acted on. */
  linked: string[];
};

export type CoreAppSpace = {
  id: string;
  /** The app's explicit name; empty when the app derives one. */
  name: string;
  folder: string;
  tabs: CoreAppTab[];
};

export type CoreAppLayout = {
  version: number;
  /** The document exactly as core returned it. */
  raw: unknown;
  spaces: CoreAppSpace[];
};

type CoreAppLayoutRead =
  | { kind: "absent"; version: number }
  | { kind: "present"; layout: CoreAppLayout }
  | { kind: "invalid"; version: number; reason: string };

export type CoreAppLayoutState =
  /** Not read yet on this connection. */
  | { kind: "pending" }
  | { kind: "absent"; version: number }
  | { kind: "present"; layout: CoreAppLayout }
  /**
   * Unreadable, invalid or not offered. `last` is this connection's last
   * good layout, shown for continuity but never a basis for an edit.
   */
  | { kind: "unavailable"; reason: string; last: CoreAppLayout | null };

class Invalid extends Error {}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function text(value: unknown, what: string): string {
  if (value === undefined) return "";
  if (typeof value !== "string") throw new Invalid(`${what} is not text`);
  return value;
}

function list(value: unknown, what: string): unknown[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Invalid(`${what} is not a list`);
  return value;
}

/**
 * Reads `doc.get`'s reply for `herdr-app` into World's bounded projection.
 * @internal exported for tests and fixtures.
 */
export function parseAppLayout(
  value: unknown,
  version: unknown,
): CoreAppLayoutRead {
  const v =
    typeof version === "number" && Number.isSafeInteger(version) && version >= 0
      ? version
      : -1;
  if (v < 0) return { kind: "invalid", version: 0, reason: "no version" };
  if (value === null) return { kind: "absent", version: v };
  if (value === undefined)
    return { kind: "invalid", version: v, reason: "no document value" };
  try {
    let bytes: number;
    try {
      bytes = Buffer.byteLength(JSON.stringify(value));
    } catch {
      throw new Invalid("not JSON");
    }
    if (bytes > CORE_APP_LAYOUT_LIMITS.bytes) throw new Invalid("too large");
    if (!isRecord(value)) throw new Invalid("not an object");
    const spaces = list(value.spaces, "spaces");
    if (spaces.length > CORE_APP_LAYOUT_LIMITS.spaces)
      throw new Invalid("too many spaces");
    const budget = { nodes: 0, tabs: 0 };
    const spaceIds = new Set<string>();
    const tabIds = new Set<string>();
    const projected = spaces.map((space): CoreAppSpace => {
      if (!isRecord(space)) throw new Invalid("a space is not an object");
      const id = text(space.id, "a space id");
      if (spaceIds.has(id)) throw new Invalid(`space ${id} appears twice`);
      spaceIds.add(id);
      const tabs = list(space.tabs, "a space's tabs").map((tab): CoreAppTab => {
        if (!isRecord(tab)) throw new Invalid("a tab is not an object");
        if (++budget.tabs > CORE_APP_LAYOUT_LIMITS.tabs)
          throw new Invalid("too many tabs");
        const tabId = text(tab.id, "a tab id");
        // Tab ids name a tab across spaces (moves keep them), so one id once.
        if (tabIds.has(tabId)) throw new Invalid(`tab ${tabId} appears twice`);
        tabIds.add(tabId);
        const refs: string[] = [];
        if (tab.root !== undefined && tab.root !== null)
          walk(tab.root, refs, 0, budget);
        // A newer build's tab-level floating panes: `{pane: Node, rect}`.
        for (const float of list(tab.floating, "a tab's floats")) {
          if (!isRecord(float))
            throw new Invalid("a tab float is not an object");
          if (float.pane !== undefined) walk(float.pane, refs, 0, budget);
        }
        const terminals: string[] = [];
        const linked: string[] = [];
        for (const ref of refs) {
          const into = ref.includes("/") ? linked : terminals;
          if (!into.includes(ref)) into.push(ref);
        }
        return {
          id: tabId,
          name: text(tab.name, "a tab name"),
          terminals,
          linked,
        };
      });
      return {
        id,
        name: text(space.name, "a space name"),
        folder: text(space.folder, "a space folder"),
        tabs,
      };
    });
    return {
      kind: "present",
      layout: { version: v, raw: value, spaces: projected },
    };
  } catch (error) {
    if (!(error instanceof Invalid)) throw error;
    return { kind: "invalid", version: v, reason: error.message };
  }
}

const CONTAINERS = new Set(["row", "column", "stack"]);

/** One layout node: its block's terminal, its children and its floats. */
function walk(
  node: unknown,
  refs: string[],
  depth: number,
  budget: { nodes: number },
) {
  if (!isRecord(node)) throw new Invalid("a layout node is not an object");
  if (depth > CORE_APP_LAYOUT_LIMITS.depth)
    throw new Invalid("layout nests too deeply");
  if (++budget.nodes > CORE_APP_LAYOUT_LIMITS.nodes)
    throw new Invalid("layout has too many nodes");
  if (node.type === "block") content(node.content, refs);
  else if (CONTAINERS.has(node.type as string))
    for (const child of list(node.children, "a node's children"))
      walk(child, refs, depth + 1, budget);
  // Any other type is a newer build's: kept in raw, holds no terminal here.
  for (const float of list(node.floating, "a node's floats")) {
    if (!isRecord(float)) throw new Invalid("a float is not an object");
    if (++budget.nodes > CORE_APP_LAYOUT_LIMITS.nodes)
      throw new Invalid("layout has too many nodes");
    content(float.content, refs);
  }
}

/** A block's content: only `{terminal}` names a terminal; mods, tab and agent views do not. */
function content(value: unknown, refs: string[]) {
  if (!isRecord(value)) return;
  if (typeof value.terminal === "string" && value.terminal)
    refs.push(value.terminal);
}

type DocReply = { value: unknown; version: number };

/**
 * One connection's observation of `herdr-app`. Reads are serialized and
 * coalesced: a request that arrives during a read invalidates that read's
 * reply and asks once more, so an overtaken reply never publishes. Nothing
 * polls; local doc events, recovery cuts and the connection's start ask.
 * Once retired (the connection ended or was replaced) nothing publishes.
 */
export class CoreAppLayoutObserver {
  #state: CoreAppLayoutState = { kind: "pending" };
  #wanted = 0;
  #completed = 0;
  #running: Promise<void> | null = null;
  #retired = false;

  constructor(
    private readonly deps: {
      /** `doc.get` on this connection's own client. */
      read(): Promise<DocReply>;
      /** Still this connection's current generation. */
      current(): boolean;
      /** The state changed (already applied). */
      changed(): void;
    },
  ) {}

  get state(): CoreAppLayoutState {
    return this.#state;
  }

  /** The layout to display: the current one, else the last good one. */
  get layout(): CoreAppLayout | null {
    const state = this.#state;
    return state.kind === "present"
      ? state.layout
      : state.kind === "unavailable"
        ? state.last
        : null;
  }

  /** Read again; resolves when no read is wanted any more. */
  refresh(): Promise<void> {
    if (this.#retired) return Promise.resolve();
    this.#wanted++;
    return this.#drain();
  }

  #drain(): Promise<void> {
    return (this.#running ??= this.#loop().finally(() => {
      this.#running = null;
      // A cue can arrive after the loop exits but before this finalizer.
      // Include that read in the same completion promise instead of losing it.
      if (
        this.#completed < this.#wanted &&
        !this.#retired &&
        this.deps.current()
      )
        return this.#drain();
    }));
  }

  /** A local `doc` event: read again unless this version is already held. */
  docEvent(version: unknown) {
    const state = this.#state;
    if (
      typeof version === "number" &&
      (state.kind === "present" || state.kind === "absent") &&
      version <=
        (state.kind === "present" ? state.layout.version : state.version)
    )
      return;
    void this.refresh();
  }

  retire() {
    this.#retired = true;
  }

  async #loop() {
    while (this.#completed < this.#wanted) {
      const target = this.#wanted;
      let next: CoreAppLayoutState;
      try {
        const reply = await this.deps.read();
        const read = parseAppLayout(reply?.value, reply?.version);
        next =
          read.kind === "invalid"
            ? {
                kind: "unavailable",
                reason: `Herdr's shared layout is invalid (${read.reason})`,
                last: this.layout,
              }
            : read;
      } catch (error) {
        next = {
          kind: "unavailable",
          reason: `Herdr's shared layout could not be read (${
            error instanceof Error ? error.message : String(error)
          })`,
          last: this.layout,
        };
      }
      if (this.#retired || !this.deps.current()) return;
      // Overtaken: a newer notification arrived while this read was out.
      if (this.#wanted !== target) continue;
      this.#completed = target;
      const before = JSON.stringify(this.#state);
      this.#state = next;
      if (JSON.stringify(next) !== before) this.deps.changed();
    }
  }
}
