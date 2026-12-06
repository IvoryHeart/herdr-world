/**
 * A per-host building's sections in Town (openspec/changes/towns-per-host
 * D2): which of World's published sections show under the Hosts filter,
 * which one opens first, the tabs a strip has room for, and the section
 * last used in each building in this browser. Every building with sections
 * (the University first; the Library, the Observatory and the Apartments
 * next) reads them through `useTownSection` and shows them with
 * TownSectionStrip.tsx; none works out a section's label, colour, state or
 * count itself.
 */

import { useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import {
  placeSections,
  type TownSection,
  type TownSectionPlace,
} from "../../../../shared/townSections";
import { worldLocalStorage } from "../../browserStorage";
import { clock } from "../../clock";
import { type HostsFilter, useHostsFilterIds } from "../hostsFilter";
import { worldRuntimeStore } from "../runtimeStore";
import { TownInPlaceContext } from "./TownInPlaceLayer";
import { takeTownHostsParam, townSectionsTrial } from "./townSectionsTrial";

/**
 * Tabs a strip shows before its "Hosts (N)" list: a laptop's, a phone's.
 * @internal Exported for tests.
 */
export const TOWN_SECTION_TABS = { wide: 6, phone: 3 } as const;

/** The sections the Hosts filter leaves shown, in World's order. */
export function townSectionsShown(
  sections: readonly TownSection[],
  filter: HostsFilter,
): TownSection[] {
  if (filter === null) return [...sections];
  const shown = new Set(filter);
  return sections.filter((section) => shown.has(section.connection_id));
}

/**
 * The section a building shows: the host its opener named (or the tab
 * chosen since), else the one last used in this building in this browser,
 * else this computer's, else the first shown. A host the building has no
 * shown section for counts as none named, so a hidden open section falls
 * back to the first shown one.
 * @internal Exported for tests.
 */
export function townSectionOpen(
  shown: readonly TownSection[],
  named: string | null,
  last: string | null,
): TownSection | null {
  const of = (host: string | null) =>
    host === null ? undefined : shown.find((each) => each.host === host);
  return (
    of(named) ??
    of(last) ??
    shown.find((each) => each.this_computer) ??
    shown[0] ??
    null
  );
}

/**
 * The tabs a strip shows, and whether the rest go in its "Hosts (N)" list:
 * up to six on a laptop and three on a phone, never a sideways scroll.
 */
export function townSectionTabs(
  shown: readonly TownSection[],
  phone: boolean,
): { tabs: TownSection[]; listed: boolean } {
  const room = phone ? TOWN_SECTION_TABS.phone : TOWN_SECTION_TABS.wide;
  return shown.length > room
    ? { tabs: shown.slice(0, room), listed: true }
    : { tabs: [...shown], listed: false };
}

/** The neighbouring shown section, for `[` (-1) and `]` (1); null at an end. */
export function townSectionStep(
  shown: readonly TownSection[],
  open: TownSection | null,
  direction: -1 | 1,
): TownSection | null {
  const at = open ? shown.findIndex((each) => each.id === open.id) : -1;
  if (at < 0) return null;
  return shown[at + direction] ?? null;
}

/** A tab's or list row's status words: never zero while reading. */
export function townSectionStatus(section: TownSection): string {
  if (section.state === "reading") return "Still reading";
  if (section.state === "offline")
    return section.as_of === null
      ? "offline"
      : `offline · as of ${townSectionTime(section.as_of)}`;
  if (section.state === "unavailable") return "unavailable";
  return "";
}

/**
 * Whether a section has a note under its name: why an offline, unavailable
 * or reading section shows no actions, or what World could not read on a
 * live one (an Observatory section's "<Harness> limits not read: …").
 */
export const townSectionNoted = (section: TownSection) =>
  section.state !== "live" || section.reason !== null;

/** A section's read time as hours and minutes in this browser's locale. */
export const townSectionTime = (at: number) =>
  new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

// The section last used in each building in this browser: presentation,
// like the camera, one host id per building (server/src/storage/catalog.ts).
const LAST_KEY = "townSection.v1";
type Last = Partial<Record<TownSectionPlace, string>>;

function readLast(): Last {
  try {
    const value: unknown = JSON.parse(
      worldLocalStorage.getItem(LAST_KEY) ?? "null",
    );
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter(
        ([, host]) =>
          typeof host === "string" && host.length > 0 && host.length <= 300,
      ),
    ) as Last;
  } catch {
    return {};
  }
}

function writeLast(place: TownSectionPlace, host: string) {
  const last = readLast();
  if (last[place] === host) return;
  try {
    worldLocalStorage.setItem(
      LAST_KEY,
      JSON.stringify({ ...last, [place]: host }),
    );
  } catch {
    /* The building still opens on this computer's section. */
  }
}

const NONE: readonly TownSection[] = [];
const publishedSections = () => worldRuntimeStore.get().sections ?? NONE;

/**
 * The host whose section in `place` shows `connection`, as World
 * published it, for an opener that names a runtime connection; null when
 * no section does.
 */
export function townSectionHostOf(
  place: TownSectionPlace,
  connection: string | null | undefined,
): string | null {
  if (!connection) return null;
  return (
    placeSections(publishedSections(), place).find((section) =>
      section.connections.includes(connection),
    )?.host ?? null
  );
}

/** Every building's sections as World published them now, with any stand-ins. */
export function townSectionsNow(): readonly TownSection[] {
  const trial = takeTownHostsParam();
  return trial === null
    ? publishedSections()
    : townSectionsTrial(publishedSections(), trial, clock.now());
}
const noop = () => undefined;
const noSubscribe = () => noop;
const noSnapshot = () => 0;

/** One building's sections as Town shows them. */
export type TownSectionModel = {
  place: TownSectionPlace;
  /** Every section World published for the building, in its host order. */
  sections: readonly TownSection[];
  /** The ones the Hosts filter leaves shown. */
  shown: readonly TownSection[];
  /** The section shown; null when there is none (or every host is hidden). */
  open: TownSection | null;
  /** Show another host's section; the building stays open. */
  choose(host: string): void;
};

/**
 * A building's sections, read from the browser's one World replica and the
 * Hosts filter, with the open place's chosen host.
 */
export function useTownSection(place: TownSectionPlace): TownSectionModel {
  const published = useSyncExternalStore(
    worldRuntimeStore.subscribe,
    publishedSections,
    publishedSections,
  );
  const trial = takeTownHostsParam();
  const all = useMemo(
    () =>
      trial === null
        ? published
        : townSectionsTrial(published, trial, clock.now()),
    [published, trial],
  );
  const filter = useHostsFilterIds();
  const controller = useContext(TownInPlaceContext);
  useSyncExternalStore(
    controller?.state.subscribe ?? noSubscribe,
    controller?.state.snapshot ?? noSnapshot,
    controller?.state.snapshot ?? noSnapshot,
  );
  const opened =
    controller?.state.open?.place.key === place ? controller.state.open : null;
  const named = opened?.host ?? null;
  const last = readLast()[place] ?? null;
  const model = useMemo<TownSectionModel>(() => {
    const sections = placeSections(all, place);
    const shown = townSectionsShown(sections, filter);
    return {
      place,
      sections,
      shown,
      open: townSectionOpen(shown, named, last),
      choose: (host) => controller?.showHost(host),
    };
  }, [place, all, filter, named, last, controller]);
  const openHost = opened ? (model.open?.host ?? null) : null;
  useEffect(() => {
    if (openHost) writeLast(place, openHost);
  }, [place, openHost]);
  return model;
}
