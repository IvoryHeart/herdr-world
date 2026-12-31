import {
  Download,
  FileText,
  Globe,
  ImageOff,
  Paperclip,
  RotateCw,
  X,
} from "lucide-react";
import {
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import {
  shareSizeText,
  worldShareUrl,
  type WorldShare,
} from "../../../../shared/worldShares";
import { lazyWithReload } from "../../lazyWithReload";
import { agentAt, agentShares } from "../../world/agentShares";
import { worldRuntimeStore } from "../../world/runtimeStore";
import { holdSharedText, sharedText } from "./shareTexts";
import "./chatShares.css";

// Files' viewers load only when Chat shows a file they draw (#1983).
const SharePreview = lazyWithReload(
  "chat-share-preview",
  () => import("./SharePreview"),
);

/** Kinds Chat shows in place through Files' viewers: no download (#1983). */
const PREVIEWED = new Set<WorldShare["kind"]>(["markdown", "text", "pdf"]);

function Preview({ share }: { share: WorldShare }) {
  return (
    <Suspense
      fallback={<div className="file-preview-state">Loading the preview…</div>}
    >
      <SharePreview share={share} />
    </Suspense>
  );
}

/**
 * The files this Chat's agent shared (#1837): World's published `shares`
 * for the agent seated in this pane, never a copy of Chat's own.
 */
export function useChatShares(
  connectionId: string,
  paneId: string | undefined,
): readonly WorldShare[] {
  const agent = useSyncExternalStore(worldRuntimeStore.subscribe, () =>
    agentAt(worldRuntimeStore.get(), connectionId, paneId),
  );
  const shares = useSyncExternalStore(
    worldRuntimeStore.subscribe,
    () => worldRuntimeStore.get().shares,
  );
  return useMemo(() => agentShares(shares, agent), [agent, shares]);
}

/** Holds a shown share's text while its card or viewer is mounted. */
function useHeldText(id: string) {
  useEffect(() => holdSharedText(id), [id]);
}

type Viewing = { id: string } | null;

const EXPIRED = "Expired: the agent can share it again";
const KEPT = "Expired: kept here while Chat is open";

/**
 * The full-size picture, page, PDF or text over the conversation; Escape
 * closes. What it showed stays readable when the copy expires meanwhile;
 * only Download goes (#1983). Opened after expiry, it says so.
 */
function ShareViewer({
  share,
  onClose,
}: {
  share: WorldShare;
  onClose(): void;
}) {
  const close = useRef<HTMLButtonElement>(null);
  useHeldText(share.id);
  useEffect(() => {
    close.current?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", keydown, true);
    return () => window.removeEventListener("keydown", keydown, true);
  }, [onClose]);
  const url = worldShareUrl(share.id);
  const expired = share.state === "expired";
  const [shownOnOpen] = useState(!expired);
  const shown = shownOnOpen || sharedText(share.id) !== undefined;
  return (
    <div
      className="chat-share-viewer"
      role="dialog"
      aria-modal="true"
      aria-label={share.name}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="chat-share-viewer-bar">
        <span className="chat-share-viewer-name" title={share.name}>
          {share.name}
        </span>
        {!expired ? (
          <a
            className="chat-share-action"
            href={worldShareUrl(share.id, true)}
            download={share.name}
          >
            <Download size={14} aria-hidden="true" /> Download
          </a>
        ) : shown ? (
          <span className="chat-share-meta">{KEPT}</span>
        ) : null}
        <button
          ref={close}
          type="button"
          className="chat-share-action"
          onClick={onClose}
          aria-label="Close"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div
        className="chat-share-viewer-body"
        data-share-state={share.state}
        data-share-kind={share.kind}
      >
        {!shown ? (
          <p className="chat-share-viewer-note">{EXPIRED}</p>
        ) : PREVIEWED.has(share.kind) ? (
          <Preview share={share} />
        ) : share.kind === "image" ? (
          <img src={url} alt={share.name} />
        ) : share.kind === "html" ? (
          // Served sandboxed too (features/shares): no script, no request out.
          <iframe src={url} title={share.name} sandbox="" />
        ) : null}
      </div>
    </div>
  );
}

function ShareFile({
  share,
  onOpen,
}: {
  share: WorldShare;
  onOpen(share: WorldShare): void;
}) {
  // A picture that does not load is not an expired one: its copy may still
  // download, and Retry asks again.
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useHeldText(share.id);
  // Shown while World served the copy: it stays readable here after the
  // copy expires, without Download (#1983).
  const [shownOnMount] = useState(share.state === "shared");
  const shown = shownOnMount || sharedText(share.id) !== undefined;
  const expired = share.state === "expired";
  const meta = `${shareSizeText(share.size)} · ${share.type.split(";")[0]}`;
  const download = (label: string | null) => (
    <a
      className="chat-share-action"
      href={worldShareUrl(share.id, true)}
      download={share.name}
      aria-label={`Download ${share.name}`}
    >
      <Download size={14} aria-hidden="true" />
      {label}
    </a>
  );
  if (
    expired &&
    (!shown || failed || share.kind === "file" || share.kind === "html")
  )
    return (
      <div className="chat-share-file is-expired" data-share-state="expired">
        <Paperclip size={14} aria-hidden="true" />
        <span className="chat-share-name" title={share.name}>
          {share.name}
        </span>
        <span className="chat-share-meta">{EXPIRED}</span>
      </div>
    );
  if (share.kind === "image" && failed && !expired)
    return (
      <div className="chat-share-file" data-share-state="unavailable">
        <ImageOff size={16} aria-hidden="true" />
        <span className="chat-share-name" title={share.name}>
          {share.name}
        </span>
        <span className="chat-share-meta">Preview unavailable</span>
        <button
          type="button"
          className="chat-share-action"
          aria-label={`Retry the preview of ${share.name}`}
          onClick={() => {
            setFailed(false);
            setAttempt((n) => n + 1);
          }}
        >
          <RotateCw size={14} aria-hidden="true" />
        </button>
        {download(null)}
      </div>
    );
  if (share.kind === "image")
    return (
      <figure className="chat-share-image" data-share-state={share.state}>
        {/* Kept in place once expired (the same element, so the picture
            is not asked for again), but nothing is left to open. */}
        <button
          type="button"
          disabled={expired}
          onClick={() => onOpen(share)}
          aria-label={`Open ${share.name} full size`}
        >
          <img
            key={attempt}
            src={worldShareUrl(share.id)}
            alt={share.name}
            loading="lazy"
            onError={() => setFailed(true)}
          />
        </button>
        <figcaption>
          <span className="chat-share-name" title={share.name}>
            {share.name}
          </span>
          <span className="chat-share-meta">
            {expired ? KEPT : shareSizeText(share.size)}
          </span>
        </figcaption>
      </figure>
    );
  if (PREVIEWED.has(share.kind))
    return (
      <div
        className="chat-share-shown"
        data-share-state={share.state}
        data-share-kind={share.kind}
      >
        <div className="chat-share-file">
          <FileText size={16} aria-hidden="true" />
          <span className="chat-share-name" title={share.name}>
            {share.name}
          </span>
          <span className="chat-share-meta">{expired ? KEPT : meta}</span>
          {/* A kept PDF is not kept for a second viewer; text is. */}
          {expired && share.kind === "pdf" ? null : (
            <button
              type="button"
              className="chat-share-action"
              onClick={() => onOpen(share)}
              aria-label={`Open ${share.name} full size`}
            >
              Open
            </button>
          )}
          {expired ? null : download(null)}
        </div>
        <Preview share={share} />
      </div>
    );
  const Icon = share.kind === "html" ? Globe : FileText;
  return (
    <div className="chat-share-file" data-share-state="shared">
      <Icon size={16} aria-hidden="true" />
      <span className="chat-share-name" title={share.name}>
        {share.name}
      </span>
      <span className="chat-share-meta">{meta}</span>
      {share.kind === "html" ? (
        <button
          type="button"
          className="chat-share-action"
          onClick={() => onOpen(share)}
        >
          Open
        </button>
      ) : null}
      {download(share.kind === "file" ? " Download" : null)}
    </div>
  );
}

/** One `share` call's files with its caption. */
function ShareGroup({
  shares,
  onOpen,
}: {
  shares: readonly WorldShare[];
  onOpen(share: WorldShare): void;
}) {
  const first = shares[0]!;
  return (
    <div
      className="chat-share"
      data-share-ids={shares.map((s) => s.id).join(" ")}
    >
      <div className="chat-share-head">
        <Paperclip size={12} aria-hidden="true" />
        {first.by === "owner" ? "You shared to Chat" : "Shared with you"}
      </div>
      {first.caption ? (
        <p className="chat-share-caption">{first.caption}</p>
      ) : null}
      {shares.map((share) => (
        <ShareFile key={share.id} share={share} onOpen={onOpen} />
      ))}
    </div>
  );
}

/**
 * Each share as a card at the time it was shared, in its turn, and the
 * viewer for the one opened. One `share` call's files form one card.
 */
export function useChatShareCards(shares: readonly WorldShare[]) {
  const [viewing, setViewing] = useState<Viewing>(null);
  const cards = useMemo(() => {
    const groups = new Map<string, WorldShare[]>();
    for (const share of [...shares].reverse()) {
      const key = `${share.shared_at}:${share.by}:${share.caption ?? ""}`;
      const group = groups.get(key);
      if (group) group.push(share);
      else groups.set(key, [share]);
    }
    return [...groups.values()].map((group) => ({
      key: `share:${group[0]!.id}`,
      at: new Date(group[0]!.shared_at).toISOString(),
      node: (
        <ShareGroup
          shares={group}
          onOpen={(share) => setViewing({ id: share.id })}
        />
      ),
    }));
  }, [shares]);
  // The viewer shows World's current record: a share that left the
  // publication closes it, one that expired says so.
  const open = viewing
    ? (shares.find((share) => share.id === viewing.id) ?? null)
    : null;
  // Above every view's stacking context, on desktop and phone alike.
  const viewer = open
    ? createPortal(
        <ShareViewer share={open} onClose={() => setViewing(null)} />,
        document.body,
      )
    : null;
  return { cards, viewer };
}
