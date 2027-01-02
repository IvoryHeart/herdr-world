import { formatUiDateTime } from "../uiLocale";
import { MarkdownPreview } from "./markdown";
import { unwrapPastedContent } from "./pastedContent";
import { RECEIPT_MEMORY_NOTE } from "./chat/pendingSends";
import type { useChatSpeech } from "../useChatSpeech";
import { historyEntryLabel, type HistoryEntry } from "./agentHistory";
import { HISTORY_PREVIEW_CHARS } from "./AgentHistoryCard";
import { memo, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import {
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Copy,
  RotateCw,
  Square,
  Volume2,
  X,
} from "lucide-react";
import { copyTextWithFeedback } from "../copyText";
import {
  attachedImagePieces,
  type MessagePiece,
  messageImagePieces,
} from "../chatImages";
import { ImageLightbox } from "./ImageLightbox";
import type { OutboxMessage } from "./chatOutbox";
import type { ChatRow } from "./chat/chatSenders";
import type { HistoryDecorator } from "./historyDecoration";
type MessageImage = Extract<MessagePiece, { image: string }>;

/** A message of the user's, with the images it sent shown, not their paths. */
function UserText({
  text,
  imageUrl,
  images,
}: {
  text: string;
  imageUrl?: (path: string) => string;
  images?: readonly string[];
  from?: string | null;
  fromKind?: ChatRow["sender"]["kind"];
  continued?: boolean;
  matched?: "words" | "order" | null;
  decorate?: HistoryDecorator;
  decorationToken?: unknown;
}) {
  const [shown, setShown] = useState<MessageImage | null>(null);
  const pieces = (
    images?.length
      ? attachedImagePieces(text, images)
      : messageImagePieces(text)
  ).flatMap((piece): MessagePiece[] =>
    // A path with nowhere to load it from stays text.
    "image" in piece && !piece.url && !imageUrl
      ? [{ text: piece.image }]
      : [piece],
  );
  if (!pieces.some((piece) => "image" in piece)) return <p>{text}</p>;
  const nameOf = (path: string) => path.split(/[\\/]/).pop() ?? path;
  const urlOf = (piece: MessageImage) => piece.url ?? imageUrl!(piece.image);
  return (
    <>
      {pieces.map((piece, index) =>
        "image" in piece ? (
          <a
            // The pieces of a message never move.
            key={index}
            className="agent-history-chat-image"
            href={urlOf(piece)}
            target="_blank"
            rel="noreferrer"
            title={piece.image}
            // A click leaves the focus where it was (the message box), for
            // the image to give it back there: in the list, it would stop
            // the chat following new messages.
            onMouseDown={(event) => {
              if (event.button === 0) event.preventDefault();
            }}
            onClick={(event) => {
              // Cmd / Ctrl / Shift / middle click still open a tab.
              if (
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              )
                return;
              event.preventDefault();
              setShown(piece);
            }}
          >
            <img src={urlOf(piece)} alt={nameOf(piece.image)} loading="lazy" />
          </a>
        ) : (
          <p key={index}>{piece.text}</p>
        ),
      )}
      {shown ? (
        <ImageLightbox
          src={urlOf(shown)}
          name={nameOf(shown.image)}
          onClose={() => setShown(null)}
        />
      ) : null}
    </>
  );
}

// A message sent from the chat that the transcript does not show yet: on its
// way (dashed and dimmed, like a queued one) until its entry replaces it, or
// not delivered, with the ways out.
export function OutboxBubble({
  message,
  onRetry,
  onDiscard,
}: {
  message: OutboxMessage;
  onRetry?: (message: OutboxMessage) => void;
  onDiscard?: (message: OutboxMessage) => void;
}) {
  const failed = message.state === "failed";
  return (
    <article
      className={`agent-history-chat-message is-user is-outbox is-${message.state}`}
      data-outbox-id={message.id}
    >
      <div className="agent-history-chat-bubble">
        <p>{message.text.slice(0, HISTORY_PREVIEW_CHARS)}</p>
      </div>
      <div className="agent-history-chat-meta">
        {failed ? (
          <>
            <span
              className="agent-history-chat-undelivered"
              title={message.reason}
            >
              Not delivered
            </span>
            {onRetry ? (
              <button
                type="button"
                className="agent-history-copy"
                onClick={() => onRetry(message)}
                aria-label="Send this message again"
                title="Send again"
              >
                <RotateCw size={12} />
              </button>
            ) : null}
            {onDiscard ? (
              <button
                type="button"
                className="agent-history-copy"
                onClick={() => onDiscard(message)}
                aria-label="Discard this message"
                title="Discard"
              >
                <X size={12} />
              </button>
            ) : null}
          </>
        ) : (
          <span
            className="agent-history-chat-sending"
            role="status"
            title={
              message.state === "sending"
                ? "Sending it to the agent"
                : "Sent: waiting for the agent's session to show it"
            }
          >
            <span
              className="agent-history-chat-sending-mark"
              aria-hidden="true"
            />
            {message.state === "sending" ? "Sending…" : "On its way"}
          </span>
        )}
        <button
          type="button"
          className="agent-history-copy"
          onClick={() => void copyTextWithFeedback(message.text)}
          aria-label="Copy the message"
          title="Copy"
        >
          <Copy size={12} />
        </button>
      </div>
    </article>
  );
}

export type BubbleProps = {
  entry: HistoryEntry;
  sequence: number;
  highlighted: boolean;
  speech: ReturnType<typeof useChatSpeech>;
  onOpen: (entry: HistoryEntry) => void;
  /**
   * The reader opened or shortened a long message in place: the list stops
   * following, so the message's top stays where it is.
   */
  onExpand?: () => void;
  imageUrl?: (path: string) => string;
  /** The images the message carried, loaded. */
  images?: readonly string[];
  from?: string | null;
  fromKind?: ChatRow["sender"]["kind"];
  continued?: boolean;
  matched?: "words" | "order" | null;
  decorate?: HistoryDecorator;
  decorationToken?: unknown;
};
// A history refresh hands over new entry objects even for messages that did
// not change: a bubble's body re-renders only when what it shows changed. Its
// place in the conversation (sequence) and the minimap's highlight are not
// part of it: a full window dropping its oldest entry shifts every sequence,
// and must not re-render 199 messages and their markdown (#1741).
function sameBubbleBody(a: BubbleBodyProps, b: BubbleBodyProps): boolean {
  const x = a.entry;
  const y = b.entry;
  return (
    a.speech === b.speech &&
    a.onOpen === b.onOpen &&
    a.onExpand === b.onExpand &&
    a.imageUrl === b.imageUrl &&
    a.images === b.images &&
    a.from === b.from &&
    a.fromKind === b.fromKind &&
    a.continued === b.continued &&
    a.matched === b.matched &&
    a.decorate === b.decorate &&
    a.decorationToken === b.decorationToken &&
    (x === y ||
      (x.id === y.id &&
        x.text === y.text &&
        x.role === y.role &&
        x.kind === y.kind &&
        x.sent_at === y.sent_at &&
        x.cwd === y.cwd &&
        x.queued === y.queued &&
        x.compact_summary === y.compact_summary &&
        x.text_bytes === y.text_bytes &&
        x.text_hash === y.text_hash))
  );
}

function sameBubble(a: BubbleProps, b: BubbleProps): boolean {
  return (
    a.sequence === b.sequence &&
    a.highlighted === b.highlighted &&
    sameBubbleBody(a as BubbleBodyProps, b as BubbleBodyProps)
  );
}

/**
 * A message in Chat. Its body renders once per change of what it shows; the
 * sequence and highlight it carries move to the same element in place, so a
 * shifted sequence costs one attribute write.
 */
export const ChatBubble = memo(function ChatBubble(props: BubbleProps) {
  const rootRef = useRef<HTMLElement>(null);
  const { sequence, highlighted } = props;
  // Runs on every render of this shell, after the body's own commit, so the
  // element always carries the current values even when the body skipped.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const value = String(sequence);
    if (root.dataset.sequence !== value) root.dataset.sequence = value;
    // The compaction line carries no highlight.
    if (root.classList.contains("agent-history-chat-message"))
      root.classList.toggle("is-minimap-target", highlighted);
  });
  return <BubbleBody {...props} rootRef={rootRef} />;
}, sameBubble);

