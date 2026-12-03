import { useState, type ReactNode } from "react";
import {
  memorySourceEditable,
  type MemoryAgent,
  type MemoryCatalog,
  type MemoryEntry,
  type MemoryFix,
  type MemoryLoadMode,
  type MemoryReadingList,
  type MemorySource,
} from "../../../../shared/memory";
import { clock } from "../../clock";
import {
  libraryCaseEntries,
  librarySourceName,
} from "../town/townLibraryInside";
import {
  agentDisplayName,
  entryKey,
  fileSourceName,
  harnessLabel,
  KIND_LABELS,
  shortPath,
} from "./memoryModel";
import "./libraryReading.css";
import type { Library } from "./useLibrary";

/**
 * Two of the Library's cards (town-library-inside), as lists of what the
 * service derived: What it reads (one agent's reading list, grouped by where
 * each file comes from) and To fix (the host's things to fix). LibraryCard
 * (LibraryCards.tsx) shows them; every read and write goes through the
 * Library's chosen host (useLibrary.ts).
 */

/** A file's state for one reader, in words. */
const STATE_WORDS: Record<MemoryLoadMode, string> = {
  "startup-candidate": "At start",
  "on-demand": "When needed",
  shadowed: "Hidden",
  empty: "Empty: skipped",
  refused: "Can't read",
};

