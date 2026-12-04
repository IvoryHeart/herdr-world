import { useEffect, useState } from "react";
import { clock } from "../../clock";
import { afterTownStartup } from "../townStartup";
import { WORLD_OBSERVABILITY_UPDATED_EVENT } from "../../workspaceResource";
import {
  EMPTY_OFFICE_OBSERVABILITY,
  fetchOfficeObservability,
  type OfficeObservability,
} from "../officeObservability";

/** Optional service observation starts after cold Town paint. */
export function useTownObservability() {
  const [observability, setObservability] = useState<OfficeObservability>(
    EMPTY_OFFICE_OBSERVABILITY,
  );
  const [observabilityRevision, setObservabilityRevision] = useState(0);

  useEffect(() => {
    let disposed = false;
    const refresh = async () => {
      const next = await fetchOfficeObservability().catch(() => ({
        ...EMPTY_OFFICE_OBSERVABILITY,
        health: "degraded" as const,
        observedAt: clock.now(),
      }));
      if (!disposed) setObservability(next);
    };
    let timer: number | undefined;
    const cancelStartup = afterTownStartup(() => {
      void refresh();
      timer = clock.setInterval(() => void refresh(), 30_000);
    });
    return () => {
      cancelStartup();
      disposed = true;
      clock.clearInterval(timer);
    };
  }, [observabilityRevision]);

  useEffect(() => {
    const refresh = () => setObservabilityRevision((value) => value + 1);
    window.addEventListener(WORLD_OBSERVABILITY_UPDATED_EVENT, refresh);
    return () =>
      window.removeEventListener(WORLD_OBSERVABILITY_UPDATED_EVENT, refresh);
  }, []);

  return observability;
}
