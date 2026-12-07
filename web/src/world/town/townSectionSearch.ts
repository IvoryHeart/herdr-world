import { townLandmarkResults } from "./townSearch";
/**
 * Search across the per-host buildings' sections (towns-per-host 2.7): the
 * names each section World published keeps ready (memory file, skill,
 * harness and past agent names, bounded per host in shared/townSections.ts),
 * matched in this browser like World's one search. Town's search lists each
 * match naming its building and host ("deploy notes.md · Library ·
 * buildbox"); a building's own search groups them by section. An offline
 * section's names are matched and marked "as of"; a reading or unavailable
 * one is not searched, and says why.
 */

import type {
  TownSection,
  TownSectionPlace,
} from "../../../../shared/townSections";
import { worldSearchWords, type WorldSearchResult } from "../worldSearch";
import { requestTownPlace } from "../spatial/placeRequest";
import { townSectionStatus } from "./townSections";

/** The buildings' names as Town's search shows them. */
const TOWN_SECTION_PLACE_NAMES: Record<TownSectionPlace, string> = {
  university: "University",
  library: "Library",
  observatory: "Observatory",
  apartments: "Apartments",
};

/** At most this many names a section shows for one search. @internal */
export const TOWN_SECTION_FOUND_LIMIT = 20;

/** A section's names that match, in its own order. */
export type TownSectionFound = { section: TownSection; names: string[] };
/** A section that was not searched, and why. */
export type TownSectionSkipped = { section: TownSection; why: string };

/** A name as search reads it: lowercase, with `-`, `_` and `.` as spaces too. */
const searchable = (name: string) => {
  const lower = name.toLocaleLowerCase();
  return `${lower} ${lower.replace(/[-_.]+/g, " ")}`;
};

/**
 * Each shown section's names matching every word of `query`, and the
 * sections not searched with why. No words find nothing.
 */
export function townSectionSearch(
  sections: readonly TownSection[],
  query: string,
): { found: TownSectionFound[]; skipped: TownSectionSkipped[] } {
  const words = worldSearchWords(query);
  const found: TownSectionFound[] = [];
  const skipped: TownSectionSkipped[] = [];
  if (!words.length) return { found, skipped };
  for (const section of sections) {
    if (section.state === "reading") {
      skipped.push({ section, why: "still reading" });
      continue;
    }
    if (section.state === "unavailable") {
      skipped.push({ section, why: section.reason ?? "unavailable" });
      continue;
    }
    const names = (section.names ?? [])
      .filter((name) => {
        const text = searchable(name);
        return words.every((word) => text.includes(word));
      })
      .slice(0, TOWN_SECTION_FOUND_LIMIT);
    if (names.length) found.push({ section, names });
  }
  return { found, skipped };
}

/** "lab-box: not searched, still reading". */
export const townSectionSkippedLine = ({ section, why }: TownSectionSkipped) =>
  `${section.label}: not searched, ${why}`;

const RESULT = "town-section:";

/**
 * The finder's extra results in a spatial view: Town's landmarks, then the
 * sections the Hosts filter shows (`townSectionResults`).
 */
export function spatialFinderExtra(shown: readonly TownSection[]) {
  return (query: string): WorldSearchResult[] => [
    ...townLandmarkResults(query),
    ...townSectionResults(shown, query),
  ];
}

/**
 * Town's search results for the sections the Hosts filter shows: one per
 * matching name, naming its building and host, then one line per section
 * not searched. Choosing one opens that building on that section
 * (`townSectionResultChosen`).
 * @internal Exported for tests; the finder reads `spatialFinderExtra`.
 */
export function townSectionResults(
  shown: readonly TownSection[],
  query: string,
): WorldSearchResult[] {
  const { found, skipped } = townSectionSearch(shown, query);
  const status = (section: TownSection) =>
    section.state === "offline" ? [townSectionStatus(section)] : [];
  return [
    ...found.flatMap(({ section, names }) =>
      names.map((name) => ({
        id: `${RESULT}${JSON.stringify([section.id, name])}`,
        nodeId: `${RESULT}${section.id}`,
        kind: "landmark" as const,
        label: `${name} · ${TOWN_SECTION_PLACE_NAMES[section.place]} · ${section.label}`,
        place: status(section),
        status: null,
        stale: false,
        excerpt: null,
        rank: 1,
      })),
    ),
    ...skipped.map((skip) => ({
      id: `${RESULT}${JSON.stringify([skip.section.id])}`,
      nodeId: `${RESULT}${skip.section.id}`,
      kind: "landmark" as const,
      label: townSectionSkippedLine(skip),
      place: [TOWN_SECTION_PLACE_NAMES[skip.section.place]],
      status: null,
      stale: false,
      excerpt: null,
      rank: 2,
    })),
  ];
}

/** Whether a Town search result is a section's. */
export const townSectionResult = (result: Pick<WorldSearchResult, "nodeId">) =>
  result.nodeId.startsWith(RESULT);

/**
 * Open the building and section a Town search result names; false when the
 * result is not a section's.
 */
export function townSectionResultChosen(
  result: Pick<WorldSearchResult, "nodeId">,
  sections: readonly TownSection[],
): boolean {
  if (!townSectionResult(result)) return false;
  const id = result.nodeId.slice(RESULT.length);
  const section = sections.find((each) => each.id === id);
  if (section)
    requestTownPlace(section.place, { from: "view", host: section.host });
  return true;
}
