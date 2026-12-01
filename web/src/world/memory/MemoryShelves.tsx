import { memoryHarness, memorySourceEditable } from "../../../../shared/memory";
import { BookOpen, FilePlus2, Plus } from "lucide-react";
import type {
  MemoryCatalog,
  MemoryEntry,
  MemorySearch,
  MemorySource,
} from "../../../../shared/memory";
import {
  agentDisplayName,
  agentLoad,
  entryKey,
  entryLoad,
  entryLoads,
  fileSourceName,
  formatAge,
  formatBytes,
  harnessLabel,
  KIND_LABELS,
  LOAD_LABELS,
  libraryWings,
  sharingText,
  shortPath,
  type MemoryAgentNames,
  type MemoryReader,
} from "./memoryModel";
import { TOWN_LIBRARY_SPINES } from "../town/townLibraryPaint";

/**
 * The Library's shelves (#1027), shown in Town's library cards
 * (LibraryCards.tsx): each shelf as books with size, age and how each agent
 * loads them. An agent reader leads with what it would load.
 */

function AgentLoadCard({
  catalog,
  agentId,
  names,
}: {
  catalog: MemoryCatalog;
  agentId: string;
  names: MemoryAgentNames;
}) {
  const load = agentLoad(catalog, agentId);
  if (!load) return null;
  const unsupported = catalog.unsupported.find(
    (item) => item.agent_id === agentId,
  );
  return (
    <section className="memory-agent-load" aria-label="What it will load">
      <h4>
        {agentDisplayName(load.agent, names)}{" "}
        <span>{harnessLabel(load.agent.harness)}</span>
      </h4>
      {unsupported ? (
        <p>{unsupported.reason}</p>
      ) : (
        <ul>
          <li>
            <b>{load.startup.length}</b> at start
            {load.startup.length ? ` · ${formatBytes(load.startupBytes)}` : ""}
          </li>
          <li>
            <b>{load.onDemand.length}</b> when needed
          </li>
          {load.skipped.length ? (
            <li>
              <b>{load.skipped.length}</b> skipped
            </li>
          ) : null}
        </ul>
      )}
      <p className="memory-hint">
        What it would load next time it starts here, not what it holds now.
      </p>
    </section>
  );
}

function Book({
  entry,
  harness,
  selected,
  onOpen,
  index,
}: {
  entry: MemoryEntry;
  harness: string | null | undefined;
  selected: boolean;
  onOpen(entry: MemoryEntry): void;
  index: number;
}) {
  const own = harness === undefined ? null : entryLoad(entry, harness);
  const loads = own
    ? [{ harness: harness!, label: harnessLabel(harness), mode: own }]
    : entryLoads(entry);
  return (
    <li>
      <button
        type="button"
        className={`memory-book-row${entry.stale ? " is-stale" : ""}`}
        aria-current={selected ? "true" : undefined}
        onClick={() => onOpen(entry)}
        style={
          {
            "--memory-spine":
              TOWN_LIBRARY_SPINES[index % TOWN_LIBRARY_SPINES.length],
          } as React.CSSProperties
        }
      >
        <span className="memory-spine" aria-hidden="true" />
        <span className="memory-book-name">{entry.path}</span>
        <span className="memory-book-facts">
          {formatBytes(entry.size)} · {entry.stale ? "stale, " : ""}
          {formatAge(entry.age_ms)}
        </span>
        <span className="memory-book-loads">
          {entry.state === "refused" ? (
            <span className="memory-load is-refused">Refused</span>
          ) : (
            loads.map((load) => (
              <span
                key={load.harness}
                className={`memory-load is-${load.mode}`}
                title={`${load.label}: ${LOAD_LABELS[load.mode]}`}
              >
                {loads.length > 1 ? `${load.label}: ` : ""}
                {LOAD_LABELS[load.mode]}
              </span>
            ))
          )}
        </span>
      </button>
    </li>
  );
}

