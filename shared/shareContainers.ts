/**
 * The shared containers on this computer's container engines, as World
 * publishes them in `world.snapshot` (openspec share-world, D2 and D11): the
 * engine is the source of record, World reads it (after each action and on a
 * bounded watch) and every view, in every browser, displays this one value.
 * It holds no secret: names, ids and the engine's own status text.
 */
import {
  CONTAINER_ENGINE_LABELS,
  type ContainerEngineId,
  parseContainerEngine,
} from "./containerEngine";
import {
  parseShareNetwork,
  SHARE_NETWORK_WORDS,
  type ShareNetwork,
} from "./containerShare";

/**
 * Most containers, and most retained volumes, one publication lists. Past
 * it the first ones in a fixed order (engine, name, id) are published and
 * the rest counted in `omitted`, so Settings and the CLI show the same rows
 * and say how many more there are (R2-B8).
 */
const MAX_PUBLISHED_CONTAINERS = 200;

type PublishedContainerState = "running" | "stopped" | "other";

/** One shared container, by the engine's own id and name. */
export type PublishedContainer = {
  engine: ContainerEngineId;
  /** The engine's immutable id; a container made again under the name has another. */
  id: string;
  name: string;
  share_id: string;
  access: string | null;
  /** Its outbound network, by its label (design D11). */
  network: ShareNetwork;
  image: string;
  state: PublishedContainerState;
  /** The engine's own status text, for example "Up 2 hours". */
  status: string;
};

/**
 * A volume a share made that no container of World's uses now: a removed
 * container's workspace (kept on purpose, until the person removes it) or a
 * host key the engine wouldn't remove. Its name is the whole of how to
 * dispose of it: `<engine> volume rm <volume>` (`retainedDisposal`).
 */
export type RetainedVolume = {
  engine: ContainerEngineId;
  share_id: string;
  volume: string;
  kind: "workspace" | "host-key";
};

/** What the container engines hold of World's shared containers, and the image build. */
export type WorldShareContainers = {
  containers: PublishedContainer[];
  /** Volumes no container uses now; World never removes them by itself. */
  retained: RetainedVolume[];
  /** How many containers and retained volumes are past the published bound. */
  omitted: { containers: number; retained: number };
  /** An engine that couldn't answer, and why, in one plain sentence. */
  unavailable: { engine: ContainerEngineId; reason: string }[];
  /** Whether each engine that answered has the shared container image; null when it didn't say. */
  images: { engine: ContainerEngineId; built: boolean | null }[];
  /** The engine an image build is running on now, or null. */
  building: ContainerEngineId | null;
};

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
const text = (value: unknown): string | null =>
  typeof value === "string" ? value : null;

function readContainer(value: unknown): PublishedContainer | null {
  const row = record(value);
  const engine = parseContainerEngine(row?.engine);
  const state = row?.state;
  const [id, name, shareId, image, status] = [
    row?.id,
    row?.name,
    row?.share_id,
    row?.image,
    row?.status,
  ].map(text);
  const access = row?.access === null ? null : text(row?.access);
  // Published before the setting existed: none was the only network.
  const network =
    row?.network === undefined ? "none" : parseShareNetwork(row.network);
  if (
    !engine ||
    id === null ||
    name === null ||
    shareId === null ||
    image === null ||
    status === null ||
    network === null ||
    (row?.access !== null && access === null) ||
    (state !== "running" && state !== "stopped" && state !== "other")
  )
    return null;
  return {
    engine,
    id,
    name,
    share_id: shareId,
    access,
    network,
    image,
    state,
    status,
  };
}

const byEngineThen = <T extends { engine: string }>(
  rows: readonly T[],
  key: (row: T) => string,
): T[] =>
  [...rows].sort(
    (a, b) => a.engine.localeCompare(b.engine) || key(a).localeCompare(key(b)),
  );

/** The published inventory: rows in a fixed order, cut at the bound, the rest counted. */
export function boundShareContainers(
  value: Omit<WorldShareContainers, "omitted">,
): WorldShareContainers {
  const containers = byEngineThen(
    value.containers,
    ({ name, id }) => `${name} ${id}`,
  );
  const retained = byEngineThen(value.retained, ({ volume }) => volume);
  return {
    ...value,
    containers: containers.slice(0, MAX_PUBLISHED_CONTAINERS),
    retained: retained.slice(0, MAX_PUBLISHED_CONTAINERS),
    omitted: {
      containers: Math.max(0, containers.length - MAX_PUBLISHED_CONTAINERS),
      retained: Math.max(0, retained.length - MAX_PUBLISHED_CONTAINERS),
    },
  };
}

