import { randomUUID } from "node:crypto";
import type { ReadyRuntimeLease } from "../connections/manager";
import { parseAppLayout, type CoreAppLayout } from "./app-layout";
import { CoreRpcError, CoreWriteUncertainError } from "./client";
import { CoreOperationFence } from "./fence";
import type { CoreConnectionRuntime } from "./runtime";

export type CoreLayoutLease = ReadyRuntimeLease<CoreConnectionRuntime>;
/** @internal Opaque JSON fields are deliberately preserved, including future app data. */
export type Raw = Record<string, any>;
export class CoreLayoutRefused extends Error {}
export class CoreLayoutPartial extends Error {}
const queues = new Map<string, Promise<unknown>>();

/** Serialize only this durable core; queued work retains its admitted fences. */
export function serializeCoreLayout<T>(
  lease: CoreLayoutLease,
  work: () => Promise<T>,
): Promise<T> {
  const fence = CoreOperationFence.admit(lease);
  const key = lease.runtime.core.epoch!.coreId;
  const next = (queues.get(key) ?? Promise.resolve())
    .catch(() => {})
    .then(() => {
      fence.check("dispatch");
      return work();
    });
  queues.set(key, next);
  void next
    .finally(() => {
      if (queues.get(key) === next) queues.delete(key);
    })
    .catch(() => {});
  return next;
}

