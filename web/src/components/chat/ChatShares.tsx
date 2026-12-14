import { Download, FileText, Globe, Paperclip, X } from "lucide-react";
import {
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
import { clock } from "../../clock";
import { agentAt, agentShares } from "../../world/agentShares";
import { worldRuntimeStore } from "../../world/runtimeStore";
import "./chatShares.css";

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

type Viewing = { share: WorldShare } | null;

/** The full-size picture, page or PDF over the conversation; Escape closes. */
function ShareViewer({
  share,
  onClose,
}: {
  share: WorldShare;
  onClose(): void;
}) {
  const close = useRef<HTMLButtonElement>(null);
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
        <a
          className="chat-share-action"
          href={worldShareUrl(share.id, true)}
          download={share.name}
        >
          <Download size={14} aria-hidden="true" /> Download
        </a>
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
      <div className="chat-share-viewer-body">
        {share.kind === "image" ? (
          <img src={url} alt={share.name} />
        ) : share.kind === "html" ? (
          // Served sandboxed too (features/shares): no script, no request out.
          <iframe src={url} title={share.name} sandbox="" />
        ) : (
          // Chrome refuses to show a PDF in a sandboxed frame.
          <iframe src={url} title={share.name} />
        )}
      </div>
    </div>
  );
}

function ShareFile({
  share,
  expired,
  onOpen,
}: {
  share: WorldShare;
  expired: boolean;
  onOpen(share: WorldShare): void;
}) {
  const [failed, setFailed] = useState(false);
  const meta = `${shareSizeText(share.size)} · ${share.type.split(";")[0]}`;
  if (expired || failed)
    return (
      <div className="chat-share-file is-expired" data-share-state="expired">
        <Paperclip size={14} aria-hidden="true" />
        <span className="chat-share-name" title={share.name}>
          {share.name}
        </span>
        <span className="chat-share-meta">
          Expired: the agent can share it again
        </span>
      </div>
    );
  if (share.kind === "image")
    return (
      <figure className="chat-share-image" data-share-state="shared">
        <button
          type="button"
          onClick={() => onOpen(share)}
          aria-label={`Open ${share.name} full size`}
        >
          <img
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
          <span className="chat-share-meta">{shareSizeText(share.size)}</span>
        </figcaption>
      </figure>
    );
  const Icon = share.kind === "html" ? Globe : FileText;
  return (
    <div className="chat-share-file" data-share-state="shared">
      <Icon size={16} aria-hidden="true" />
      <span className="chat-share-name" title={share.name}>
        {share.name}
      </span>
      <span className="chat-share-meta">{meta}</span>
      {share.kind === "pdf" || share.kind === "html" ? (
        <button
          type="button"
          className="chat-share-action"
          onClick={() => onOpen(share)}
        >
          Open
        </button>
      ) : null}
      <a
        className="chat-share-action"
        href={worldShareUrl(share.id, true)}
        download={share.name}
        aria-label={`Download ${share.name}`}
      >
        <Download size={14} aria-hidden="true" />
        {share.kind === "file" ? " Download" : null}
      </a>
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
  const now = clock.now();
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
        <ShareFile
          key={share.id}
          share={share}
          expired={now >= share.expires_at}
          onOpen={onOpen}
        />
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
        <ShareGroup shares={group} onOpen={(share) => setViewing({ share })} />
      ),
    }));
  }, [shares]);
  // A share that left the publication closes its viewer.
  const open =
    viewing && shares.some((share) => share.id === viewing.share.id)
      ? viewing.share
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
