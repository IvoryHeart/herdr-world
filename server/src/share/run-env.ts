/**
 * Whose token a run in a shared container uses (share-world D5): always the
 * person whose World starts it, from that World's own Vault. The token stays
 * there: World makes the run's model calls itself (`broker/`), and only the
 * harness's headless command is started (`shared-run-program.ts`). A shared
 * container never falls back to a login stored on any computer or in the
 * container, and never to another person's token.
 */

import { harnessEntry, harnessId } from "../../../shared/harnessRegistry";
import { listSharedRunHarnesses } from "./harness/registry";
import type { CoreLaunchProgram } from "../herdr-core/launch-file";
import type { SharedRunHarness, SharedRunToken } from "./harness/types";
import { sharedRunProgram } from "./shared-run-program";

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
  /** Whether it names an agent profile. */
  profile: boolean;
  /** Whether it resumes an earlier agent. */
  resume: boolean;
  /** The first message: a headless run's prompt. */
  prompt: string;
};

export type SharedRunEnvPorts = {
  /** This World's own token for a harness (by Herdr's id), if one is set. */
  token(harness: string): SharedRunToken | undefined;
};

/** What a launch in a shared container starts with. */
export type SharedRunPlan = {
  /** Whose model calls World makes for the run; it holds no token. */
  adapter: SharedRunHarness;
  /** The harness, as a person knows it. */
  name: string;
  /** The adapter's headless command, started directly (D5). */
  program: CoreLaunchProgram;
};

/** The harness's shared-run adapter, or a refusal with its reason. */
function supportedAdapter(id: string): SharedRunHarness {
  const name = harnessEntry(id).name;
  const listing = listSharedRunHarnesses().find((entry) => entry.id === id);
  if (!listing?.adapter || listing.support.state !== "supported")
    throw new SharedRunRefused(
      `${name} can't run in a shared container yet${
        listing?.support.reason ? `: ${listing.support.reason}` : "."
      }`,
    );
  return listing.adapter;
}

/**
 * The plan for a launch, or undefined when it needs none: a host that isn't
 * a shared container, or a plain shell. A harness spends the person's
 * account, so in a shared container it runs only as its adapter's headless command (D5,
 * version 1): a profile, a resume or a launch without a prompt would be an
 * interactive session, and is refused. Throws `SharedRunRefused` with one
 * plain sentence when the launch is refused, the container can't run that
 * harness, or this World has no token for it.
 */
export function sharedRunPlan(
  launch: SharedRunLaunch,
  ports: SharedRunEnvPorts,
): SharedRunPlan | undefined {
  if (!launch.sharedHost || launch.kind === null) return undefined;
  const id = harnessId(launch.kind);
  const name = harnessEntry(id).name;
  const adapter = supportedAdapter(id);
  if (launch.profile)
    throw new SharedRunRefused(
      `In a shared container ${name} runs headless only, so agent profiles aren't used there yet.`,
    );
  if (launch.resume)
    throw new SharedRunRefused(
      `In a shared container ${name} runs headless only, so an agent can't be resumed there; start a new run with a prompt.`,
    );
  if (!launch.prompt.trim())
    throw new SharedRunRefused(
      `A run in a shared container needs a prompt: ${name} runs there headless, with no interactive session.`,
    );
  if (!ports.token(id))
    throw new SharedRunRefused(
      `Set your ${name} token in Integrations → Vault first. A shared container only runs with the token of the person who starts the run.`,
    );
  return {
    adapter,
    name,
    program: sharedRunProgram(adapter, launch.prompt.trim()),
  };
}
