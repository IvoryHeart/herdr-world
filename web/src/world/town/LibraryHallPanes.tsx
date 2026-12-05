import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  memorySourceEditable,
  type MemoryEntry,
  type MemorySource,
} from "../../../../shared/memory";
import { clock } from "../../clock";
import {
  fileSourceName,
  formatAge,
  KIND_LABELS,
  shortPath,
} from "../memory/memoryModel";
import {
  Badge,
  Face,
  HallIcon,
  LoadBadge,
  PixelCanvas,
  plural,
  sourceColour,
  type HallView,
} from "./LibraryHallParts";
import {
  entriesBySource,
  hallCompare,
  hallCounts,
  hallModeOf,
  hallReads,
  hallTables,
  LIBRARY_KINDS,
  librarySourceName,
  spineState,
  type HallAnyReader,
  type HallCase,
  type HallReader,
  type LibraryKind,
} from "../places/library/model";
import {
  LIBRARY_KIND_COLOURS,
  paintSpineStrip,
  paintTable,
  spineStripSize,
  type SpineBook,
} from "./townLibraryHallPaint";

/**
 * The Library hall's panes (TownLibraryHall.tsx): the Reading room's tables
 * of readers and its Visitors' book, the Stacks' cases of shelves, and the
 * reader's card. Everything shown is the hall model's (places/library/model.ts)
 * over the catalog the service derived.
 */

const SHORT: Record<LibraryKind, string> = {
  instructions: "In",
  rules: "Ru",
  memory: "Me",
};

/**
 * A box's layout width in CSS pixels, followed as it changes. Read as
 * layout, not as drawn: the hall rises from a smaller scale, and a size
 * observer never reports a transform ending.
 */
