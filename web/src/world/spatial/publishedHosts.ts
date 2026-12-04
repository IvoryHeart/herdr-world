import { useSyncExternalStore } from "react";
import type { HostRuntime, WorldHost } from "../../../../shared/hosts";
import { worldRuntimeStore } from "../runtimeStore";
import { townScaleRuntime } from "../scale/sceneRuntime";

/**
 * The machines World publishes beside topology (`world.snapshot` `hosts`,
 * server/src/world/host-snapshots.ts): each host's own state and each of its
 * runtimes' states, as `shared/hosts.ts` names them. The World view's
 * bridges and gates show these (world-view design D4); views never derive a
 * machine's or runtime's state themselves.
 */
export type PublishedRuntime = Pick<
  HostRuntime,
  "connection_id" | "kind" | "version" | "installed" | "state" | "generation"
> & { error?: string; stale: boolean; actionable: boolean };

export type PublishedHost = Pick<
  WorldHost,
  "host_id" | "label" | "type" | "state" | "connection_ids"
> & {
  runtimes: PublishedRuntime[];
  installable: { kind: string; label: string }[];
};

const HOST_STATES = new Set<WorldHost["state"]>([
  "ready",
  "degraded",
  "unavailable",
  "empty",
  "disconnected",
]);
const RUNTIME_STATES = new Set<HostRuntime["state"]>([
  "disconnected",
  "connecting",
  "ready",
  "reconnecting",
  "stopping",
  "error",
  "absent",
]);

const text = (value: unknown) => (typeof value === "string" ? value : null);
const list = (value: unknown) => (Array.isArray(value) ? value : []);
const record = (value: unknown) =>
  value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;

function readRuntime(value: unknown): PublishedRuntime | null {
  const entry = record(value);
  const id = text(entry?.connection_id);
  const state = text(entry?.state) as HostRuntime["state"] | null;
  if (!entry || !id || !state || !RUNTIME_STATES.has(state)) return null;
  const error = text(record(entry.error)?.message);
  return {
    connection_id: id,
    kind: text(entry.kind) ?? "runtime",
    version: text(entry.version),
    installed: entry.installed === true,
    state,
    generation: typeof entry.generation === "number" ? entry.generation : 0,
    ...(error ? { error } : {}),
    stale: entry.stale !== false,
    actionable: entry.actionable === true,
  };
}

/** The published host records, read defensively; unknown entries are left out. */
export function readPublishedHosts(
  records: readonly unknown[] | undefined,
): PublishedHost[] {
  const hosts: PublishedHost[] = [];
  for (const value of records ?? []) {
    const entry = record(value);
    const id = text(entry?.host_id);
    const state = text(entry?.state) as WorldHost["state"] | null;
    if (!entry || !id || !state || !HOST_STATES.has(state)) continue;
    hosts.push({
      host_id: id,
      label: text(entry.label) ?? id,
      type: entry.type === "ssh" ? "ssh" : "local",
      state,
      connection_ids: list(entry.connection_ids).filter(
        (item): item is string => typeof item === "string",
      ),
      runtimes: list(entry.runtimes).flatMap((item) => {
        const runtime = readRuntime(item);
        return runtime ? [runtime] : [];
      }),
      installable: list(entry.installable_runtimes).flatMap((item) => {
        const choice = record(item);
        const kind = text(choice?.kind);
        return kind ? [{ kind, label: text(choice?.label) ?? kind }] : [];
      }),
    });
  }
  return hosts;
}

const NONE: readonly unknown[] = [];
let sceneRecords: {
  base: readonly unknown[];
  merged: readonly unknown[];
} | null = null;
/**
 * World's records, and the preview scene's machines after them
 * (scale/previewScene.ts); the same array while World's do not change.
 */
const publishedRecords = () => {
  const base = worldRuntimeStore.get().hosts ?? NONE;
  const scene = townScaleRuntime()?.hostRecords;
  if (!scene?.length) return base;
  if (sceneRecords?.base !== base)
    sceneRecords = { base, merged: [...base, ...scene] };
  return sceneRecords.merged;
};

/** The published host records; a new array only with a new publication. */
export function usePublishedHostRecords(): readonly unknown[] {
  return useSyncExternalStore(
    worldRuntimeStore.subscribe,
    publishedRecords,
    publishedRecords,
  );
}
