import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AgentArtefact } from "../../../../../shared/agentArtefacts";
import { MadeSummary } from "../../MadeSummary";
import {
  ArrowRightLeft,
  FolderOpen,
  Hourglass,
  SquareTerminal,
  Terminal as ShellIcon,
} from "lucide-react";
import type { OfficeAgent } from "../../herdrOfficeProjection";
import { agentStateWord } from "../../agentMarks";
import { AgentLatestMessage } from "../../AgentHoverCard";
import { CORE_WATCH_TITLE as WATCH_TITLE } from "../../viewOnly";
import type { TownChoice, TownConversation } from "./townChat";
import { useTownPortraits } from "../portrait";
import { TownPortraitImage } from "./TownPortraitImage";
import "../../town/townOverlay.css";
import "./townPeek.css";
import { store } from "../../../store";
import { canOpenRoomShell, openRoomShell } from "../../floatShell";
import type { WorldLeafObject } from "../../worldObject";
import { useCoreSeen } from "../../coreSeen";
import { CorePinButton } from "../../CorePin";
import { ContextFillBar } from "../../../components/ContextFillBar";
import { useAgentContextFill } from "../../agentContextFill";
import { AgentUsageLine } from "../../usage/AgentUsageLine";
import { useOpenTownUsage } from "../TownUsageLens";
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
 * A hover card for one agent, a preview only: its latest message from Chat's
 * conversation read model (never terminal text), the question it is asking
 * and one-tap answers that send the offered key. Replies, follow-ups and
 * attachments happen in the agent's one window: Open chat (or tapping the
 * agent) opens it on Chat, and Open terminal in the header opens its
 * terminal.
 */
export function TownPeek({
  agent,
  where,
  conversation,
  question,
  choices,
  canReply,
  anchor,
  onAnswer,
  onChat,
  onTerminal,
  leaf = null,
  artefacts = [],
  onFiles,
  onMove = null,
  onNext,
  onClose,
  onHold,
  onReviewed,
  review = { ready: true, failed: false, onRetry: () => {} },
  deskColor = null,
  quiet = null,
}: {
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
  anchor: { x: number; y: number };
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
  onNext: (() => void) | null;
  onClose(): void;
  onHold(hold: boolean): void;
}) {
  const card = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const portrait = useTownPortraits();
  // Follow the newest message unless the reader has scrolled up in it.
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
  const openUsage = useOpenTownUsage();
  useEffect(() => {
    follow.current = true;
  }, [agent.key]);
  useLayoutEffect(() => {
    if (follow.current && screen.current)
      screen.current.scrollTop = screen.current.scrollHeight;
  }, [text]);
  const [placed, setPlaced] = useState<{ left: number; top: number } | null>(
    null,
  );

  useEffect(() => {
    const element = card.current;
    if (!element) return;
    const place = () => {
      const box = element.getBoundingClientRect();
      const parent = element.offsetParent?.getBoundingClientRect();
      const originX = parent?.left ?? 0;
      const originY = parent?.top ?? 0;
      const width = window.innerWidth;
      const height = window.innerHeight;
      let left = anchor.x + 18;
      if (left + box.width > width - 12) left = anchor.x - box.width - 18;
      left = Math.max(12, left);
      const top = Math.min(
        Math.max(12, anchor.y - box.height / 2),
        height - box.height - 12,
      );
      const next = { left: left - originX, top: top - originY };
      // The same place again is no change: no commit, no loop.
      setPlaced((at) =>
        at && at.left === next.left && at.top === next.top ? at : next,
      );
    };
    place();
    // Content that arrives later (a report, a question, the usage line)
    // grows the card after it was placed: place it again on every resize.
    if (typeof ResizeObserver === "undefined") return;
    const resized = new ResizeObserver(place);
    resized.observe(element);
    return () => resized.disconnect();
    // The card is re-placed when its anchor point or content size changes.
  }, [anchor.x, anchor.y, agent.key, text, choices.length]);

  return (
    <div
      ref={card}
      className={`town-peek${agent.semanticStatus === "blocked" ? " town-peek-blocked" : ""}`}
      role="dialog"
      tabIndex={-1}
      data-agent-key={agent.key}
      aria-label={`${agent.displayLabel} peek`}
      style={
        placed
          ? { left: placed.left, top: placed.top }
          : { visibility: "hidden" }
      }
      onPointerEnter={() => onHold(true)}
      onPointerLeave={() => onHold(false)}
      onFocus={() => onHold(true)}
    >
      <div className="town-peek-head">
        {/* 32 × 44, so 2.2 CSS pixels per pixel of today's character. */}
        <TownPortraitImage portrait={portrait(agent, 2.2)} />
        <div>
          <b>{agent.displayLabel}</b>
          <small>
            <span className={`town-pill town-pill-${agent.semanticStatus}`}>
              {townStatusText(agent)}
            </span>
            {/* Before the place, so a long place never clips it. */}
            {contextFill && !agent.stale ? (
              <ContextFillBar fill={contextFill} variant="inline" />
            ) : null}{" "}
            {where}
          </small>
        </div>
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
      <AgentUsageLine
        pane={
          agent.harness
            ? {
                connectionId: agent.currentPaneRef.connectionId,
                generation: agent.currentPaneRef.generation,
                paneId: agent.currentPaneRef.nativeId,
              }
            : null
        }
        onOpen={
          openUsage
            ? () => {
                onClose();
                openUsage("tokens");
              }
            : null
        }
      />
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
      {leaf ? <MadeSummary leaf={leaf} items={artefacts} /> : null}
      {choices.length && canReply ? (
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
      <div className="town-answers" role="group" aria-label="Chat">
        {agent.semanticStatus === "done" ? (
          <button
            type="button"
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
        {agent.viewOnly && !agent.coreChat ? (
          <button type="button" disabled title={agent.viewOnly.reason}>
            <span>
              {agent.semanticStatus === "done" ? "Follow up" : "Open chat"}
            </span>
          </button>
        ) : canReply || agent.coreChat ? (
          <button type="button" onClick={onChat}>
            <span>
              {agent.semanticStatus === "done" ? "Follow up" : "Open chat"}
            </span>
          </button>
        ) : null}
      </div>
      <div className="town-peek-foot">
        {onNext ? (
          <button type="button" onClick={onNext}>
            Next ›
          </button>
        ) : null}
      </div>
    </div>
  );
}
