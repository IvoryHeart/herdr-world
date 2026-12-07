import { senderProps } from "./historySenderProps";
import { ChatBubble, OutboxBubble } from "./HistoryChatBubbles";
import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  ArrowDown,
  Check,
  ChevronRight,
  CircleSlash,
  ExternalLink,
  Wrench,
  X,
} from "lucide-react";
import { useChatSpeech } from "../useChatSpeech";
import { formatUiDateTime } from "../uiLocale";
import { HISTORY_PREVIEW_CHARS } from "./AgentHistoryCard";
import type { OutboxMessage } from "./chatOutbox";
import { isToolContentPending, type HistoryEntry } from "./agentHistory";
import {
  pairToolSteps,
  previewToolArgumentFields,
  takeQueuedToolLoads,
  toolPayloadKey,
  summarizeToolSteps,
  toolArgumentFields,
  toolArgumentHeadline,
  type HistoryChatItem,
  type ToolStep,
} from "./agentHistoryView";
import { formatBytes } from "./agentSession";
import {
  historyDecorationKey,
  type HistoryDecorator,
  type HistoryDecoration,
} from "./historyDecoration";
import { useHistoryCatchUp } from "./useHistoryCatchUp";
import { chatRows } from "./chat/chatSenders";

import "./AgentHistoryChat.css";

/**
 * Near the end, Chat follows: a new message goes to the bottom. Only a reader
 * clearly reading back, more than half the list's height above the newest
 * line, keeps their place. A 48px band let a finger's nudge stop Chat
 * following, so new messages landed below the view (#1719).
 */
const nearEnd = (list: HTMLElement, height = list.scrollHeight) =>
  height - list.scrollTop - list.clientHeight <
  Math.max(120, list.clientHeight / 2);
// Scrolling this close to the top loads the next older page.
const OLDER_THRESHOLD_PX = 240;

const EMPTY_LOADING: ReadonlySet<string> = new Set();
const noop = () => {};
const NO_OUTBOX: readonly OutboxMessage[] = [];

/**
 * A row being read: how far its top sat below the list's top edge, and where
 * the list was scrolled then.
 */
type RowAnchor = { row: Element; offset: number; scrollTop: number };

/** How far a row's top sits below the list's top edge. */
function rowOffset(list: HTMLElement, row: Element) {
  return row.getBoundingClientRect().top - list.getBoundingClientRect().top;
}

/**
 * The first row whose bottom is below the list's top edge, found by halving.
 * Never the "Load earlier messages" button: it stays first while older rows
 * arrive under it, so only a conversation row shows how far they pushed.
 */
function rowInView(
  list: HTMLElement,
  content: HTMLElement | null,
): RowAnchor | null {
  if (!content || list.clientHeight === 0) return null;
  const top = list.getBoundingClientRect().top;
  const rows = content.children;
  let low = 0;
  let high = rows.length - 1;
  let found: Element | null = null;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const row = rows[middle]!;
    if (row.getBoundingClientRect().bottom > top) {
      found = row;
      high = middle - 1;
    } else low = middle + 1;
  }
  if (found?.classList.contains("agent-history-chat-older"))
    found = found.nextElementSibling;
  return found
    ? { row: found, offset: rowOffset(list, found), scrollTop: list.scrollTop }
    : null;
}

// Opening a block fetches small arguments so each row can show a headline;
// larger payloads (e.g. whole-file writes) wait until their step is opened.
const AUTO_LOAD_ARGUMENT_BYTES = 16 * 1024;
// Background headline fetches run through a queue with this many requests in
// flight, so opening a long block does not fire one request per call at once.
const BACKGROUND_LOADS_IN_FLIGHT = 3;

type ToolContentLoader = {
  loading: ReadonlySet<string>;
  // Fetch now (the reader asked for this payload).
  load: (entry: HistoryEntry) => void;
  // Fetch when a background slot frees up.
  enqueue: (entry: HistoryEntry) => void;
};

