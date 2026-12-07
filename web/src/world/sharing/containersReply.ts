/**
 * The replies of the `containers.*` verbs (server/src/features/containers),
 * read into typed values. A reply that is not the expected shape is refused
 * with a plain sentence, never shown half-read.
 */

import {
  type ContainerEngineId,
  parseContainerEngine,
} from "../../../../shared/containerEngine";

type ContainerState = "running" | "stopped" | "other";

export type SharedContainer = {
  engine: ContainerEngineId;
  /** The engine's own id for the container. */
  id: string;
  name: string;
  shareId: string;
  access: string | null;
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

export type ContainersList = {
  containers: SharedContainer[];
  unavailable: EngineProblem[];
  hardening: string[];
  harnesses: HarnessListing[];
};

const NOT_UNDERSTOOD =
  "World's reply about shared containers was not understood.";

class ReplyError extends Error {
  constructor() {
    super(NOT_UNDERSTOOD);
  }
}

type Fields = { readonly [key: string]: unknown };

function fields(value: unknown): Fields {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new ReplyError();
  return Object.fromEntries(Object.entries(value));
}

function text(value: unknown): string {
  if (typeof value !== "string") throw new ReplyError();
  return value;
}

function list<T>(value: unknown, read: (item: unknown) => T): T[] {
  if (!Array.isArray(value)) throw new ReplyError();
  return value.map(read);
}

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

export function parseContainersList(reply: unknown): ContainersList {
  const body = fields(reply);
  return {
    containers: list(body.containers, readContainer),
    unavailable: list(body.unavailable, (item) => {
      const row = fields(item);
      return { engine: engine(row.engine), reason: text(row.reason) };
    }),
    hardening: list(body.hardening, text),
    harnesses: list(body.harnesses, readHarness),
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
  container: SharedContainer;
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
    container: readContainer(body.container),
    results,
    historyRecorded: body.history_recorded,
  };
}
