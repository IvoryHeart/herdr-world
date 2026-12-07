import { HARNESS_REGISTRY } from "../../../../shared/harnessRegistry";
import { claudeSharedRun } from "./claude";
import type { SharedRunHarness, SharedRunSupport } from "./types";

const ADAPTERS: readonly SharedRunHarness[] = [claudeSharedRun];

export type SharedRunListing = {
  id: string;
  support: SharedRunSupport;
  adapter?: SharedRunHarness;
};

/** Every harness in World's registry: its adapter if any, else planned. */
export function listSharedRunHarnesses(): SharedRunListing[] {
  return HARNESS_REGISTRY.map((entry) => {
    const adapter = ADAPTERS.find((a) => a.id === entry.id);
    return adapter
      ? { id: entry.id, support: adapter.support, adapter }
      : {
          id: entry.id,
          support: { state: "planned", reason: "No shared-run adapter yet." },
        };
  });
}

/** The adapter for a harness, or undefined when none has landed yet. */
export function sharedRunAdapter(id: string): SharedRunHarness | undefined {
  const adapter = ADAPTERS.find((a) => a.id === id);
  return adapter?.support.state === "supported" ? adapter : undefined;
}