function ToolContentLoad({
  entry,
  label,
  loader,
}: {
  entry: HistoryEntry;
  label: string;
  loader: ToolContentLoader;
}) {
  const loading = loader.loading.has(entry.id);
  return (
    <button
      type="button"
      className="agent-history-tool-load"
      disabled={loading}
      onClick={() => loader.load(entry)}
    >
      {loading
        ? "Loading…"
        : `Load ${label} (${formatBytes(entry.text_bytes)})`}
    </button>
  );
}

function ToolArguments({
  call,
  onOpen,
}: {
  call: HistoryEntry;
  onOpen: (entry: HistoryEntry) => void;
}) {
  const allFields = toolArgumentFields(call.text);
  if (allFields.length === 0) {
    return <p className="agent-history-chat-step-empty">No arguments</p>;
  }
  const { fields, truncated } = previewToolArgumentFields(
    allFields,
    HISTORY_PREVIEW_CHARS,
  );
  return (
    <>
      <dl className="agent-history-chat-args">
        {fields.map((field, index) => (
          <div
            key={field.key || index}
            className={field.code ? "is-code" : undefined}
          >
            {field.key ? <dt>{field.key}</dt> : null}
            <dd>{field.code ? <pre>{field.value}</pre> : field.value}</dd>
          </div>
        ))}
      </dl>
      {truncated ? (
        <button
          type="button"
          className="agent-history-chat-more"
          onClick={() => onOpen(call)}
        >
          View full arguments
        </button>
      ) : null}
    </>
  );
}

function ToolStepDetail({
  step,
  loader,
  onOpen,
}: {
  step: ToolStep;
  loader: ToolContentLoader;
  onOpen: (entry: HistoryEntry) => void;
}) {
  const { call, result } = step;
  const output = result?.text.slice(0, HISTORY_PREVIEW_CHARS) ?? "";
  return (
    <div className="agent-history-chat-step-detail">
      {call ? (
        <section>
          <h4>Arguments</h4>
          {isToolContentPending(call) ? (
            <ToolContentLoad entry={call} label="arguments" loader={loader} />
          ) : (
            <ToolArguments call={call} onOpen={onOpen} />
          )}
        </section>
      ) : null}
      <section>
        <h4>{result?.is_error ? "Error" : "Output"}</h4>
        {!result ? (
          <p className="agent-history-chat-step-empty">
            No output recorded yet
          </p>
        ) : isToolContentPending(result) ? (
          <ToolContentLoad entry={result} label="output" loader={loader} />
        ) : output ? (
          <>
            <pre className="agent-history-chat-step-output">{output}</pre>
            {output.length < result.text.length ? (
              <button
                type="button"
                className="agent-history-chat-more"
                onClick={() => onOpen(result)}
              >
                View full output
              </button>
            ) : null}
          </>
        ) : (
          <p className="agent-history-chat-step-empty">Empty output</p>
        )}
      </section>
    </div>
  );
}

