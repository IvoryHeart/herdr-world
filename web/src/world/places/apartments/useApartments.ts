import { useEffect, useSyncExternalStore } from "react";
import { bridge } from "../../../api";
import {
  type ApartmentsClient,
  WorldApartmentsStore,
  type WorldApartmentsState,
} from "./apartmentsStore";
import { apartmentsPreviewClient } from "./apartmentsPreview";

export { openApartments, WORLD_APARTMENTS_EVENT } from "./apartmentsStore";

let shared: WorldApartmentsStore | null = null;

/**
 * The page's one Apartments store, on World's bridge (or, for one load, the
 * synthetic residents of apartmentsPreview.ts).
 */
export function worldApartmentsStore() {
  shared ??= new WorldApartmentsStore(apartmentsPreviewClient(bridge));
  return shared;
}

/** Tests: the page's store answers from this client instead. */
export function setApartmentsClient(client: ApartmentsClient) {
  shared = new WorldApartmentsStore(client);
}

/**
 * Apartments' revision and connection epoch, heard while any component
 * shows Apartments. It reads no residents: see useApartmentPage.
 */
export function useApartments(): WorldApartmentsState {
  const store = worldApartmentsStore();
  useEffect(() => {
    store.start();
    return () => store.stop();
  }, [store]);
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
