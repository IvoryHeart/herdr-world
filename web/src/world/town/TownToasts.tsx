import { clock } from "../../clock";
/**
 * Town's toasts: short notes at the top of the town, at most three at once,
 * besides the note of a move still going on, which stays until it ends.
 * A note may offer one action (Tidy rooms' Undo), and then stays a little
 * longer, as Board's Undo does.
 */

import {
  useCallback,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { DEVTOOLS, type ViewTrace } from "../devtools/flag";
import "./townOverlay.css";
import "./townToasts.css";

export type TownToastAction = { label: string; run(): void };
export type TownToast = (
  kind: "ok" | "error",
  text: string,
  action?: TownToastAction,
) => void;

/** Shows a note until the returned function ends it: work still going on. */
export type TownProgress = (text: string) => () => void;

type Note = {
  id: number;
  kind: "ok" | "error";
  text: string;
  action?: TownToastAction;
  /** Work still going on: newer notes never push it out. */
  progress?: boolean;
};

/** The notes on screen, kept apart from Town so a toast renders only them. */
class TownToastNotes {
  #notes: Note[] = [];
  #listeners = new Set<() => void>();

  get = () => this.#notes;

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  update(next: (current: Note[]) => Note[]) {
    const notes = next(this.#notes);
    if (notes === this.#notes) return;
    this.#notes = notes;
    for (const listener of this.#listeners) listener();
  }

  dismiss = (id: number) => {
    if (this.#notes.some((note) => note.id === id))
      this.update((current) => current.filter((note) => note.id !== id));
  };
}

/**
 * `toast` shows a note; `view` is the notes' place in Town. A note coming or
 * going renders only the notes, not Town: an agent finishing while many
 * others do toasts on almost every World revision (#1749).
 */
export function useTownToasts(trace: ViewTrace) {
  const [notes] = useState(() => new TownToastNotes());
  const lastId = useRef(0);
  const toast = useCallback<TownToast>(
    (kind, text, action) => {
      if (DEVTOOLS) trace.record("toast", { kind, text });
      const id = ++lastId.current;
      notes.update((current) => [
        ...current.filter((note) => note.progress),
        ...current.filter((note) => !note.progress).slice(-2),
        { id, kind, text, action },
      ]);
      clock.setTimeout(
        () => notes.dismiss(id),
        action ? 5_000 : kind === "error" ? 6_000 : 2_600,
      );
    },
    [trace, notes],
  );
  const progress = useCallback<TownProgress>(
    (text) => {
      if (DEVTOOLS) trace.record("toast", { kind: "progress", text });
      const id = ++lastId.current;
      notes.update((current) => [
        ...current,
        { id, kind: "ok", text, progress: true },
      ]);
      return () => notes.dismiss(id);
    },
    [trace, notes],
  );
  const view = useMemo(() => <TownToastList notes={notes} />, [notes]);
  return { toast, progress, view };
}

function TownToastList({ notes }: { notes: TownToastNotes }) {
  const shown = useSyncExternalStore(notes.subscribe, notes.get, notes.get);
  return (
    <div className="town-toasts" role="status" aria-live="polite">
      {shown.map((item) => (
        <div key={item.id} className={`town-toast town-toast-${item.kind}`}>
          <i aria-hidden="true">
            {item.progress ? "…" : item.kind === "ok" ? "✓" : "!"}
          </i>
          {item.text}
          {item.action ? (
            <button
              type="button"
              className="town-toast-action"
              onClick={() => {
                notes.dismiss(item.id);
                item.action!.run();
              }}
            >
              {item.action.label}
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}