/** One shelf (a source) as a card: its kind, path, sharing and books. */
export function ShelfCard({
  source,
  entries,
  bytes,
  catalog,
  names,
  harness,
  spine = 0,
  selected,
  onOpen,
  onAdd,
}: {
  source: MemorySource;
  entries: readonly MemoryEntry[];
  bytes: number;
  catalog: MemoryCatalog;
  names: MemoryAgentNames;
  /** The reading agent's harness, or undefined for every reader. */
  harness: string | null | undefined;
  /** The first book's spine colour. */
  spine?: number;
  selected: string | null;
  onOpen(source: MemorySource, entry: MemoryEntry): void;
  onAdd(source: MemorySource, path: string | null): void;
}) {
  return (
    <div
      className={`memory-shelf is-${source.state}`}
      aria-label={`Shelf ${shortPath(source.path)}`}
    >
      <div className="memory-shelf-head">
        <span className={`memory-kind is-${source.kind}`}>
          {KIND_LABELS[source.kind]}
        </span>
        <span className="memory-shelf-name" title={source.path}>
          {shortPath(source.path)}
        </span>
        <span className="memory-shelf-harness">
          {source.harnesses.map(harnessLabel).join(" · ")}
        </span>
      </div>
      <p className="memory-hint">
        {source.details[memoryHarness(harness) ?? source.harnesses[0]!] ??
          source.description}
      </p>
      <p className="memory-shelf-sharing">
        {sharingText(source, catalog, names)}
        {entries.length > 1
          ? ` · ${entries.length} files, ${formatBytes(bytes)}`
          : ""}
      </p>
      {source.state === "refused" ? (
        <p className="memory-refused">
          {source.reason ?? "World won't open it."}
        </p>
      ) : source.state === "missing" && source.shape === "file" ? (
        <button
          type="button"
          className="memory-create"
          onClick={() => onAdd(source, fileSourceName(source))}
        >
          <FilePlus2 size={14} aria-hidden="true" /> Create{" "}
          {fileSourceName(source)}
        </button>
      ) : source.state === "missing" && memorySourceEditable(source) ? (
        // A fresh project has no auto-memory folder yet; the first
        // note creates it (the API makes a missing source folder).
        <button
          type="button"
          className="memory-create"
          onClick={() => onAdd(source, null)}
        >
          <FilePlus2 size={14} aria-hidden="true" /> Add the first note
        </button>
      ) : entries.length === 0 ? (
        <p className="memory-hint">Empty shelf.</p>
      ) : (
        <ul className="memory-books">
          {entries.map((entry, index) => (
            <Book
              key={entry.id}
              entry={entry}
              harness={harness}
              index={spine + index}
              selected={selected === entryKey(entry)}
              onOpen={(chosen) => onOpen(source, chosen)}
            />
          ))}
        </ul>
      )}
      {source.state === "available" &&
      source.shape === "directory" &&
      memorySourceEditable(source) ? (
        <button
          type="button"
          className="memory-create memory-add"
          onClick={() => onAdd(source, null)}
          aria-label={`Add a note to ${shortPath(source.path)}`}
        >
          <Plus size={14} aria-hidden="true" /> Add a note
        </button>
      ) : null}
    </div>
  );
}

export function MemoryShelves({
  catalog,
  names,
  reader,
  kind,
  selected,
  onOpen,
  onAdd,
}: {
  catalog: MemoryCatalog;
  names: MemoryAgentNames;
  reader: MemoryReader;
  /** Only this kind's shelves (a count chip's list). */
  kind?: MemorySource["kind"];
  selected: string | null;
  onOpen(source: MemorySource, entry: MemoryEntry): void;
  onAdd(source: MemorySource, path: string | null): void;
}) {
  const wings = libraryWings(catalog, reader)
    .map((wing) => ({
      ...wing,
      shelves: kind
        ? wing.shelves.filter((shelf) => shelf.source.kind === kind)
        : wing.shelves,
    }))
    .filter((wing) => wing.shelves.length);
  const harness =
    reader.kind === "agent"
      ? (catalog.agents.find((a) => a.id === reader.id)?.harness ?? null)
      : undefined;
  let spine = 0;
  return (
    <div className="memory-shelves">
      {reader.kind === "agent" && !kind ? (
        <AgentLoadCard catalog={catalog} agentId={reader.id} names={names} />
      ) : null}
      {wings.length === 0 ? (
        <p className="memory-empty-state">
          <BookOpen size={18} aria-hidden="true" />{" "}
          {kind
            ? `No ${KIND_LABELS[kind].toLowerCase()} here.`
            : "No memory files here yet."}
        </p>
      ) : null}
      {wings.map((wing) => (
        <section
          key={wing.scope}
          className="memory-wing"
          aria-label={wing.title}
        >
          <h4>
            {wing.title} <span>{wing.hint}</span>
          </h4>
          {wing.shelves.map(({ source, entries, bytes }) => {
            const first = spine;
            spine += entries.length;
            return (
              <ShelfCard
                key={source.id}
                source={source}
                entries={entries}
                bytes={bytes}
                catalog={catalog}
                names={names}
                harness={harness}
                spine={first}
                selected={selected}
                onOpen={onOpen}
                onAdd={onAdd}
              />
            );
          })}
        </section>
      ))}
    </div>
  );
}

export function MemorySearchResults({
  search,
  catalog,
  onOpen,
  onClear,
}: {
  search: MemorySearch;
  catalog: MemoryCatalog;
  onOpen(source: MemorySource, entry: MemoryEntry, line: number): void;
  onClear(): void;
}) {
  return (
    <div className="memory-shelves">
      <div className="memory-search-head" role="status">
        <span>
          {search.matches.length} line{search.matches.length === 1 ? "" : "s"}{" "}
          with “{search.query}”{search.truncated ? " (first ones only)" : ""}
          {search.skipped ? ` · ${search.skipped} files skipped` : ""}
        </span>
        <button type="button" className="ghost" onClick={onClear}>
          Back to shelves
        </button>
      </div>
      <ul className="memory-matches">
        {search.matches.map((match) => {
          const source = catalog.sources.find(
            (s) => s.id === match.entry.source_id,
          );
          return (
            <li key={`${entryKey(match.entry)}:${match.line}`}>
              <button
                type="button"
                className="memory-match"
                disabled={!source}
                onClick={() =>
                  source && onOpen(source, match.entry, match.line)
                }
              >
                <span className="memory-book-name">
                  {match.entry.path}
                  <span>:{match.line}</span>
                </span>
                <span className="memory-match-excerpt">{match.excerpt}</span>
                {source ? (
                  <span className="memory-book-facts" title={source.path}>
                    {shortPath(source.path)}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
