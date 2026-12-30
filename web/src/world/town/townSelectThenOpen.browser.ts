import { spatialSelection } from "../spatial/play/selection";

/**
 * Presses an agent or its desk twice, as a player does: the first press
 * selects it (its card shows and nothing opens), the second opens it. The
 * caller checks what opened. Starts with nothing selected.
 */
export async function selectThenOpen({
  press,
  host,
  opens,
  check,
  waitFor,
}: {
  press: () => void;
  host: HTMLElement;
  /** How many windows and terminals Town has opened so far. */
  opens: () => number;
  check: (condition: boolean, message: string) => void;
  waitFor: (condition: () => boolean, message: string) => Promise<void>;
}) {
  spatialSelection.set([]);
  const before = opens();
  press();
  await waitFor(
    () => host.querySelector(".play-card:not(.play-finder)") !== null,
    "a first press did not select the agent and show its card",
  );
  check(opens() === before, "a first press opened a window; it only selects");
  press();
}
