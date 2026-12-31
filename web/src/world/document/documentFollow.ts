import type { Clock } from "../../clock";
import type { FilePreview } from "../../types";

/**
 * How a document window (#1975) follows its file: it reads it once, then
 * again every few seconds while the page is shown, and shows a new read
 * only when the file changed (its time, size or text). A failed read (the
 * file deleted, its host gone) is shown, and following goes on, so the
 * document returns when the file does. Reads go through the host's Files
 * read on the document's own connection; nothing is written.
 */
/** @internal Exported for its unit tests. */
export const DOCUMENT_FOLLOW_MS = 3000;

export type DocumentReadState = {
  preview: FilePreview | null;
  loading: boolean;
  error: string | null;
};

const changed = (shown: FilePreview, read: FilePreview) =>
  shown.mtime_ms !== read.mtime_ms ||
  shown.size !== read.size ||
  shown.path !== read.path ||
  shown.text !== read.text ||
  shown.image_data_url !== read.image_data_url;

// One count for the page, so a reopened document never reuses an inline
// address (its pictures, its PDF) of an older read.
let revision = 0;

export function followDocument(deps: {
  read(): Promise<FilePreview>;
  /** Whether the page is shown; a hidden page skips its reads. */
  visible(): boolean;
  clock: Pick<Clock, "setTimeout" | "clearTimeout">;
  onState(state: DocumentReadState): void;
  /**
   * A read already on screen (a Files preview kept after the agent moved):
   * it stays shown, and following starts with the next read.
   */
  shown?: FilePreview;
}): () => void {
  let live = true;
  let timer: number | undefined;
  let shown: FilePreview | null = deps.shown ?? null;
  const next = () => {
    if (live) timer = deps.clock.setTimeout(tick, DOCUMENT_FOLLOW_MS);
  };
  const read = () =>
    deps
      .read()
      .then(
        (preview) => {
          if (!live || (shown && !changed(shown, preview))) return;
          shown = { ...preview, resource_revision: ++revision };
          deps.onState({ preview: shown, loading: false, error: null });
        },
        (error: unknown) => {
          if (!live) return;
          shown = null;
          deps.onState({
            preview: null,
            loading: false,
            error: error instanceof Error ? error.message : String(error),
          });
        },
      )
      .finally(next);
  function tick() {
    if (!live) return;
    if (deps.visible()) void read();
    else next();
  }
  if (shown) next();
  else {
    deps.onState({ preview: null, loading: true, error: null });
    void read();
  }
  return () => {
    live = false;
    deps.clock.clearTimeout(timer);
  };
}
