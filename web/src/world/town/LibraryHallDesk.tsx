import type { KeyboardEvent, ReactNode, RefObject } from "react";
import { artefactMaker } from "../memory/artefactShelfModel";
import type { MemoryHostTarget } from "../memory/memoryClient";
import type { Library } from "../memory/useLibrary";
import { useWidth } from "./LibraryHallPanes";
import { HallIcon, PixelCanvas } from "./LibraryHallParts";
import { hallProjects, type HallReader } from "../places/library/model";
import { paintHallBand } from "./townLibraryHallPaint";

/**
 * The top of the Library hall (TownLibraryHall.tsx places them): the painted
 * band with the path, host picker and Close, and the circulation desk with
 * search, project chips and the Library's status.
 */

const CHIPS_SHOWN = 5;

/** The painted band: Town › Library · host, and Close (the shared stepTo(0)). */
export function HallBand({
  lib,
  phone,
  night,
  close,
  chooseHost,
}: {
  lib: Library;
  phone: boolean;
  night: boolean;
  close(): void;
  chooseHost(id: string): void;
}) {
  const host = lib.host;
  const [bandRef, bandWidth] = useWidth(1200);
  const bandScale = phone ? 2 : 3;
  const bandH = phone ? 29 : 32;
  const bandW = Math.max(40, Math.ceil(bandWidth / bandScale));
  const hostLabel = host?.label ?? lib.hostLabel ?? "No host";
  return (
    <header className="lamp-hallband" ref={bandRef}>
      <PixelCanvas
        w={bandW}
        h={bandH}
        scale={bandScale}
        facts={`${night}`}
        paint={(g) => paintHallBand(g, bandW, bandH, night)}
      />
      <div className="lamp-hall-top">
        {phone ? (
          <button
            type="button"
            className="lamp-back"
            aria-label="Back to Town, closes the Library"
            onClick={close}
          >
            {HallIcon.back}Town
          </button>
        ) : null}
        <nav className="lamp-path" aria-label="Location">
          {phone ? null : (
            <>
              <button type="button" className="lamp-town-crumb" onClick={close}>
                Town
              </button>
              <span className="lamp-sep lamp-town-sep">›</span>
            </>
          )}
          <b>Library</b>
          <span className="lamp-sep">·</span>
          {host && lib.hosts.length > 1 ? (
            <select
              aria-label="Host"
              value={host.connection_id}
              onChange={(event) => chooseHost(event.target.value)}
            >
              {lib.hosts.map((candidate) => (
                <option
                  key={candidate.connection_id}
                  value={candidate.connection_id}
                >
                  {candidate.label}
                </option>
              ))}
            </select>
          ) : (
            <span className="lamp-host">{hostLabel}</span>
          )}
        </nav>
        {phone ? null : (
          <button
            type="button"
            className="lamp-close"
            aria-label="Close the Library"
            onClick={close}
          >
            {HallIcon.x}Close <kbd>Esc</kbd>
          </button>
        )}
      </div>
      {phone ? null : (
        <div className="lamp-plaque" aria-hidden="true">
          LIBRARY
        </div>
      )}
    </header>
  );
}

