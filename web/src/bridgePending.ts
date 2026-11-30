import { UncertainRequestError } from "./uncertainRequest";

/**
 * The runtime a World write is for (`world.create`): a global request that
 * may write on that runtime, so its loss is uncertain and it retires with
 * that runtime's generation as a request scoped to the runtime does.
 */
export type RequestOwner = { connectionId: string; generation: number };

export type Pending = {
  resolve: (v: any) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout> | null;
  connectionId: string | null;
  clientGeneration: number;
  serverRuntimeGeneration: number | null;
  transportEpoch: number;
  legacyActiveLease: boolean;
  method: string;
  runtimeLease: object | undefined;
  chunks?: { total: number; parts: string[] };
  acceptsChunks: boolean;
  acceptsChunkAdmission: boolean;
  decodeAbort?: AbortController;
  owner?: RequestOwner;
};

/** A lost request's error: uncertain when it may have written on a runtime. */
export function lostRequestError(
  pending: Pick<Pending, "connectionId" | "owner" | "method">,
  message: string,
): Error {
  return pending.connectionId === null && !pending.owner
    ? new Error(message)
    : new UncertainRequestError(pending.method, message);
}

/** The runtime generation a request was sent for is no longer current. */
export function runtimeRetired(
  pending: Pending,
  generations: ReadonlyMap<string, number>,
): boolean {
  if (pending.owner)
    return (
      generations.get(pending.owner.connectionId) !== pending.owner.generation
    );
  return (
    pending.connectionId !== null &&
    pending.serverRuntimeGeneration !== null &&
    generations.get(pending.connectionId) !== pending.serverRuntimeGeneration
  );
}
