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

/** Most containers one publication lists; the engine's own list is longer only past this. */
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

/** What the container engines hold of World's shared containers, and the image build. */
export type WorldShareContainers = {
  containers: PublishedContainer[];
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
    body.containers.length > MAX_PUBLISHED_CONTAINERS
  )
    return null;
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
  return { containers, unavailable, images, building };
}

const STATE_WORDS: Record<PublishedContainerState, string> = {
  running: "running",
  stopped: "stopped",
  other: "not running",
};

/** One shared container in a line, for `herdr-world ls`. */
export function shareContainerLine(container: PublishedContainer): string {
  return `${container.share_id}: ${STATE_WORDS[container.state]} on ${CONTAINER_ENGINE_LABELS[container.engine]}${container.status ? ` (${container.status})` : ""}; ${SHARE_NETWORK_WORDS[container.network].toLowerCase()}`;
}