export function useWidth(fallback: number) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(fallback);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const read = () => {
      const next = element.offsetWidth;
      if (next > 0) setWidth(next);
    };
    read();
    if (typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Live readers that count each book, by entry ID. */
function useReadersOfEntry(view: HallView) {
  const { readers } = view;
  return useMemo(() => {
    const map = new Map<string, number>();
    for (const reader of readers)
      for (const file of reader.reading.files)
        if (file.mode === "startup-candidate" || file.mode === "on-demand")
          map.set(file.entry_id, (map.get(file.entry_id) ?? 0) + 1);
    return map;
  }, [readers]);
}

const sameReader = (a: HallAnyReader | null, b: HallAnyReader) =>
  !!a && a.live === b.live && a.id === b.id;

/* ---------------- the Reading room ---------------- */

export function ReadingRoom({
  view,
  readers,
  searching,
}: {
  view: HallView;
  /** The readers shown: every one, or those the search names. */
  readers: readonly HallReader[];
  /** The settled search's words, while it filters the room. */
  searching: string | null;
}) {
  const [ref, width] = useWidth(320);
  const tables = hallTables(readers, view.chip);
  const past = view.past.filter(
    (one) => view.chip === "all" || one.projectId === view.chip,
  );
  return (
    <div ref={ref} className="lamp-room-list">
      {searching !== null ? (
        <p className="lamp-empty">
          {tables.length
            ? `Readers named “${searching}” or reading a matching book`
            : `No reader matches “${searching}”.`}
        </p>
      ) : !tables.length ? (
        <p className="lamp-empty">
          No agent that keeps memory is reading here now.
        </p>
      ) : null}
      {tables.map((table) => {
        const lit = table.readers.map(
          (reader) =>
            sameReader(view.lit, reader) || sameReader(view.litB, reader),
        );
        const W = Math.max(40, Math.ceil((width - 16) / 2));
        const on = lit.filter(Boolean).length;
        return (
          <section
            key={table.projectId}
            className="lamp-table"
            aria-label={`${table.label} table`}
          >
            <div className="lamp-table-h">
              <PixelCanvas
                w={W}
                h={26}
                scale={2}
                facts={lit.map(Number).join("")}
                paint={(g) => paintTable(g, W, lit)}
              />
              <div className="lamp-lab">
                <b>{table.label}</b>
                <span className="lamp-meta">
                  {table.readers.length} reading
                  {on ? ` · ${plural(on, "lamp")} lit` : ""}
                </span>
              </div>
            </div>
            <ul className="lamp-readers">
              {table.readers.map((reader) => (
                <ReaderRow key={reader.id} view={view} reader={reader} />
              ))}
            </ul>
          </section>
        );
      })}
      {past.length && searching === null ? (
        <section className="lamp-visitors" aria-label="Visitors’ book">
          <h3>Visitors’ book · past readers</h3>
          <ul>
            {past.map((reader) => (
              <li key={reader.id}>
                <button
                  type="button"
                  aria-pressed={sameReader(view.lit, reader)}
                  aria-label={`${reader.name}, ${reader.harness}, past reader: what it read`}
                  onClick={() => view.choose(reader)}
                >
                  <Face host={view.host} reader={reader} size={24} />
                  <span className="lamp-sig">{reader.name}</span>
                  <span className="lamp-who">
                    {reader.harness}
                    {reader.project ? ` · ${reader.project}` : ""}
                  </span>
                  <span className="lamp-when">
                    left {formatAge(clock.now() - reader.movedOutAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function ReaderRow({ view, reader }: { view: HallView; reader: HallReader }) {
  const counts = hallCounts(view.catalog, reader);
  const isA = sameReader(view.lit, reader);
  const isB = sameReader(view.litB, reader);
  const reads = view.bookLit.has(reader.id);
  return (
    <li
      className="lamp-reader"
      data-sel={isA || undefined}
      data-selb={isB || undefined}
      data-reads={reads || undefined}
    >
      <span className="lamp-face">
        <Face host={view.host} reader={reader} size={40} />
      </span>
      <button
        type="button"
        className="lamp-name"
        aria-pressed={isA}
        aria-label={`${reader.name}, ${reader.harness}, ${reader.project}: what it reads`}
        onClick={() => view.choose(reader)}
      >
        <b>{reader.name}</b>
        <span>
          {reader.harness} · {reader.project}
        </span>
      </button>
      <span className="lamp-counts">
        {LIBRARY_KINDS.map((kind) => {
          const n = counts[kind];
          if (n === null) {
            const none = `${reader.harness} has no ${kind} files`;
            return (
              <button
                key={kind}
                type="button"
                className={`lamp-cnt k-${kind}`}
                disabled
                title={none}
                aria-label={none}
              >
                <i />
                <span className="lamp-long">{KIND_LABELS[kind]} –</span>
                <span className="lamp-short">{SHORT[kind]} –</span>
              </button>
            );
          }
          return (
            <button
              key={kind}
              type="button"
              className={`lamp-cnt k-${kind}`}
              aria-label={`${KIND_LABELS[kind]} ${n} for ${reader.name}`}
              onClick={() => view.choose(reader, kind)}
            >
              <i />
              <span className="lamp-long">
                {KIND_LABELS[kind]} {n}
              </span>
              <span className="lamp-short">
                {SHORT[kind]} {n}
              </span>
            </button>
          );
        })}
      </span>
      {reads ? <span className="lamp-tag">reads this</span> : null}
    </li>
  );
}

/* ---------------- the Stacks ---------------- */

/** What lights the Stacks: the chosen reader's kinds and the compare legend. */
export function LightBar({ view }: { view: HallView }) {
  const { lit, litB } = view;
  if (!lit) return null;
  const counts = hallCounts(view.catalog, lit);
  const kinds = LIBRARY_KINDS.filter((kind) => counts[kind] !== null);
  return (
    <div className="lamp-lightbar" role="status">
      {HallIcon.lamp}
      <span>
        Lit for <b>{lit.name}</b>
        {lit.live ? "" : " (past reader)"}
        {litB ? null : (
          <>
            {": "}
            {kinds
              .map((kind) => `${KIND_LABELS[kind]} ${counts[kind]}`)
              .join(" · ")}
          </>
        )}
      </span>
      {litB ? (
        <span className="lamp-legend">
          <span className="lamp-mark a">A</span> {lit.name}{" "}
          <span className="lamp-mark b">B</span> {litB.name}{" "}
          <span className="lamp-mark a">A</span>
          <span className="lamp-mark b">B</span> both
        </span>
      ) : null}
      <button
        type="button"
        className="lamp-chip"
        aria-pressed={view.onlyLit}
        onClick={() => view.setOnlyLit(!view.onlyLit)}
      >
        Only {lit.name}’s books
      </button>
      <button
        type="button"
        className="lamp-btn quiet lamp-x"
        onClick={view.clearLight}
      >
        Clear
      </button>
    </div>
  );
}

/** The Stacks: one case per scope, a shelf per source, a row per book. */
export function Stacks({ view }: { view: HallView }) {
  const bySource = useMemo(() => entriesBySource(view.catalog), [view.catalog]);
  const readersOf = useReadersOfEntry(view);
  const { found, onlyLit, litSet } = view;
  const only = onlyLit && view.lit !== null;
  const shown = view.cases
    .map((one) => ({ one, shelves: caseShelves(view, one, bySource) }))
    .filter(({ shelves }) => !(found || only) || shelves.length);
  if (!shown.length)
    return (
      <p className="lamp-empty">
        {found
          ? "No book matches on these shelves."
          : only
            ? `${view.lit?.name} reads no book here.`
            : "No shelves here."}
      </p>
    );
  return (
    <>
      {shown.map(({ one, shelves }) => {
        const entries = one.sources.flatMap(
          (source) => bySource.get(source.id) ?? [],
        );
        const ids = new Set(entries.map((entry) => entry.id));
        const readers = view.readers.filter((reader) =>
          reader.reading.files.some((file) => ids.has(file.entry_id)),
        ).length;
        const litCount = entries.filter((entry) => litSet.has(entry.id)).length;
        const hits = found
          ? entries.filter((entry) => found.has(entry.id)).length
          : 0;
        const open = !view.shut.has(one.id) || !!found || only;
        return (
          <section
            key={one.id}
            className="lamp-case"
            data-shut={open ? undefined : ""}
            aria-label={`${one.title} case`}
          >
            <button
              type="button"
              className="lamp-case-h"
              aria-expanded={open}
              onClick={() => view.toggleCase(one.id)}
            >
              <b>{one.title}</b>
              <span className="lamp-meta">
                {plural(entries.length, "file")} · {plural(readers, "reader")}
                {litCount ? ` · ${litCount} lit` : ""}
                {hits
                  ? ` · ${plural(hits, "match").replace("matchs", "matches")}`
                  : ""}
              </span>
              {HallIcon.chev}
            </button>
            {open ? (
              <div className="lamp-shelves">
                {shelves.map(({ source, entries: books }) => (
                  <Shelf
                    key={source.id}
                    view={view}
                    source={source}
                    books={books}
                    all={bySource.get(source.id) ?? []}
                    readersOf={readersOf}
                  />
                ))}
              </div>
            ) : null}
          </section>
        );
      })}
    </>
  );
}

/** A case's shelves with the books that show: all, or those found or lit. */
function caseShelves(
  view: HallView,
  one: HallCase,
  bySource: Map<string, MemoryEntry[]>,
) {
  const { found, litSet } = view;
  const only = view.onlyLit && view.lit !== null;
  return one.sources
    .map((source) => ({
      source,
      entries: (bySource.get(source.id) ?? []).filter(
        (entry) =>
          (!found || found.has(entry.id)) && (!only || litSet.has(entry.id)),
      ),
    }))
    .filter(({ entries }) => !(found || only) || entries.length);
}

function Shelf({
  view,
  source,
  books,
  all,
  readersOf,
}: {
  view: HallView;
  source: MemorySource;
  books: readonly MemoryEntry[];
  all: readonly MemoryEntry[];
  readersOf: Map<string, number>;
}) {
  const { litSet, litBSet, found, lit, litB } = view;
  const colour = sourceColour(source);
  const readers = view.readers.filter(
    (reader) =>
      reader.reading.files.some((file) =>
        all.some((entry) => entry.id === file.entry_id),
      ) || reader.reading.missing_source_ids.includes(source.id),
  ).length;
  const strip: SpineBook[] =
    source.state === "missing"
      ? [
          {
            id: "missing",
            state: "missing",
            size: 0,
            lit: false,
            litB: false,
            hit: false,
          },
        ]
      : all.map((entry) => ({
          id: entry.id,
          state: spineState(entry),
          size: entry.size,
          lit: litSet.has(entry.id),
          litB: litBSet.has(entry.id),
          hit: !!found?.has(entry.id),
        }));
  const size = spineStripSize(strip.length);
  const scale = view.phone ? 2 : 3;
  const editable = memorySourceEditable(source);
  const hasLit = all.some((entry) => litSet.has(entry.id));
  const openId =
    view.lib.book?.kind === "entry" ? view.lib.book.entry.id : null;
  const agentName =
    source.scope === "agent"
      ? (source.path.split("/").filter(Boolean).at(-1) ?? "")
      : null;
  return (
    <section
      className="lamp-shelf"
      data-haslit={hasLit || undefined}
      aria-label={`${librarySourceName(source)} shelf`}
    >
      <div className="lamp-shelf-h">
        <PixelCanvas
          w={size.w}
          h={size.h}
          scale={scale}
          facts={strip
            .map((b) => `${b.state}${+b.lit}${+b.litB}${+b.hit}`)
            .join(",")}
          paint={(g) => paintSpineStrip(g, colour, strip)}
        />
        <div className="lamp-t">
          <span
            className={`lamp-kind k-${source.scope === "agent" ? "agent" : source.kind}`}
          >
            {source.scope === "agent"
              ? "Agent memory"
              : KIND_LABELS[source.kind]}
          </span>
          <b>{librarySourceName(source)}</b>
          <span className="lamp-shelf-path">{source.path}</span>
          <span className="lamp-meta">
            {source.state === "missing"
              ? "no file yet"
              : plural(all.length, "file")}{" "}
            · {plural(readers, "reader")}
            {agentName ? ` · read by the ${agentName} subagent` : ""}
            {editable ? "" : " · browse only"}
          </span>
        </div>
      </div>
      {books.length ? (
        <ul className="lamp-files">
          {books.map((entry) => {
            const isLit = litSet.has(entry.id);
            const isLitB = litBSet.has(entry.id);
            const hit = !!found?.has(entry.id);
            const modeA = lit ? hallModeOf(lit, entry) : null;
            const state = spineState(entry);
            const n = readersOf.get(entry.id) ?? 0;
            return (
              <li key={entry.id}>
                <button
                  type="button"
                  className="lamp-file"
                  data-lit={isLit || undefined}
                  data-litb={isLitB || undefined}
                  data-hit={hit || undefined}
                  aria-current={openId === entry.id || undefined}
                  onClick={() => view.openEntry(source, entry)}
                >
                  <span
                    className="lamp-sp"
                    style={{
                      background:
                        state === "readonly"
                          ? LIBRARY_KIND_COLOURS.readonly
                          : colour,
                    }}
                  />
                  <span className="lamp-nm">
                    <b>{entry.path}</b>
                    {modeA ? (
                      <LoadBadge mode={modeA} prefix={lit?.name} />
                    ) : state === "readonly" ? (
                      <Badge tone="l-readonly">Browse only</Badge>
                    ) : state === "refused" ? (
                      <LoadBadge mode="refused" title={entry.reason} />
                    ) : state === "empty" ? (
                      <LoadBadge mode="empty" />
                    ) : state === "hidden" ? (
                      <LoadBadge mode="shadowed" />
                    ) : null}
                    {hit ? <Badge tone="l-match">match</Badge> : null}
                  </span>
                  <span className="lamp-rd">
                    {litB && isLit ? (
                      <span className="lamp-mark a">A</span>
                    ) : null}
                    {isLitB ? <span className="lamp-mark b">B</span> : null}
                    {isLit && !litB ? HallIcon.lamp : null}
                    {n ? plural(n, "reader") : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {found || (view.onlyLit && lit) ? null : (
        <ShelfAdd view={view} source={source} editable={editable} />
      )}
    </section>
  );
}

/** A shelf's way to add: create its missing file, its first note, or a note. */
function ShelfAdd({
  view,
  source,
  editable,
}: {
  view: HallView;
  source: MemorySource;
  editable: boolean;
}) {
  if (source.state === "refused")
    return (
      <p className="lamp-shelf-note">
        Refused{source.reason ? `: ${source.reason}` : ""}
      </p>
    );
  if (!editable) return null;
  if (source.state === "missing" && source.shape === "file")
    return (
      <button
        type="button"
        className="lamp-add"
        onClick={() => view.addEntry(source, fileSourceName(source))}
      >
        {HallIcon.plus} Create {fileSourceName(source)}
      </button>
    );
  if (source.shape !== "directory") return null;
  if (source.state === "missing")
    return (
      <>
        <p className="lamp-shelf-note">
          No memory yet in {source.path}. Adding a note makes the folder.
        </p>
        <button
          type="button"
          className="lamp-add"
          onClick={() => view.addEntry(source, null)}
        >
          {HallIcon.plus} Add the first note
        </button>
      </>
    );
  return (
    <button
      type="button"
      className="lamp-add"
      onClick={() => view.addEntry(source, null)}
    >
      {HallIcon.plus} Add a note
    </button>
  );
}

/* ---------------- the reader's card ---------------- */

export function ReaderCard({ view }: { view: HallView }) {
  const { lit, litB, catalog } = view;
  if (!lit) return null;
  const counts = hallCounts(catalog, lit);
  const kinds = LIBRARY_KINDS.filter((kind) => counts[kind] !== null);
  const tab = kinds.includes(view.tab) ? view.tab : kinds[0];
  const items = tab ? hallReads(catalog, lit, tab) : [];
  const counted = items.filter((item) => item.counted);
  const skipped = items.filter((item) => !item.counted);
  const peers = view.readers.filter((one) => !sameReader(lit, one));
  const byId = new Map(catalog.entries.map((entry) => [entry.id, entry]));
  const sources = new Map(catalog.sources.map((source) => [source.id, source]));
  const compare = litB
    ? hallCompare(view.litSet as Set<string>, view.litBSet as Set<string>)
    : null;
  const host = view.host.label;
  const fileButton = (entry: MemoryEntry, marks?: ("a" | "b")[]) => {
    const source = sources.get(entry.source_id);
    if (!source) return null;
    const mode = hallModeOf(lit, entry);
    return (
      <li key={entry.id}>
        <button type="button" onClick={() => view.openEntry(source, entry)}>
          <b>{entry.path}</b>
          <span>
            {marks?.map((mark) => (
              <span key={mark} className={`lamp-mark ${mark}`}>
                {mark.toUpperCase()}
              </span>
            ))}
            {!marks && mode ? <LoadBadge mode={mode} /> : null}
          </span>
          <small>{shortPath(source.path, 3)}</small>
        </button>
      </li>
    );
  };
  return (
    <article className="lamp-card" aria-label={`Reader’s card: ${lit.name}`}>
      <div className="lamp-card-h">
        <Face host={view.host} reader={lit} size={60} />
        <div>
          <h3>{lit.name}</h3>
          <div className="lamp-who-sub">
            {lit.harness}
            {lit.project ? ` · ${lit.project}` : ""} · on {host}
          </div>
          <span className="lamp-stamp">
            {lit.live
              ? "Reading now"
              : `Past reader · left ${formatAge(clock.now() - lit.movedOutAt)}`}
          </span>
        </div>
        <button
          type="button"
          className="lamp-btn quiet lamp-x"
          aria-label="Close the reader’s card"
          onClick={view.closeCard}
        >
          {HallIcon.x}
        </button>
      </div>
      {lit.live ? null : (
        <p className="lamp-note-line">
          {lit.projectId === null && lit.project
            ? `${lit.project} has no agent with memory running now, so only your shelves show. Its project shelves show again when one runs there.`
            : `${lit.name} has stopped. These are the shelves ${lit.harness} reads today; editing them works as for any book.`}
        </p>
      )}
      {compare && litB ? (
        <div className="lamp-compare">
          <ul
            className="lamp-list"
            aria-label={`Compare ${lit.name} with ${litB.name}`}
          >
            <li className="lamp-sub">Only {lit.name}</li>
            {compare.onlyA.length ? (
              compare.onlyA.map((id) => {
                const entry = byId.get(id);
                return entry ? fileButton(entry, ["a"]) : null;
              })
            ) : (
              <li className="lamp-nothing">Nothing</li>
            )}
            <li className="lamp-sub">Only {litB.name}</li>
            {compare.onlyB.length ? (
              compare.onlyB.map((id) => {
                const entry = byId.get(id);
                return entry ? fileButton(entry, ["b"]) : null;
              })
            ) : (
              <li className="lamp-nothing">Nothing</li>
            )}
            <li className="lamp-sub">Both</li>
            {compare.both.length ? (
              compare.both.map((id) => {
                const entry = byId.get(id);
                return entry ? fileButton(entry, ["a", "b"]) : null;
              })
            ) : (
              <li className="lamp-nothing">Nothing</li>
            )}
          </ul>
        </div>
      ) : (
        <>
          <div className="lamp-tabs" role="tablist" aria-label="Kinds">
            {kinds.map((kind) => (
              <button
                key={kind}
                type="button"
                role="tab"
                className={`lamp-tab k-${kind}`}
                aria-selected={kind === tab}
                onClick={() => view.setTab(kind)}
              >
                <i />
                {KIND_LABELS[kind]} {counts[kind]}
              </button>
            ))}
          </div>
          <ul className="lamp-list" role="tabpanel">
            {counted.length ? (
              counted.map((item) => fileButton(item.entry))
            ) : (
              <li className="lamp-nothing">Nothing to load</li>
            )}
            {skipped.length ? (
              <>
                <li className="lamp-sub">Not counted</li>
                {skipped.map((item) => fileButton(item.entry))}
              </>
            ) : null}
          </ul>
        </>
      )}
      <div className="lamp-card-f">
        {peers.length ? (
          <select
            aria-label="Compare with"
            value={litB?.live ? litB.id : ""}
            onChange={(event) => view.compareWith(event.target.value || null)}
          >
            <option value="">Compare with…</option>
            {peers.map((peer) => (
              <option key={peer.id} value={peer.id}>
                {peer.name} · {peer.harness} · {peer.project}
              </option>
            ))}
          </select>
        ) : (
          <p className="lamp-hint">No other reader to compare with.</p>
        )}
        {litB ? (
          <button
            type="button"
            className="lamp-btn"
            onClick={() => view.compareWith(null)}
          >
            Stop comparing
          </button>
        ) : null}
      </div>
    </article>
  );
}
