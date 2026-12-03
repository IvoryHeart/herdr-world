import { useState } from "react";
import {
  type MemoryAgent,
  type MemoryCatalog,
  type MemoryEntry,
  type MemoryFix,
  type MemoryPastReader,
  type MemoryReadingList,
  type MemorySource,
} from "../../../../shared/memory";
import { clock } from "../../clock";
import {
  libraryActivity,
  libraryCardAgent,
  libraryCaseEntries,
  librarySeats,
  type LibraryActivity,
} from "../town/townLibraryInside";
import {
  ArtefactReader,
  ArtefactShelfList,
  type ArtefactRoute,
} from "./LibraryArtefacts";
import { MemoryBook } from "./MemoryBook";
import { MemorySearchResults, MemoryShelves, ShelfCard } from "./MemoryShelves";
import { artefactMaker } from "./artefactShelfModel";
import {
  agentDisplayName,
  entryKey,
  formatAge,
  harnessLabel,
  KIND_LABELS,
} from "./memoryModel";
import type { Library } from "./useLibrary";
import { ToFix, WhatItReads } from "./LibraryReading";
import "./memoryLibrary.css";

/**
 * The cards of the Library opened in place (town-library-inside), loaded
 * with the Library: Town's library (TownLibraryInPlace.tsx) decides which
 * card shows and where; these are their bodies. What it reads, To fix, a
 * floor's files and the agents list are lists of what the service derived
 * (the catalog's reading lists, things to fix and past readers); every read
 * and write goes through the Library's chosen host (useLibrary.ts).
 */

/** A card's ID: what it shows (see LibraryCard). */
type LibraryCardId = string;

export type LibraryCardProps = {
  id: LibraryCardId;
  lib: Library;
  route: ArtefactRoute | null;
  /** Show another card (a book remembers the card it came from). */
  show(id: LibraryCardId | null): void;
  /** Leave the book for the card it came from. */
  back(): void;
  /** The sources on the framed floor (the `files` card). */
  floor?: readonly MemorySource[];
  /** Mark a thing to fix on its floor (a To fix row). */
  mark?(fix: MemoryFix): void;
};

const NO_ROUTE: ArtefactRoute = {
  workspace: () => null,
  openInFiles: () => null,
};

const MADE_EMPTY =
  "Nothing made here yet. Reports, pages, images and links agents make show up here.";

