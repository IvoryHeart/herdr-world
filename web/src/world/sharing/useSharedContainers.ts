import { useCallback, useEffect, useRef, useState } from "react";
import type { ContainersClient } from "./containersClient";
import type { ContainersList } from "./containersReply";

export const failureText = (cause: unknown, fallback: string) =>
  cause instanceof Error && cause.message ? cause.message : fallback;

/** The containers on this computer as the service lists them; read again on request. */
export function useSharedContainers(client: ContainersClient) {
  const [list, setList] = useState<ContainersList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++sequence.current;
    try {
      const next = await client.list();
      if (request !== sequence.current) return;
      setList(next);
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
  return { list, error, refresh };
}