/** How a person removes a retained volume themselves; World never does it unasked. */
export function retainedDisposal(volume: RetainedVolume): string {
  return `${volume.engine} volume rm ${volume.volume}`;
}

function readRetained(value: unknown): RetainedVolume | null {
  const row = record(value);
  const engine = parseContainerEngine(row?.engine);
  const shareId = text(row?.share_id);
  const volume = text(row?.volume);
  const kind = row?.kind;
  if (
    !engine ||
    shareId === null ||
    volume === null ||
    (kind !== "workspace" && kind !== "host-key")
  )
    return null;
  return { engine, share_id: shareId, volume, kind };
}

const count = (value: unknown): number | null =>
  typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : null;

/** The inventory in a snapshot, or null when there is none or it isn't readable. */
export function parseWorldShareContainers(
  value: unknown,
): WorldShareContainers | null {
  const body = record(value);
  if (
    !body ||
    !Array.isArray(body.containers) ||
    !Array.isArray(body.unavailable) ||
    !Array.isArray(body.images) ||
    !Array.isArray(body.retained) ||
    body.containers.length > MAX_PUBLISHED_CONTAINERS ||
    body.retained.length > MAX_PUBLISHED_CONTAINERS
  )
    return null;
  const omitted = record(body.omitted);
  const more = {
    containers: count(omitted?.containers),
    retained: count(omitted?.retained),
  };
  if (more.containers === null || more.retained === null) return null;
  const retained: RetainedVolume[] = [];
  for (const entry of body.retained) {
    const read = readRetained(entry);
    if (!read) return null;
    retained.push(read);
  }
  const containers: PublishedContainer[] = [];
  for (const entry of body.containers) {
    const read = readContainer(entry);
    if (!read) return null;
    containers.push(read);
  }
  const unavailable: WorldShareContainers["unavailable"] = [];
  for (const entry of body.unavailable) {
    const row = record(entry);
    const engine = parseContainerEngine(row?.engine);
    const reason = text(row?.reason);
    if (!engine || reason === null) return null;
    unavailable.push({ engine, reason });
  }
  const images: WorldShareContainers["images"] = [];
  for (const entry of body.images) {
    const row = record(entry);
    const engine = parseContainerEngine(row?.engine);
    const built = row?.built;
    if (!engine || (built !== null && typeof built !== "boolean")) return null;
    images.push({ engine, built });
  }
  const building =
    body.building === null ? null : parseContainerEngine(body.building);
  if (body.building !== null && !building) return null;
  return {
    containers,
    retained,
    omitted: { containers: more.containers, retained: more.retained },
    unavailable,
    images,
    building,
  };
}

/** A container's state as every view and the CLI name it. */
export const SHARE_CONTAINER_STATE_LABELS: Record<
  PublishedContainerState,
  string
> = {
  running: "Running",
  stopped: "Stopped",
  other: "Not running",
};

/** One shared container in a line, for `herdr-world ls`. */
export function shareContainerLine(container: PublishedContainer): string {
  return `${container.share_id}: ${SHARE_CONTAINER_STATE_LABELS[container.state].toLowerCase()} on ${CONTAINER_ENGINE_LABELS[container.engine]}${container.status ? ` (${container.status})` : ""}; ${SHARE_NETWORK_WORDS[container.network].toLowerCase()}`;
}

/** What the CLI says past the published rows, or null when every row is listed. */
export function omittedLine(value: WorldShareContainers): string | null {
  const { containers, retained } = value.omitted;
  if (!containers && !retained) return null;
  const parts = [
    ...(containers ? [`${containers} more shared containers`] : []),
    ...(retained ? [`${retained} more kept volumes`] : []),
  ];
  return `${parts.join(" and ")} not listed; look in the engine itself.`;
}

/** One retained volume in a line, for `herdr-world ls`. */
export function retainedLine(volume: RetainedVolume): string {
  return `${volume.share_id}: ${volume.kind === "workspace" ? "workspace kept" : "SSH host key kept"} on ${CONTAINER_ENGINE_LABELS[volume.engine]}; remove it with \`${retainedDisposal(volume)}\``;
}