/** Where these shelves were read, and what World can't tell. */
function LibraryFoot({
  catalog,
  host,
}: {
  catalog: MemoryCatalog;
  host: string;
}) {
  return (
    <footer className="memory-foot">
      <span>
        Read {formatAge(clock.now() - catalog.observed_at)} from {host}. Files
        are what agents would load next, not what they hold now.
      </span>
      {catalog.truncated ? (
        <span className="memory-stale">
          Only the first {catalog.limits.entries} files are shown.
        </span>
      ) : null}
      {catalog.warnings.length ? (
        <details>
          <summary>What World can't tell</summary>
          <ul>
            {catalog.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </footer>
  );
}

/** One card's body, by ID. */
export function LibraryCard({
  id,
  lib,
  route,
  show,
  back,
  floor = [],
  mark,
}: LibraryCardProps) {
  const { host, catalog } = lib;
  if (id === "host-gone" || !host)
    return (
      <div className="memory-empty-state memory-gone" role="status">
        <p>
          {lib.hostLabel ?? "This host"} is no longer connected, so its memory
          is unavailable here.
        </p>
        {lib.hosts.length ? (
          <div className="memory-actions">
            {lib.hosts.map((candidate) => (
              <button
                key={candidate.connection_id}
                type="button"
                onClick={() => {
                  lib.chooseHost(candidate.connection_id);
                  show(null);
                }}
              >
                Open {candidate.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    );
  const names = host.names;
  const selected = lib.book?.kind === "entry" ? entryKey(lib.book.entry) : null;
  const openEntry = (
    source: MemorySource,
    entry: MemoryEntry,
    line?: number,
  ) => {
    lib.openEntry(source, entry, line);
    show("book");
  };
  const addEntry = (source: MemorySource, path: string | null) => {
    lib.addEntry(source, path);
    show("book");
  };
  if (id === "book") {
    const book = lib.book;
    if (!book || !catalog)
      return <p className="memory-empty-state">This file is no longer here.</p>;
    return (
      <MemoryBook
        key={
          book.kind === "entry" ? entryKey(book.entry) : `new:${book.source.id}`
        }
        target={host}
        open={book}
        catalog={catalog}
        names={names}
        onBack={back}
        onChanged={lib.refresh}
        onDeleted={back}
        onCreated={(path) => lib.created(book.source, path)}
      />
    );
  }
  if (id === "made")
    return lib.made ? (
      <ArtefactReader
        target={host}
        artefact={lib.made}
        names={names}
        project={lib.project}
        route={route ?? NO_ROUTE}
        onBack={lib.closeMade}
      />
    ) : (
      <div className="library-card-list">
        {!lib.hasMemory ? (
          <p className="memory-hint library-made-only" role="status">
            No agent that keeps memory is running on {host.label}, so only what
            agents made is here. Memory shows again when one starts.
          </p>
        ) : null}
        {lib.reader.kind !== "all" ? (
          <p className="library-made-filter">
            <span>
              {lib.reader.kind === "agent"
                ? `Made by ${lib.shelved[0] ? artefactMaker(lib.shelved[0], names) : (names[lib.reader.id] ?? "one agent")}`
                : `Made in ${lib.project(lib.reader.id) ?? "one project"}`}
            </span>
            <button
              type="button"
              className="ghost"
              onClick={() => lib.setReader({ kind: "all" })}
            >
              Show everything
            </button>
          </p>
        ) : null}
        {lib.shelfError !== undefined ? (
          <div className="memory-notice is-error" role="alert">
            <span>Couldn't read what agents made here: {lib.shelfError}</span>
            <button type="button" onClick={lib.refresh}>
              Try again
            </button>
          </div>
        ) : null}
        <ArtefactShelfList
          artefacts={lib.shelved}
          names={names}
          project={lib.project}
          selected={null}
          onOpen={lib.openMade}
          empty={lib.shelf ? MADE_EMPTY : "Reading what agents made…"}
        />
      </div>
    );
  if (id === "results")
    return (
      <div className="library-card-list">
        {lib.searchError ? (
          <div className="memory-notice is-error" role="alert">
            <span>Search failed: {lib.searchError}</span>
          </div>
        ) : null}
        {lib.agentMatches.length && catalog ? (
          <section className="memory-wing" aria-label="Agents found">
            <h4>
              Agents <span>{lib.agentMatches.length} found</span>
            </h4>
            <ul className="library-readers">
              {lib.agentMatches.map((agent) => {
                const reading = catalog.readers.find(
                  (one) => one.agent_id === agent.id,
                );
                // The search found the agent: it ends, and what the agent
                // reads opens.
                return reading ? (
                  <ReaderRow
                    key={agent.id}
                    agent={agent}
                    counts={reading.counts}
                    lib={lib}
                    show={(id) => {
                      lib.clearSearch();
                      show(id);
                    }}
                  />
                ) : null;
              })}
            </ul>
          </section>
        ) : null}
        {lib.madeFound !== null ? (
          <section className="memory-wing" aria-label="Made matches">
            <h4>
              Made by agents <span>{lib.madeMatches.length} found</span>
            </h4>
            <ArtefactShelfList
              artefacts={lib.madeMatches}
              names={names}
              project={lib.project}
              selected={null}
              onOpen={(artefact) => {
                lib.openMade(artefact);
                show("made");
              }}
              empty="Nothing made here matches."
            />
          </section>
        ) : null}
        {lib.search && catalog ? (
          <MemorySearchResults
            search={lib.search}
            catalog={catalog}
            onOpen={openEntry}
            onClear={lib.clearSearch}
          />
        ) : lib.searching ? (
          <p className="memory-hint" aria-busy="true">
            Searching…
          </p>
        ) : null}
      </div>
    );
  if (!catalog)
    return (
      <p className="memory-empty-state" aria-busy="true">
        Reading the shelves…
      </p>
    );
  const foot = <LibraryFoot catalog={catalog} host={host.label} />;
  const reader = libraryCardAgent(id);
  if (reader) {
    const reading = catalog.readers.find(
      (one) => one.agent_id === reader.agentId,
    );
    const agent = catalog.agents.find((one) => one.id === reader.agentId);
    if (!reading || !agent)
      return (
        <MemoryShelves
          catalog={catalog}
          names={names}
          reader={{ kind: "agent", id: reader.agentId }}
          kind={reader.kind}
          selected={selected}
          onOpen={(source, entry) => openEntry(source, entry)}
          onAdd={addEntry}
        />
      );
    return (
      <>
        <WhatItReads
          catalog={catalog}
          agent={agent}
          reading={reading}
          project={lib.project}
          selected={selected}
          onOpen={openEntry}
          onAdd={addEntry}
        />
        {foot}
      </>
    );
  }
  if (id === "fix")
    return (
      <ToFix
        catalog={catalog}
        lib={lib}
        onMark={mark}
        onOpen={openEntry}
        onAdd={addEntry}
      />
    );
  if (id === "files")
    return (
      <>
        <div className="library-card-list">
          {floor.map((source, index) => {
            const entries = libraryCaseEntries(catalog, source);
            return (
              <ShelfCard
                key={source.id}
                source={source}
                entries={entries}
                bytes={entries.reduce((sum, entry) => sum + entry.size, 0)}
                catalog={catalog}
                names={names}
                harness={undefined}
                spine={index * 3}
                selected={selected}
                onOpen={(chosen, entry) => openEntry(chosen, entry)}
                onAdd={addEntry}
              />
            );
          })}
          <p className="memory-hint">
            Press an agent at the table for what it reads.
          </p>
        </div>
        {foot}
      </>
    );
  if (id.startsWith("case:")) {
    const source = catalog.sources.find((s) => s.id === id.slice(5));
    if (!source)
      return (
        <p className="memory-empty-state">This shelf is no longer here.</p>
      );
    const entries = libraryCaseEntries(catalog, source);
    return (
      <>
        <ShelfCard
          source={source}
          entries={entries}
          bytes={entries.reduce((sum, entry) => sum + entry.size, 0)}
          catalog={catalog}
          names={names}
          harness={undefined}
          selected={selected}
          onOpen={(chosen, entry) => openEntry(chosen, entry)}
          onAdd={addEntry}
        />
        {foot}
      </>
    );
  }
  if (id === "more" || id === "past")
    return (
      <LibraryReaders
        catalog={catalog}
        lib={lib}
        activity={libraryActivity(lib.host)}
        show={show}
        selected={selected}
        onOpen={openEntry}
        onAdd={addEntry}
      />
    );
  if (id.startsWith("past:"))
    return (
      <PastReaders
        catalog={catalog}
        chosen={id.startsWith("past:") ? id.slice(5) : null}
        lib={lib}
        show={show}
        selected={selected}
        onOpen={openEntry}
        onAdd={addEntry}
      />
    );
  return null;
}

/** One agent reading here: pressing it opens what it reads. */
function ReaderRow({
  agent,
  counts,
  lib,
  show,
}: {
  agent: MemoryAgent;
  counts: MemoryReadingList["counts"];
  lib: Library;
  show(id: string): void;
}) {
  return (
    <li>
      <button
        type="button"
        className="library-reader"
        onClick={() => show(`what:${agent.id}`)}
      >
        <span className="library-reader-name">
          {agentDisplayName(agent, lib.host?.names ?? {})}
        </span>
        <span className="library-reader-facts">
          {harnessLabel(agent.harness)}
          {agent.project_id ? ` · ${lib.project(agent.project_id) ?? ""}` : ""}
        </span>
        <span className="library-reader-counts">
          {(["instructions", "rules", "memory"] as const).map((kind) => (
            <span key={kind}>
              {KIND_LABELS[kind]} {counts[kind]}
            </span>
          ))}
        </span>
      </button>
    </li>
  );
}

/**
 * Every agent that reads here (a table's "+ N more"), then the past readers
 * of this host, then who can't be read.
 */
function LibraryReaders({
  catalog,
  lib,
  activity,
  show,
  selected,
  onOpen,
  onAdd,
}: {
  catalog: MemoryCatalog;
  lib: Library;
  activity: LibraryActivity;
  show(id: string | null): void;
  selected: string | null;
  onOpen(source: MemorySource, entry: MemoryEntry): void;
  onAdd(source: MemorySource, path: string | null): void;
}) {
  const names = lib.host?.names ?? {};
  const seats = librarySeats(catalog, activity);
  return (
    <div className="library-card-list">
      <p className="memory-hint">
        Type in the search field to find an agent by name, harness or project.
      </p>
      <ul className="library-readers">
        {seats.map(({ agent, reading }) => (
          <ReaderRow
            key={agent.id}
            agent={agent}
            counts={reading.counts}
            lib={lib}
            show={show}
          />
        ))}
      </ul>
      <section className="memory-wing" aria-label="Past readers">
        <h4>
          Past readers <span>{catalog.past_readers.length}</span>
        </h4>
        <PastReaders
          catalog={catalog}
          chosen={null}
          lib={lib}
          show={show}
          selected={selected}
          onOpen={onOpen}
          onAdd={onAdd}
        />
      </section>
      {catalog.unsupported.length ? (
        <section className="memory-wing" aria-label="Not read here">
          <h4>Not read here</h4>
          <ul className="library-unsupported">
            {catalog.unsupported.map((item) => {
              const agent = catalog.agents.find((a) => a.id === item.agent_id);
              return (
                <li key={item.agent_id}>
                  <b>
                    {agent
                      ? agentDisplayName(agent, names)
                      : (names[item.agent_id] ?? item.agent_id)}
                  </b>
                  : {item.reason}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/**
 * Past readers on this host (its Apartments residents): pick one to see the
 * shelves it read. One whose project is gone keeps its name and where it
 * sat; that project's shelves show again when an agent with memory runs
 * there.
 */
function PastReaders({
  catalog,
  chosen,
  lib,
  show,
  selected,
  onOpen,
  onAdd,
}: {
  catalog: MemoryCatalog;
  chosen: string | null;
  lib: Library;
  show(id: string | null): void;
  selected: string | null;
  onOpen(source: MemorySource, entry: MemoryEntry): void;
  onAdd(source: MemorySource, path: string | null): void;
}) {
  const [filter, setFilter] = useState("");
  const names = lib.host?.names ?? {};
  // A live project shows World's room name; a gone one, the name it had.
  const roomOf = (reader: MemoryPastReader) =>
    (reader.project_id && lib.project(reader.project_id)) ||
    reader.project_label;
  const one = chosen
    ? catalog.past_readers.find((reader) => reader.id === chosen)
    : null;
  if (one) {
    const sources = catalog.sources.filter((source) =>
      one.source_ids.includes(source.id),
    );
    return (
      <div className="library-card-list">
        <button
          type="button"
          className="ghost memory-back"
          onClick={() => show("more")}
        >
          ‹ Everyone reading here
        </button>
        <p className="memory-hint">
          {harnessLabel(one.harness)}
          {roomOf(one) ? ` · ${roomOf(one)}` : ""} · moved out{" "}
          {formatAge(clock.now() - one.moved_out_at)}
        </p>
        {one.project_id === null ? (
          <p className="memory-hint library-past-gone" role="status">
            Its project is gone from this host, so its project's shelves show
            again when an agent with memory runs there.
          </p>
        ) : null}
        {sources.map((source) => {
          const entries = libraryCaseEntries(catalog, source);
          return (
            <ShelfCard
              key={source.id}
              source={source}
              entries={entries}
              bytes={entries.reduce((sum, entry) => sum + entry.size, 0)}
              catalog={catalog}
              names={names}
              harness={one.harness}
              selected={selected}
              onOpen={onOpen}
              onAdd={onAdd}
            />
          );
        })}
      </div>
    );
  }
  const words = filter.trim().toLowerCase();
  const readers = catalog.past_readers.filter(
    (reader) =>
      !words ||
      reader.name.toLowerCase().includes(words) ||
      (roomOf(reader) ?? "").toLowerCase().includes(words),
  );
  return (
    <div className="library-card-list">
      {catalog.past_readers.length > 6 ? (
        <input
          type="search"
          className="library-past-filter"
          value={filter}
          placeholder="Find a past reader"
          aria-label="Find a past reader"
          onChange={(event) => setFilter(event.target.value)}
        />
      ) : null}
      {readers.length ? (
        <ul className="library-readers">
          {readers.map((reader) => (
            <li key={reader.id}>
              <button
                type="button"
                className="library-reader"
                onClick={() => show(`past:${reader.id}`)}
              >
                <span className="library-reader-name">{reader.name}</span>
                <span className="library-reader-facts">
                  {harnessLabel(reader.harness)}
                  {roomOf(reader) ? ` · ${roomOf(reader)}` : ""}
                  {reader.project_id === null ? " (gone)" : ""}
                </span>
                <span className="library-reader-counts">
                  moved out {formatAge(clock.now() - reader.moved_out_at)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="memory-empty-state">
          {catalog.past_readers.length
            ? "No past reader matches."
            : "No agent that read here has moved out yet."}
        </p>
      )}
    </div>
  );
}
