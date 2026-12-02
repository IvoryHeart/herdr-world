import { useEffect, useMemo, useRef, useState } from "react";
import {
  APARTMENT_ROWS_SHOWN,
  type ApartmentBlocksResult,
} from "../../../../shared/apartmentBlocks";
import {
  type ApartmentResident,
  searchApartments,
} from "../../../../shared/apartments";
import { ResidentCard, ResidentRow } from "../places/apartments/ResidentCard";
import { useApartmentBlocks } from "../places/apartments/useApartmentBlocks";
import { useApartments } from "../places/apartments/useApartments";
import { residentUsageSharing } from "../usage/usageModel";
import { useUsageOpener } from "../usage/usageOpener";
import { useUsageAnalytics } from "../usage/usageStore";
import type { WorldObject } from "../worldObject";

/**
 * The cards Apartments opens in Town (town-apartments-blocks D4–D6), loaded
 * when the first one opens rather than with Town's first frame (#1479): a
 * resident's card, a day's full list, the block's directory and the
 * concierge's search.
 */

const noOpen = () => undefined;

/** A resident's card pinned to its flat: today's detail, unchanged. */
export function TownApartmentsResident({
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
  const { residents } = useApartments();
  const usage = useUsageAnalytics("agent", "7d");
  const opener = useUsageOpener();
  const sharing = useMemo(() => residentUsageSharing(residents), [residents]);
  return (
    <ResidentCard
      resident={resident}
      world={world}
      usage={usage}
      usageShared={sharing.get(resident.id) ?? 0}
      onOpenUsage={opener}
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
export function TownApartmentsDay({
  harness,
  day,
  page,
  onPick,
}: {
  harness: string | null;
  day: string;
  page: number;
  onPick(resident: ApartmentResident): void;
}) {
  const { result, error } = useApartmentBlocks({
    harness,
    day,
    ...(page ? { page } : {}),
    flats: 1,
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
export function TownApartmentsDirectory({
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

/** The concierge: today's search across every block. */
export function TownApartmentsSearch({
  onPick,
}: {
  onPick(resident: ApartmentResident): void;
}) {
  const { residents } = useApartments();
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement | null>(null);
  // The concierge opens to search.
  useEffect(() => input.current?.focus({ preventScroll: true }), []);
  const found = useMemo(
    () => searchApartments(residents, query),
    [residents, query],
  );
  const shown = found.slice(0, APARTMENT_ROWS_SHOWN);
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
      {query.trim() ? (
        <p className="town-apartments-note" aria-live="polite">
          {found.length.toLocaleString("en-US")} found
          {found.length > shown.length
            ? `, the newest ${shown.length} shown`
            : ""}
        </p>
      ) : null}
      <Rows residents={shown} onPick={onPick} />
    </>
  );
}
