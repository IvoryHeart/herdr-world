import { useEffect, useState, useSyncExternalStore } from "react";
import type {
  ApartmentBlocksQuery,
  ApartmentBlocksResult,
  WorldApartmentCounts,
} from "../../../../../shared/apartmentBlocks";
import type {
  ApartmentPage,
  ApartmentPageQuery,
} from "../../../../../shared/apartmentPages";
import { worldRuntimeStore } from "../../runtimeStore";
import type { WorldApartmentsStore } from "./apartmentsStore";
import { useApartments, worldApartmentsStore } from "./useApartments";

const published = () => worldRuntimeStore.get().apartments ?? null;

/**
 * Apartments' resident counts by harness as World published them in
 * `world.snapshot` (town-apartments-blocks D8): the sign, Board's hub and
 * the blocks show these, never a count of their own. A synthetic preview
 * client stands in for the service's counts.
 */
export function useApartmentCounts(): WorldApartmentCounts | null {
  const counts = useSyncExternalStore(
    worldRuntimeStore.subscribe,
    published,
    published,
  );
  // A preview client's counts follow its own revision (an eviction).
  useApartments();
  return worldApartmentsStore().previewCounts() ?? counts;
}

export type ApartmentReadState<T> = {
  result: T | null;
  /** The last read failed; the text says why. */
  error: string | null;
};

type Held<T> = ApartmentReadState<T> & {
  /** The query and connection epoch this answer belongs to. */
  token: string;
  /** A read is out for `token`. */
  busy: boolean;
  /** The revision the last failure was at: asked again after it moves. */
  failedAt: number;
  /**
   * The revision the last read was asked at. An answer older than it (a
   * service behind its notice) is asked again only once the revision
   * moves on, never in a loop.
   */
  askedAt: number;
};

/**
 * The service's answer to `key`, asked once and again only when it could
 * have changed: the service's revision passed the answer's, or the
 * connection is new (#1740). One read is out at a time; a notice while it
 * is out asks once more after it. An empty `key` asks nothing.
 */
function useApartmentRead<T extends { revision: number }>(
  key: string,
  read: (store: WorldApartmentsStore, key: string) => Promise<T>,
): ApartmentReadState<T> {
  const { revision, epoch } = useApartments();
  const token = key ? `${epoch}\0${key}` : "";
  const [held, setHeld] = useState<Held<T>>({
    token: "",
    result: null,
    error: null,
    busy: false,
    failedAt: -1,
    askedAt: -1,
  });
  useEffect(() => {
    if (!token) return;
    if (held.token === token) {
      if (held.busy) return;
      if (held.result && held.result.revision >= revision) return;
      if (held.result && held.askedAt >= revision) return;
      if (held.error !== null && held.failedAt >= revision) return;
    }
    const mine = held.token === token;
    setHeld({
      token,
      result: mine ? held.result : null,
      error: mine ? held.error : null,
      busy: true,
      failedAt: mine ? held.failedAt : -1,
      askedAt: revision,
    });
    read(worldApartmentsStore(), key).then(
      (result) =>
        setHeld((before) =>
          before.token !== token
            ? before
            : {
                token,
                // A late answer never replaces a newer one.
                result:
                  before.result && before.result.revision > result.revision
                    ? before.result
                    : result,
                error: null,
                busy: false,
                failedAt: -1,
                askedAt: before.askedAt,
              },
        ),
      (cause: unknown) =>
        setHeld((before) =>
          before.token !== token
            ? before
            : {
                ...before,
                error: cause instanceof Error ? cause.message : String(cause),
                busy: false,
                failedAt: revision,
              },
        ),
    );
  }, [token, revision, held, key, read]);
  // A new query shows nothing of the last one's answer.
  return held.token === token && token
    ? { result: held.result, error: held.error }
    : { result: null, error: null };
}

export type ApartmentBlocksState = ApartmentReadState<ApartmentBlocksResult>;

const readBlocks = (store: WorldApartmentsStore, key: string) =>
  store.blocks(JSON.parse(key) as ApartmentBlocksQuery);

/**
 * The service's floors, directory or day list for `query`, asked again
 * only when Apartments changed since; null `query` asks nothing.
 */
export function useApartmentBlocks(
  query: ApartmentBlocksQuery | null,
): ApartmentBlocksState {
  return useApartmentRead(query ? JSON.stringify(query) : "", readBlocks);
}

const readPage = (store: WorldApartmentsStore, key: string) =>
  store.page(JSON.parse(key) as ApartmentPageQuery);

/**
 * A page of residents (shared/apartmentPages.ts): the window's or the
 * concierge's search, an open card's resident, the sign's arrivals. Asked
 * again only when Apartments changed since; null `query` asks nothing.
 */
export function useApartmentPage(
  query: ApartmentPageQuery | null,
): ApartmentReadState<ApartmentPage> {
  return useApartmentRead(query ? JSON.stringify(query) : "", readPage);
}
