import type { ReactNode } from "react";
import {
  memoryEntryEditable,
  type MemorySource,
} from "../../../../shared/memory";
import { ArtefactShelfList } from "../memory/LibraryArtefacts";
import { MemoryBook } from "../memory/MemoryBook";
import { artefactMaker } from "../memory/artefactShelfModel";
import { entryKey, shortPath } from "../memory/memoryModel";
import type { Library } from "../memory/useLibrary";
import { Face, sourceColour, type HallView } from "./LibraryHallParts";
import {
  bookReaders,
  hallBooksNamed,
  librarySourceName,
  type HallReader,
} from "./townLibraryHallModel";
import { LIBRARY_KIND_COLOURS } from "./townLibraryHallPaint";

/**
 * What the Library hall's side pane shows (TownLibraryHall.tsx places it):
 * the notice board of what agents made, search results and the open book.
 */

const MADE_EMPTY =
  "Nothing made here yet. Reports, pages, images and links agents make show up here.";

/** Results the side lists before it says how many more lines there are. */
const LINES_SHOWN = 40;
const READERS_SHOWN = 8;
const BOOKS_SHOWN = 10;

/** The notice board: what agents made, pinned as notes, and a few tips. */
export function Board({
  lib,
  names,
  tips,
}: {
  lib: Library;
  names: Readonly<Record<string, string>>;
  tips: boolean;
}) {
  return (
    <>
      <section className="lamp-cork" aria-label="Made by agents">
        <h3>Made by agents</h3>
        {lib.shelfError !== undefined ? (
          <div className="lamp-notice is-error" role="alert">
            <span>Couldn't read what agents made here: {lib.shelfError}</span>
            <button type="button" className="lamp-btn" onClick={lib.refresh}>
              Try again
            </button>
          </div>
        ) : null}
        <ArtefactShelfList
          artefacts={lib.shelved}
          names={names}
          project={lib.project}
          selected={lib.made?.id ?? null}
          onOpen={lib.openMade}
          empty={lib.shelf ? MADE_EMPTY : "Reading what agents made…"}
        />
      </section>
      {tips && lib.hasMemory ? (
        <ul className="lamp-tips">
          <li>
            Start typing: search is ready. <kbd>/</kbd> comes back to it.
          </li>
          <li>Press a reader’s name to light the books it reads.</li>
          <li>Press a count to list those files.</li>
          <li>Press a book to open it here. Esc closes the top thing first.</li>
        </ul>
      ) : null}
    </>
  );
}

/** One result the arrow keys reach. */
type HallResult = {
  key: string;
  group: "readers" | "books" | "lines" | "made";
  pick(): void;
  node: ReactNode;
};

/** The results, grouped and flat: readers, books, lines, then made things. */
export function useResults(
  lib: Library,
  view: HallView | null,
  readers: readonly HallReader[],
  found: ReadonlySet<string> | null,
): HallResult[] {
  const query = lib.madeFound;
  const items: HallResult[] = [];
  if (query === null) return items;
  const catalog = lib.catalog;
  if (view && catalog) {
    for (const agent of lib.agentMatches.slice(0, READERS_SHOWN)) {
      const reader = readers.find((one) => one.id === agent.id);
      if (!reader) continue;
      items.push({
        key: `r:${reader.id}`,
        group: "readers",
        pick: () => {
          lib.clearSearch();
          view.choose(reader);
        },
        node: (
          <>
            <Face host={view.host} reader={reader} size={28} />
            <span>
              <b>
                <Marked text={reader.name} query={query} />
              </b>
              <span className="lamp-small-meta">
                {reader.harness} · {reader.project}
              </span>
            </span>
          </>
        ),
      });
    }
    const sources = new Map(catalog.sources.map((s) => [s.id, s]));
    const named = hallBooksNamed(catalog, query).filter((entry) =>
      found?.has(entry.id),
    );
    for (const entry of named.slice(0, BOOKS_SHOWN)) {
      const source = sources.get(entry.source_id);
      if (!source) continue;
      items.push({
        key: `b:${entryKey(entry)}`,
        group: "books",
        pick: () => view.openEntry(source, entry),
        node: (
          <>
            <b>
              <Marked text={entry.path} query={query} />
            </b>
            <span className="lamp-scope-label">{scopeLabel(view, source)}</span>
          </>
        ),
      });
    }
    for (const match of (lib.search?.matches ?? []).slice(0, LINES_SHOWN)) {
      const source = sources.get(match.entry.source_id);
      if (!source) continue;
      items.push({
        key: `l:${entryKey(match.entry)}:${match.line}`,
        group: "lines",
        pick: () => view.openEntry(source, match.entry, match.line),
        node: (
          <>
            <b>
              {match.entry.path}
              <span className="lamp-ln">:{match.line}</span>
            </b>
            <span className="lamp-scope-label">{scopeLabel(view, source)}</span>
            <span>
              <Marked text={match.excerpt} query={query} />
            </span>
          </>
        ),
      });
    }
  }
  for (const artefact of lib.madeMatches) {
    items.push({
      key: `m:${artefact.id}`,
      group: "made",
      pick: () => lib.openMade(artefact),
      node: (
        <>
          <b>
            <Marked text={artefact.title} query={query} />
          </b>
          <span className="lamp-small-meta">
            {artefactMaker(artefact, lib.host?.names ?? {})}
          </span>
        </>
      ),
    });
  }
  return items;
}