/** Raw document edits never rebuild a space, tab or node from the projection. */
export class AppDocument {
  readonly raw: Raw;
  readonly layout: CoreAppLayout;
  constructor(value: unknown, version: number) {
    const parsed = parseAppLayout(value, version);
    if (parsed.kind === "invalid")
      throw new CoreLayoutRefused(
        `Herdr's shared layout cannot be edited: ${parsed.reason}.`,
      );
    this.raw = structuredClone(
      parsed.kind === "absent" ? { spaces: [] } : parsed.layout.raw,
    ) as Raw;
    this.raw.spaces ??= [];
    this.layout =
      parsed.kind === "absent"
        ? { raw: this.raw, version, spaces: [] }
        : parsed.layout;
  }
  space(id: string): Raw | undefined {
    return this.raw.spaces.find((s: Raw) => s.id === id);
  }
  tab(id: string): { space: Raw; tab: Raw } | undefined {
    for (const space of this.raw.spaces) {
      const tab = space.tabs?.find((t: Raw) => t.id === id);
      if (tab) return { space, tab };
    }
  }
  place(address: string): { space: string; tab: string } | null {
    const matches = this.layout.spaces.flatMap((s) =>
      s.tabs
        .filter((t) => t.terminals.includes(address))
        .map((t) => ({ space: s.id, tab: t.id })),
    );
    if (matches.length > 1)
      throw new CoreLayoutRefused(
        "The terminal appears in more than one app tab.",
      );
    return matches[0] ?? null;
  }
  ensureSpace(id: string, name = "", folder = ""): Raw {
    const found = this.space(id);
    if (found) return found;
    if (this.hasId(id))
      throw new CoreLayoutRefused("An app layout ID is already in use.");
    const space = { id, name, ...(folder ? { folder } : {}), tabs: [] };
    this.raw.spaces.push(space);
    return space;
  }
  ensureTab(space: Raw, id: string, name = ""): Raw {
    const found = this.tab(id);
    if (found) {
      if (found.space.id !== space.id)
        throw new CoreLayoutRefused(
          "The requested tab moved to another space.",
        );
      return found.tab;
    }
    if (this.hasId(id))
      throw new CoreLayoutRefused("An app layout ID is already in use.");
    const tab = { id, name };
    (space.tabs ??= []).push(tab);
    return tab;
  }
  hasId(id: string): boolean {
    const visit = (v: unknown): boolean =>
      !!v &&
      typeof v === "object" &&
      (Array.isArray(v)
        ? v.some(visit)
        : (v as Raw).id === id || Object.values(v).some(visit));
    return visit(this.raw);
  }
  append(tab: Raw, node: Raw, containerId: string) {
    if (!tab.root) tab.root = node;
    else {
      if (this.hasId(containerId))
        throw new CoreLayoutRefused("An app node ID is already in use.");
      tab.root = { id: containerId, type: "row", children: [tab.root, node] };
    }
  }
  adopt(
    spaceId: string,
    tabId: string,
    address: string,
    ids: { pane: string; container: string },
    name = "",
    spaceName = "",
    folder = "",
  ) {
    if (this.place(address)) return;
    if (this.hasId(ids.pane))
      throw new CoreLayoutRefused("An app pane ID is already in use.");
    const space = this.ensureSpace(spaceId, spaceName, folder);
    const tab = this.ensureTab(space, tabId, name);
    this.append(
      tab,
      { id: ids.pane, type: "block", content: { terminal: address } },
      ids.container,
    );
  }
  /** Move the entire tab object, retaining nodes, floats, mods and unknown fields. */
  moveTab(id: string, source: string, destination: string) {
    const at = this.tab(id);
    const target = this.space(destination);
    if (!at || at.space.id !== source || !target)
      throw new CoreLayoutRefused(
        "The source desk or destination changed in Herdr. Look again before moving it.",
      );
    at.space.tabs.splice(at.space.tabs.indexOf(at.tab), 1);
    (target.tabs ??= []).push(at.tab);
  }
  /** Extract only a known terminal block/float; unfamiliar editable structure refuses. */
  movePane(
    address: string,
    sourceTab: string,
    targetTab: string,
    containerId: string,
  ) {
    const source = this.tab(sourceTab)?.tab;
    const target = this.tab(targetTab)?.tab;
    if (!source || !target)
      throw new CoreLayoutRefused("The source or target desk disappeared.");
    const found: Array<{
      node: Raw;
      floating: "node" | "tab" | false;
      remove(): void;
    }> = [];
    const floats = (owner: Raw, tabLevel = false) => {
      for (const float of owner.floating ?? []) {
        if (!tabLevel && float.content?.terminal === address)
          found.push({
            node: float,
            floating: "node",
            remove: () =>
              owner.floating.splice(owner.floating.indexOf(float), 1),
          });
        if (tabLevel && float.pane) {
          // Moving just a nested child could discard the wrapper's geometry
          // or unrelated panes. Only an entire terminal block is editable.
          if (
            float.pane.type === "block" &&
            float.pane.content?.terminal === address
          )
            found.push({
              node: float,
              floating: "tab",
              remove: () =>
                owner.floating.splice(owner.floating.indexOf(float), 1),
            });
        }
      }
    };
    const visit = (node: Raw, remove: () => void) => {
      if (node.type === "block" && node.content?.terminal === address) {
        if (node.floating?.length)
          throw new CoreLayoutRefused(
            "This pane has attached floats; move its whole desk instead.",
          );
        found.push({ node, floating: false, remove });
      }
      if (["row", "column", "stack"].includes(node.type))
        for (const child of node.children ?? [])
          visit(child, () =>
            node.children.splice(node.children.indexOf(child), 1),
          );
      floats(node);
    };
    if (source.root)
      visit(source.root, () => {
        delete source.root;
      });
    floats(source, true);
    if (found.length !== 1)
      throw new CoreLayoutRefused("The source pane changed in Herdr.");
    const pane = found[0]!;
    pane.remove();
    if (pane.floating === "tab") (target.floating ??= []).push(pane.node);
    else if (pane.floating) {
      if (!target.root && this.hasId(containerId))
        throw new CoreLayoutRefused("An app node ID is already in use.");
      target.root ??= { id: containerId, type: "row", children: [] };
      (target.root.floating ??= []).push(pane.node);
    } else this.append(target, pane.node, containerId);
  }
  /**
   * Drops a removed terminal's own pane (a plain block or float) from every
   * tab, then a known container (row, column, stack) this removal left with
   * no children and no floats, then a tab that held nothing else (#1620: a
   * formerly split desk would otherwise stay as an empty row). A block that
   * carries attached floats is left alone: it may hold other content.
   * Containers that were already empty, unknown nodes and spaces are never
   * pruned.
   */
  removeTerminal(address: string): boolean {
    let removed = 0;
    const holds = (node: Raw) =>
      node?.type === "block" && node.content?.terminal === address;
    const emptied = (node: Raw) =>
      ["row", "column", "stack"].includes(node?.type) &&
      Array.isArray(node.children) &&
      !node.children.length &&
      !(node.floating?.length ?? 0);
    const prune = (node: Raw): void => {
      for (const list of ["children", "floating"] as const) {
        if (!Array.isArray(node[list])) continue;
        node[list] = node[list].filter((child: Raw) => {
          const gone =
            list === "floating"
              ? child?.content?.terminal === address
              : holds(child) && !child.floating?.length;
          if (gone) {
            removed++;
            return false;
          }
          if (!child || typeof child !== "object") return true;
          const at = removed;
          prune(child);
          return removed === at || !emptied(child);
        });
      }
    };
    for (const space of this.raw.spaces)
      for (const tab of [...(space.tabs ?? [])]) {
        const before = removed;
        if (holds(tab.root) && !tab.root.floating?.length) {
          delete tab.root;
          removed++;
        } else if (tab.root) {
          prune(tab.root);
          if (removed !== before && emptied(tab.root)) delete tab.root;
        }
        if (Array.isArray(tab.floating))
          tab.floating = tab.floating.filter((f: Raw) => {
            const gone = holds(f?.pane) && !f.pane.floating?.length;
            if (gone) removed++;
            return !gone;
          });
        const empty =
          (tab.root === null || tab.root === undefined) &&
          !(tab.floating?.length ?? 0);
        if (removed !== before && empty)
          space.tabs.splice(space.tabs.indexOf(tab), 1);
      }
    return removed > 0;
  }
  validate() {
    new AppDocument(this.raw, this.layout.version);
  }
}

