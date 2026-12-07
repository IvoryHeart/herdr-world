import type { UsageAnalyticsQuery } from "../../../../shared/usageAnalytics";
import { clock as webClock } from "../../clock";

/**
 * The switch for the testing-only usage fixture (`?usageFixture`, described
 * in `usageFixture.ts`), and the client the Usage store reads through. Only
 * this small part is in World's startup load; the synthetic data loads the
 * first time a read is answered while the switch is on.
 */

export type UsageFixtureMode =
  | "busy"
  | "stale"
  | "reached"
  | "empty"
  | "many"
  | "signin"
  | "week";

const PARAM = "usageFixture";
let mode: UsageFixtureMode | null | undefined;

/**
 * The switch, read once per page load; the parameter is removed.
 * @internal Exported for tests, through `usageFixture.ts`.
 */
export function usageFixtureMode(): UsageFixtureMode | null {
  if (mode !== undefined) return mode;
  mode = null;
  if (typeof location === "undefined") return mode;
  const url = new URL(location.href);
  const value = url.searchParams.get(PARAM);
  if (value === null) return mode;
  mode =
    value === "reached" ||
    value === "empty" ||
    value === "stale" ||
    value === "many" ||
    value === "signin" ||
    value === "week"
      ? value
      : // The World view's preview scene (`?scene=world-preview`,
        // scale/scaleScene.ts) shows a whole week: its sky chart.
        url.searchParams.get("scene") === "world-preview"
        ? "week"
        : "busy";
  url.searchParams.delete(PARAM);
  history.replaceState(history.state, "", url);
  return mode;
}

/**
 * For tests: forget the switch so the next read sees the URL again.
 * @internal
 */
export function resetUsageFixture() {
  mode = undefined;
}

type Client = {
  call(method: string, params?: Record<string, unknown>): Promise<unknown>;
};

/** An agent's pane on the page, as World published it. */
export type UsageFixturePane = {
  connectionId: string;
  generation: number;
  paneId: string;
  harness: string;
};

/**
 * The client the Usage store reads through: the fixture's while it is on.
 * The fixture's data (`usageFixture.ts`) loads on its first read.
 */
export function usageFixtureClient(
  client: Client,
  clock: () => number = () => webClock.now(),
  panes: () => readonly UsageFixturePane[] = () => [],
): Client {
  return {
    call: (method, params) => {
      const fixture = usageFixtureMode();
      if (!fixture || method !== "world.usage.analytics")
        return client.call(method, params);
      const now = clock();
      const onPage = panes();
      return import("./usageFixture").then(({ usageFixture }) =>
        usageFixture(
          now,
          fixture,
          (params ?? {}) as UsageAnalyticsQuery,
          onPage,
        ),
      );
    },
  };
}
