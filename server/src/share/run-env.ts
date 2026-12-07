/**
 * Whose token a run in a shared container uses (share-world D5): always the
 * person whose World starts it, from that World's own Vault, passed as the
 * run's secret environment and nowhere else. A shared container never falls
 * back to a login stored on any computer or in the container, and never to
 * another person's token.
 */

import { harnessEntry, harnessId } from "../../../shared/harnessRegistry";
import { listSharedRunHarnesses } from "./harness/registry";
import type { SharedRunToken } from "./harness/types";

/** A refusal with one plain sentence for the person. */
export class SharedRunRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SharedRunRefused";
  }
}

export type SharedRunLaunch = {
  /** Whether the launch's host is a shared container. */
  sharedHost: boolean;
  /** The harness kind being launched, or null for a plain shell. */
  kind: string | null;
};

export type SharedRunEnvPorts = {
  /** This World's own token for a harness (by Herdr's id), if one is set. */
  token(harness: string): SharedRunToken | undefined;
};

/**
 * The secret environment for a launch, or undefined when it needs none:
 * a host that isn't a shared container, or a plain shell. Throws
 * `SharedRunRefused` when a shared container can't run that harness or
 * this World has no token for it.
 */
export function sharedRunSecretEnv(
  launch: SharedRunLaunch,
  ports: SharedRunEnvPorts,
): Record<string, string> | undefined {
  if (!launch.sharedHost || launch.kind === null) return undefined;
  const id = harnessId(launch.kind);
  const name = harnessEntry(id).name;
  const listing = listSharedRunHarnesses().find((entry) => entry.id === id);
  if (!listing?.adapter || listing.support.state !== "supported")
    throw new SharedRunRefused(
      `${name} can't run in a shared container yet${
        listing?.support.reason ? `: ${listing.support.reason}` : "."
      }`,
    );
  const token = ports.token(id);
  if (!token)
    throw new SharedRunRefused(
      `Set your ${name} token in Integrations → Vault first. A shared container only runs with the token of the person who starts the run.`,
    );
  return listing.adapter.credentialEnv(token);
}