/** IDs are allocated once per intent, and checked against each reread. */
export function appIntentIds() {
  return { pane: `world-${randomUUID()}`, container: `world-${randomUUID()}` };
}
export const appSpaceId = () => `world-${randomUUID()}`;

type AppTransform = (document: AppDocument) => void;
/**
 * A bounded CAS loop. Only a definite core conflict permits reapplication.
 * The factory captures original target evidence once, never on a retry.
 */
export async function editAppDocument(
  lease: CoreLayoutLease,
  prepare: (initial: AppDocument) => AppTransform,
  addresses: readonly string[] = [],
  /**
   * Of `addresses`, those this attempt's transform placed; only they are
   * kept before the write. Default: all of them.
   */
  placing: () => readonly string[] = () => addresses,
): Promise<CoreAppLayout> {
  const fence = CoreOperationFence.admit(lease);
  if (!lease.runtime.offers("doc.set"))
    throw new CoreLayoutRefused(
      "This herdr-core does not offer shared layout edits (doc.set).",
    );
  const programs = addresses.map((address) =>
    CoreOperationFence.admit(lease, address, null, { foreground: false }),
  );
  const deadline = lease.runtime.now() + 5000;
  let transform: AppTransform | undefined;
  const kept = new Set<string>();
  for (
    let attempt = 0;
    attempt < 8 && lease.runtime.now() <= deadline;
    attempt++
  ) {
    fence.check("dispatch");
    const read = await lease.runtime.documentRead(fence);
    if (lease.runtime.now() > deadline) break;
    const document = new AppDocument(read.value, read.version);
    transform ??= prepare(document);
    const before = JSON.stringify(document.raw);
    transform(document);
    if (JSON.stringify(document.raw) === before) {
      await lease.runtime.appLayout.refresh();
      fence.check("publication");
      for (const program of programs) program.check("publication");
      const state = lease.runtime.appLayout.state;
      if (state.kind === "present" && state.layout.version >= read.version)
        return state.layout;
      if (state.kind === "absent" && read.value === null)
        return document.layout;
      throw new CoreLayoutPartial(
        "The unchanged layout could not be read back.",
      );
    }
    // Herdr app's SharedTab defaults an omitted root to an empty row, but
    // null fails Node deserialization for the whole document. Repair legacy
    // tabs only on a real write, from this attempt's fresh document.
    for (const space of document.raw.spaces)
      for (const tab of space.tabs ?? [])
        if (tab.root === null) delete tab.root;
    document.validate();
    const placed = new Set(placing());
    const keep = programs.filter(
      (_, index) =>
        placed.has(addresses[index]!) && !kept.has(addresses[index]!),
    );
    if (keep.length) {
      try {
        for (const program of keep) {
          program.check("dispatch");
          const record = await lease.runtime.inspect(program);
          if (record.state !== "live")
            throw new CoreLayoutRefused("The terminal has ended.");
          await lease.runtime.keep(program);
          kept.add(addresses[programs.indexOf(program)]!);
        }
      } catch (error) {
        throw new CoreLayoutPartial(
          "Terminal adoption did not finish; keep may already be set. The document was not replayed.",
          { cause: error },
        );
      }
    }
    for (const program of programs) program.check("dispatch");
    if (lease.runtime.now() > deadline) break;
    let committedVersion: number;
    try {
      const ack = await lease.runtime.documentWrite(
        fence,
        document.raw,
        read.version,
      );
      if (!Number.isSafeInteger(ack?.version) || ack.version <= read.version)
        throw new CoreLayoutPartial(
          "Herdr did not confirm the layout version.",
        );
      committedVersion = ack.version;
    } catch (error) {
      if (error instanceof CoreRpcError && error.kind === "conflict") continue;
      // Refresh, never resend; even a retired publication may have committed.
      await lease.runtime.appLayout.refresh();
      if (
        error instanceof CoreWriteUncertainError ||
        (error as { stage?: string }).stage === "publication" ||
        error instanceof CoreLayoutPartial
      )
        throw new CoreLayoutPartial(
          "Shared placement is uncertain. Check Herdr before trying again; World did not replay the write.",
          { cause: error },
        );
      throw error;
    }
    await lease.runtime.appLayout.refresh();
    fence.check("publication");
    const layout = lease.runtime.appLayout.layout;
    if (
      !layout ||
      layout.version < committedVersion ||
      lease.runtime.appLayout.state.kind !== "present"
    )
      throw new CoreLayoutPartial(
        "The layout was committed but could not be read back.",
      );
    return layout;
  }
  throw new CoreLayoutRefused(
    "Herdr's layout kept changing. Try again after the other editor finishes.",
  );
}

