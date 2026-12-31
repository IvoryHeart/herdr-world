/**
 * How the World view is looked at, as a plan: every building's roof off, and
 * the camera straight above. Per-browser presentation in this page's memory,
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
  /** Roofs off comes with the view from straight above; on puts both back. */
  toggleRoofs() {
    const roofless = !view.roofless;
    set({ roofless, down: roofless });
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