const ToolStepRow = memo(
  function ToolStepRow({
    step,
    decorate,
    decorationToken,
    expanded,
    loader,
    onToggle,
    onOpen,
  }: {
    step: ToolStep;
    /** What Chat's step model knows about this call, when it is given. */
    decorate?: HistoryDecorator;
    decorationToken?: unknown;
    expanded: boolean;
    loader: ToolContentLoader;
    onToggle: (id: string) => void;
    onOpen: (entry: HistoryEntry) => void;
  }) {
    const { call, result } = step;
    const decoration = decorate?.({ type: "step", step }, decorationToken);
    const status = toolStepStatus(step, decoration);
    const headline =
      call && !isToolContentPending(call)
        ? toolArgumentHeadline(call.text)
        : call && loader.loading.has(call.id)
          ? "Loading…"
          : "";
    const sentAt = (call ?? result)?.sent_at;
    return (
      <li
        className={`agent-history-chat-step is-${status} ${expanded ? "is-expanded" : ""}`}
      >
        <button
          type="button"
          className="agent-history-chat-step-row"
          aria-expanded={expanded}
          title={sentAt ? formatUiDateTime(sentAt) : undefined}
          onClick={() => onToggle(step.id)}
        >
          {status === "done" ? (
            <Check size={12} aria-label="Succeeded" />
          ) : status === "error" ? (
            <X size={12} aria-label="Failed" />
          ) : status === "interrupted" ? (
            <CircleSlash size={12} aria-label="Interrupted" />
          ) : (
            <Wrench size={12} aria-label="No output yet" />
          )}
          <span className="agent-history-chat-step-name">
            {decoration?.label ?? step.name}
          </span>
          <span className="agent-history-chat-step-headline">{headline}</span>
          {status === "interrupted" ? (
            <span className="agent-history-chat-step-note">Interrupted</span>
          ) : null}
          {decoration?.row}
        </button>
        {expanded ? (
          <>
            {decoration?.detail}
            <ToolStepDetail step={step} loader={loader} onOpen={onOpen} />
          </>
        ) : null}
      </li>
    );
  },
  (a, b) =>
    a.step.call === b.step.call &&
    a.step.result === b.step.result &&
    a.step.id === b.step.id &&
    a.step.name === b.step.name &&
    a.expanded === b.expanded &&
    a.loader === b.loader &&
    a.decorate === b.decorate &&
    a.decorationToken === b.decorationToken &&
    a.onToggle === b.onToggle &&
    a.onOpen === b.onOpen,
);

/**
 * A row's status. The step model adds what the entries alone do not say: a
 * call whose tests failed, and, while no result has arrived, a call cut off
 * without one.
 */
function toolStepStatus(step: ToolStep, decoration?: HistoryDecoration) {
  if (step.result)
    return step.result.is_error || decoration?.state === "error"
      ? "error"
      : "done";
  return decoration?.state === "interrupted" ? "interrupted" : "pending";
}

/** The step model's entry for a call, by the harness's call ID. */
function decorationFor(
  decorate: HistoryDecorator | undefined,
  tokens: ReadonlyMap<string, unknown> | undefined,
  step: ToolStep,
) {
  const entry = step.call ?? step.result;
  return entry
    ? decorate?.(
        { type: "step", step },
        tokens?.get(historyDecorationKey(entry)),
      )
    : undefined;
}

type ToolBlockProps = {
  entries: HistoryEntry[];
  decorate?: HistoryDecorator;
  decorationTokens?: ReadonlyMap<string, unknown>;
  loader: ToolContentLoader;
  // Called before the reader opens or closes part of the block.
  onToggle: () => void;
  onOpen: (entry: HistoryEntry) => void;
};

/**
 * A live update rebuilds the item list and Chat's token map, but leaves the
 * entries and tokens it did not change as they were. A block redraws only when
 * one of its own entries or their tokens changed, so a long conversation's
 * update costs the blocks it touched, not every block in the window.
 */
function sameToolBlock(a: ToolBlockProps, b: ToolBlockProps) {
  if (
    a.decorate !== b.decorate ||
    a.loader !== b.loader ||
    a.onToggle !== b.onToggle ||
    a.onOpen !== b.onOpen ||
    a.entries.length !== b.entries.length
  )
    return false;
  for (let index = 0; index < b.entries.length; index += 1) {
    const entry = b.entries[index]!;
    if (a.entries[index] !== entry) return false;
    if (a.decorationTokens === b.decorationTokens) continue;
    const key = historyDecorationKey(entry);
    if (a.decorationTokens?.get(key) !== b.decorationTokens?.get(key))
      return false;
  }
  return true;
}

