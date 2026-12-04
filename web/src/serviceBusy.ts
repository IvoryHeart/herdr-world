import { useSyncExternalStore } from "react";
import { bridge } from "./api";

const subscribe = (changed: () => void) => bridge.onBusy(changed);
const read = () => bridge.busy;

/**
 * World answers this page's heartbeat late on an open socket: it is busy,
 * not gone, so the page keeps what it shows and says so (#1669). This is
 * the page's own link state, not a World fact.
 */
export function useServiceBusy(): boolean {
  return useSyncExternalStore(subscribe, read, read);
}