/**
 * Compatibility output follows committed membership; it never places
 * terminals. Callers pass only terminals their own run adopted. A `where`
 * the terminal already has is never overwritten, and no placeholder name is
 * invented: an unnamed space reads as Herdr names it (the first terminal's
 * folder, then the space's folder), else `where` is left unset.
 */
export async function captionAppPlacement(
  lease: CoreLayoutLease,
  addresses: readonly string[],
  layout: CoreAppLayout,
  authorized: () => void = () => {},
) {
  for (const address of addresses) {
    const space = layout.spaces.find((s) =>
      s.tabs.some((t) => t.terminals.includes(address)),
    );
    const tab = space?.tabs.find((t) => t.terminals.includes(address));
    if (!space || !tab) continue;
    const record = lease.runtime.core.mirror.terminal(address);
    const labels: Record<string, string> = {};
    if (record?.labels?.["herdr.space"] !== space.id)
      labels["herdr.space"] = space.id;
    if (record?.labels?.["herdr.tab"] !== tab.id) labels["herdr.tab"] = tab.id;
    const name = appSpaceName(
      space,
      (a) => lease.runtime.core.mirror.terminal(a)?.cwd,
    );
    if (!record?.labels?.where && name)
      labels.where =
        `${name} / ${tab.name || String(space.tabs.indexOf(tab) + 1)}`.slice(
          0,
          203,
        );
    if (!Object.keys(labels).length) continue;
    authorized();
    const fence = CoreOperationFence.admit(lease, address, null, {
      foreground: false,
    });
    await lease.runtime.label(fence, labels);
  }
}

/** The last segment of a folder path, as Herdr names an unnamed space. */
export const folderName = (path: unknown) =>
  typeof path === "string"
    ? (path
        .replace(/[\\/]+$/, "")
        .split(/[\\/]/)
        .pop() ?? "")
    : "";

/** Herdr's own name for a space (model.rs `space_name`), or "" if it has none. */
function appSpaceName(
  space: CoreAppLayout["spaces"][number],
  cwd: (address: string) => unknown,
): string {
  if (space.name) return space.name;
  const first = space.tabs.flatMap((t) => t.terminals)[0];
  return (first && folderName(cwd(first))) || folderName(space.folder);
}
