/**
 * The viewer's Library (#2035), in the Library's own colours: the side
 * panel's Library list for a project, the project's rules on one page, and
 * the "Read by" line under a file the Library holds. Every fact comes from
 * the catalog the Library's service published for the pane's host and
 * World's agent names (fileViewerLibraryModel.ts); nothing is counted here.
 * Loaded with the navigator or the first page that shows it.
 */
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import {
  memoryEntryEditable,
  type MemoryCatalog,
  type MemoryTarget,
} from "../../../../shared/memory";
import { MarkdownPreview } from "../../components/markdown";
import {
  memoryCatalogState,
  memoryHosts,
  requestMemoryCatalog,
  useMemoryStore,
} from "../memory/memoryClient";
import { KIND_LABELS, shortPath } from "../memory/memoryModel";
import { libraryActivity } from "../town/townLibraryHallModel";
import { LIBRARY_KIND_COLOURS } from "../town/townLibraryHallPaint";
import {
  libraryFileAt,
  libraryProjectOf,
  libraryReaders,
  libraryShelves,
  projectRules,
  type LibraryFile,
} from "./fileViewerLibraryModel";
import { readLibraryItem } from "./fileViewerSave";
import "./fileViewerLibrary.css";
import {
  FILE_VIEWER_ALL_PROJECTS,
  type FileViewerPane,
} from "./fileViewerState";

/** Open a Library file as the viewer's tab for its absolute path. */
export type OpenLibraryFile = (file: LibraryFile) => void;

/** The host's catalog, read once per freshness window, with its names. */
function useLibraryCatalog(target: MemoryTarget) {
  useMemoryStore();
  useEffect(() => {
    void requestMemoryCatalog(target);
  }, [target]);
  const state = memoryCatalogState(target);
  const host = memoryHosts().find(
    (one) => one.connection_id === target.connection_id,
  );
  const names = host?.names;
  const agents = host?.agents;
  const activity = useMemo(() => libraryActivity({ agents }), [agents]);
  return {
    catalog: state?.catalog ?? null,
    failed: state?.status === "failed" ? state.error : null,
    names: names ?? {},
    activity,
  };
}

const sourceColour = (source: LibraryFile["source"]) =>
  source.scope === "agent"
    ? LIBRARY_KIND_COLOURS.agent
    : LIBRARY_KIND_COLOURS[source.kind];

function ReadByLine({
  catalog,
  names,
  activity,
  file,
}: {
  catalog: MemoryCatalog;
  names: Readonly<Record<string, string>>;
  activity: ReturnType<typeof libraryActivity>;
  file: LibraryFile;
}) {
  const who = libraryReaders(catalog, names, activity, file.entry);
  const all = [...who.live, ...who.past.map((name) => `${name} (left)`)];
  return (
    <p className="file-viewer-readby">
      <span className="file-viewer-readby-label">Read by</span>{" "}
      {all.length ? all.join(", ") : "nobody reading now"}
    </p>
  );
}

