import { useEffect, useState, useSyncExternalStore } from "react";
import type {
  ApartmentBlocksQuery,
  ApartmentBlocksResult,
  WorldApartmentCounts,
} from "../../../../../shared/apartmentBlocks";
import { worldRuntimeStore } from "../../runtimeStore";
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
  // Read with the residents so a preview client's counts follow its list.
  useApartments();
  return worldApartmentsStore().previewCounts() ?? counts;
}

export type ApartmentBlocksState = {
  result: ApartmentBlocksResult | null;
  /** The last query failed; the text says why. */
  error: string | null;
};

/**
 * The service's answer to `query`, asked again whenever Apartments change
 * (the residents' revision); null `query` asks nothing.
 */
export function useApartmentBlocks(
  query: ApartmentBlocksQuery | null,
): ApartmentBlocksState {
  const { revision } = useApartments();
  const key = query ? JSON.stringify(query) : "";
  const [state, setState] = useState<ApartmentBlocksState & { key: string }>({
    result: null,
    error: null,
    key: "",
  });
  useEffect(() => {
    if (!key) return;
    let live = true;
    worldApartmentsStore()
      .blocks(JSON.parse(key) as ApartmentBlocksQuery)
      .then(
        (result) => {
          if (live) setState({ result, error: null, key });
        },
        (cause: unknown) => {
          if (live)
            setState((before) => ({
              ...before,
              error: cause instanceof Error ? cause.message : String(cause),
            }));
        },
      );
    return () => {
      live = false;
    };
  }, [key, revision]);
  // A new query shows nothing of the last one's floors.
  return state.key === key
    ? { result: state.result, error: state.error }
    : { result: null, error: state.error };
}