type BubbleBodyProps = BubbleProps & {
  rootRef: RefObject<HTMLElement | null>;
};

const BubbleBody = memo(function BubbleBody({
  rootRef,
  entry,
  sequence,
  highlighted,
  matched = null,
  decorate,
  decorationToken,
  speech,
  onOpen,
  onExpand,
  from = null,
  fromKind = "agent",
  continued = false,
  imageUrl,
  images,
}: BubbleBodyProps) {
  // A long message shows its start; "Read more" opens the rest in place.
  const [open, setOpen] = useState(false);
  // A compaction summary is long and written by Claude Code, not the user:
  // one line, with the summary a tap away.
  if (entry.compact_summary)
    return (
      <div
        ref={rootRef as RefObject<HTMLDivElement | null>}
        className="agent-history-chat-compacted"
        data-sequence={sequence}
      >
        <span>Conversation compacted</span>
        <button type="button" onClick={() => onOpen(entry)}>
          Show the summary
        </button>
      </div>
    );
  // A user's paste shows as the words they pasted, marked as a paste.
  const shown =
    entry.role === "user"
      ? unwrapPastedContent(entry.text)
      : { text: entry.text, pasted: false };
  const truncated = shown.text.length > HISTORY_PREVIEW_CHARS;
  const preview =
    truncated && !open
      ? shown.text.slice(0, HISTORY_PREVIEW_CHARS)
      : shown.text;
  // Opening grows the message below its top, which stays put. Shortening a
  // message whose top was scrolled away brings its top back to the list's
  // top edge, so the reader is not left among the messages after it.
  const toggle = () => {
    onExpand?.();
    if (!open) {
      setOpen(true);
      return;
    }
    flushSync(() => setOpen(false));
    const root = rootRef.current;
    const list = root?.closest<HTMLElement>(".agent-history-chat");
    if (!root || !list) return;
    const above =
      list.getBoundingClientRect().top - root.getBoundingClientRect().top;
    if (above > 0) list.scrollTop -= above;
  };
  const label = historyEntryLabel(entry);
  const tone = entry.kind === "error" ? "is-error" : `is-${entry.role}`;
  const decoration = decorate?.({ type: "message", entry }, decorationToken);
  if (decoration?.message)
    return (
      <article
        ref={rootRef}
        className={`agent-history-chat-message is-command ${highlighted ? "is-minimap-target" : ""}`}
        data-sequence={sequence}
        data-delivery={matched ? "matched" : undefined}
      >
        {decoration.message}
        {truncated ? (
          <button
            type="button"
            className="agent-history-chat-more"
            onClick={() => onOpen(entry)}
          >
            View full message
          </button>
        ) : null}
      </article>
    );
  const playback = speech.state?.messageId === entry.id ? speech.state : null;
  const speaking = playback?.status === "speaking";
  const status =
    playback?.status === "failed"
      ? playback.error
      : playback?.status === "completed"
        ? "Speech completed"
        : playback?.status === "stopped"
          ? "Speech stopped"
          : speaking
            ? "Speaking"
            : "";
  return (
    <article
      ref={rootRef}
      className={[
        "agent-history-chat-message",
        tone,
        entry.queued && "is-queued",
        fromKind === "relayed" && "is-relayed",
        continued && "is-continued",
        highlighted && "is-minimap-target",
      ]
        .filter(Boolean)
        .join(" ")}
      data-sequence={sequence}
      data-delivery={matched ? "matched" : undefined}
    >
      {from !== null ? (
        <header className="agent-history-chat-from">
          <span className="agent-history-chat-avatar" aria-hidden="true">
            {fromKind === "user" ? "you" : from.slice(0, 2)}
          </span>
          <span className="agent-history-chat-name">
            {from}
            {fromKind === "relayed" ? (
              <span
                className="agent-history-chat-relayed"
                title={`Typed into this terminal starting “${from}:”, the name of a live agent. World shows it as that agent's message; it cannot prove who typed it.`}
              >
                relayed
              </span>
            ) : null}
          </span>
        </header>
      ) : null}
      <div className="agent-history-chat-bubble">
        {entry.role === "user" ? (
          imageUrl || images?.length ? (
            <UserText text={preview} imageUrl={imageUrl} images={images} />
          ) : (
            <p>{preview}</p>
          )
        ) : (
          <MarkdownPreview
            agentText
            sourceCwd={entry.cwd}
            text={preview}
            className="agent-history-chat-markdown"
            breaks
          />
        )}
        {truncated ? (
          <button
            type="button"
            className="agent-history-chat-expand"
            aria-expanded={open}
            onClick={toggle}
          >
            {open ? (
              <ChevronUp size={14} aria-hidden="true" />
            ) : (
              <ChevronDown size={14} aria-hidden="true" />
            )}
            {open ? "Show less" : "Read more"}
          </button>
        ) : null}
      </div>
      <div className="agent-history-chat-meta">
        {entry.queued ? (
          <span
            className="agent-history-chat-queued"
            title="Waiting in the agent's queue: it reads it when it can"
          >
            Queued
          </span>
        ) : null}
        <time dateTime={entry.sent_at} title={entry.sent_at}>
          {formatUiDateTime(entry.sent_at)}
        </time>
        {shown.pasted ? (
          <span className="agent-history-chat-pasted">Pasted</span>
        ) : null}
        {matched ? (
          <span
            className="agent-history-chat-read"
            title={
              matched === "words"
                ? `Chat sent the same words just before this appeared; it cannot prove this is that message. ${RECEIPT_MEMORY_NOTE}`
                : `Inferred: the first message here after Chat sent one, in a form its harness rewrites (a paste or image placeholder, or added words). ${RECEIPT_MEMORY_NOTE}`
            }
          >
            <CheckCheck size={13} aria-hidden="true" />
            {matched === "words"
              ? "Sent from Chat; matched by its words"
              : "Sent from Chat; matched by order"}
          </span>
        ) : null}
        <button
          type="button"
          className="agent-history-copy"
          onClick={() => void copyTextWithFeedback(shown.text)}
          aria-label={`Copy ${label.toLowerCase()} message`}
          title="Copy"
        >
          <Copy size={12} />
        </button>
        {entry.role === "assistant" ? (
          <button
            type="button"
            className={`agent-history-copy agent-history-speak${speaking ? " is-speaking" : ""}`}
            data-help="chat.speak"
            disabled={!speech.supported || !entry.text.trim()}
            aria-label={
              speaking ? "Stop speaking message" : "Speak assistant message"
            }
            aria-pressed={speaking}
            title={
              !speech.supported
                ? "Speech is not supported by this browser"
                : speaking
                  ? "Stop"
                  : "Speak"
            }
            onClick={() => speech.toggle(entry.id, entry.text)}
          >
            {speaking ? <Square size={12} /> : <Volume2 size={12} />}
          </button>
        ) : null}
        {status ? (
          <span className="agent-history-speech-status" role="status">
            {status}
          </span>
        ) : null}
      </div>
      {decoration?.after}
    </article>
  );
}, sameBubbleBody);