/** The Library side: a project picker, its rules page and its shelves. */
export function FileViewerLibrarySide({
  pane,
  target,
  activePath,
  onProject,
  onOpen,
  onRules,
}: {
  pane: FileViewerPane;
  target: MemoryTarget;
  activePath: string | null;
  onProject: (project: string) => void;
  onOpen: OpenLibraryFile;
  onRules: () => void;
}) {
  const { catalog, failed, names, activity } = useLibraryCatalog(target);
  const project = catalog ? libraryProjectOf(pane, catalog) : null;
  const shelves = useMemo(
    () => (catalog && project ? libraryShelves(catalog, project) : []),
    [catalog, project],
  );
  if (!catalog)
    return (
      <p className="file-viewer-tree-note" role="status">
        {failed ?? "Reading the Library…"}
      </p>
    );
  return (
    <div className="file-viewer-library-side">
      <label className="file-viewer-root">
        <span className="file-viewer-root-label">Project</span>
        <select
          value={project ?? FILE_VIEWER_ALL_PROJECTS}
          onChange={(event) => onProject(event.currentTarget.value)}
          aria-label="Library project"
        >
          <option value={FILE_VIEWER_ALL_PROJECTS}>All projects</option>
          {catalog.projects.map((one) => (
            <option key={one.id} value={one.id}>
              {one.label}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="file-viewer-library-rules"
        onClick={onRules}
      >
        Rules on one page
      </button>
      {!shelves.length ? (
        <p className="file-viewer-tree-note" role="status">
          The Library holds no files for this project yet.
        </p>
      ) : (
        <ul className="file-viewer-library" aria-label="Library">
          {shelves.map(({ source, files }) => (
            <li
              key={source.id}
              style={{ "--shelf": sourceColour(source) } as CSSProperties}
            >
              <div className="file-viewer-library-shelf" title={source.path}>
                {KIND_LABELS[source.kind]} · {shortPath(source.path)}
              </div>
              <ul>
                {files.map((file) => {
                  const refused = file.entry.state === "refused";
                  const who = libraryReaders(
                    catalog,
                    names,
                    activity,
                    file.entry,
                  );
                  return (
                    <li key={file.entry.id}>
                      <button
                        type="button"
                        className="file-viewer-library-entry"
                        aria-current={
                          activePath === file.path ? "true" : undefined
                        }
                        disabled={refused}
                        title={refused ? file.entry.reason : file.path}
                        onClick={() => onOpen(file)}
                      >
                        <span className="file-viewer-library-name">
                          {shortPath(file.entry.path)}
                        </span>
                        <span className="file-viewer-library-who">
                          {who.live.length
                            ? `Read by ${who.live.join(", ")}`
                            : "Nobody reading now"}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** One file on the rules page, read through the Library. */
function RulesPageFile({
  target,
  file,
  catalog,
  names,
  activity,
  onOpen,
}: {
  target: MemoryTarget;
  file: LibraryFile;
  catalog: MemoryCatalog;
  names: Readonly<Record<string, string>>;
  activity: ReturnType<typeof libraryActivity>;
  onOpen: OpenLibraryFile;
}) {
  const [read, setRead] = useState<{ text?: string; error?: string }>({});
  const sourceId = file.source.id;
  const entryPath = file.entry.path;
  const revision = file.entry.modified_at;
  useEffect(() => {
    let live = true;
    readLibraryItem(target, { sourceId, path: entryPath }).then(
      ({ preview }) => {
        if (live) setRead({ text: preview.text ?? "" });
      },
      (error: unknown) => {
        if (live)
          setRead({
            error: error instanceof Error ? error.message : String(error),
          });
      },
    );
    return () => {
      live = false;
    };
  }, [target, sourceId, entryPath, revision]);
  return (
    <section
      className="file-viewer-rules-file"
      style={{ "--shelf": sourceColour(file.source) } as CSSProperties}
      aria-label={shortPath(file.path)}
    >
      <header className="file-viewer-rules-head">
        <span className="file-viewer-rules-kind">
          {KIND_LABELS[file.source.kind]}
        </span>
        <span className="file-viewer-rules-path" title={file.path}>
          {shortPath(file.path)}
        </span>
        <button type="button" onClick={() => onOpen(file)}>
          Open
        </button>
      </header>
      <ReadByLine
        catalog={catalog}
        names={names}
        activity={activity}
        file={file}
      />
      {read.error ? (
        <p className="file-viewer-tree-note" role="status">
          {read.error}
        </p>
      ) : read.text === undefined ? (
        <p className="file-viewer-tree-note" role="status">
          Reading…
        </p>
      ) : memoryEntryEditable(file.entry.path) ||
        /\.mdc$/i.test(file.entry.path) ? (
        <MarkdownPreview text={read.text} className="file-viewer-rules-text" />
      ) : (
        <pre className="file-viewer-rules-text">{read.text}</pre>
      )}
    </section>
  );
}

/** The project's rules on one page: each file with its readers. */
export function FileViewerRulesPage({
  pane,
  target,
  onOpen,
}: {
  pane: FileViewerPane;
  target: MemoryTarget;
  onOpen: OpenLibraryFile;
}) {
  const { catalog, failed, names, activity } = useLibraryCatalog(target);
  const project = catalog ? libraryProjectOf(pane, catalog) : null;
  const rules = useMemo(
    () => (catalog && project ? projectRules(catalog, project) : null),
    [catalog, project],
  );
  if (!catalog || !rules)
    return (
      <p className="file-viewer-empty" role="status">
        {failed ?? "Reading the Library…"}
      </p>
    );
  const label =
    project === FILE_VIEWER_ALL_PROJECTS
      ? "All projects"
      : (catalog.projects.find((one) => one.id === project)?.label ?? "");
  return (
    <div className="file-viewer-rules" aria-label={`Rules · ${label}`}>
      <h2 className="file-viewer-rules-title">Rules · {label}</h2>
      {!rules.files.length ? (
        <p className="file-viewer-empty">
          This project has no instructions or rules files yet.
        </p>
      ) : (
        rules.files.map((file) => (
          <RulesPageFile
            key={file.entry.id}
            target={target}
            file={file}
            catalog={catalog}
            names={names}
            activity={activity}
            onOpen={onOpen}
          />
        ))
      )}
      {rules.more ? (
        <p className="file-viewer-empty">
          {rules.more} more in the Library list.
        </p>
      ) : null}
    </div>
  );
}

/** "Read by" under a shown file the Library holds; nothing otherwise. */
export function FileViewerReadBy({
  target,
  path,
}: {
  target: MemoryTarget;
  path: string;
}) {
  const { catalog, names, activity } = useLibraryCatalog(target);
  const file = catalog ? libraryFileAt(catalog, path) : null;
  if (!catalog || !file) return null;
  return (
    <ReadByLine
      catalog={catalog}
      names={names}
      activity={activity}
      file={file}
    />
  );
}

/** The lazy module's parts, for `lazyWithReload`. */
export default function FileViewerLibrary(
  props:
    | ({ part: "page" } & Parameters<typeof FileViewerRulesPage>[0])
    | ({ part: "readBy" } & Parameters<typeof FileViewerReadBy>[0]),
) {
  return props.part === "page" ? (
    <FileViewerRulesPage {...props} />
  ) : (
    <FileViewerReadBy {...props} />
  );
}