// Collapsed by default; the block keeps its open state across polling
// refreshes because its key follows the first entry's id.
const ToolBlock = memo(function ToolBlock({
  entries,
  decorate,
  decorationTokens,
  loader,
  onToggle,
  onOpen,
}: ToolBlockProps) {
  // The pages these calls published, the latest version of each.
  const artifacts = [
    ...new Map(
      entries.flatMap((entry) =>
        entry.artifact ? [[entry.artifact.url, entry.artifact] as const] : [],
      ),
    ).values(),
  ];
  const [open, setOpen] = useState(false);
  const [expandedStep, setExpandedStep] = useState<string | null>(null);
  const toggleStep = useCallback(
    (id: string) => {
      onToggle();
      setExpandedStep((current) => (current === id ? null : id));
    },
    [onToggle],
  );
  const listId = useId();
  const steps = useMemo(() => pairToolSteps(entries), [entries]);
  // Each payload version is queued and fetched directly at most once per
  // block, so a failed fetch does not loop on every polling refresh; the Load
  // buttons still retry. A payload rewritten under the same id is a new
  // version and loads again. Opening a step fetches directly even if its
  // arguments are still waiting in the background queue.
  const queuedRef = useRef(new Set<string>());
  const fetchedRef = useRef(new Set<string>());
  const { load, enqueue } = loader;
  useEffect(() => {
    if (!open) return;
    for (const { call } of steps) {
      if (
        !call ||
        !isToolContentPending(call) ||
        (call.text_bytes ?? 0) > AUTO_LOAD_ARGUMENT_BYTES ||
        queuedRef.current.has(toolPayloadKey(call)) ||
        fetchedRef.current.has(toolPayloadKey(call))
      )
        continue;
      queuedRef.current.add(toolPayloadKey(call));
      enqueue(call);
    }
  }, [enqueue, open, steps]);
  useEffect(() => {
    const step = steps.find((item) => item.id === expandedStep);
    if (!step) return;
    for (const entry of [step.call, step.result]) {
      if (
        !entry ||
        !isToolContentPending(entry) ||
        fetchedRef.current.has(toolPayloadKey(entry))
      )
        continue;
      fetchedRef.current.add(toolPayloadKey(entry));
      load(entry);
    }
  }, [expandedStep, load, steps]);
  const summary = summarizeToolSteps(steps);
  // The header counts the errors the rows show, with the step model's.
  const errors = decorate
    ? steps.filter(
        (step) =>
          toolStepStatus(
            step,
            decorationFor(decorate, decorationTokens, step),
          ) === "error",
      ).length
    : summary.errors;
  const callsLabel = `${summary.calls} tool ${summary.calls === 1 ? "call" : "calls"}`;
  const toolsLabel = summary.tools
    .map(({ name, count }) => (count > 1 ? `${name} ×${count}` : name))
    .join(", ");
  return (
    <div className={`agent-history-chat-tools ${open ? "is-open" : ""}`}>
      <button
        type="button"
        className="agent-history-chat-tools-toggle"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        title={open ? "Collapse tool calls" : "Expand tool calls"}
        onClick={() => {
          onToggle();
          setOpen((current) => !current);
        }}
      >
        <ChevronRight
          size={12}
          className="agent-history-chat-tools-chevron"
          aria-hidden="true"
        />
        <Wrench size={12} aria-hidden="true" />
        <span className="agent-history-chat-tools-label">
          <strong>{callsLabel}</strong>
          <span className="agent-history-chat-tools-names">{toolsLabel}</span>
          {errors > 0 ? (
            <span className="agent-history-chat-tools-errors">
              {errors} {errors === 1 ? "error" : "errors"}
            </span>
          ) : null}
        </span>
      </button>
      {artifacts.length ? (
        <div className="agent-history-chat-artifacts">
          {artifacts.map((artifact) => (
            <a
              key={artifact.url}
              className="agent-history-chat-artifact"
              href={artifact.url}
              target="_blank"
              rel="noopener noreferrer"
              title={artifact.url}
            >
              <ExternalLink size={12} aria-hidden="true" />
              <span>{artifact.title}</span>
              <span className="agent-history-chat-artifact-version">
                {artifact.version ? `v${artifact.version}` : "New"}
              </span>
            </a>
          ))}
        </div>
      ) : null}
      {open ? (
        <ul id={listId} className="agent-history-chat-tools-list">
          {steps.map((step) => (
            <ToolStepRow
              key={step.id}
              step={step}
              decorate={decorate}
              decorationToken={decorationTokens?.get(
                historyDecorationKey((step.call ?? step.result)!),
              )}
              expanded={expandedStep === step.id}
              loader={loader}
              onToggle={toggleStep}
              onOpen={onOpen}
            />
          ))}
        </ul>
      ) : null}
    </div>
  );
}, sameToolBlock);

