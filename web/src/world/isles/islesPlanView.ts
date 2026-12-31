/**
 * How the World view is looked at, as a plan: every building's roof off, and
 * the camera straight above, each switched alone. Per-browser presentation in this page's memory,
 * as the camera's own pose is (world-view design D12): kept across view
 * switches, never stored, and no World fact.
 */
export type IslesPlanView = {
  /** Every building's roof and upper walls are off, however far the camera stands. */
  roofless: boolean;
  /** The camera looks straight down. */
  down: boolean;
};

let view: IslesPlanView = { roofless: false, down: false };
const listeners = new Set<() => void>();

function set(next: IslesPlanView) {
  view = next;
  for (const listener of listeners) listener();
}

export const islesPlanView = {
  get: () => view,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  /** Every roof off or on again; the camera stays as it is. */
  toggleRoofs() {
    set({ ...view, roofless: !view.roofless });
  },
  /** Straight down or at the usual angle, the roofs as they are. */
  toggleDown() {
    set({ ...view, down: !view.down });
  },
  /** @internal As the page starts, for tests. */
  reset() {
    set({ roofless: false, down: false });
  },
};
