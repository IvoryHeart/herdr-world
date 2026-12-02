import { ArrowLeft, Building2, Search } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { APARTMENT_ROWS_SHOWN } from "../../../../shared/apartmentBlocks";
import { searchApartments } from "../../../../shared/apartments";
import { PlaceWindow } from "../PlaceWindow";
import { ResidentUsageLine } from "../usage/ResidentUsageLine";
import { residentUsageSharing } from "../usage/usageModel";
import { type OpenUsage, useUsageOpener } from "../usage/usageOpener";
import { useUsageAnalytics } from "../usage/usageStore";
import type { WorldObject } from "../worldObject";
import { ResidentCard, ResidentRow } from "./ResidentCard";
import { ResumeAgents } from "./ResumeAgents";
import { useApartments } from "./useApartments";
import { useApartmentCounts } from "./useApartmentBlocks";
import "./apartments.css";

/**
 * Apartments: every agent not running now, searchable; one opens with its
 * history and resumes into a room on the host where it ran. Each resident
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
  const apartments = useApartments();
  // World's first census still reading the hosts' histories (D8).
  const reading = useApartmentCounts()?.reading === true;
  const [query, setQuery] = useState(initialQuery);
  const [openId, setOpenId] = useState<string | null>(null);
  // One usage read for every resident's line.
  const usage = useUsageAnalytics("agent", "7d");
  const opener = useUsageOpener();
  const openUsage = useMemo<OpenUsage | null>(
    () =>
      opener &&
      ((tab, filter) => {
        onClose();
        opener(tab, filter);
      }),
    [opener, onClose],
  );
  const found = useMemo(
    () => searchApartments(apartments.residents, query),
    [apartments.residents, query],
  );
  // Runs in one shell terminal share usage rows; their lines say so.
  const sharing = useMemo(
    () => residentUsageSharing(apartments.residents),
    [apartments.residents],
  );
  const open = openId
    ? (apartments.residents.find((item) => item.id === openId) ?? null)
    : null;
  const shown = found.slice(0, APARTMENT_ROWS_SHOWN);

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
          <button type="button" onClick={() => setOpenId(null)}>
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
          usageShared={sharing.get(open.id) ?? 0}
          onOpenUsage={openUsage}
          element={() => ref.current}
          onOpen={onOpen}
          onClose={onClose}
          onBack={() => setOpenId(null)}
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
            {!apartments.verified && !apartments.residents.length
              ? "Reading residents…"
              : query.trim()
                ? `${found.length} of ${apartments.residents.length} residents`
                : reading
                  ? "Still reading past agents…"
                  : `${apartments.residents.length} residents · up to ${apartments.capacity}, newest kept`}
            {found.length > shown.length
              ? ` · newest ${shown.length} shown; search to find older`
              : ""}
          </p>
          <ResumeAgents
            world={world}
            residents={apartments.residents}
            onDone={onClose}
          />
          {found.length ? (
            <ul className="apartments-list" aria-label="Residents">
              {shown.map((resident) => (
                <li key={resident.id}>
                  <ResidentRow
                    resident={resident}
                    onOpen={() => setOpenId(resident.id)}
                  />
                  <ResidentUsageLine
                    resident={resident}
                    usage={usage}
                    shared={sharing.get(resident.id) ?? 0}
                    onOpen={openUsage}
                  />
                </li>
              ))}
            </ul>
          ) : apartments.verified || apartments.residents.length ? (
            <p>
              {apartments.residents.length
                ? "No resident matches."
                : "No one lives here yet. Agents from connected hosts' Claude, Codex and Pi histories move in asleep; an agent whose terminal ends, or that the bus takes, moves in too."}
            </p>
          ) : null}
        </>
      )}
    </PlaceWindow>
  );
}
