/**
 * The replies of the `containers.*` verbs (server/src/features/containers),
 * read into typed values. A reply that is not the expected shape is refused
 * with a plain sentence, never shown half-read.
 */

import {
  type ContainerEngineId,
  parseContainerEngine,
} from "../../../../shared/containerEngine";
import {
  parseShareNetwork,
  type ShareNetwork,
} from "../../../../shared/containerShare";
import type { RetainedVolume } from "../../../../shared/shareContainers";
import type { ImageState } from "./imageBuildReply";
import { fields, list, ReplyError, text } from "./replyReading";

type ContainerState = "running" | "stopped" | "other";

export type SharedContainer = {
  engine: ContainerEngineId;
  /** The engine's own id for the container. */
  id: string;
  name: string;
  shareId: string;
  access: string | null;
  /** Its outbound network, as World read it from the engine (D11). */
  network: ShareNetwork;
  image: string;
  state: ContainerState;
  /** The engine's own status text, for example "Up 2 hours". */
  status: string;
};

type EngineProblem = { engine: ContainerEngineId; reason: string };

type HarnessSupportState = "supported" | "planned" | "not_supported";

export type HarnessListing = {
  id: string;
  support: { state: HarnessSupportState; reason?: string };
};

/**
 * What the Containers screens show: the rows are World's published
 * inventory (`publishedContainers.ts`); the protections, harnesses and what
 * a build downloads are the service's fixed words (`ContainersWords`).
 */
export type ContainersList = {
  containers: SharedContainer[];
  unavailable: EngineProblem[];
  /** Volumes no container uses now: kept workspaces and host keys. */
  retained: RetainedVolume[];
  /** How many rows are past the published bound. */
  omitted: { containers: number; retained: number };
  hardening: string[];
  harnesses: HarnessListing[];
  image: ImageState;
};

/** The `world.containers.list` reply: the service's fixed words, never the rows. */
export type ContainersWords = Pick<
  ContainersList,
  "hardening" | "harnesses"
> & {
  image: Pick<ImageState, "note">;
};

function engine(value: unknown): ContainerEngineId {
  const id = parseContainerEngine(value);
  if (!id) throw new ReplyError();
  return id;
}

function state(value: unknown): ContainerState {
  if (value === "running" || value === "stopped" || value === "other")
    return value;
  throw new ReplyError();
}

function networkOf(value: unknown): ShareNetwork {
  const network = value === undefined ? "none" : parseShareNetwork(value);
  if (!network) throw new ReplyError();
  return network;
}

function supportState(value: unknown): HarnessSupportState {
  if (value === "supported" || value === "planned" || value === "not_supported")
    return value;
  throw new ReplyError();
}

function readContainer(value: unknown): SharedContainer {
  const row = fields(value);
  return {
    engine: engine(row.engine),
    id: text(row.id),
    name: text(row.name),
    shareId: text(row.shareId),
    access: row.access === null ? null : text(row.access),
    network: networkOf(row.network),
    image: text(row.image),
    state: state(row.state),
    status: text(row.status),
  };
}

function readHarness(value: unknown): HarnessListing {
  const row = fields(value);
  const support = fields(row.support);
  return {
    id: text(row.id),
    support: {
      state: supportState(support.state),
      ...(support.reason === undefined ? {} : { reason: text(support.reason) }),
    },
  };
}

export function parseContainersWords(reply: unknown): ContainersWords {
  const body = fields(reply);
  return {
    hardening: list(body.hardening, text),
    harnesses: list(body.harnesses, readHarness),
    image: { note: text(body.build_note) },
  };
}

/** The reply of `world.containers.start`: the container now running. */
export function parseStarted(reply: unknown): SharedContainer {
  return readContainer(fields(reply).container);
}

/** One thing to copy in; the same two shapes the service takes. */
export type CopyInItem =
  | { kind: "repository"; path: string; branch: string }
  | { kind: "file"; path: string };

/** How one item ended, in the service's own words. */
export type CopyInOutcome = {
  item: CopyInItem;
  status: "copied" | "refused" | "failed";
  reason?: string;
  destination?: string;
};

export type CopyInReply = {
  /** The container's name, as the service answers it. */
  container: string;
  /** One outcome per item sent, in the order sent. */
  results: CopyInOutcome[];
  historyRecorded: boolean;
};

function readCopyInItem(value: unknown): CopyInItem {
  const row = fields(value);
  if (row.kind === "repository")
    return {
      kind: "repository",
      path: text(row.path),
      branch: text(row.branch),
    };
  if (row.kind === "file") return { kind: "file", path: text(row.path) };
  throw new ReplyError();
}

function readOutcome(value: unknown): CopyInOutcome {
  const row = fields(value);
  const { status } = row;
  if (status !== "copied" && status !== "refused" && status !== "failed")
    throw new ReplyError();
  return {
    item: readCopyInItem(row.item),
    status,
    ...(row.reason === undefined ? {} : { reason: text(row.reason) }),
    ...(row.destination === undefined
      ? {}
      : { destination: text(row.destination) }),
  };
}

/**
 * The reply of `world.containers.copy_in`. It must carry one outcome for each
 * of the `sent` items, or it is not understood.
 */
export function parseCopyIn(reply: unknown, sent: number): CopyInReply {
  const body = fields(reply);
  const results = list(body.results, readOutcome);
  if (results.length !== sent || typeof body.history_recorded !== "boolean")
    throw new ReplyError();
  return {
    container: text(body.container),
    results,
    historyRecorded: body.history_recorded,
  };
}