/** The circulation desk: search, project chips, scope and status. */
export function HallDesk({
  lib,
  host,
  readers,
  chip,
  phone,
  narrow,
  boardOpen,
  setBoardOpen,
  search,
  onSearchKey,
}: {
  lib: Library;
  host: MemoryHostTarget;
  readers: readonly HallReader[];
  chip: string;
  phone: boolean;
  narrow: boolean;
  boardOpen: boolean;
  setBoardOpen(open: boolean): void;
  search: RefObject<HTMLInputElement | null>;
  onSearchKey(event: KeyboardEvent<HTMLInputElement>): void;
}) {
  const names = host.names ?? {};
  const projects = hallProjects(readers);
  const chipsShown = phone ? projects : projects.slice(0, CHIPS_SHOWN);
  const chipsMore = phone ? [] : projects.slice(CHIPS_SHOWN);
  const moreChosen = chipsMore.find((one) => one.id === chip);
  const status: ReactNode =
    lib.hasMemory && lib.state?.status === "failed" ? (
      <span className="lamp-notice is-error" role="alert">
        <span>
          Couldn't read this host's memory:{" "}
          {(lib.state as { error?: string }).error}
        </span>
        <button type="button" className="lamp-btn" onClick={lib.refresh}>
          Try again
        </button>
      </span>
    ) : !lib.hasMemory ? (
      <span role="status">
        No agent that keeps memory is running on {host.label}, so only what
        agents made is here. Memory shows again when one starts.
      </span>
    ) : !lib.catalog ? (
      <span aria-busy="true">Reading the shelves…</span>
    ) : lib.searchError ? (
      <span className="lamp-notice is-error" role="alert">
        Search failed: {lib.searchError}
      </span>
    ) : lib.searching ? (
      <span aria-busy="true">Searching…</span>
    ) : null;

  return (
    <div className="lamp-desk" role="search" data-help="town.library">
      <div className="lamp-search" data-has={lib.query ? "" : undefined}>
        {HallIcon.search}
        <input
          ref={search}
          type="search"
          autoComplete="off"
          spellCheck={false}
          placeholder={
            lib.hasMemory
              ? "Search books, lines and readers"
              : "Search what agents made"
          }
          aria-label="Search the Library"
          value={lib.query}
          onChange={(event) => {
            // Typing shows the results, so the narrow board steps aside.
            setBoardOpen(false);
            lib.setQuery(event.target.value);
          }}
          onKeyDown={onSearchKey}
        />
        <kbd aria-hidden="true">/</kbd>
        <button
          type="button"
          className="lamp-clear"
          aria-label="Clear search"
          onClick={() => {
            lib.clearSearch();
            search.current?.focus({ preventScroll: true });
          }}
        >
          {HallIcon.x}
        </button>
      </div>
      {projects.length ? (
        <div className="lamp-chips" role="group" aria-label="Project">
          <span className="lamp-lbl">Project</span>
          <button
            type="button"
            className="lamp-chip"
            aria-pressed={chip === "all"}
            onClick={() => lib.setReader({ kind: "all" })}
          >
            All <span className="lamp-n">{readers.length}</span>
          </button>
          {chipsShown.map((one) => (
            <button
              key={one.id}
              type="button"
              className="lamp-chip"
              aria-pressed={chip === one.id}
              onClick={() =>
                lib.setReader(
                  chip === one.id
                    ? { kind: "all" }
                    : { kind: "project", id: one.id },
                )
              }
            >
              {one.label} <span className="lamp-n">{one.count}</span>
            </button>
          ))}
          {chipsMore.length ? (
            <select
              className="lamp-chip"
              aria-label="More projects"
              data-on={moreChosen ? "" : undefined}
              value={moreChosen ? chip : ""}
              onChange={(event) =>
                lib.setReader(
                  event.target.value
                    ? { kind: "project", id: event.target.value }
                    : { kind: "all" },
                )
              }
            >
              <option value="">More projects ({chipsMore.length})</option>
              {chipsMore.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.label} ({one.count})
                </option>
              ))}
            </select>
          ) : null}
        </div>
      ) : null}
      {narrow ? (
        <button
          type="button"
          className="lamp-btn quiet"
          aria-pressed={boardOpen}
          onClick={() => {
            lib.closeBook();
            lib.closeMade();
            setBoardOpen(!boardOpen);
          }}
        >
          Made by agents <span className="lamp-n">{lib.shelved.length}</span>
        </button>
      ) : null}
      {lib.reader.kind === "agent" ? (
        <p className="lamp-scope">
          <span>
            Only{" "}
            {names[lib.reader.id] ??
              (lib.shelved[0]
                ? artefactMaker(lib.shelved[0], names)
                : "one agent")}
            ’s books and things
          </span>
          <button
            type="button"
            className="lamp-btn quiet"
            onClick={() => lib.setReader({ kind: "all" })}
          >
            Show everything
          </button>
        </p>
      ) : null}
      {status ? <p className="lamp-status">{status}</p> : null}
    </div>
  );
}
