import { useEffect, useRef, useState } from "react";
import type { ApartmentBlocksResult } from "../../../../../shared/apartmentBlocks";
import type { ApartmentResident } from "../../../../../shared/apartments";
import { ResidentCard, ResidentRow } from "./ResidentCard";
import { useApartmentBlocks, useApartmentPage } from "./useApartmentBlocks";
import { useUsageAnalytics } from "../../usage/usageStore";
import type { WorldObject } from "../../worldObject";

/**
 * The cards Apartments opens in place in every spatial view
 * (town-apartments-blocks D4–D6, world-view D6), loaded when the first one
 * opens rather than with the view's first frame (#1479): a
 * resident's card, a day's full list, the block's directory and the
 * concierge's search.
 */

const noOpen = () => undefined;

/** A resident's card pinned to its flat: today's detail, unchanged. */
export function ApartmentsResident({
  resident,
  world,
  onResumed,
  onClose,
}: {
  resident: ApartmentResident;
  world: WorldObject;
  onResumed(started: {
    connectionId: string;
    generation: number;
    terminalId: string;
  }): void;
  onClose(): void;
}) {
  // This resident as the service lists it now, with the runs sharing its
  // usage: one resident's page, never the whole list (#1740).
  const page = useApartmentPage({ ids: [resident.id] }).result;
  const usage = useUsageAnalytics("agent", "7d");
  return (
    <ResidentCard
      resident={page?.residents[0] ?? resident}
      world={world}
      usage={usage}
      usageShared={page?.sharing[resident.id] ?? 0}
      // The observatory replaces Apartments in place; nothing to close.
      onOpenUsage={noOpen}
      // Town walks a resumed resident out (onResumed); nothing opens.
      onOpen={noOpen}
      onClose={onClose}
      onBack={onClose}
      onResumed={onResumed}
    />
  );
}

function Rows({
  residents,
  onPick,
}: {
  residents: readonly ApartmentResident[];
  onPick(resident: ApartmentResident): void;
}) {
  return (
    <ul className="town-apartments-rows" aria-label="Residents">
      {residents.map((resident) => (
        <li key={resident.id}>
          <ResidentRow resident={resident} onOpen={() => onPick(resident)} />
        </li>
      ))}
    </ul>
  );
}

/** A floor's plate: every resident of that day, newest first. */
export function ApartmentsDay({
  harness,
  day,
  page,
  connections = null,
  onPick,
}: {
  harness: string | null;
  day: string;
  page: number;
  /** The open section's connections: that host's residents only. */
  connections?: readonly string[] | null;
  onPick(resident: ApartmentResident): void;
}) {
  const { result, error } = useApartmentBlocks({
    harness,
    day,
    ...(page ? { page } : {}),
    flats: 1,
    ...(connections ? { connections: [...connections] } : {}),
  });
  if (error)
    return (
      <p className="apartments-error" role="alert">
        {error}
      </p>
    );
  const list = result?.day;
  if (!list) return <p className="town-apartments-note">Reading…</p>;
  return (
    <>
      <Rows residents={list.residents} onPick={onPick} />
      {list.count > list.residents.length ? (
        <p className="town-apartments-note">
          The newest {list.residents.length.toLocaleString("en-US")} of{" "}
          {list.count.toLocaleString("en-US")}; search reaches the rest.
        </p>
      ) : null}
    </>
  );
}

/** A block's directory: its days in pages, and the residents beyond them. */
export function ApartmentsDirectory({
  directory,
  label,
  onPage,
}: {
  directory: NonNullable<ApartmentBlocksResult["directory"]>;
  label(day: string): string;
  onPage(page: number): void;
}) {
  return (
    <>
      <ol className="town-apartments-pages">
        {directory.pages.map((page, index) => (
          <li key={page.to}>
            <button
              type="button"
              aria-current={index === directory.page ? "page" : undefined}
              onClick={() => onPage(index)}
            >
              {page.from === page.to
                ? label(page.to)
                : `${label(page.from)} – ${label(page.to)}`}{" "}
              · {page.residents.toLocaleString("en-US")} resident
              {page.residents === 1 ? "" : "s"} · floors {index * 6 + 1}–
              {index * 6 + page.days}
            </button>
          </li>
        ))}
      </ol>
      {directory.earlier ? (
        <p className="town-apartments-note">
          {directory.earlier.toLocaleString("en-US")} earlier resident
          {directory.earlier === 1 ? "" : "s"}: search reaches them.
        </p>
      ) : null}
    </>
  );
}

/** The concierge: the service's search across every block. */
export function ApartmentsSearch({
  onPick,
}: {
  onPick(resident: ApartmentResident): void;
}) {
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement | null>(null);
  // The concierge opens to search.
  useEffect(() => input.current?.focus({ preventScroll: true }), []);
  const text = query.trim();
  // One page of the newest matches (the newest residents before a word).
  const { result, error } = useApartmentPage(text ? { text } : {});
  const shown = result?.residents ?? [];
  return (
    <>
      <input
        ref={input}
        className="town-apartments-search"
        type="search"
        aria-label="Search residents"
        placeholder="Name, project, room, host, PR…"
        value={query}
        onChange={(event) => setQuery(event.currentTarget.value)}
      />
      {text ? (
        <p className="town-apartments-note" aria-live="polite">
          {error
            ? error
            : result
              ? `${result.found.toLocaleString("en-US")} found${
                  result.found > shown.length
                    ? `, the newest ${shown.length} shown`
                    : ""
                }`
              : "Searching…"}
        </p>
      ) : null}
      <Rows residents={shown} onPick={onPick} />
    </>
  );
}
