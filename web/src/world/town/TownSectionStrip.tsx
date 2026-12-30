/**
 * The section strip (openspec/changes/towns-per-host D2, task 2.3): one row
 * of host tabs in a per-host building's band, the same in every building.
 * Each tab shows World's published section: the host's colour swatch and
 * name, "this computer", its count and needs-you badge; an offline or
 * unavailable section's tab is grey with its tag. Past six tabs on a laptop
 * (three on a phone) a "Hosts (N)" button lists every section; nothing
 * scrolls sideways. With one host there is no strip, only its name. `[` and
 * `]` move between sections while the building is open.
 */

import { type CSSProperties, useEffect, useRef, useState } from "react";
import type { TownSection } from "../../../../shared/townSections";
import { useMediaQuery } from "../deskMediaQuery";
import { writeHostsFilter } from "../hostsFilter";
import { matchesShortcut } from "../../shortcutBindings";
import { getShortcutSnapshot } from "../../shortcutPreferences";
import { TERMINAL_COLOR_HEX } from "../terminalColor";
import { keyTakenByViewSearch } from "../viewSearchShortcut";
import { TOWN_IN_PLACE_PHONE } from "./TownInPlaceLayer";
import { HostConnectionNotice } from "../HostConnectionNotice";
import { townKeyIgnored } from "../spatial/next";
import {
  type TownSectionModel,
  townSectionStatus,
  townSectionStep,
  townSectionNoted,
  townSectionTabs,
  townSectionTime,
} from "./townSections";
import "./townSectionStrip.css";

/** How a building names its counts, for tab labels and the list. */
export type TownSectionNouns = {
  /** The tab's count, e.g. "3 ready harnesses". */
  count(n: number): string;
  /** Its needs-you count, e.g. "1 needs sign-in". */
  needs(n: number): string;
};

const swatch = (section: TownSection): CSSProperties | undefined =>
  section.colour
    ? ({
        "--town-section-colour": TERMINAL_COLOR_HEX[section.colour],
      } as CSSProperties)
    : undefined;

/** A section's words for screen readers and the list. */
function sectionWords(section: TownSection, nouns: TownSectionNouns) {
  const status = townSectionStatus(section);
  return [
    section.label + (section.this_computer ? " (this computer)" : ""),
    status || null,
    section.count === null ? null : nouns.count(section.count),
    section.needs_you ? nouns.needs(section.needs_you) : null,
  ]
    .filter(Boolean)
    .join(", ");
}

function SectionFace({ section }: { section: TownSection }) {
  const grey = section.state === "offline" || section.state === "unavailable";
  return (
    <>
      <i className="town-section-swatch" aria-hidden="true" />
      <b className="town-section-name">{section.label}</b>
      {section.this_computer ? (
        <small className="town-section-here">this computer</small>
      ) : null}
      {grey ? (
        <small className="town-section-tag">{section.state}</small>
      ) : section.state === "reading" ? (
        <small className="town-section-tag">…</small>
      ) : (
        <span className="town-section-count">{section.count ?? ""}</span>
      )}
      {section.needs_you ? (
        <span className="town-section-needs">{section.needs_you}</span>
      ) : null}
    </>
  );
}

/**
 * Why the open section shows no actions, and what would fix it; on a live
 * section, what World could not read there and why (an Observatory
 * section's "Codex limits not read: …").
 */
function SectionNote({ section }: { section: TownSection }) {
  if (!townSectionNoted(section)) return null;
  if (section.state === "live")
    return (
      <p className="town-section-note" role="status" data-state="live">
        {`${section.label}: ${section.reason}`}
      </p>
    );
  const asOf =
    section.as_of !== null && section.state !== "reading"
      ? ` Its facts are as of ${townSectionTime(section.as_of)}.`
      : "";
  return (
    <>
      <p className="town-section-note" role="status" data-state={section.state}>
        {section.state === "reading"
          ? `Still reading ${section.label}.`
          : `${section.label}: ${section.reason ?? section.state}.${asOf} ${section.fix ?? ""}`}
      </p>
      {section.state === "offline" ? (
        // The host's published connection state and Reconnect (#1869).
        <HostConnectionNotice
          compact
          connectionId={section.connection_id}
          hostLabel={section.label}
        />
      ) : null}
    </>
  );
}