// The drawer owns the scroll and content refs so its minimap can track and
// jump to bubbles through their data-sequence, as it does for timeline cards.
// Memoized: the pane around it re-renders on every pane update (status,
// activity), several times a second while the agent works, and a long
// conversation is too costly to render each time; its props only change
// with the history.
export const AgentHistoryChat = memo(function AgentHistoryChat({
  items,
  listRef,
  contentRef,
  highlightedSequence = null,
  followKey,
  toolLoading = EMPTY_LOADING,
  onLoadTool = noop,
  speechActive = true,
  speechScopeKey = "",
  onOpen,
  matchedIds,
  decorate,
  decorationTokens,
  after,
  hasOlder = false,
  olderLoading = false,
  onLoadOlder,
  onAtLatest,
  placed,
  countNewAgentMessages = false,
  transcript,
  outbox = NO_OUTBOX,
  onRetrySend,
  onDiscardSend,
  imageUrl,
  attachedImages,
}: {
  countNewAgentMessages?: boolean;
  /**
   * Chat's sender names: a window 900px or wider shows the conversation as
   * transcript rows (sender, text, time at the right edge) instead of
   * bubbles. `agents` are other live agents whose "name: …" relays count.
   */
  transcript?: { agent: string; agents: ReadonlySet<string> };
  /** Shown among the messages at their time, such as an unseen send. */
  placed?: readonly { key: string; at: string; node: ReactNode }[];
  /** Entries older than the shown ones exist; onLoadOlder fetches a page. */
  hasOlder?: boolean;
  olderLoading?: boolean;
  onLoadOlder?: () => void;
  /** The reader is back at the newest message. */
  onAtLatest?: () => void;
  /**
   * One stable renderer and identity-compared per-entry/per-step tokens.
   * The History drawer passes neither and remains undecorated.
   */
  decorate?: HistoryDecorator;
  decorationTokens?: ReadonlyMap<string, unknown>;
  /** Messages a send from Chat matched by their words. */
  matchedIds?: ReadonlyMap<string, "words" | "order">;
  /** Shown after the newest message (Chat's sends not yet seen). */
  after?: ReactNode;
  items: HistoryChatItem[];
  listRef: RefObject<HTMLDivElement | null>;
  contentRef: RefObject<HTMLDivElement | null>;
  highlightedSequence?: number | null;
  // Changing this (e.g. a new search) jumps back to the newest message.
  followKey?: string;
  // Tool entries whose redacted payload is being fetched.
  toolLoading?: ReadonlySet<string>;
  onLoadTool?: (entry: HistoryEntry) => void;
  speechActive?: boolean;
  speechScopeKey?: string;
  onOpen: (entry: HistoryEntry) => void;
  /** Messages sent that the transcript does not show yet, oldest first. */
  outbox?: readonly OutboxMessage[];
  onRetrySend?: (message: OutboxMessage) => void;
  onDiscardSend?: (message: OutboxMessage) => void;
  /** Where an image the user uploaded loads from; none shows the path. */
  imageUrl?: (path: string) => string;
  /** The images messages carried, loaded, by entry id. */
  attachedImages?: ReadonlyMap<string, readonly string[]>;
}) {
  const speech = useChatSpeech(speechActive, speechScopeKey);
  const followRef = useRef(true);
  // Where the list last was: put there by itself, or by the reader.
  const topRef = useRef(0);
  // How tall the list was when it was last read: what the reader saw.
  const heightRef = useRef(0);
  // Show the newest line, and remember that the list moved itself there.
  const pin = useCallback((list: HTMLElement) => {
    list.scrollTop = list.scrollHeight;
    topRef.current = list.scrollTop;
    heightRef.current = list.scrollHeight;
  }, []);
  const rows = useMemo(
    () => (transcript ? chatRows(items, transcript.agents) : null),
    [items, transcript],
  );
  const { unread, clear: clearUnread } = useHistoryCatchUp(
    items,
    followKey,
    followRef,
    countNewAgentMessages,
  );
  // Shown while the reader has scrolled back from the newest message.
  const [away, setAway] = useState(false);
  const queueRef = useRef<HistoryEntry[]>([]);
  const [queueVersion, setQueueVersion] = useState(0);
  const enqueue = useCallback((entry: HistoryEntry) => {
    queueRef.current.push(entry);
    setQueueVersion((version) => version + 1);
  }, []);
  // Payload versions already fetched by any path; the queue skips them.
  const startedRef = useRef(new Set<string>());
  const load = useCallback(
    (entry: HistoryEntry) => {
      startedRef.current.add(toolPayloadKey(entry));
      onLoadTool(entry);
    },
    [onLoadTool],
  );
  // Start queued fetches whenever a slot frees up: the loading set shrinks as
  // the drawer's fetches settle, which re-runs this effect.
  useEffect(() => {
    const { start, rest } = takeQueuedToolLoads(queueRef.current, {
      inFlight: toolLoading.size,
      limit: BACKGROUND_LOADS_IN_FLIGHT,
      started: startedRef.current,
      loadingIds: toolLoading,
    });
    queueRef.current = rest;
    for (const entry of start) load(entry);
  }, [load, queueVersion, toolLoading]);
  const loader = useMemo(
    () => ({ loading: toolLoading, load, enqueue }),
    [toolLoading, load, enqueue],
  );
  // Opening a block or step grows the list under the reader; stop following
  // so that growth (and the payloads it loads) does not scroll it away.
  // Scrolling back to the bottom resumes following.
  const pauseFollow = useCallback(() => {
    followRef.current = false;
  }, []);

  // Every scroll adjustment runs in the resize observer, after the browser
  // laid the list out and before it paints: reading the list's geometry in
  // the commit instead would force a layout of every row (#1741).
  const observerRef = useRef<ResizeObserver | null>(null);
  // Rows changed since the list last settled.
  const unsettledRef = useRef(false);
  // The reader scrolled since the last layout: read it after the next one.
  const scrolledRef = useRef(false);
  // Observing the content anew reports it once more after the next layout,
  // even when its size did not change.
  const observeAfterLayout = useCallback(() => {
    const observer = observerRef.current;
    const content = contentRef.current;
    if (!observer || !content) return;
    observer.unobserve(content);
    observer.observe(content);
  }, [contentRef]);
  const settleAfterLayout = useCallback(() => {
    unsettledRef.current = true;
    observeAfterLayout();
  }, [observeAfterLayout]);
  // While the reader is scrolled back: the first row in view and how far its
  // top sits below the list's top edge. Rows that arrive or leave above it
  // (older history, the window dropping its oldest entry, late images) move
  // the list by as much, so the message being read stays put.
  const anchorRef = useRef<RowAnchor | null>(null);
  // The list was hidden (another inspector view in front) since it last
  // settled: the reader could not scroll it, and the browser may have reset
  // its scroll.
  const hiddenRef = useRef(false);
  // Follow the newest line, or move the list as far as the rows above the one
  // being read moved it, then note the row now in view. A scroll the reader
  // made since the row was noted is theirs, so it stays.
  const settle = useCallback(
    (list: HTMLElement, content: HTMLElement) => {
      // A hidden list has no geometry: keep the reader's place for when it
      // shows again, instead of reading it as a list at its newest line.
      if (list.clientHeight === 0) {
        hiddenRef.current = true;
        return;
      }
      unsettledRef.current = false;
      if (hiddenRef.current) {
        hiddenRef.current = false;
        if (!followRef.current && anchorRef.current)
          list.scrollTop = anchorRef.current.scrollTop;
      }
      // A list that does not overflow is at its newest message already.
      if (list.scrollHeight <= list.clientHeight) followRef.current = true;
      if (followRef.current) {
        anchorRef.current = null;
        pin(list);
        return;
      }
      const anchor = anchorRef.current;
      if (anchor?.row.isConnected) {
        const moved =
          rowOffset(list, anchor.row) +
          list.scrollTop -
          anchor.offset -
          anchor.scrollTop;
        if (moved !== 0) list.scrollTop += moved;
        topRef.current = list.scrollTop;
      }
      heightRef.current = list.scrollHeight;
      anchorRef.current = rowInView(list, content);
    },
    [pin],
  );

  useLayoutEffect(() => {
    followRef.current = true;
    anchorRef.current = null;
    setAway(false);
    clearUnread();
    settleAfterLayout();
  }, [followKey, clearUnread, settleAfterLayout]);

  useLayoutEffect(() => {
    settleAfterLayout();
  }, [items, settleAfterLayout]);
  // Placed nodes go before the first item stamped after them; each once.
  const placedQueue = [...(placed ?? [])]
    .filter((entry) => Number.isFinite(Date.parse(entry.at)))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const placedBefore = (item: HistoryChatItem) => {
    const at = Date.parse(
      item.type === "message" ? item.entry.sent_at : item.entries[0]!.sent_at,
    );
    let count = 0;
    while (
      count < placedQueue.length &&
      Date.parse(placedQueue[count]!.at) < at
    )
      count += 1;
    return placedQueue
      .splice(0, count)
      .map((entry) => <Fragment key={entry.key}>{entry.node}</Fragment>);
  };
  const placedRest = () =>
    placedQueue
      .splice(0)
      .map((entry) => <Fragment key={entry.key}>{entry.node}</Fragment>);
  const loadOlderIfNear = (list: HTMLDivElement) => {
    if (
      hasOlder &&
      !olderLoading &&
      onLoadOlder &&
      list.scrollHeight > list.clientHeight &&
      list.scrollTop < OLDER_THRESHOLD_PX
    )
      onLoadOlder();
  };

  // The reader scrolled: follow while near the end, else note the row
  // being read and fetch older history near the top.
  const readScroll = (list: HTMLDivElement) => {
    // A hidden list reports zero geometry; keep the last pin state.
    if (list.clientHeight === 0) return;
    // A scroll event arrives a frame after the scroll that caused it.
    // Content that grew in between (an image loading, late markdown, a
    // block's payload, the next commit) shows a gap the reader never made,
    // after the resize re-pin already ran. While following, only the reader
    // moving up leaves the newest line, and only beyond the end's band stops
    // following. The band is measured on the list the reader saw: a message
    // that landed in the same frame as a nudge is not the reader's gap.
    if (followRef.current && list.scrollTop >= topRef.current) pin(list);
    else
      followRef.current =
        nearEnd(list) ||
        (followRef.current && nearEnd(list, heightRef.current));
    topRef.current = list.scrollTop;
    heightRef.current = list.scrollHeight;
    setAway(!followRef.current);
    anchorRef.current = followRef.current
      ? null
      : rowInView(list, contentRef.current);
    if (!followRef.current) loadOlderIfNear(list);
    else {
      clearUnread();
      onAtLatest?.();
    }
  };
  // The resize observer is made once; it reads the scroll with this render's
  // props.
  const readScrollRef = useRef(readScroll);
  useLayoutEffect(() => {
    readScrollRef.current = readScroll;
  });

  // A message just sent is shown where the conversation goes on.
  const lastOutboxId = outbox[outbox.length - 1]?.id;
  useLayoutEffect(() => {
    if (!lastOutboxId) return;
    followRef.current = true;
    anchorRef.current = null;
    settleAfterLayout();
  }, [lastOutboxId, settleAfterLayout]);

  // Follow the newest line or keep the reader's place after every layout
  // change: new rows, the inspector revealing a hidden view, a resized pane,
  // or lazy markdown (diagrams, images) growing a bubble after its first
  // paint. Created in the commit, so the first layout is already pinned.
  useLayoutEffect(() => {
    const list = listRef.current;
    const content = contentRef.current;
    if (!list || !content) return;
    const observer = new ResizeObserver(() => {
      const scrolled = scrolledRef.current;
      scrolledRef.current = false;
      if (!scrolled) {
        settle(list, content);
        return;
      }
      // The reader scrolled, and rows may have changed since. While
      // following, read the scroll first: a move up is the reader's, and
      // pinning first would undo it; a clamp from rows leaving stays at the
      // bottom and pins. While away, the rows settle first, keeping the
      // reader's own move, and the scroll is read from where they left it.
      if (followRef.current) {
        readScrollRef.current(list);
        if (unsettledRef.current) settle(list, content);
      } else {
        if (unsettledRef.current) settle(list, content);
        readScrollRef.current(list);
      }
    });
    observerRef.current = observer;
    observer.observe(list);
    observer.observe(content);
    return () => {
      observer.disconnect();
      observerRef.current = null;
    };
  }, [listRef, contentRef, settle]);

  return (
    <div
      ref={listRef}
      className={
        transcript ? "agent-history-chat is-transcript" : "agent-history-chat"
      }
      onScroll={() => {
        // Read after this frame's layout, in the resize observer: the
        // list may have changed since the last one (a commit, a lazy
        // image), and reading it here would lay it out in this handler
        // (#1741).
        scrolledRef.current = true;
        observeAfterLayout();
      }}
    >
      {away ? (
        <button
          type="button"
          className="agent-history-chat-jump"
          aria-label={
            unread > 0
              ? `${unread} new agent messages; jump to latest`
              : "Jump to latest"
          }
          onClick={() => {
            const list = listRef.current;
            followRef.current = true;
            anchorRef.current = null;
            setAway(false);
            clearUnread();
            if (list) pin(list);
          }}
        >
          <ArrowDown size={13} aria-hidden="true" />{" "}
          {unread > 0 ? `${unread} new` : "Jump to latest"}
        </button>
      ) : null}
      <div ref={contentRef} className="agent-history-chat-content">
        {hasOlder && onLoadOlder ? (
          <button
            type="button"
            className="agent-history-chat-older"
            disabled={olderLoading}
            onClick={() => {
              const list = listRef.current;
              followRef.current = false;
              if (list) anchorRef.current = rowInView(list, contentRef.current);
              onLoadOlder();
            }}
          >
            {olderLoading
              ? "Loading earlier messages…"
              : "Load earlier messages"}
          </button>
        ) : null}
        {/* One flat keyed list: a nested array per item would key each row
            by its position, and a window dropping its oldest entry would
            remount every row after it (#1741). */}
        {items.flatMap((item) => [
          ...placedBefore(item),
          // A marker such as a compaction reads as a divider, not a message.
          item.type === "message" && item.entry.notice ? (
            <div
              key={item.entry.id}
              className="agent-history-chat-divider"
              role="separator"
            >
              <span>{item.entry.notice}</span>
            </div>
          ) : item.type === "message" ? (
            <ChatBubble
              key={item.entry.id}
              entry={item.entry}
              sequence={item.sequence}
              highlighted={highlightedSequence === item.sequence}
              matched={matchedIds?.get(item.entry.id) ?? null}
              decorate={decorate}
              decorationToken={decorationTokens?.get(
                historyDecorationKey(item.entry),
              )}
              speech={speech}
              onOpen={onOpen}
              {...senderProps(rows?.get(item.entry.id), transcript?.agent)}
              imageUrl={imageUrl}
              images={attachedImages?.get(item.entry.id)}
            />
          ) : (
            <ToolBlock
              key={item.id}
              entries={item.entries}
              decorate={decorate}
              decorationTokens={decorationTokens}
              loader={loader}
              onToggle={pauseFollow}
              onOpen={onOpen}
            />
          ),
        ])}
        {placedRest()}
        {after}
        {outbox.map((message) => (
          <OutboxBubble
            key={message.id}
            message={message}
            onRetry={onRetrySend}
            onDiscard={onDiscardSend}
          />
        ))}
      </div>
    </div>
  );
});
