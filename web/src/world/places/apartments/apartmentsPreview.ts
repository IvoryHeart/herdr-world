import { clock } from "../../../clock";
import { STARTER_PROFILES } from "../../../../../shared/agentProfile";
import {
  type WorldRuntimeConnection,
  worldRuntimeStore,
} from "../../runtimeStore";
import { townScaleRuntime } from "../../scale/sceneRuntime";
import {
  type FixtureApartmentsHost,
  fixtureApartmentsClient,
  fixtureBlockResidents,
  fixtureLoglessResident,
  fixtureManyResidents,
} from "../../testing/apartmentsFixture";
import type { ApartmentsClient } from "./apartmentsStore";

export const APARTMENTS_PREVIEW_PARAM = "apartments-preview";

/**
 * Explicit, one-load testing switch: `?apartments-preview=avatars` shows
 * synthetic residents, one per way a resident finds its avatar and one of a
 * harness World reads no log of, in place of the service's; with
 * `?usageFixture` too, their usage lines read the Usage fixture's agents.
 * `?apartments-preview=blocks` shows the residents of Town's Apartments
 * blocks (fixtureBlockResidents) on this World's first ready host (a
 * synthetic scene's, `?scene=`, on a page that shows one), so the away line
 * finds rooms; `?apartments-preview=reading` shows them as World's
 * first census publishes them while it still reads the hosts' histories;
 * `?apartments-preview=many` shows the blocks' residents and 5,500 more
 * found asleep, so the window pages and every view asks for one page
 * (#1740); `?apartments-preview=empty` shows no residents.
 * The page removes the parameter at once, so a reload shows the real
 * residents again. Nothing is written to the service.
 */
export function apartmentsPreviewClient(
  client: ApartmentsClient,
): ApartmentsClient {
  if (typeof window === "undefined") return client;
  const url = new URL(window.location.href);
  const mode = url.searchParams.get(APARTMENTS_PREVIEW_PARAM);
  if (!mode) return client;
  url.searchParams.delete(APARTMENTS_PREVIEW_PARAM);
  window.history.replaceState(window.history.state, "", url);
  const now = clock.now();
  if (mode === "blocks" || mode === "reading" || mode === "many")
    return fixtureApartmentsClient(now, [], STARTER_PROFILES, {
      residents:
        mode === "many"
          ? fixtureManyResidents(now)
          : fixtureBlockResidents(now),
      host: firstReadyHost,
      reading: mode === "reading",
    });
  if (mode === "empty")
    return fixtureApartmentsClient(now, [], [], { residents: [] });
  return mode === "avatars"
    ? fixtureApartmentsClient(
        now,
        [fixtureLoglessResident(now)],
        STARTER_PROFILES,
      )
    : client;
}

const firstReadyHost: FixtureApartmentsHost = () =>
  previewHost(townScaleRuntime(), worldRuntimeStore.get().connections);

/**
 * The first ready host the page shows: a synthetic scene's (`?scene=`) in
 * World's place, else World's own.
 * @internal exported for its test.
 */
export function previewHost(
  scene: { get(): readonly WorldRuntimeConnection[] } | null,
  world: readonly WorldRuntimeConnection[],
): ReturnType<FixtureApartmentsHost> {
  const connections = scene?.get() ?? world;
  const host = connections.find((connection) => connection.state === "ready");
  return host
    ? {
        connection_id: host.connectionId,
        connection_label: host.label,
        runtime: host.runtime ?? "herdr",
      }
    : null;
}
