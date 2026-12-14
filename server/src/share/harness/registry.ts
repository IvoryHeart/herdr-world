import {
  HARNESS_REGISTRY,
  knownHarness,
} from "../../../../shared/harnessRegistry";
import { HEADLESS_HARNESSES } from "../../herdr-core/harness";
import { claudeSharedRun } from "./claude";
import type { SharedRunHarness, SharedRunSupport } from "./types";

const ADAPTERS: readonly SharedRunHarness[] = [claudeSharedRun];

export type SharedRunListing = {
  id: string;
  support: SharedRunSupport;
  adapter?: SharedRunHarness;
};

/**
 * Why a harness with no adapter can't run in a shared container, from what
 * World itself knows of it. A one-task command in the headless table
 * (`herdr-core/harness.ts`) shows only that such a run exists, so it is
 * planned: an adapter also needs the prompt on standard input, the token's
 * variable, the output's form and the usage-limit message, each checked.
 */
function supportWithoutAdapter(id: string): SharedRunSupport {
  if (!HEADLESS_HARNESSES.includes(id))
    return {
      state: "not_supported",
      reason: "World knows no command that makes it run one task and exit.",
    };
  if (!knownHarness(id))
    return {
      state: "not_supported",
      reason:
        "World only recognizes it when it runs: it can't start it or keep a token for it.",
    };
  return {
    state: "planned",
    reason:
      "World knows its one-task command, but hasn't checked how it takes a prompt and a token or reports a usage limit, and the container doesn't include it.",
  };
}

/**
 * Every harness World has an entry for or knows a one-task command of: its
 * adapter if any, else planned or not supported, with the reason.
 */
export function listSharedRunHarnesses(): SharedRunListing[] {
  const ids = new Set([
    ...HARNESS_REGISTRY.map((entry) => entry.id),
    ...HEADLESS_HARNESSES,
  ]);
  return [...ids].map((id) => {
    const adapter = ADAPTERS.find((each) => each.id === id);
    return adapter
      ? { id, support: adapter.support, adapter }
      : { id, support: supportWithoutAdapter(id) };
  });
}
