/**
 * The question every sender of terminal input asks before it dispatches
 * (openspec share-world, D9; task 5.1): may World type into this terminal
 * now? Only a shared container's connection can refuse; on any other host
 * the answer is always yes. The decision is the share's
 * (`share/drivers/gate.ts`); this is how the core's senders reach it.
 */

import type { SharedInputKind } from "../../../shared/shareDriverRules";
import type { SharedInputCheck } from "../share/drivers/gate";
import type { CoreMirrorTerminal } from "./mirror";
import { coreHarness } from "./topology";

/** Why World may not send `kind` into a terminal now, or null. */
export type CoreInputRefusal = (
  connectionId: string,
  generation: number,
  address: string,
  kind: SharedInputKind,
) => string | null;

/** The refusal over the connections known to be shared containers. */
export function coreInputRefusal(deps: {
  /** Whether a connection is a shared container. */
  shared(connectionId: string): boolean;
  /** The terminal as core shows it now. */
  terminal(
    connectionId: string,
    address: string,
  ): CoreMirrorTerminal | undefined;
  check?: SharedInputCheck;
}): CoreInputRefusal {
  return (connectionId, generation, terminal, kind) => {
    if (!deps.shared(connectionId)) return null;
    const { check } = deps;
    if (!check) return "This World can't drive shared containers.";
    const record = deps.terminal(connectionId, terminal);
    return check({
      connection_id: connectionId,
      generation,
      terminal,
      kind,
      agent: record !== undefined && coreHarness(record) !== null,
    });
  };
}
