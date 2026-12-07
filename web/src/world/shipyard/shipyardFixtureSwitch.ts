/**
 * The switch for the testing-only Shipyard fixture (`?shipyardFixture`,
 * described in `shipyardFixture.ts`), and the service the Shipyard store
 * reads through while it is on. Only this small part is in World's startup
 * load; the synthetic pipeline loads with the first read.
 */

export type ShipyardFixtureMode =
  | "ready"
  | "failing"
  | "stale"
  | "limited"
  | "off"
  | "empty"
  | "offline"
  | "many"
  | "ship";

const MODES: readonly ShipyardFixtureMode[] = [
  "ready",
  "failing",
  "stale",
  "limited",
  "off",
  "empty",
  "offline",
  "many",
  "ship",
];
const PARAM = "shipyardFixture";
let mode: ShipyardFixtureMode | null | undefined;

/**
 * The switch, read once per page load; the parameter is removed.
 * @internal Exported for tests, through `shipyardFixture.ts`.
 */
export function shipyardFixtureMode(): ShipyardFixtureMode | null {
  if (mode !== undefined) return mode;
  mode = null;
  if (typeof location === "undefined") return mode;
  const url = new URL(location.href);
  const value = url.searchParams.get(PARAM);
  if (value === null) return mode;
  mode = (MODES as readonly string[]).includes(value)
    ? (value as ShipyardFixtureMode)
    : "ready";
  url.searchParams.delete(PARAM);
  history.replaceState(history.state, "", url);
  return mode;
}

/**
 * For tests: forget the switch (`resetShipyardFixture` also forgets the
 * fixture's own reads).
 * @internal
 */
export function resetShipyardFixtureMode() {
  mode = undefined;
}

/** The fixture's service, when the switch is on. */
export function shipyardFixtureFetch() {
  const current = shipyardFixtureMode();
  if (!current) return null;
  return (input: string | URL | Request) =>
    import("./shipyardFixture").then(({ shipyardFixtureAnswer }) =>
      shipyardFixtureAnswer(current, input),
    );
}
