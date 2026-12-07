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
