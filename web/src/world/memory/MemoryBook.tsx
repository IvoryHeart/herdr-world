import { memoryEntryEditable } from "../../../../shared/memory";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type {
  MemoryCatalog,
  MemoryEntry,
  MemorySource,
  MemoryTarget,
} from "../../../../shared/memory";
import { useLayer } from "../../layerStack";
import { HallIcon, LoadBadge } from "../town/LibraryHallParts";
import { memoryClient, memoryErrorCode, memoryErrorText } from "./memoryClient";
import {
  formatAge,
  formatBytes,
  KIND_LABELS,
  entryLoads,
  newEntryName,
  sharingList,
  type MemoryAgentNames,
} from "./memoryModel";

/**
 * One book open (#1027), as the Library's hall shows it (Lamplight): a
 * leather cover round a page with the file's numbered lines, who reads it
 * and how, and its explicit actions. Nothing saves by itself: Edit, then Save; Delete,
 * then confirm. A save with an old revision conflicts and keeps your text;
 * an unknown outcome reads the file again before anything else.
 *
 * A draft keeps the revision it was started from (`base`), not whatever the
 * book read last: a recovery read after an uncertain save adopts the host's
 * revision only when the host already holds the draft (the save landed).
 * Otherwise the draft stays on its old base, so the next Save conflicts if
 * anyone else changed the file, and Load latest shows their text.
 */

/** What the book pane shows: an existing file, or a new one to write. */
export type MemoryBookOpen =
  | { kind: "entry"; source: MemorySource; entry: MemoryEntry; line?: number }
  | { kind: "new"; source: MemorySource; path: string | null };

type Loaded = {
  content: string;
  revision: string;
  modified: number;
  size: number;
};

type Notice = {
  tone: "info" | "warn" | "error";
  text: string;
  reload?: boolean;
};

