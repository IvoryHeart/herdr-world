import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { AgentArtefact } from "../../../../../shared/agentArtefacts";
import { MadeSummary } from "../../MadeSummary";
import {
  ArrowRightLeft,
  Ellipsis,
  FolderOpen,
  Hourglass,
  MessageSquare,
  SquareTerminal,
  Terminal as ShellIcon,
} from "lucide-react";
import type { OfficeAgent } from "../../herdrOfficeProjection";
import type { TownDeskMate } from "../press";
import { agentStateWord } from "../../agentMarks";
import { AgentLatestMessage } from "../../AgentHoverCard";
import { CORE_WATCH_TITLE as WATCH_TITLE } from "../../viewOnly";
import type { TownChoice, TownConversation } from "./townChat";
import { useTownPortraits } from "../portrait";
import { TownPortraitImage } from "./TownPortraitImage";
import "../../town/townOverlay.css";
import "./townPeek.css";
import {
  peekPlaced,
  usePeekPlacement,
  type PeekAnchor,
} from "./usePeekPlacement";
import { peekPrimaryAction, usePeekUsageWarning } from "./peekActions";
import { store } from "../../../store";
import { canOpenRoomShell, openRoomShell } from "../../floatShell";
import type { WorldLeafObject } from "../../worldObject";
import { useCoreSeen } from "../../coreSeen";
import { CorePinButton } from "../../CorePin";
import { ContextFillBar } from "../../../components/ContextFillBar";
import { useAgentContextFill } from "../../agentContextFill";
import { AgentUsageLine } from "../../usage/AgentUsageLine";
import { HostConnectionNotice } from "../../HostConnectionNotice";
import { ColorSwatchButton } from "../../../components/ColorSwatch";
import {
  TERMINAL_COLOR_PALETTE,
  TERMINAL_COLORS,
  type TerminalColor,
} from "../../terminalColor";

export function townStatusText(agent: OfficeAgent) {
  return agent.stale
    ? "Offline · last known state"
    : (agent.stateLabels[agent.semanticStatus] ??
        agentStateWord(agent.semanticStatus));
}

/**
 * A card for one agent, a preview only: its latest message from Chat's
 * conversation read model (never terminal text), the question it is asking
 * and one-tap answers that send the offered key. Its top row names the agent
 * with Next and close; its bottom row holds the one action its state calls
 * for (Follow up, Answer or Open chat) and, for finished work, Mark
 * reviewed; ⋯ holds the rest: terminal, shell, files, move, the view's own
 * actions (Put in bin), desk colour, pin and usage (#1847). Replies,
 * follow-ups and attachments happen in the agent's one window.
 */
