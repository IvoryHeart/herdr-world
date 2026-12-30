import { memo, useEffect } from "react";
import {
  hostHasMemory,
  libraryHosts,
  memoryCatalogState,
  memoryTargetKey,
  requestMemoryCatalog,
  useMemoryStore,
} from "../memory/memoryClient";
import { openMemoryLibrary } from "../memory/memoryEvents";
import {
  artefactShelfState,
  requestArtefactShelf,
  useArtefactShelves,
} from "../memory/artefactShelfClient";
import type { TownSection } from "../../../../shared/townSections";
import { useTownSection } from "./townSections";
import { useTownPlace } from "./useTownPlace";
import { memorySummary } from "../memory/memoryModel";
import { TOWN_TILE as T, type TownLayout } from "./townLayout";
import { townCivicSigns } from "./townCivicSigns";
import "./townLibrary.css";

/** Hosts the sign counts at most, so a big fleet never fans out reads. */
const SIGN_HOSTS = 4;

export type TownLibraryCounts =
  | { status: "none" }
  | { status: "loading" }
  | { status: "failed" }
  | {
      status: "ready";
      files: number;
      stale: number;
      shared: number;
      /** What agents made, on the "Made by agents" shelves (#1327). */
      made?: number;
      /**
       * False when no host it counts has an agent that keeps memory, so
       * only what agents made is there (#1342).
       */
      memory?: false;
    };

/**
 * The sign's counts over the hosts' cached catalogs and shelves. Its files
 * are the ones World counted in the Library's sections, each machine's file
 * once over all its runtimes (#1919), once World has counted any; the
 * catalogs stand in until then.
 */
export function townLibraryCounts(
  sections: readonly Pick<TownSection, "count" | "state">[] = [],
): TownLibraryCounts {
  const hosts = libraryHosts().slice(0, SIGN_HOSTS);
  if (!hosts.length) return { status: "none" };
  let files = 0;
  let stale = 0;
  let shared = 0;
  let made = 0;
  let ready = 0;
  let loading = false;
  for (const host of hosts) {
    made += artefactShelfState(host)?.shelf?.artefacts.length ?? 0;
    if (!hostHasMemory(host)) continue;
    const state = memoryCatalogState(host);
    if (state?.catalog) {
      const summary = memorySummary(state.catalog);
      files += summary.files;
      stale += summary.stale;
      shared += summary.shared;
      ready += 1;
    } else if (!state || state.status === "loading") loading = true;
  }
  // An offline host's last count is not counted, as its catalog is not.
  const counted = sections.filter(
    (section) =>
      section.count !== null &&
      (section.state === "live" || section.state === "unavailable"),
  );
  if (counted.length)
    files = counted.reduce((sum, section) => sum + section.count!, 0);
  if (ready) return { status: "ready", files, stale, shared, made };
  // Only hosts whose agents have all gone: what they made (#1342).
  if (!hosts.some(hostHasMemory))
    return { status: "ready", files, stale, shared, made, memory: false };
  return loading ? { status: "loading" } : { status: "failed" };
}

export function townLibrarySignText(counts: TownLibraryCounts) {
  if (counts.status === "none") return "no host";
  if (counts.status === "loading") return "…";
  if (counts.status === "failed") return "unavailable";
  if (counts.memory === false) return `${counts.made ?? 0} made`;
  const parts = [`${counts.files} file${counts.files === 1 ? "" : "s"}`];
  if (counts.stale) parts.push(`${counts.stale} stale`);
  if (counts.shared) parts.push(`${counts.shared} shared`);
  if (counts.made) parts.push(`${counts.made} made`);
  return parts.join(" · ");
}

/**
 * Town's library (#1027): what agents and projects remember, as a hall of
 * books right of the town center. Its sign counts the files, stale ones and
 * shelves several agents share, from catalogs read at most every few
 * minutes, and what agents made (#1327); it opens the Library. With every
 * agent on its hosts gone it stays while they made something, counting only
 * that (#1342). A narrow (phone) town stands it beside the center as a wide
 * one does (#1351).
 */
const openLibrary = () => openMemoryLibrary();

export const TownLibrary = memo(function TownLibrary({
  layout,
}: {
  layout: TownLayout;
}) {
  useMemoryStore();
  useArtefactShelves();
  const hosts = libraryHosts().slice(0, SIGN_HOSTS);
  const hostKeys = hosts
    .map((host) => `${memoryTargetKey(host)}:${hostHasMemory(host)}`)
    .join("\n");
  useEffect(() => {
    for (const host of libraryHosts().slice(0, SIGN_HOSTS)) {
      if (hostHasMemory(host)) void requestMemoryCatalog(host);
      void requestArtefactShelf(host);
    }
  }, [hostKeys]);
  const counts = townLibraryCounts(useTownSection("library").sections);
  // The building opens what its sign does (#1170), while a host serves it.
  useTownPlace("library", counts.status === "none" ? null : openLibrary);
  if (counts.status === "none") return null;
  const text = townLibrarySignText(counts);
  const label = `Library: ${text === "…" ? "reading" : text}. Open`;
  // A phone hangs it below the observatory's sign (townCivicSigns.ts).
  const at = townCivicSigns(layout, T).library;
  return (
    <button
      type="button"
      className="town-library-sign"
      data-town-place="library"
      data-help-opens="town.library"
      data-quiet={counts.status !== "ready" || undefined}
      data-hangs={at.hangs || undefined}
      style={{ left: at.x, top: at.y }}
      aria-label={label}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        openMemoryLibrary();
      }}
    >
      <span className="town-library-sign-title" aria-hidden="true">
        LIBRARY
      </span>
      <span className="town-library-sign-counts" aria-hidden="true">
        {text}
      </span>
    </button>
  );
});
