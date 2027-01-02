import { runtimeHas } from "../../../../shared/runtimeAbilities";
import { ArrowLeft, Play, Trash2 } from "lucide-react";
import {
  type CSSProperties,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type ApartmentHistory,
  type ApartmentResident,
  apartmentProject,
  apartmentResumeArgs,
  apartmentResumeCommand,
} from "../../../../shared/apartments";
import type { ResidentShownLook } from "../../../../shared/worldAppearance";
import { AgentHistoryChat } from "../../components/AgentHistoryChat";
import { AgentIcon } from "../../components/AgentIcon";
import type { HistoryEntry } from "../../components/agentHistory";
import { groupHistoryChatItems } from "../../components/agentHistoryView";
import { useLayer } from "../../layerStack";
import { store } from "../../store";
import { formatUiDateTime } from "../../uiLocale";
import { harnessLabel, launchAgent, type LaunchTarget } from "../agentProfiles";
import { launchConfirmedTerminal, noteAgentStarted } from "../agentStarts";
import { ProfileSprite } from "../ProfileSprite";
import { TERMINAL_COLOR_HEX } from "../terminalColor";
import { ResidentUsageLine } from "../usage/ResidentUsageLine";
import type { UsageReadState } from "../usage/usageStore";
import type { WorldObject } from "../worldObject";
import { residentLook } from "./residentLook";
import { resumeRooms } from "./ResumeAgents";
import { worldApartmentsStore } from "./useApartments";
import "./apartments.css";

/**
 * One resident, shown the same way wherever it opens (town-apartments-blocks
 * D4): the Apartments window's detail (Board's hub, a town with no building)
 * and the card pinned to its flat in Town. Facts, the usage line, summary,
 * last report, linked work, Resume in room with today's refusals, Read
 * history and Evict.
 */

const when = (at: number) => formatUiDateTime(new Date(at).toISOString());

const noElement = () => null;

/** Says, for a title, where an avatar that is not its own comes from. */
function residentLookNote(
  shown: Pick<ResidentShownLook, "source" | "profile">,
): string | null {
  if (shown.source === "profile")
    return `Avatar from its profile ${shown.profile}`;
  if (shown.source === "harness")
    return `Nearest avatar: the ${shown.profile} profile, same harness`;
  if (shown.source === "default") return "World's default avatar";
  return null;
}

/**
 * A resident's avatar: the look World resolved for it (its Town character,
 * else the nearest; residentShownLook, shared/worldAppearance.ts), on its
 * colour, with its harness's icon, as the Inspector shows a live agent. With
 * no look, the character Town drew from the live agent's key.
 */
function ResidentAvatar({
  resident,
  large = false,
}: {
  resident: ApartmentResident;
  large?: boolean;
}) {
  const shown = resident.shown_look ?? { look: null, source: "default" };
  const look = useMemo(() => residentLook(resident), [resident]);
  const color = resident.appearance?.color;
  const note = residentLookNote(shown);
  return (
    <span
      className="apartments-avatar"
      data-large={large || undefined}
      data-avatar-source={shown.source}
      style={
        color
          ? ({ "--agent-colour": TERMINAL_COLOR_HEX[color] } as CSSProperties)
          : undefined
      }
      title={note ?? undefined}
    >
      <ProfileSprite look={look} scale={large ? 3 : 2} />
      <span className="apartments-avatar-harness">
        <AgentIcon agent={resident.harness ?? undefined} compact />
      </span>
    </span>
  );
}