export function TownSectionStrip({
  model,
  nouns,
}: {
  model: TownSectionModel;
  nouns: TownSectionNouns;
}) {
  const phone = useMediaQuery(TOWN_IN_PLACE_PHONE);
  const [listing, setListing] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const { sections, shown, open, choose } = model;

  // `[` and `]` (Town actions in Keyboard shortcuts), silent while typing.
  const latest = useRef({ shown, open, choose });
  latest.current = { shown, open, choose };
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat) return;
      if (keyTakenByViewSearch(event) || townKeyIgnored(event.target)) return;
      const { bindings } = getShortcutSnapshot().preset;
      const direction = matchesShortcut(event, "town.sectionNext", bindings)
        ? 1
        : matchesShortcut(event, "town.sectionPrevious", bindings)
          ? -1
          : 0;
      if (!direction) return;
      const { shown: now, open: at, choose: to } = latest.current;
      const next = townSectionStep(now, at, direction);
      event.preventDefault();
      if (next) to(next.host);
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, []);

  useEffect(() => {
    if (!listing) return;
    const away = (event: PointerEvent) => {
      if (!list.current?.contains(event.target as Node)) setListing(false);
    };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [listing]);

  if (!sections.length) return null;
  if (!shown.length)
    return (
      <div className="town-section-strip" data-hidden="">
        <span role="status">The Hosts filter hides every host.</span>
        <button type="button" onClick={() => writeHostsFilter(null)}>
          Show all hosts
        </button>
      </div>
    );
  // One host: its name in the band, and no strip.
  if (sections.length === 1 && open)
    return (
      <div className="town-section-strip" data-one="">
        <span
          className="town-section-one"
          data-state={open.state}
          style={swatch(open)}
        >
          <SectionFace section={open} />
        </span>
        <SectionNote section={open} />
      </div>
    );

  const { tabs, listed } = townSectionTabs(shown, phone);
  const inList = listed && open && !tabs.some((tab) => tab.id === open.id);
  const pick = (section: TownSection) => {
    setListing(false);
    choose(section.host);
  };
  return (
    <div className="town-section-strip">
      <div className="town-section-row">
        <div className="town-section-tabs" role="tablist" aria-label="Hosts">
          {tabs.map((section) => (
            <button
              key={section.id}
              type="button"
              role="tab"
              className="town-section-tab"
              data-state={section.state}
              data-section={section.id}
              aria-selected={section.id === open?.id}
              aria-label={sectionWords(section, nouns)}
              title={sectionWords(section, nouns)}
              style={swatch(section)}
              onClick={() => pick(section)}
            >
              <SectionFace section={section} />
            </button>
          ))}
        </div>
        {listed ? (
          <div className="town-section-more" ref={list}>
            <button
              type="button"
              className="town-section-list-button"
              aria-haspopup="menu"
              aria-expanded={listing}
              data-current={inList ? "" : undefined}
              onClick={() => setListing((was) => !was)}
            >
              Hosts ({shown.length}){inList && open ? ` · ${open.label}` : ""} ▾
            </button>
            {listing ? (
              <div
                className="town-section-list"
                role="menu"
                aria-label={`Hosts (${shown.length})`}
                data-phone={phone ? "" : undefined}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.stopPropagation();
                    setListing(false);
                  }
                }}
              >
                {shown.map((section) => (
                  <button
                    key={section.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={section.id === open?.id}
                    className="town-section-row-item"
                    data-state={section.state}
                    data-section={section.id}
                    style={swatch(section)}
                    onClick={() => pick(section)}
                  >
                    <SectionFace section={section} />
                    <small className="town-section-words">
                      {sectionWords(section, nouns)}
                    </small>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      {open ? <SectionNote section={open} /> : null}
    </div>
  );
}