/** How long ago a file changed, short: "20 min", "5 h", "40 d". */
function shortAge(ms: number) {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h`;
  return `${Math.floor(hours / 24)} d`;
}

/** One row of a card's list: a name, its state and an action or its age. */
function FileRow({
  name,
  title,
  state,
  stateWords,
  note,
  end,
  onOpen,
}: {
  name: string;
  title?: string;
  state: string;
  stateWords: string;
  note?: string;
  end?: ReactNode;
  onOpen?(): void;
}) {
  const body = (
    <>
      <span className="library-file-name" title={title}>
        {name}
        {note ? <small>{note}</small> : null}
      </span>
      <span className="library-state" data-state={state}>
        {stateWords}
      </span>
    </>
  );
  return (
    <li className="library-file">
      {onOpen ? (
        <button type="button" className="library-file-open" onClick={onOpen}>
          {body}
        </button>
      ) : (
        <span className="library-file-open">{body}</span>
      )}
      {end}
    </li>
  );
}

/**
 * What one agent reads (town-library-inside, What it reads): its totals,
 * then every source it reads, grouped (from Yours, its project's
 * instructions, rules and memory, its subagents'), each file with its state
 * in words and its age; a source with no file yet offers to create it.
 * All of it is the agent's reading list as the service derived it.
 */
export function WhatItReads({
  catalog,
  agent,
  reading,
  project,
  selected,
  onOpen,
  onAdd,
}: {
  catalog: MemoryCatalog;
  agent: MemoryAgent;
  reading: MemoryReadingList;
  project(id: string): string | null;
  selected: string | null;
  onOpen(source: MemorySource, entry: MemoryEntry): void;
  onAdd(source: MemorySource, path: string | null): void;
}) {
  const modes = new Map(
    reading.files.map((file) => [file.entry_id, file.mode]),
  );
  const count = (test: (mode: MemoryLoadMode) => boolean) =>
    reading.files.filter((file) => test(file.mode)).length;
  const totals = [
    [count((mode) => mode === "startup-candidate"), "at start"],
    [count((mode) => mode === "on-demand"), "when needed"],
    [
      count((mode) => mode !== "startup-candidate" && mode !== "on-demand"),
      "skipped",
    ],
    [reading.missing_source_ids.length, "missing"],
  ] as const;
  const sources = catalog.sources.filter(
    (source) =>
      source.agent_ids.includes(agent.id) &&
      source.harnesses.includes(reading.harness),
  );
  const groups: {
    id: string;
    title: string;
    kind?: string;
    list: MemorySource[];
  }[] = [
    {
      id: "yours",
      title: "From Yours",
      list: sources.filter((source) => source.scope === "user"),
    },
    ...(["instructions", "rules", "memory"] as const).map((kind) => ({
      id: kind,
      title: KIND_LABELS[kind],
      kind,
      list: sources.filter(
        (source) => source.scope === "project" && source.kind === kind,
      ),
    })),
    {
      id: "agent",
      title: "Subagents",
      list: sources.filter((source) => source.scope === "agent"),
    },
  ];
  const where = agent.project_id ? project(agent.project_id) : null;
  return (
    <div className="library-card-list library-what">
      <p className="library-what-who">
        {harnessLabel(agent.harness)}
        {where ? ` · ${where}` : ""}
      </p>
      <p className="library-totals">
        {totals.map(([n, words]) => (
          <span key={words}>
            <b>{n}</b> {words}
          </span>
        ))}
      </p>
      {groups.map((group) =>
        group.list.length ? (
          <section
            key={group.id}
            className="library-group"
            aria-label={group.title}
          >
            <h4>
              {group.kind ? (
                <span className={`memory-kind is-${group.kind}`}>
                  {group.title}
                </span>
              ) : (
                group.title
              )}
              {group.id === "yours" ? <span>every project</span> : null}
              {group.list.map((source) =>
                source.state === "available" &&
                source.shape === "directory" &&
                memorySourceEditable(source) &&
                group.id === "memory" ? (
                  <button
                    key={source.id}
                    type="button"
                    className="library-add"
                    aria-label={`Add a note to ${librarySourceName(source)}`}
                    onClick={() => onAdd(source, null)}
                  >
                    + Add a note
                  </button>
                ) : null,
              )}
            </h4>
            <ul className="library-files">
              {group.list.map((source) => {
                const name = librarySourceName(source);
                if (source.state === "missing")
                  return (
                    <FileRow
                      key={source.id}
                      name={name}
                      title={source.path}
                      state="missing"
                      stateWords="No file yet"
                      end={
                        source.shape === "file" ||
                        memorySourceEditable(source) ? (
                          <button
                            type="button"
                            className="library-act"
                            onClick={() =>
                              onAdd(
                                source,
                                source.shape === "file"
                                  ? fileSourceName(source)
                                  : null,
                              )
                            }
                          >
                            Create
                          </button>
                        ) : null
                      }
                    />
                  );
                if (source.state === "refused")
                  return (
                    <FileRow
                      key={source.id}
                      name={name}
                      title={source.reason ?? source.path}
                      state="refused"
                      stateWords="Can't read"
                    />
                  );
                const entries = libraryCaseEntries(catalog, source);
                if (!entries.length)
                  return (
                    <FileRow
                      key={source.id}
                      name={name}
                      title={source.path}
                      state="empty"
                      stateWords="Empty shelf"
                    />
                  );
                return entries.map((entry) => {
                  const mode = modes.get(entry.id) ?? "refused";
                  const reason =
                    mode === "shadowed"
                      ? entry.harness_loads[reading.harness]?.reason
                      : undefined;
                  const age = clock.now() - entry.modified_at;
                  return (
                    <FileRow
                      key={entry.id}
                      name={
                        source.scope === "user"
                          ? shortPath(source.path, 3)
                          : entry.path
                      }
                      title={`${source.path}/${entry.path}`}
                      state={mode}
                      stateWords={STATE_WORDS[mode]}
                      note={reason}
                      onOpen={() => onOpen(source, entry)}
                      end={
                        <span
                          className="library-age"
                          data-old={entry.stale || undefined}
                          aria-current={
                            selected === entryKey(entry) ? "true" : undefined
                          }
                        >
                          {shortAge(age)}
                          {entry.stale ? ", old" : ""}
                        </span>
                      }
                    />
                  );
                });
              })}
            </ul>
          </section>
        ) : null,
      )}
      <p className="memory-hint">
        Press a file to read or edit it. Another agent: press it at the table.
      </p>
    </div>
  );
}

/**
 * What changes what the agents start with (town-library-inside, To fix):
 * each line from the service's things to fix, the agents it affects and one
 * action. Pressing a line marks it on its floor.
 */
export function ToFix({
  catalog,
  lib,
  onMark,
  onOpen,
  onAdd,
}: {
  catalog: MemoryCatalog;
  lib: Library;
  onMark?(fix: MemoryFix): void;
  onOpen(source: MemorySource, entry: MemoryEntry): void;
  onAdd(source: MemorySource, path: string | null): void;
}) {
  const [shown, setShown] = useState(false);
  const names = lib.host?.names ?? {};
  const source = (id: string | null) =>
    catalog.sources.find((one) => one.id === id);
  const entry = (id: string) => catalog.entries.find((one) => one.id === id);
  const nameOf = (id: string) => {
    const agent = catalog.agents.find((one) => one.id === id);
    return agent ? agentDisplayName(agent, names) : (names[id] ?? id);
  };
  const affects = (ids: readonly string[]) =>
    ids.length > 3
      ? `${ids.slice(0, 3).map(nameOf).join(", ")} +${ids.length - 3}`
      : ids.map(nameOf).join(", ");
  const harnessesOf = (ids: readonly string[]) => [
    ...new Set(
      ids.flatMap((id) => {
        const agent = catalog.agents.find((one) => one.id === id);
        return agent ? [harnessLabel(agent.harness)] : [];
      }),
    ),
  ];
  const projectOf = (fix: MemoryFix) =>
    fix.project_id ? (lib.project(fix.project_id) ?? fix.project_id) : "Yours";
  const open = (fix: MemoryFix) => {
    const one = entry(fix.entry_ids[0] ?? "");
    const from = one && source(one.source_id);
    if (one && from) onOpen(from, one);
  };
  if (!catalog.fixes.length)
    return (
      <p className="memory-empty-state">
        Nothing to fix: every agent here has instructions, and no file is
        hidden, empty or old.
      </p>
    );
  return (
    <div className="library-card-list library-fix">
      <p className="memory-hint">
        What changes what your agents start with. Each line names the agents it
        affects.
      </p>
      <ul className="library-fixes">
        {catalog.fixes.map((fix, index) => {
          const file = entry(fix.entry_ids[0] ?? "");
          const from = source(fix.source_id);
          const n = fix.agent_ids.length;
          const line =
            fix.kind === "no-instructions"
              ? {
                  title: `${projectOf(fix)} has no project instructions`,
                  detail: `Its ${n} ${n === 1 ? "agent gets" : "agents get"} only yours.`,
                }
              : fix.kind === "hidden"
                ? {
                    title: `${file?.path ?? "A file"} is hidden for ${harnessLabel(fix.harness)}`,
                    detail: `${projectOf(fix)} · ${fix.reason ?? "Another file comes first."}`,
                  }
                : fix.kind === "empty"
                  ? {
                      title: `${file?.path ?? "A file"} is empty`,
                      detail: `${projectOf(fix)} ${from ? KIND_LABELS[from.kind].toLowerCase() : ""} · ${harnessesOf(fix.agent_ids).join(" and ") || "Every agent"} ${harnessesOf(fix.agent_ids).length > 1 ? "skip" : "skips"} it.`,
                    }
                  : {
                      title: `${fix.entry_ids.length} ${fix.entry_ids.length === 1 ? "file" : "files"} not changed in 30 days`,
                      detail: "By date only: they may still be right.",
                    };
          const action =
            fix.kind === "no-instructions" ? (
              from && from.state === "missing" ? (
                <button
                  type="button"
                  className="library-act"
                  onClick={() => onAdd(from, fileSourceName(from))}
                >
                  Create {fileSourceName(from)}
                </button>
              ) : null
            ) : fix.kind === "old" ? (
              <button
                type="button"
                className="library-act"
                aria-expanded={shown}
                onClick={() => setShown(!shown)}
              >
                {shown ? "Hide" : "Show"}
              </button>
            ) : file ? (
              <button
                type="button"
                className="library-act"
                onClick={() => open(fix)}
              >
                Open
              </button>
            ) : null;
          return (
            <li key={index} className="library-fix-row" data-fix={fix.kind}>
              <div className="library-fix-line">
                <button
                  type="button"
                  className="library-fix-open"
                  onClick={() => onMark?.(fix)}
                >
                  <b>{line.title}</b>
                  <span>{line.detail}</span>
                  {n ? <small>Affects {affects(fix.agent_ids)}</small> : null}
                </button>
                {action}
              </div>
              {fix.kind === "old" && shown ? (
                <ul className="library-files">
                  {fix.entry_ids.map((id) => {
                    const one = entry(id);
                    const at = one && source(one.source_id);
                    return one && at ? (
                      <FileRow
                        key={id}
                        name={one.path}
                        title={`${at.path}/${one.path}`}
                        state="old"
                        stateWords={shortAge(clock.now() - one.modified_at)}
                        onOpen={() => onOpen(at, one)}
                      />
                    ) : null;
                  })}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
