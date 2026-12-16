/**
 * What this World's person may do in each shared terminal (openspec
 * share-world, D9; task 5.1), published with `share_drivers` so a view only
 * shows it: the driver changes the rules and the share's grant accept, and,
 * for each kind of input, whether the dispatch-time check would let it go
 * now and why not. The same checks run again at dispatch.
 */

import {
  allowedShareDriverActions,
  SHARED_INPUT_ACTIONS,
  type SharedInputDecisions,
  type SharedTerminalActions,
} from "../../../../shared/shareDriverRules";
import {
  type DriveScope,
  SHARE_ACTION_TERMINALS,
  type ShareDriversAt,
} from "../../../../shared/shareDrivers";
import type { Person } from "../../../../shared/shareTasks";
import type { SharedInputCheck } from "./gate";
import type { ShareDriverWatch } from "./watch";

const REASON_LIMIT = 400;
const UNKNOWN =
  "World can't say what runs in this terminal right now; try again in a moment.";

const clip = (reason: string | null) =>
  reason === null ? null : reason.slice(0, REASON_LIMIT);

/** The host's published drivers with this World's decisions for each terminal. */
export function withShareActions(
  host: ShareDriversAt,
  ports: {
    watch: Pick<ShareDriverWatch, "liveTerminals" | "live" | "occupant">;
    me(): Person;
    /** The composed dispatch check: the gate and the grant. */
    decide: SharedInputCheck;
    /** Why the grant doesn't cover driving with these scopes, or null. */
    grant(connectionId: string, scopes: readonly DriveScope[]): string | null;
  },
): ShareDriversAt {
  if (host.state !== "ready") return { ...host, actions: [] };
  const target = {
    connection_id: host.connection_id,
    generation: host.generation,
  };
  const live = ports.watch.liveTerminals(target) ?? [];
  const named = [
    ...new Set([...live, ...host.terminals.map((each) => each.terminal)]),
  ].slice(0, SHARE_ACTION_TERMINALS);
  const me = ports.me();
  const actions = named.map((terminal): SharedTerminalActions => {
    const shown = ports.watch.live(target, terminal);
    const agent = shown?.agent ?? false;
    const input = Object.fromEntries(
      Object.entries(SHARED_INPUT_ACTIONS).map(([action, kind]) => [
        action,
        clip(ports.decide({ ...target, terminal, kind, agent })),
      ]),
    ) as SharedInputDecisions;
    const occupant = shown
      ? ports.watch.occupant(target, terminal, shown.agent)
      : null;
    if (!occupant) return { terminal, offers: [], why_not: UNKNOWN, input };
    const entry = host.terminals.find((each) => each.terminal === terminal) ?? {
      terminal,
      revision: 0,
    };
    const { offers, whyNot } = allowedShareDriverActions(
      entry,
      me,
      occupant,
      (scopes) => ports.grant(host.connection_id, scopes),
    );
    return { terminal, offers, why_not: clip(whyNot), input };
  });
  return { ...host, actions };
}
