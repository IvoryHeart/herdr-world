import { useEffect, useRef, useState } from "react";
import { worldShareUrl, type WorldShare } from "../../../../shared/worldShares";
import { useViewTheme } from "../../themeScope";
import { CodeMirrorPreview } from "../FilePreviewContent";
import { MarkdownPreview } from "../markdown";
import { PdfPreview } from "../PdfPreview";
import { keepSharedText, sharedText } from "./shareTexts";
import type { EditorView as CodeMirrorEditorView } from "@codemirror/view";

type Read =
  | { state: "reading" }
  | { state: "read"; text: string }
  | { state: "expired" }
  | { state: "failed" };

/** The file's text, read once from World's copy and then kept. */
function useShareText(share: WorldShare): Read {
  const [read, setRead] = useState<Read>(() => {
    const text = sharedText(share.id);
    return text === undefined ? { state: "reading" } : { state: "read", text };
  });
  const { id } = share;
  useEffect(() => {
    const kept = sharedText(id);
    if (kept !== undefined) {
      setRead({ state: "read", text: kept });
      return;
    }
    const abort = new AbortController();
    setRead({ state: "reading" });
    fetch(worldShareUrl(id), { signal: abort.signal })
      .then(async (response) => {
        if (response.status === 410) return setRead({ state: "expired" });
        if (!response.ok) return setRead({ state: "failed" });
        const text = await response.text();
        keepSharedText(id, text);
        setRead({ state: "read", text });
      })
      .catch(() => {
        if (!abort.signal.aborted) setRead({ state: "failed" });
      });
    return () => abort.abort();
  }, [id]);
  return read;
}

/**
 * Only a picture on the web shows in a shared Markdown file: World's copy
 * has no folder around it, so a relative link names nothing (#1975).
 */
const webImage = (source: string) =>
  /^https:\/\//i.test(source.trim()) ? source.trim() : null;

function SharedText({ share, read }: { share: WorldShare; read: Read }) {
  const theme = useViewTheme();
  const editor = useRef<CodeMirrorEditorView | null>(null);
  if (read.state === "reading")
    return <div className="file-preview-state">Loading the preview…</div>;
  if (read.state !== "read")
    return (
      <div className="file-preview-state">
        {read.state === "expired"
          ? "Expired: the agent can share it again"
          : "Preview unavailable"}
      </div>
    );
  return share.kind === "markdown" ? (
    <MarkdownPreview
      agentText
      text={read.text}
      className="chat-share-markdown"
      imageUrlResolver={webImage}
    />
  ) : (
    <div className="chat-share-code">
      <CodeMirrorPreview
        text={read.text}
        path={share.name}
        theme={theme}
        annotations={[]}
        editorViewRef={editor}
      />
    </div>
  );
}

/**
 * A shared file in Files' own viewers (#1983): Markdown rendered, text and
 * code highlighted, a PDF in the browser's viewer or drawn with PDF.js on a
 * phone. Loaded only when Chat shows such a file.
 */
export default function SharePreview({ share }: { share: WorldShare }) {
  if (share.kind === "pdf")
    return (
      <div className="chat-share-preview chat-share-pdf">
        <PdfPreview url={worldShareUrl(share.id)} name={share.name} />
      </div>
    );
  return <SharedTextPreview share={share} />;
}

function SharedTextPreview({ share }: { share: WorldShare }) {
  const read = useShareText(share);
  return (
    <div className="chat-share-preview" data-preview-state={read.state}>
      <SharedText share={share} read={read} />
    </div>
  );
}