export function ResidentRow({
  resident,
  onOpen,
}: {
  resident: ApartmentResident;
  onOpen(): void;
}) {
  const project = apartmentProject(resident);
  return (
    <button type="button" className="apartments-row" onClick={onOpen}>
      <ResidentAvatar resident={resident} />
      <span className="apartments-row-body">
        <span className="apartments-row-head">
          <strong>{resident.name}</strong>
          <time
            className="apartments-muted"
            dateTime={new Date(resident.moved_out_at).toISOString()}
          >
            {when(resident.moved_out_at)}
          </time>
        </span>
        <span className="apartments-muted">
          {[
            resident.harness ? harnessLabel(resident.harness) : null,
            project,
            resident.room && resident.room !== project ? resident.room : null,
            resident.connection_label,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
        {resident.summary ? (
          <span className="apartments-row-summary">{resident.summary}</span>
        ) : null}
        {resident.links.length ? (
          <span className="apartments-row-links">
            {resident.links.map((link) => (
              <span key={`${link.kind}${link.repo ?? ""}${link.number}`}>
                {link.kind === "pr" ? "PR" : "Issue"} #{link.number}
              </span>
            ))}
          </span>
        ) : null}
      </span>
    </button>
  );
}

export function ResidentCard({
  resident,
  world,
  usage,
  usageShared,
  onOpenUsage,
  element,
  onOpen,
  onClose,
  onBack,
  onResumed,
}: {
  resident: ApartmentResident;
  world: WorldObject;
  usage: UsageReadState;
  usageShared: number;
  /** Called as a usage line opens the observatory's sky chart in Town. */
  onOpenUsage: () => void;
  /**
   * The window the card lies in: the card is its own layer there, so Esc
   * goes back. Without it the card's host owns Esc (Town's card frame).
   */
  element?: () => Element | null;
  onOpen(terminal: {
    connectionId: string;
    runtimeGeneration: number;
    terminalId: string;
  }): void;
  onClose(): void;
  /** Back to the list (also after eviction). */
  onBack(): void;
  /**
   * World confirmed the resume: the host shows it (Town walks the resident
   * out of its flat). Without it the card notes the start, opens the
   * terminal and closes, as the window does.
   */
  onResumed?(started: {
    connectionId: string;
    generation: number;
    terminalId: string;
  }): void;
}) {
  // Its own layer above the dialog's: Esc goes back, a second Esc closes.
  useLayer(!!element, onBack, { element: element ?? noElement });
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  const rooms = useMemo(() => resumeRooms(world, resident), [world, resident]);
  const [roomId, setRoomId] = useState<string | null>(null);
  const room =
    rooms.find((space) => space.id === roomId) ??
    rooms.find(
      (space) =>
        space.label /* world-read-allow runtime_label: Published World projection */ ===
        resident.room,
    ) ??
    rooms[0] ??
    null;
  const resumable = apartmentResumeArgs(resident) !== null;
  const command = apartmentResumeCommand(resident);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmEvict, setConfirmEvict] = useState(false);

  const resume = async () => {
    if (!room || busy) return;
    const target: LaunchTarget = {
      connectionId: room.connectionId,
      generation: room.generation,
      workspaceId: room.nativeId,
      workspaceLabel:
        room.label /* world-read-allow runtime_label: Published World projection */,
      ...(room.coreControl ? { runtime: "herdr-core" as const } : {}),
    };
    setBusy(true);
    setError(null);
    try {
      const result = await launchAgent(target, {
        label: resident.name,
        text: "",
        resumeResident: resident.id,
      });
      const terminalId = launchConfirmedTerminal(result);
      if (terminalId && onResumed) {
        onResumed({
          connectionId: target.connectionId,
          generation: target.generation,
          terminalId,
        });
        return;
      }
      if (terminalId)
        noteAgentStarted({
          connectionId: target.connectionId,
          generation: target.generation,
          terminalId,
          from: "elsewhere",
        });
      if (!terminalId) {
        if (mounted.current)
          setError(result.message ?? "World could not confirm the resume.");
        return;
      }
      if (runtimeHas(target.runtime, "sharedLayout")) {
        store.notify({
          kind: "info",
          message:
            result.message ??
            `${resident.name} is back in ${target.workspaceLabel}.`,
        });
      } else
        onOpen({
          connectionId: target.connectionId,
          runtimeGeneration: target.generation,
          terminalId,
        });
      onClose();
    } catch (cause) {
      if (mounted.current)
        setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const evict = async () => {
    setBusy(true);
    const failed = await worldApartmentsStore().evict([resident.id]);
    if (!mounted.current) return;
    setBusy(false);
    if (failed) setError(failed);
    else onBack();
  };

  return (
    <div className="apartments-detail">
      <header className="apartments-detail-head">
        <ResidentAvatar resident={resident} large />
        <div>
          <h2>{resident.name}</h2>
          <p className="apartments-muted">
            {[
              resident.harness ? harnessLabel(resident.harness) : null,
              resident.room,
              resident.connection_label,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <ResidentUsageLine
            resident={resident}
            usage={usage}
            shared={usageShared}
            onOpen={onOpenUsage}
          />
        </div>
      </header>
      <dl className="apartments-facts">
        <dt>Harness</dt>
        <dd>{resident.harness ? harnessLabel(resident.harness) : "Unknown"}</dd>
        <dt>Project</dt>
        <dd>{resident.cwd ?? apartmentProject(resident) ?? "Unknown"}</dd>
        <dt>Room</dt>
        <dd>
          {[resident.room, resident.tab].filter(Boolean).join(" · ") ||
            "Unknown"}{" "}
          on {resident.connection_label}
          {resident.runtime === "herdr-core" ? " (herdr-core)" : ""}
        </dd>
        <dt>Ran</dt>
        <dd>
          {when(resident.first_seen_at)} – {when(resident.moved_out_at)}
        </dd>
        <dt>Moved in</dt>
        <dd>
          {resident.move_out === "retired"
            ? "Retired by the bus"
            : resident.move_out === "found" && resident.away_agent_id
              ? "Away: its terminal is gone; Resume agents brings it back"
              : resident.move_out === "found"
                ? "Asleep: found in its harness's history"
                : "Its terminal ended"}
        </dd>
      </dl>
      {resident.summary ? (
        <section aria-label="Summary">
          <h3>Summary</h3>
          <p>{resident.summary}</p>
        </section>
      ) : null}
      {resident.last_report ? (
        <section aria-label="Last report">
          <h3>Last report</h3>
          <p className="apartments-report">{resident.last_report}</p>
        </section>
      ) : null}
      {resident.links.length ? (
        <section aria-label="Linked work">
          <h3>Linked work</h3>
          <ul>
            {resident.links.map((link) => {
              const label = `${link.kind === "pr" ? "PR" : "Issue"} #${link.number}${link.repo ? ` · ${link.repo}` : ""}`;
              return (
                <li key={`${link.kind}${link.repo ?? ""}${link.number}`}>
                  {link.url ? (
                    <a href={link.url} target="_blank" rel="noreferrer">
                      {label}
                    </a>
                  ) : (
                    label
                  )}
                  {link.title ? (
                    <span className="apartments-muted"> {link.title}</span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section aria-label="Resume">
        <h3>Resume</h3>
        {!resumable ? (
          <p className="apartments-muted">
            World cannot resume this agent:{" "}
            {resident.session_id
              ? `it does not know how to resume ${resident.harness ? harnessLabel(resident.harness) : "this harness"}.`
              : "it never reported its session."}
          </p>
        ) : rooms.length === 0 ? (
          <p className="apartments-muted">
            Connect {resident.connection_label} to resume it there.
          </p>
        ) : (
          <div className="apartments-resume">
            <select
              aria-label="Room to resume in"
              value={room?.id ?? ""}
              onChange={(event) => setRoomId(event.target.value)}
            >
              {rooms.map((space) => (
                <option key={space.id} value={space.id}>
                  {
                    space.label /* world-read-allow runtime_label: Published World projection */
                  }{" "}
                  · {space.hostLabel}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="apartments-resume-button"
              disabled={busy || !room}
              onClick={() => void resume()}
            >
              <Play size={13} aria-hidden="true" /> Resume in room
            </button>
          </div>
        )}
        {command ? (
          <p className="apartments-muted">
            Or in a terminal there: <code>{command}</code>
          </p>
        ) : null}
        {error ? (
          <p className="apartments-error" role="alert">
            {error}
          </p>
        ) : null}
      </section>

      <ResidentHistory resident={resident} />

      <section aria-label="Move out" className="apartments-evict">
        {confirmEvict ? (
          <>
            <span>
              Forget {resident.name}? Its transcript stays on the host.
            </span>
            <button
              type="button"
              className="danger"
              disabled={busy}
              onClick={() => void evict()}
            >
              Evict
            </button>
            <button type="button" onClick={() => setConfirmEvict(false)}>
              Keep
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirmEvict(true)}>
            <Trash2 size={13} aria-hidden="true" /> Evict…
          </button>
        )}
      </section>
    </div>
  );
}

function ResidentHistory({ resident }: { resident: ApartmentResident }) {
  const [history, setHistory] = useState<ApartmentHistory | "loading" | null>(
    null,
  );
  const [full, setFull] = useState<HistoryEntry | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const items = useMemo(
    () =>
      history && history !== "loading"
        ? groupHistoryChatItems(
            history.messages.map(
              (message): HistoryEntry => ({
                id: message.id,
                role: message.role,
                kind: "message",
                text: message.text,
                sent_at: message.sent_at,
              }),
            ),
          )
        : [],
    [history],
  );
  const load = async () => {
    setHistory("loading");
    try {
      setHistory(await worldApartmentsStore().history(resident.id));
    } catch (cause) {
      setHistory({
        status: "unavailable",
        detail: cause instanceof Error ? cause.message : String(cause),
        messages: [],
        truncated: false,
        report: null,
      });
    }
  };
  return (
    <section aria-label="History">
      <h3>History</h3>
      {history === null ? (
        <button type="button" onClick={() => void load()}>
          Read history
        </button>
      ) : history === "loading" ? (
        <p className="apartments-muted">Reading its transcript…</p>
      ) : history.status === "unavailable" ? (
        <p className="apartments-muted">{history.detail}</p>
      ) : full ? (
        <div>
          <button type="button" onClick={() => setFull(null)}>
            <ArrowLeft size={13} aria-hidden="true" /> Conversation
          </button>
          <p className="apartments-report">{full.text}</p>
        </div>
      ) : (
        <>
          {history.truncated ? (
            <p className="apartments-muted">Showing the latest messages.</p>
          ) : null}
          {items.length ? (
            <div className="apartments-chat agent-history-chat-frame">
              <AgentHistoryChat
                items={items}
                listRef={listRef}
                contentRef={contentRef}
                speechScopeKey={`apartment:${resident.id}`}
                onOpen={setFull}
              />
            </div>
          ) : (
            <p className="apartments-muted">The transcript has no messages.</p>
          )}
        </>
      )}
    </section>
  );
}