function scopeLabel(view: HallView, source: MemorySource) {
  if (source.scope === "user") return `Yours · ${librarySourceName(source)}`;
  if (source.scope === "agent")
    return `Agent memory · ${shortPath(source.path)}`;
  const project = source.project_ids[0];
  return `${(project && view.lib.project(project)) ?? "Project"} · ${librarySourceName(source)}`;
}

/** `text` with each literal, case-blind `query` marked. */
function Marked({ text, query }: { text: string; query: string }) {
  const needle = query.trim().toLowerCase();
  if (needle.length < 2) return <>{text}</>;
  const parts: ReactNode[] = [];
  const lower = text.toLowerCase();
  let at = 0;
  for (;;) {
    const next = lower.indexOf(needle, at);
    if (next < 0) break;
    if (next > at) parts.push(text.slice(at, next));
    parts.push(
      <mark key={next}>{text.slice(next, next + needle.length)}</mark>,
    );
    at = next + needle.length;
  }
  parts.push(text.slice(at));
  return <>{parts}</>;
}

const GROUPS: Record<HallResult["group"], string> = {
  readers: "Readers",
  books: "Books",
  lines: "Lines",
  made: "Made by agents",
};

/** The results pane. */
export function Results({
  lib,
  view,
  items,
  kb,
}: {
  lib: Library;
  view: HallView | null;
  items: readonly HallResult[];
  kb: number;
}) {
  const query = lib.madeFound;
  if (query === null)
    return (
      <p className="lamp-empty" aria-busy={lib.searching || undefined}>
        {lib.query.trim().length >= 2
          ? "Searching…"
          : "Type two letters or more."}
      </p>
    );
  const lines = lib.search?.matches.length ?? 0;
  const more = Math.max(0, lines - LINES_SHOWN);
  const project = view && view.chip !== "all" ? lib.project(view.chip) : null;
  return (
    <div className="lamp-results">
      <div className="lamp-results-h">
        <b>“{query}”</b>
        <span>
          {items.length} found{project ? ` in ${project}` : ""}
        </span>
      </div>
      {items.length ? (
        (["readers", "books", "lines", "made"] as const).map((group) => {
          const mine = items
            .map((item, index) => ({ item, index }))
            .filter(({ item }) => item.group === group);
          if (!mine.length) return null;
          return (
            <section key={group} aria-label={GROUPS[group]}>
              <h3 className="lamp-rgroup">{GROUPS[group]}</h3>
              <ul>
                {mine.map(({ item, index }) => (
                  <li key={item.key}>
                    <button
                      type="button"
                      className={`lamp-res${group === "readers" ? " lamp-agent" : ""}`}
                      data-kb={index === kb || undefined}
                      onClick={item.pick}
                    >
                      {item.node}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      ) : (
        <p className="lamp-empty">
          Nothing matches. Search looks at book names, every line and reader
          names on {lib.host?.label ?? "this host"}.
        </p>
      )}
      {more || lib.search?.truncated ? (
        <p className="lamp-hint">
          {more ? `${more} more lines. ` : ""}Narrow the words or pick a
          project.
        </p>
      ) : null}
    </div>
  );
}

/** The open book, with who reads it. */
export function OpenBook({
  lib,
  view,
}: {
  lib: Library;
  view: HallView | null;
}) {
  const book = lib.book;
  const host = lib.host;
  const catalog = lib.catalog;
  if (!book || !host || !catalog) return null;
  const entry = book.kind === "entry" ? book.entry : null;
  const who =
    entry && view
      ? bookReaders(view.readers, view.past, entry)
      : { live: [], past: [] };
  const readBy = (
    <>
      {who.live.length || who.past.length ? (
        [...who.live, ...who.past].map((one) => (
          <span
            key={`${one.live}:${one.id}`}
            className="lamp-who-chip"
            data-past={one.live ? undefined : ""}
          >
            <Face host={host} reader={one} size={18} />
            {one.name}
          </span>
        ))
      ) : (
        <span className="lamp-nobody">Nobody reading now</span>
      )}
    </>
  );
  const colour =
    entry && /\.mdc$/i.test(entry.path) && !memoryEntryEditable(entry.path)
      ? LIBRARY_KIND_COLOURS.readonly
      : sourceColour(book.source);
  return (
    <MemoryBook
      key={entry ? entryKey(entry) : `new:${book.source.id}`}
      target={host}
      open={book}
      catalog={catalog}
      names={host.names}
      onBack={lib.closeBook}
      onChanged={lib.refresh}
      onDeleted={lib.closeBook}
      onCreated={(path) => lib.created(book.source, path)}
      readBy={readBy}
      colour={colour}
      query={lib.madeFound ?? ""}
    />
  );
}
