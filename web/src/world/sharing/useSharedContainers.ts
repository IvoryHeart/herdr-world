import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { WorldShareContainers } from "../../../../shared/shareContainers";
import { worldRuntimeStore } from "../runtimeStore";
import type { ContainersClient } from "./containersClient";
import type { ContainersWords } from "./containersReply";
import { inventoryList } from "./publishedContainers";

export const failureText = (cause: unknown, fallback: string) =>
  cause instanceof Error && cause.message ? cause.message : fallback;

/** The part of World's replica this hook reads; a test hands in its own. */
export type InventorySource = {
  subscribe(listener: () => void): () => void;
  get(): { shareContainers?: WorldShareContainers };
};

/**
 * The containers on this computer as World publishes them in `world.snapshot`
 * (shared/shareContainers.ts), so every Settings window, browser and the CLI
 * agree. `refresh` asks the service to look at the engines now (its answer
 * carries only the fixed words the dialogs show); the list a window shows
 * comes only from World's publication, and is null (pending) until there is
 * one. This hook keeps no list of its own.
 */
export function useSharedContainers(
  client: ContainersClient,
  source: InventorySource = worldRuntimeStore,
) {
  const [reply, setReply] = useState<ContainersWords | null>(null);
  const [error, setError] = useState<string | null>(null);
  const read = () => source.get().shareContainers;
  // The server renderer reads the same published value (no live updates).
  const published = useSyncExternalStore(source.subscribe, read, read);
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++sequence.current;
    try {
      const next = await client.list();
      if (request !== sequence.current) return;
      setReply(next);
      setError(null);
    } catch (cause) {
      if (request !== sequence.current) return;
      setError(failureText(cause, "World could not list shared containers."));
    }
  }, [client]);
  useEffect(() => {
    void refresh();
    return () => {
      sequence.current += 1;
    };
  }, [refresh]);
  const list = useMemo(
    () => inventoryList(reply, published),
    [reply, published],
  );
  /** True until the first answer or failure: the panel shows progress. */
  const loading = !reply && !error;
  return { list, error, loading, refresh };
}