export function MemoryBook({
  target,
  open,
  catalog,
  names,
  onBack,
  onChanged,
  onDeleted,
  onCreated,
  readBy,
  colour,
  query = "",
}: {
  target: MemoryTarget;
  open: MemoryBookOpen;
  catalog: MemoryCatalog;
  names: MemoryAgentNames;
  onBack(): void;
  /** An update or delete landed: refresh the catalog. */
  onChanged(): void;
  onDeleted(): void;
  /** A create landed: refresh and open the new file. */
  onCreated(path: string): void;
  /** Who reads it, as the hall shows its readers. */
  readBy: ReactNode;
  /** The spine's colour: the file's kind. */
  colour: string;
  /** A settled search, marked in the lines. */
  query?: string;
}) {
  const { source } = open;
  const path = open.kind === "entry" ? open.entry.path : open.path;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [reading, setReading] = useState(false);
  const [draft, setDraft] = useState<string | null>(
    open.kind === "new" && !catalog.read_only_reason ? "" : null,
  );
  /** The revision the draft was started from; Save sends only this one. */
  const [base, setBase] = useState<string | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [confirming, setConfirming] = useState(false);
  const token = useRef(0);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const refused = open.kind === "entry" && open.entry.state === "refused";

  /**
   * Read the file fresh. `recover` follows an uncertain save: the draft
   * stays unless the host already holds exactly it.
   */
  const read = (recover = false) => {
    if (open.kind !== "entry" || refused) return;
    const mine = ++token.current;
    setReading(true);
    memoryClient()
      .read(target, source.id, open.entry.path)
      .then(
        (result) => {
          if (mine !== token.current) return;
          setLoaded({
            content: result.content,
            revision: result.revision,
            modified: result.modified_at,
            size: result.size,
          });
          const draftNow = draftRef.current;
          if (!recover || draftNow === null) {
            setDraft(null);
            setBase(null);
          } else if (draftNow === result.content) {
            // The uncertain save landed: the host has the draft.
            setDraft(null);
            setBase(null);
            setNotice({
              tone: "info",
              text: "Saved. World read the file again and it has your text.",
            });
          } else
            setNotice({
              tone: "warn",
              text: "World can't tell whether that went through, and the file on the host doesn't match your text. Your text is still here: Save again only succeeds if nobody else changed the file; Load latest shows the host's text (yours is lost).",
              reload: true,
            });
        },
        (error: unknown) => {
          if (mine !== token.current) return;
          setNotice({ tone: "error", text: memoryErrorText(error) });
        },
      )
      .finally(() => {
        if (mine === token.current) setReading(false);
      });
  };

  // A new book (another file or host) drops the last one's text and replies.
  const identity = `${target.connection_id}\u0000${target.connection_generation}\u0000${source.id}\u0000${path ?? ""}\u0000${open.kind}`;
  useEffect(() => {
    token.current += 1;
    setLoaded(null);
    setDraft(open.kind === "new" ? "" : null);
    setBase(null);
    setName("");
    setNotice(null);
    setConfirming(false);
    setBusy(false);
    read();
    // `read` closes over this identity's props.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identity]);

  useEffect(() => {
    if (confirming) deleteRef.current?.focus();
  }, [confirming]);

  const fail = (error: unknown, recover: boolean) => {
    const code = memoryErrorCode(error);
    if (code === "conflict")
      setNotice({
        tone: "warn",
        text: "This file changed on the host since you opened it. Your text is still here; load the latest to see theirs (yours is lost).",
        reload: true,
      });
    else if (code === "uncertain" && open.kind === "new") {
      setNotice({
        tone: "warn",
        text: "World can't tell whether the note was created. It is reading the shelves again; check them before trying again.",
      });
      onChanged();
    } else if (code === "uncertain") {
      setNotice({
        tone: "warn",
        text: "World can't tell whether that went through. It is reading the file again; check it before trying again.",
      });
      read(recover);
    } else setNotice({ tone: "error", text: memoryErrorText(error) });
  };

  const save = () => {
    if (draft === null || busy) return;
    const client = memoryClient();
    setBusy(true);
    setNotice(null);
    const mine = token.current;
    let job: Promise<unknown>;
    let created: string | null = null;
    if (open.kind === "new") {
      created = open.path ?? newEntryName(source, name);
      if (!created) {
        setBusy(false);
        setNotice({ tone: "error", text: "Name the note, like decisions.md." });
        return;
      }
      job = client.create(target, source.id, created, draft);
    } else {
      if (!base) return setBusy(false);
      job = client.update(target, source.id, open.entry.path, base, draft);
    }
    job.then(
      () => {
        if (mine !== token.current) return;
        setBusy(false);
        if (created) onCreated(created);
        else {
          onChanged();
          setNotice({
            tone: "info",
            text: "Saved. Agents see it the next time they load it.",
          });
          read();
        }
      },
      (error: unknown) => {
        if (mine !== token.current) return;
        setBusy(false);
        fail(error, open.kind === "entry");
      },
    );
  };

  const remove = () => {
    if (open.kind !== "entry" || !loaded || busy) return;
    setBusy(true);
    setNotice(null);
    const mine = token.current;
    memoryClient()
      .remove(target, source.id, open.entry.path, loaded.revision)
      .then(
        () => {
          if (mine !== token.current) return;
          setBusy(false);
          setConfirming(false);
          onChanged();
          onDeleted();
        },
        (error: unknown) => {
          if (mine !== token.current) return;
          setBusy(false);
          setConfirming(false);
          fail(error, false);
        },
      );
  };

  const sharing = sharingList(source, catalog, names);
  const claudeIndex =
    source.kind === "memory" &&
    source.harnesses.includes("claude") &&
    source.shape === "directory" &&
    path !== "MEMORY.md";
  const title =
    open.kind === "new" ? (open.path ?? "New note") : open.entry.path;
  const editing = draft !== null;
  const editable = !catalog.read_only_reason && memoryEntryEditable(path ?? "");
  const dirty =
    draft !== null &&
    draft !== (open.kind === "new" ? "" : (loaded?.content ?? draft));
  const [leaving, setLeaving] = useState(false);
  const cancel = () => {
    setNotice(null);
    setLeaving(false);
    if (open.kind === "new") onBack();
    else {
      setDraft(null);
      setBase(null);
    }
  };

  // Esc closes the top thing first: the confirm, then the edit (asking
  // first when it would lose text), then the book (the hall's own layer).
  // The book's layer opens in the hall's effects, after this one's, so
  // these wait one commit to stack above it.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const layer = { element: () => null, anchors: () => [document.body] };
  useLayer(
    mounted && editing && !leaving,
    () => (dirty ? setLeaving(true) : cancel()),
    layer,
  );
  useLayer(mounted && leaving, () => setLeaving(false), layer);
  useLayer(mounted && confirming, () => setConfirming(false), layer);
  const leaveRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (leaving) leaveRef.current?.focus();
  }, [leaving]);

  // An open line shows in the middle of the page once the text is read.
  const page = useRef<HTMLPreElement>(null);
  const line = open.kind === "entry" ? open.line : undefined;
  useEffect(() => {
    page.current
      ?.querySelector<HTMLElement>(".lamp-hl")
      ?.scrollIntoView?.({ block: "center" });
  }, [loaded, line]);

  return (
    <div className="memory-book lamp-book" aria-label={`Book ${title}`}>
      <div className="lamp-book-in">
        <div className="lamp-book-h">
          <span
            className="lamp-spine"
            style={{ background: colour }}
            aria-hidden="true"
          />
          <div className="lamp-book-title">
            <h3>{title}</h3>
            <div className="lamp-book-path">
              {source.path}
              {source.shape === "directory" && path ? `/${path}` : ""}
            </div>
          </div>
          <button
            type="button"
            className="lamp-btn quiet lamp-x"
            aria-label="Close the book"
            onClick={onBack}
          >
            {HallIcon.x}
          </button>
        </div>
        <div className="lamp-book-meta">
          <span className={`lamp-kind k-${source.kind}`}>
            {KIND_LABELS[source.kind]}
          </span>
          {open.kind === "entry" ? (
            <span className={open.entry.stale ? "memory-stale" : undefined}>
              {formatBytes(loaded?.size ?? open.entry.size)} ·{" "}
              {open.entry.metadata_known === false ? (
                "modification time unavailable"
              ) : (
                <>
                  {open.entry.stale ? "stale, " : "edited "}
                  {formatAge(open.entry.age_ms)}
                </>
              )}
            </span>
          ) : (
            <span>New file</span>
          )}
          {open.kind === "entry"
            ? entryLoads(open.entry).map((load) => (
                <LoadBadge
                  key={load.harness}
                  mode={load.mode}
                  prefix={load.label}
                  title={load.reason ?? undefined}
                />
              ))
            : null}
        </div>
        {source.description ? (
          <p className="lamp-book-where">{source.description}</p>
        ) : null}
        <div className="lamp-readby">
          <span className="lamp-lbl">Read by</span>
          {readBy}
        </div>

        {notice ? (
          <div
            className={`memory-notice lamp-notice is-${notice.tone}`}
            role={notice.tone === "info" ? "status" : "alert"}
          >
            <span>{notice.text}</span>
            {notice.reload ? (
              <button
                type="button"
                className="lamp-btn primary"
                onClick={() => {
                  setNotice(null);
                  read();
                }}
              >
                Load latest
              </button>
            ) : null}
          </div>
        ) : null}

        {refused ? (
          <p className="memory-refused lamp-refuse">
            World won't open this file: {open.entry.reason ?? "it is refused"}.
          </p>
        ) : editing ? (
          <div className="memory-editor lamp-editor">
            {open.kind === "new" && !open.path ? (
              <label className="lamp-field">
                <span>Name</span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="decisions.md"
                  aria-label="Note name"
                  autoFocus
                />
              </label>
            ) : null}
            <textarea
              className="memory-text lamp-edit"
              value={draft}
              aria-label={`Text of ${title}`}
              spellCheck={false}
              onChange={(event) => setDraft(event.target.value)}
              autoFocus={open.kind !== "new" || Boolean(open.path)}
            />
            {leaving ? (
              <div
                className="memory-confirm lamp-confirm"
                role="alertdialog"
                aria-label="Leave editing?"
              >
                <p>
                  <b>Leave editing?</b> Your unsaved text is lost.
                </p>
                <div className="memory-actions">
                  <button
                    ref={leaveRef}
                    type="button"
                    className="lamp-btn danger"
                    onClick={cancel}
                  >
                    Leave
                  </button>
                  <button
                    type="button"
                    className="lamp-btn"
                    onClick={() => setLeaving(false)}
                  >
                    Keep editing
                  </button>
                </div>
              </div>
            ) : null}
            {claudeIndex && open.kind === "new" ? (
              <p className="memory-hint lamp-hint">
                Add it to MEMORY.md too, so Claude finds it.
              </p>
            ) : null}
          </div>
        ) : (
          <>
            {confirming ? (
              <div
                className="memory-confirm lamp-confirm"
                role="alertdialog"
                aria-label={`Delete ${title}?`}
              >
                <p>
                  <b>Delete {title}?</b> It goes from the host for good
                  {sharing.agents.length > 1
                    ? `, for all ${sharing.agents.length} agents that read it`
                    : ""}
                  .
                  {claudeIndex
                    ? " MEMORY.md still lists it until you edit the index."
                    : ""}
                </p>
                <div className="memory-actions">
                  <button
                    ref={deleteRef}
                    type="button"
                    className="lamp-btn danger"
                    onClick={remove}
                    disabled={busy}
                  >
                    {busy ? "Deleting…" : "Delete"}
                  </button>
                  <button
                    type="button"
                    className="lamp-btn"
                    onClick={() => setConfirming(false)}
                    disabled={busy}
                  >
                    Keep it
                  </button>
                </div>
              </div>
            ) : null}
            <pre
              ref={page}
              className="memory-content lamp-text"
              aria-busy={reading}
              data-line={line}
            >
              {loaded ? (
                loaded.content ? (
                  <Lines text={loaded.content} line={line} query={query} />
                ) : (
                  <span className="memory-empty">This file is empty.</span>
                )
              ) : reading ? (
                "Reading…"
              ) : (
                ""
              )}
            </pre>
          </>
        )}

        <div className="memory-actions lamp-card-f">
          {refused ? null : editing ? (
            <>
              <button
                type="button"
                className="lamp-btn quiet"
                disabled={busy}
                onClick={cancel}
              >
                Cancel
              </button>
              <span className="lamp-grow" />
              <button
                type="button"
                className="lamp-btn primary"
                onClick={save}
                disabled={busy || (open.kind === "entry" && !base)}
              >
                {busy ? "Saving…" : open.kind === "new" ? "Create" : "Save"}
              </button>
            </>
          ) : editable ? (
            <>
              <button
                type="button"
                className="lamp-btn danger"
                onClick={() => setConfirming(true)}
                disabled={!loaded || busy}
              >
                Delete
              </button>
              <span className="lamp-grow" />
              <button
                type="button"
                className="lamp-btn primary"
                onClick={() => {
                  if (!loaded) return;
                  setDraft(loaded.content);
                  setBase(loaded.revision);
                }}
                disabled={!loaded || busy}
              >
                Edit
              </button>
            </>
          ) : (
            <p className="memory-hint lamp-hint">
              {catalog.read_only_reason ??
                "This rule is read-only in the Library."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * The page's numbered lines: the open line lit, a settled search's words
 * marked (literal, ignoring case, as the service matched them).
 */
function Lines({
  text,
  line,
  query,
}: {
  text: string;
  line: number | undefined;
  query: string;
}) {
  const needle = query.trim().toLowerCase();
  return text.split("\n").map((one, index) => (
    <div
      // Lines have no identity but their place.
      // biome-ignore lint/suspicious/noArrayIndexKey: a line is its number
      key={index}
      className={line === index + 1 ? "lamp-hl" : undefined}
    >
      <span className="lamp-w">
        {needle.length >= 2 ? marked(one, needle) : one || " "}
      </span>
    </div>
  ));
}

function marked(line: string, needle: string): ReactNode {
  const lower = line.toLowerCase();
  const parts: ReactNode[] = [];
  let at = 0;
  for (
    let hit = lower.indexOf(needle);
    hit >= 0;
    hit = lower.indexOf(needle, at)
  ) {
    if (hit > at) parts.push(line.slice(at, hit));
    parts.push(<mark key={hit}>{line.slice(hit, hit + needle.length)}</mark>);
    at = hit + needle.length;
  }
  if (at < line.length) parts.push(line.slice(at));
  return parts.length ? parts : " ";
}