export function TownPeek({
  agent,
  where,
  conversation,
  question,
  choices,
  canReply,
  anchor,
  onProtectedPress,
  onAnswer,
  onChat,
  onTerminal,
  leaf = null,
  artefacts = [],
  onFiles,
  onMove = null,
  actions = null,
  onNext,
  onClose,
  onHold,
  onReviewed,
  review = { ready: true, failed: false, onRetry: () => {} },
  deskColor = null,
  quiet = null,
  phoneSheet = true,
  deskMates = [],
  onMateTerminal,
}: {
  /**
   * The other panes at the agent's desk (spatial/press.ts `townDeskMates`):
   * one "Also here" line each, opening its terminal (`onMateTerminal`).
   */
  deskMates?: readonly TownDeskMate[];
  onMateTerminal?(key: string): void;
  /** On a phone, a bottom sheet above the dock rather than beside the agent. */
  phoneSheet?: boolean;
  /**
   * A working agent whose session has not moved (spatial/quietWork.ts): "No
   * progress for 23 m (last 14:02)".
   */
  quiet?: string | null;
  /**
   * Whether the report shown is the current stop's: Mark reviewed waits
   * while a new stop's report is read, and offers Retry when it fails.
   */
  review?: { ready: boolean; failed: boolean; onRetry(): void };
  /** The colour of the agent's desk (its terminal), to change or reset. */
  deskColor?: {
    current: TerminalColor;
    custom: boolean;
    onColor(color: TerminalColor | null): void;
  } | null;
  /** The agent's latest message, as Chat reads it; null while loading. */
  conversation: TownConversation | null;
  /** The question a waiting agent asks, shown above its answers. */
  question: readonly string[];
  /** Check a finished agent's work, which sends it for a break. */
  onReviewed(): void;
  agent: OfficeAgent;
  where: string;
  choices: readonly TownChoice[];
  canReply: boolean;
  /** Client point the card sits beside. */
  anchor: PeekAnchor;
  /** A hover target moved underneath the card before the next placement. */
  onProtectedPress?(at: { x: number; y: number }): void;
  /** Send one offered answer's key to the agent's pane. */
  onAnswer(key: string): void;
  /** Open the agent's one window on Chat. */
  onChat(): void;
  onTerminal(): void;
  /**
   * The agent's live World object: its peek offers the room's floating
   * shell (Herdr Float, or World's own on core).
   */
  leaf?: WorldLeafObject | null;
  /** What the agent made, newest first (its desk read): a "Made" summary. */
  artefacts?: readonly AgentArtefact[] | null;
  /**
   * Open the agent's window on Files: offered for a herdr-core agent, whose
   * terminal World cannot open, but whose folder it can show.
   */
  onFiles?: (() => void) | null;
  /** Move the agent's desk to another place or room, either runtime. */
  onMove?: ((deskKey: string) => void) | null;
  /** A view's own actions, in ⋯ after Move to… (the World view's Put in bin). */
  actions?: ReactNode;
  onNext: (() => void) | null;
  onClose(): void;
  onHold(hold: boolean): void;
}) {
  const card = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const portrait = useTownPortraits();
  const [more, setMore] = useState(false);
  const [overflows, setOverflows] = useState(false);
  // A reply reads from its start; a question follows its end (the question
  // and answers sit last) unless the reader has scrolled up in it.
  const follow = useRef(true);
  const latest = conversation?.latest ?? null;
  const text = `${latest?.id ?? ""}${question.join("\n")}`;
  // A herdr-core agent drawn here is seen in Herdr's apps too.
  useCoreSeen(
    agent.coreShared ? { ...agent.coreShared, stale: agent.stale } : null,
  );
  const contextFill = useAgentContextFill({
    connectionId: agent.currentPaneRef.connectionId,
    generation: agent.currentPaneRef.generation,
    paneId: agent.currentPaneRef.nativeId,
  });
  const usagePane = agent.harness
    ? {
        connectionId: agent.currentPaneRef.connectionId,
        generation: agent.currentPaneRef.generation,
        paneId: agent.currentPaneRef.nativeId,
      }
    : null;
  const usageWarning = usePeekUsageWarning(usagePane);
  useEffect(() => {
    follow.current = true;
    setMore(false);
  }, [agent.key]);
  useLayoutEffect(() => {
    const element = screen.current;
    if (!element) return;
    if (follow.current)
      element.scrollTop = question.length ? element.scrollHeight : 0;
    setOverflows(element.scrollHeight > element.clientHeight + 1);
  }, [text, question.length]);
  const placed = usePeekPlacement(
    card,
    anchor,
    [agent.key, text, choices.length, more],
    phoneSheet,
  );
  const at = peekPlaced(placed);
  const answersShown = choices.length > 0 && canReply;
  const primary = peekPrimaryAction(agent.semanticStatus, answersShown);
  const chatOpen =
    !(agent.viewOnly && !agent.coreChat) && (canReply || agent.coreChat);
  const chatClass = `town-peek-chat${primary.main ? " is-main" : ""}`;

  return (
    <div
      ref={card}
      className={`town-peek${agent.semanticStatus === "blocked" ? " town-peek-blocked" : ""}${at.sheet}`}
      role="dialog"
      tabIndex={-1}
      data-agent-key={agent.key}
      aria-label={`${agent.displayLabel} peek`}
      style={at.style}
      onClickCapture={(event) => {
        // A pointer press on the original scene target still means the agent
        // if it moved under the card since the previous rendered frame.
        // Keyboard activation explicitly chooses the focused card control.
        if (!onProtectedPress || !anchor.avoid || event.detail === 0) return;
        const bounds = anchor.avoid.bounds();
        if (!bounds) {
          // The source disappeared before the hover card could hide.
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        const { clientX: x, clientY: y } = event;
        if (
          bounds &&
          x >= bounds.left &&
          x <= bounds.right &&
          y >= bounds.top &&
          y <= bounds.bottom
        ) {
          event.preventDefault();
          event.stopPropagation();
          onProtectedPress({ x, y });
        }
      }}
      onPointerEnter={() => onHold(true)}
      onPointerLeave={() => onHold(false)}
      onFocus={() => onHold(true)}
    >
      <div className="town-peek-head">
        <span className="town-peek-portrait">
          {/* 32 × 44, so 2.2 CSS pixels per pixel of today's character. */}
          <TownPortraitImage portrait={portrait(agent, 2.2)} />
          {/* Context fill under the portrait, so the status line never
              truncates (#1847). */}
          {contextFill && !agent.stale ? (
            <ContextFillBar fill={contextFill} variant="inline" />
          ) : null}
        </span>
        <div>
          <b>{agent.displayLabel}</b>
          {agent.harnessFolder ? (
            <small title="Harness folder">{agent.harnessFolder}</small>
          ) : null}
          <small>
            <span className={`town-pill town-pill-${agent.semanticStatus}`}>
              {townStatusText(agent)}
            </span>{" "}
            {where}
          </small>
          {agent.stale ? (
            <HostConnectionNotice
              compact
              connectionId={agent.currentPaneRef.connectionId}
            />
          ) : null}
        </div>
        {/* Next on the top row, never hidden (#1847, D2). */}
        {onNext ? (
          <button
            type="button"
            className="town-peek-next"
            aria-label="Next agent"
            onClick={onNext}
          >
            Next ›
          </button>
        ) : null}
        <button
          type="button"
          className="town-peek-close"
          aria-label="Close peek"
          onClick={onClose}
        >
          ×
        </button>
      </div>
      {quiet ? (
        <p className="town-peek-quiet">
          <Hourglass size={13} aria-hidden="true" />
          {quiet}
        </p>
      ) : null}
      {deskMates.length ? (
        <ul className="town-peek-mates" aria-label="Also here">
          {deskMates.map((mate) => (
            <li key={mate.key}>
              <button
                type="button"
                aria-label={`Open ${mate.label}'s terminal`}
                title="Open terminal"
                disabled={!mate.open}
                onClick={() => onMateTerminal?.(mate.key)}
              >
                Also here: <b>{mate.label}</b>{" "}
                {mate.agent ? (
                  <span
                    className={`town-pill town-pill-${mate.agent.semanticStatus}`}
                  >
                    {townStatusText(mate.agent)}
                  </span>
                ) : (
                  <span className="town-pill town-pill-shell">Shell</span>
                )}{" "}
                ›
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div
        ref={screen}
        className="town-peek-screen"
        aria-label="Latest message"
        onScroll={(event) => {
          const element = event.currentTarget;
          follow.current =
            element.scrollHeight - element.scrollTop - element.clientHeight <
            24;
        }}
      >
        <AgentLatestMessage
          conversation={conversation}
          taskSummary={agent.taskSummary}
          question={question}
          {...(agent.viewOnly ? { viewOnly: agent.viewOnly } : {})}
        />
      </div>
      {overflows && chatOpen ? (
        <button type="button" className="town-peek-read" onClick={onChat}>
          Read all in Chat ›
        </button>
      ) : null}
      {leaf ? <MadeSummary leaf={leaf} items={artefacts} /> : null}
      {answersShown ? (
        <div
          className="town-answers town-answers-question"
          role="group"
          aria-label="Answers"
        >
          {choices.map((choice, index) => (
            <button
              key={choice.key}
              type="button"
              title={choice.label}
              onClick={() => onAnswer(choice.key)}
            >
              <span>{choice.label}</span>
              <kbd>{index + 1}</kbd>
            </button>
          ))}
        </div>
      ) : null}
      {/* The bottom row, in thumb reach: the state's main action, a done
          agent's Mark reviewed, then ⋯ for everything else (#1847). */}
      <div className="town-peek-actions" role="group" aria-label="Actions">
        {agent.viewOnly && !agent.coreChat ? (
          <button
            type="button"
            className={chatClass}
            disabled
            title={agent.viewOnly.reason}
          >
            <MessageSquare size={15} aria-hidden="true" />
            <span>{primary.label}</span>
          </button>
        ) : chatOpen ? (
          <button
            type="button"
            className={chatClass}
            aria-label={`${primary.label}: ${agent.displayLabel}`}
            onClick={onChat}
          >
            <MessageSquare size={15} aria-hidden="true" />
            <span>{primary.label}</span>
          </button>
        ) : null}
        {agent.semanticStatus === "done" ? (
          <button
            type="button"
            className="town-peek-reviewed"
            disabled={!review.ready || Boolean(agent.viewOnly)}
            title={
              agent.viewOnly
                ? agent.viewOnly.reason
                : review.ready
                  ? undefined
                  : review.failed
                    ? "The latest report could not be read"
                    : "Reading the latest report…"
            }
            onClick={onReviewed}
          >
            <span>Mark reviewed</span>
          </button>
        ) : null}
        {agent.semanticStatus === "done" && review.failed && !agent.viewOnly ? (
          <button type="button" onClick={review.onRetry}>
            <span>Retry</span>
          </button>
        ) : null}
        <button
          type="button"
          className="town-peek-more-toggle"
          aria-label={`More for ${agent.displayLabel}${usageWarning ? " (usage warning)" : ""}`}
          aria-expanded={more}
          title="Terminal, shell, move, bin, colour and usage"
          onClick={() => setMore((open) => !open)}
        >
          <Ellipsis size={16} aria-hidden="true" />
          {usageWarning ? (
            <span className="town-peek-more-dot" aria-hidden="true" />
          ) : null}
        </button>
      </div>
      {/* Kept mounted while closed, so its parts stay one tap away and
          their reads (usage) stay warm. */}
      <div
        className="town-peek-more"
        role="group"
        aria-label="More"
        hidden={!more}
      >
        <button
          type="button"
          className="town-peek-terminal"
          aria-label={`Open ${agent.displayLabel}'s terminal`}
          title={
            agent.viewOnly && !agent.viewOnly.watch
              ? agent.viewOnly.reason
              : agent.viewOnly
                ? WATCH_TITLE
                : "Open terminal"
          }
          disabled={Boolean(agent.viewOnly && !agent.viewOnly.watch)}
          onClick={onTerminal}
        >
          <SquareTerminal size={15} aria-hidden="true" />
          <span>Open terminal</span>
        </button>
        {leaf && canOpenRoomShell(leaf) ? (
          <button
            type="button"
            className="town-peek-terminal town-peek-shell"
            aria-label={`Open a shell in ${agent.displayLabel}'s room`}
            title="A shell in this room's folder that keeps running when hidden"
            onClick={() => {
              onClose();
              openRoomShell(leaf).catch((cause: unknown) =>
                store.notify({
                  kind: "error",
                  message: `No shell for ${agent.displayLabel}`,
                  detail:
                    cause instanceof Error ? cause.message : String(cause),
                }),
              );
            }}
          >
            <ShellIcon size={15} aria-hidden="true" />
            <span>Shell</span>
          </button>
        ) : null}
        {onFiles ? (
          <button
            type="button"
            className="town-peek-terminal town-peek-files"
            aria-label={`Open ${agent.displayLabel}'s files`}
            title="Files and Changes"
            onClick={onFiles}
          >
            <FolderOpen size={15} aria-hidden="true" />
            <span>Files</span>
          </button>
        ) : null}
        {onMove && agent.deskKey ? (
          <button
            type="button"
            className="town-peek-terminal town-peek-move"
            aria-label={`Move ${agent.displayLabel}'s desk`}
            title="Move to another place or room, on this runtime or another"
            disabled={agent.stale}
            onClick={() => {
              onClose();
              onMove(agent.deskKey!);
            }}
          >
            <ArrowRightLeft size={15} aria-hidden="true" />
            <span>Move to…</span>
          </button>
        ) : null}
        {actions}
        {deskColor || agent.coreShared ? (
          <div className="town-peek-more-row">
            {deskColor ? (
              <ColorSwatchButton
                className="town-peek-color"
                label="Desk colour"
                palette={TERMINAL_COLOR_PALETTE}
                current={{ id: deskColor.current, custom: deskColor.custom }}
                onColor={(id) =>
                  deskColor.onColor(
                    TERMINAL_COLORS.includes(id as TerminalColor)
                      ? (id as TerminalColor)
                      : null,
                  )
                }
              />
            ) : null}
            {agent.coreShared ? (
              <CorePinButton
                className="town-peek-pin"
                target={agent.coreShared}
                disabled={agent.stale}
              />
            ) : null}
          </div>
        ) : null}
        <AgentUsageLine pane={usagePane} onOpen={onClose} />
      </div>
    </div>
  );
}
