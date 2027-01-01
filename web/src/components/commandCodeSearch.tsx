/**
 * Files and In files in the command box (#1943): the files and lines a
 * search finds in the project in front, or in the projects World shows. The
 * view hands the box a `CodeSearch` (world/worldCodeSearch.ts); the box asks
 * it once typing pauses, drops an answer a later keystroke made stale, and
 * shows the rows after every other group, so agents and rooms stay first and
 * the rows already shown (and the selected one) do not move.
 */
import { FileText, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { clock } from "../clock";
import type { FileExplorerEntry } from "../types";
import type { ActionGroupDefinition } from "./CommandCombobox";
import { CommandEmpty } from "./ui/command";

/** One file or line a search found, and where. */
export type CodeSearchHit = {
  key: string;
  /** The path within its project. */
  path: string;
  line?: number;
  snippet?: string;
  /** "project · host", when the hit is not from the project in front. */
  where?: string;
  workspaceId: string;
  /** Its absolute path, which opens it. */
  file: string;
  /** The view's own opening; without one the box opens `file` here. */
  open?: () => void;
};

export type CodeSearchFound = {
  files: CodeSearchHit[];
  content: CodeSearchHit[];
  /** What the search left out: a cut list, a host offline or not answering. */
  notes: string[];
};

export type CodeSearch = {
  (query: string): Promise<CodeSearchFound>;
  /** Called as the box opens, for a view that loads its search then. */
  prepare?: () => void;
};

export type OpenFile = (
  workspaceId: string,
  entry: FileExplorerEntry,
  originPaneId?: string,
  fragment?: string,
  line?: number,
) => void;

/** Typing pauses this long before the box searches files. */
const CODE_SEARCH_DELAY_MS = 250;
/** Shorter searches find too much to be useful. */
const CODE_SEARCH_MIN_LENGTH = 2;

export type CodeSearchState = {
  groups: ActionGroupDefinition[];
  notes: string[];
  pending: boolean;
};

const NOT_SEARCHED: CodeSearchFound = {
  files: [],
  content: [],
  notes: ["Files could not be searched."],
};

function entryFor(path: string): FileExplorerEntry {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return {
    name,
    path,
    type: "file",
    size: 0,
    mtime_ms: 0,
    hidden: name.startsWith("."),
  };
}

function snippetText(snippet: string | undefined) {
  const text = snippet?.replace(/\s+/g, " ").trim() ?? "";
  return text.length > 120 ? `${text.slice(0, 119)}…` : text;
}

/** The search's Files and In files rows, once typing pauses. */
export function useCodeSearch(
  codeSearch: CodeSearch | undefined,
  search: string,
  open: boolean,
  onOpenFile: OpenFile | undefined,
): CodeSearchState {
  const query = search.trim();
  const wanted =
    open && codeSearch && query.length >= CODE_SEARCH_MIN_LENGTH ? query : "";
  // The view makes a new search each render; the latest one runs.
  const latest = useRef(codeSearch);
  latest.current = codeSearch;
  useEffect(() => {
    if (open) latest.current?.prepare?.();
  }, [open]);
  const [answer, setAnswer] = useState<{
    query: string;
    found: CodeSearchFound;
  } | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    const settle = (found: CodeSearchFound) => {
      if (current) setAnswer({ query: wanted, found });
    };
    const timer = clock.setTimeout(() => {
      const run = latest.current;
      if (run) run(wanted).then(settle, () => settle(NOT_SEARCHED));
    }, CODE_SEARCH_DELAY_MS);
    return () => {
      // A later keystroke cancels this search: its answer is never shown.
      current = false;
      clock.clearTimeout(timer);
    };
  }, [wanted]);
  const found = wanted && answer?.query === wanted ? answer.found : null;
  if (!found) return { groups: [], notes: [], pending: Boolean(wanted) };
  const rows = (hits: CodeSearchHit[], inFiles: boolean) =>
    hits.map((hit) => ({
      key: `code-${inFiles ? "line" : "file"}-${hit.key}`,
      icon: inFiles ? <Search size={15} /> : <FileText size={15} />,
      title: inFiles && hit.line ? `${hit.path}:${hit.line}` : hit.path,
      detail:
        [inFiles ? snippetText(hit.snippet) : "", hit.where ?? ""]
          .filter(Boolean)
          .join(" · ") || undefined,
      run: () =>
        hit.open
          ? hit.open()
          : onOpenFile?.(
              hit.workspaceId,
              entryFor(hit.file),
              undefined,
              undefined,
              hit.line,
            ),
    }));
  return {
    groups: [
      {
        key: "code-files",
        heading: "Files",
        actions: rows(found.files, false),
      },
      { heading: "In files", actions: rows(found.content, true) },
    ].filter((group) => group.actions.length > 0),
    notes: found.notes,
    pending: false,
  };
}

/**
 * "No matches" when a search found nothing at all, or a line that files are
 * still being searched; then what the search left out. Shown below the rows,
 * so a line appearing or going never moves one.
 */
export function CodeSearchStatus({
  code,
  after,
}: {
  code: CodeSearchState;
  after?: boolean;
}) {
  if (!after)
    return code.pending ? null : <CommandEmpty>No matches</CommandEmpty>;
  const lines = code.pending ? ["Searching files…"] : code.notes;
  return lines.map((line) => (
    <div key={line} className="command-code-status" role="status">
      {line}
    </div>
  ));
}
