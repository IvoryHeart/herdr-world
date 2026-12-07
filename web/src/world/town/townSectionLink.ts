/**
 * Links to one host's section of a per-host building (towns-per-host D2):
 * `/town/<place>?host=<host id>`, the host's published id percent-encoded.
 * Opening one shows Town and opens the building on that section; a host id
 * World no longer publishes opens as if none were named (the first-section
 * rule in townSections.ts). The address then reads `/town` again.
 */

import {
  TOWN_SECTION_PLACES,
  type TownSectionPlace,
} from "../../../../shared/townSections";
import { requestTownPlace } from "../spatial/placeRequest";

const PARAM = "host";

/**
 * The building and host a link names, or null for any other address.
 * @internal Exported for tests.
 */
export function townSectionLinkOf(
  pathname: string,
  search: string,
): { place: TownSectionPlace; host: string | null } | null {
  const match = pathname.match(/^\/town\/([a-z]+)\/?$/u);
  const place = TOWN_SECTION_PLACES.find((each) => each === match?.[1]);
  if (!place) return null;
  const host = new URLSearchParams(search).get(PARAM);
  return { place, host: host || null };
}

/**
 * At page start: a section link asks Town to open its building on its host
 * and leaves the address as `/town`. Returns whether it was one.
 */
export function takeTownSectionLink(): boolean {
  if (typeof location === "undefined") return false;
  const link = townSectionLinkOf(location.pathname, location.search);
  if (!link) return false;
  const url = new URL(location.href);
  url.pathname = "/town";
  url.searchParams.delete(PARAM);
  history.replaceState(history.state, "", url);
  requestTownPlace(link.place, { from: "view", host: link.host });
  return true;
}
