import { ArrowLeft, Building2, Search } from "lucide-react";
import { useRef, useState } from "react";
import type { ApartmentResident } from "../../../../shared/apartments";
import { PlaceWindow } from "../PlaceWindow";
import { ResidentUsageLine } from "../usage/ResidentUsageLine";
import { useUsageAnalytics } from "../usage/usageStore";
import type { WorldObject } from "../worldObject";
import { ResidentCard, ResidentRow } from "./ResidentCard";
import { ResumeAgents } from "./ResumeAgents";
import { useApartmentCounts, useApartmentPage } from "./useApartmentBlocks";
import "./apartments.css";

/**
 * Apartments: every agent not running now, searchable and paged by the
 * service (#1740); one opens with its history and resumes into a room on
 * the host where it ran. Each resident
 * shows its week of usage, which opens Usage's Breakdown on that agent
 * while Town is shown (#1101).
 */
export function ApartmentsDialog({
  world,
  initialQuery = "",
  onOpen,
  onClose,
}: {
  world: WorldObject;
  initialQuery?: string;
  onOpen(terminal: {
    connectionId: string;
    runtimeGeneration: number;
    terminalId: string;
  }): void;
  onClose(): void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // World's first census still reading the hosts' histories (D8).
  const reading = useApartmentCounts()?.reading === true;
  const [query, setQuery] = useState(initialQuery);
  // The pages turned to for this search: rows skipped, newest first, the
  // page shown last (pages end early by size, so Newer goes back exactly).
  const [at, setAt] = useState<{ query: string; offsets: number[] }>({
    query: initialQuery,
    offsets: [],
  });
  const offsets = at.query === query ? at.offsets : [];
  const offset = offsets.at(-1) ?? 0;
  const [opened, setOpened] = useState<ApartmentResident | null>(null);
  // One usage read for every resident's line.
  const usage = useUsageAnalytics("agent", "7d");
  const text = query.trim();
  // One page from the service, never every resident (#1740).
  const { result: page, error } = useApartmentPage({
    ...(text ? { text } : {}),
    ...(offset ? { offset } : {}),
    away: true,
  });
  // The open resident as the service lists it now; gone once it is not.
  const fresh = useApartmentPage(opened ? { ids: [opened.id] } : null).result;
  const open =
    opened && fresh?.found !== 0 ? (fresh?.residents[0] ?? opened) : null;
  const shared = (id: string) => fresh?.sharing[id] ?? page?.sharing[id] ?? 0;
  const shown = page?.residents ?? [];
  const total = page?.total ?? 0;
  const found = page?.found ?? 0;
  const from = page ? page.offset : offset;

  return (
    <PlaceWindow
      name="apartments"
      label="Apartments"
      className="apartments-dialog"
      bodyClassName="apartments-body"
      closeLabel="Close apartments"
      windowRef={ref}
      onClose={onClose}
      title={
        open ? (
          <button type="button" onClick={() => setOpened(null)}>
            <ArrowLeft size={14} aria-hidden="true" /> Residents
          </button>
        ) : (
          <h2>
            <Building2 size={16} aria-hidden="true" /> Apartments
          </h2>
        )
      }
    >
      {open ? (
        <ResidentCard
          key={open.id}
          resident={open}
          world={world}
          usage={usage}
          usageShared={shared(open.id)}
          onOpenUsage={onClose}
          element={() => ref.current}
          onOpen={onOpen}
          onClose={onClose}
          onBack={() => setOpened(null)}
        />
      ) : (
        <>
          <label className="apartments-search">
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              value={query}
              placeholder="Name, project, summary, #PR or 2026-11-19"
              aria-label="Search residents"
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <p aria-live="polite">
            {!page
              ? error
                ? error
                : "Reading residents…"
              : text
                ? `${found} of ${total} residents`
                : reading
                  ? "Still reading past agents…"
                  : `${total} residents`}
            {page && found > shown.length
              ? ` · ${from + 1}–${from + shown.length} shown, newest first`
              : ""}
          </p>
          <ResumeAgents
            world={world}
            residents={page?.away ?? []}
            onDone={onClose}
          />
          {shown.length ? (
            <ul className="apartments-list" aria-label="Residents">
              {shown.map((resident) => (
                <li key={resident.id}>
                  <ResidentRow
                    resident={resident}
                    onOpen={() => setOpened(resident)}
                  />
                  <ResidentUsageLine
                    resident={resident}
                    usage={usage}
                    shared={page?.sharing[resident.id] ?? 0}
                    onOpen={onClose}
                  />
                </li>
              ))}
            </ul>
          ) : page ? (
            <p>
              {total
                ? "No resident matches."
                : "No one lives here yet. Agents from connected hosts' Claude, Codex and Pi histories move in asleep; an agent whose terminal ends, or that the bus takes, moves in too."}
            </p>
          ) : null}
          {page && found > shown.length ? (
            <nav className="apartments-pages" aria-label="Resident pages">
              <button
                type="button"
                disabled={!offsets.length}
                onClick={() => setAt({ query, offsets: offsets.slice(0, -1) })}
              >
                Newer
              </button>
              <button
                type="button"
                disabled={from + shown.length >= found}
                onClick={() =>
                  setAt({ query, offsets: [...offsets, from + shown.length] })
                }
              >
                Older
              </button>
            </nav>
          ) : null}
        </>
      )}
    </PlaceWindow>
  );
}
