/**
 * The Library's search on other hosts (towns-per-host 2.7): with more than
 * one section, the names each other shown section keeps ready that match,
 * grouped by host, beside the open section's own results (lines inside files
 * are searched only there). Choosing a name opens that host's section. An
 * offline host's names are marked "as of"; a reading or unavailable one is
 * listed as not searched, with why. "This host only" hides them.
 */

import { useState } from "react";
import type { TownSection } from "../../../../shared/townSections";
import { townSectionStatus } from "./townSections";
import { townSectionSearch, townSectionSkippedLine } from "./townSectionSearch";

export function LibrarySectionsFound({
  shown,
  open,
  query,
  onOpen,
}: {
  /** The Library's sections the Hosts filter shows. */
  shown: readonly TownSection[];
  /** The section the hall shows, searched by its own search. */
  open: TownSection | null;
  query: string;
  /** Open another host's section. */
  onOpen(host: string): void;
}) {
  const [hostOnly, setHostOnly] = useState(false);
  const others = shown.filter((section) => section.id !== open?.id);
  if (!others.length || query.trim().length < 2) return null;
  const { found, skipped } = hostOnly
    ? { found: [], skipped: [] }
    : townSectionSearch(others, query);
  return (
    <div className="lamp-results" data-hosts="">
      <label className="lamp-scope">
        <input
          type="checkbox"
          checked={hostOnly}
          onChange={(event) => setHostOnly(event.target.checked)}
        />{" "}
        This host only
      </label>
      {found.map(({ section, names }) => (
        <section key={section.id} aria-label={`On ${section.label}`}>
          <h3 className="lamp-rgroup">
            {section.label}
            {section.state === "offline"
              ? ` · ${townSectionStatus(section)}`
              : ""}
          </h3>
          <ul>
            {names.map((name) => (
              <li key={name}>
                <button
                  type="button"
                  className="lamp-res"
                  onClick={() => onOpen(section.host)}
                >
                  {name}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {!hostOnly && !found.length ? (
        <p className="lamp-empty">No book names match on other hosts.</p>
      ) : null}
      {skipped.map((skip) => (
        <p key={skip.section.id} className="lamp-hint">
          {townSectionSkippedLine(skip)}
        </p>
      ))}
    </div>
  );
}
