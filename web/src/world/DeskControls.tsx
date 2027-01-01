import { ListFilter } from "lucide-react";
import type { useFoldingSearch } from "./useFoldingSearch";

export type DeskMode = "now" | "agents" | "reviewed";
const DESK_MODES: { mode: DeskMode; label: string }[] = [
  { mode: "now", label: "Now" },
  { mode: "agents", label: "Agents" },
  { mode: "reviewed", label: "Reviewed" },
];

/** Desk's header controls: which list it shows, and the filter on it. */
export function DeskControls({
  mode,
  onMode,
  counts,
  query,
  onQuery,
  search,
}: {
  mode: DeskMode;
  onMode(next: DeskMode): void;
  counts: Record<DeskMode, number>;
  query: string;
  onQuery(next: string): void;
  search: ReturnType<typeof useFoldingSearch>;
}) {
  return (
    <div className="desk-controls">
      <div className="desk-modes" role="tablist" aria-label="Desk views">
        {DESK_MODES.map((candidate) => (
          <button
            key={candidate.mode}
            type="button"
            role="tab"
            aria-selected={mode === candidate.mode}
            className={mode === candidate.mode ? "is-active" : ""}
            onClick={() => onMode(candidate.mode)}
          >
            {candidate.label}
            <span className="desk-mode-count">{counts[candidate.mode]}</span>
          </button>
        ))}
      </div>
      {search.folded ? (
        <button
          ref={search.toggleRef}
          type="button"
          className="desk-search-toggle"
          aria-label="Filter Desk"
          title="Filter Desk"
          onClick={search.expand}
        >
          <ListFilter size={16} aria-hidden="true" />
        </button>
      ) : (
        <label className="desk-search" {...search.boxProps}>
          <span className="desk-search-label">Filter</span>
          <input
            ref={search.inputRef}
            type="search"
            value={query}
            placeholder="Agent, workspace, tab, folder or request"
            aria-label="Filter Desk"
            onChange={(event) => onQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                onQuery("");
                search.fold();
                event.currentTarget.blur();
              }
            }}
          />
        </label>
      )}
    </div>
  );
}
