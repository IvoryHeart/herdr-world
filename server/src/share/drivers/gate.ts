/**
 * Whether World may send input into a shared container's terminal (openspec
 * share-world, D9; task 5.1). Every way World itself types into a herdr-core
 * terminal (a page's typing, Chat messages, answers and keys, Ranger's
 * prompts, float shells) asks this at dispatch, and it refuses unless this
 * World holds the terminal's driver lock for what runs there, with the scope
 * the input needs. It refuses until the share's drivers are known (closed by
 * default). It never governs another host.
 *
 * This is coordination between Worlds, not a security boundary: whoever has
 * the share's account can type into its terminals without any World.
 */

import type { Person } from "../../../../shared/shareTasks";
import {
  driveRefusal,
  type SharedInputKind,
  sameOccupant,
  scopesFor,
} from "../../../../shared/shareDriverRules";
import type { ShareTarget } from "../target";
import type { ShareDriverWatch } from "./watch";

/** One input World is about to send into a shared container. */
type SharedInput = ShareTarget & {
  terminal: string;
  kind: SharedInputKind;
  /** Whether core shows an agent there right now. */
  agent: boolean;
};

/** Why it may not be sent, in one plain sentence, or null. */
export type SharedInputCheck = (input: SharedInput) => string | null;

/** The one check every sender asks, opened once the share's drivers exist. */
export class SharedInputGate {
  private check: SharedInputCheck | null = null;

  open(check: SharedInputCheck): void {
    this.check = check;
  }

  readonly refusal: SharedInputCheck = (input) =>
    this.check
      ? this.check(input)
      : "World can't say who drives this shared container yet.";
}

/** The check over this World's own locks and the drivers it last read. */
export function shareInputCheck(ports: {
  now(): number;
  watch: ShareDriverWatch;
  /** This World's person, as last known. */
  me(): Person;
}): SharedInputCheck {
  const { watch } = ports;
  return (input) => {
    const { terminal, kind } = input;
    const now = ports.now();
    const entry = watch
      .current(input)
      ?.file.terminals.find((each) => each.terminal === terminal);
    const hold = watch.holds.current(input, terminal, now);
    if (!hold) {
      const driver = entry?.driver;
      return driver && driver.by.world !== ports.me().world
        ? `${driver.by.name} is driving this terminal; one driver at a time.`
        : "Take this terminal to drive it first: only a shared terminal's driver can type into it.";
    }
    const occupant = watch.occupant(
      input,
      terminal,
      input.agent || watch.live(input, terminal)?.agent === true,
    );
    if (!occupant)
      return "World can't say what runs in this terminal right now; try again in a moment.";
    if (!sameOccupant(hold.agent, occupant))
      return "What runs in this terminal changed since you took it; take it again to drive it.";
    const missing = scopesFor(kind, occupant).filter(
      (scope) => !hold.scopes.includes(scope),
    );
    if (missing.length)
      return missing.includes("drive:approve")
        ? "You drive this agent for prompts only; its questions wait for its owner."
        : "You drive this terminal for approvals only, so World sends it no prompts or typing.";
    return driveRefusal(entry ?? {}, ports.me(), hold.scopes, occupant);
  };
}
