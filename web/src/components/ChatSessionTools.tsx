import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Download,
  Ellipsis,
  Eye,
  Info,
  ListTree,
  RefreshCw,
} from "lucide-react";
import type { ConnectionClient } from "../api";
import type { Pane } from "../types";
import { useWorldRoomName } from "../world/runtimeHooks";
import { AgentHistoryCard } from "./AgentHistoryCard";
import { AgentHistoryFilters } from "./AgentHistoryFilters";
import { AgentSessionPreviewDialog } from "./AgentSessionPreviewDialog";
import { HistorySessionDetails } from "./HistoryPanels";
import {
  ALL_HISTORY_FILTERS,
  selectHistoryEntries,
  type HistoryEntry,
  type HistoryFilters,
} from "./agentHistory";
import { downloadSession, type AgentSessionSummary } from "./agentSession";
import type { useAgentHistoryWindow } from "./useAgentHistoryWindow";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import "./AgentHistoryDrawer.css";

/**
 * Session inspection stays inside Chat; its composer and conversation stay
 * mounted. Timeline, the tool used most, stays in the bar; the rarer ones
 * (session statistics, transcript, export and refresh) sit under one ⋯
 * button (#1847).
 */
export function ChatSessionTools({
  pane,
  client,
  active,
  history,
  onOpen,
  onRefresh,
  refreshing,
  renderToolbar,
}: {
  pane: Pane;
  client: ConnectionClient;
  active: boolean;
  history: ReturnType<typeof useAgentHistoryWindow>;
  onOpen(entry: HistoryEntry): void;
  onRefresh(): void;
  refreshing: boolean;
  renderToolbar(tools: ReactNode): ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  // The menu renders outside the window, so it takes the Town skin of the
  // window its button is in.
  const [town, setTown] = useState(false);
  // The room's name as World publishes it, as Town shows it.
  const workspaceLabel =
    useWorldRoomName(client.connectionId, pane.workspace_id) ?? "Workspace";
  const [panel, setPanel] = useState<"timeline" | "stats" | null>(null);
  const [filters, setFilters] = useState<HistoryFilters>(ALL_HISTORY_FILTERS);
  const [query, setQuery] = useState("");
  const [session, setSession] = useState<AgentSessionSummary | null>(null);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(false);
  const [previewSummary, setPreviewSummary] =
    useState<AgentSessionSummary | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const { visible, counts } = useMemo(
    () => selectHistoryEntries(history.messages, filters, query),
    [history.messages, filters, query],
  );
  const sessionRevision =
    panel === "stats" ? history.history?.updated_at : undefined;
  useEffect(() => {
    if (!active || !client.isCurrent()) return;
    let current = true;
    setSession(null);
    setError("");
    client
      .call("agent_session.get", { pane_id: pane.pane_id, agent: pane.agent })
      .then((value) => {
        if (current && client.isCurrent())
          setSession(value as AgentSessionSummary);
      })
      .catch((cause: unknown) => {
        if (current && client.isCurrent())
          setError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => {
      current = false;
    };
  }, [active, client, pane.pane_id, pane.agent, panel, sessionRevision]);
  useEffect(() => {
    if (!active || !preview || !client.isCurrent()) return;
    let current = true;
    setPreviewSummary(null);
    setPreviewError("");
    setPreviewLoading(true);
    client
      .call("agent_session.get", {
        pane_id: pane.pane_id,
        agent: pane.agent,
        include_text: true,
        include_trajectory: true,
        preview_limit: 1024 * 1024,
      })
      .then((value) => {
        if (current && client.isCurrent())
          setPreviewSummary(value as AgentSessionSummary);
      })
      .catch((cause: unknown) => {
        if (current && client.isCurrent())
          setPreviewError(
            cause instanceof Error ? cause.message : String(cause),
          );
      })
      .finally(() => {
        if (current) setPreviewLoading(false);
      });
    return () => {
      current = false;
    };
  }, [active, preview, client, pane.pane_id, pane.agent]);
  return (
    <>
      {renderToolbar(
        <>
          <button
            type="button"
            aria-label="Timeline"
            aria-expanded={panel === "timeline"}
            onClick={() => setPanel(panel === "timeline" ? null : "timeline")}
            title="Timeline and full tool output"
          >
            <ListTree size={14} /> Timeline
          </button>
          <Popover open={menuOpen} onOpenChange={setMenuOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="agent-chat-tools-more"
                aria-label="More conversation tools"
                title="Session, transcript, export and refresh"
                onClick={(event) =>
                  setTown(!!event.currentTarget.closest(".is-town-skin"))
                }
              >
                <Ellipsis size={16} aria-hidden="true" />
              </button>
            </PopoverTrigger>
            <PopoverContent
              className={`chat-composer-tools-popover agent-chat-tools-menu${
                town ? " is-town-skin town-skin-portal theme-scope-dark" : ""
              }`}
              aria-label="Conversation tools"
              side="bottom"
              align="end"
              sideOffset={6}
            >
              <button
                type="button"
                aria-label="Session stats"
                aria-pressed={panel === "stats"}
                onClick={() => {
                  setMenuOpen(false);
                  setPanel(panel === "stats" ? null : "stats");
                }}
              >
                <span>
                  <Info size={14} aria-hidden="true" /> Session
                </span>
              </button>
              <button
                type="button"
                aria-label="Open transcript"
                disabled={session?.status !== "ok"}
                onClick={() => {
                  setMenuOpen(false);
                  setPreview(true);
                }}
              >
                <span>
                  <Eye size={14} aria-hidden="true" /> Open transcript
                </span>
              </button>
              <button
                type="button"
                aria-label="Export raw session"
                disabled={session?.status !== "ok" || !session.session?.value}
                onClick={() => {
                  setMenuOpen(false);
                  downloadSession(pane, client, session?.session?.value);
                }}
              >
                <span>
                  <Download size={14} aria-hidden="true" /> Export raw session
                </span>
              </button>
              <button
                type="button"
                aria-label="Refresh conversation"
                disabled={refreshing}
                onClick={() => {
                  setMenuOpen(false);
                  onRefresh();
                }}
              >
                <span>
                  <RefreshCw size={14} aria-hidden="true" /> Refresh
                </span>
              </button>
            </PopoverContent>
          </Popover>
        </>,
      )}
      {panel ? (
        <section
          className="agent-chat-session-panel"
          aria-label={
            panel === "timeline"
              ? "Conversation timeline"
              : "Session statistics"
          }
        >
          {panel === "timeline" ? (
            <>
              <input
                type="search"
                aria-label="Search history messages"
                placeholder="Search loaded messages"
                value={query}
                onChange={(event) => setQuery(event.currentTarget.value)}
              />
              <AgentHistoryFilters
                filters={filters}
                counts={counts}
                onToggle={(category) =>
                  setFilters({ ...filters, [category]: !filters[category] })
                }
              />
              {history.hasOlder ? (
                <button
                  type="button"
                  disabled={history.olderLoading}
                  onClick={history.loadOlder}
                >
                  Load older messages
                </button>
              ) : null}
              {visible.map((entry, index) => (
                <AgentHistoryCard
                  key={entry.id}
                  entry={entry}
                  index={index + 1}
                  contentLoading={history.toolEntryLoading.has(entry.id)}
                  onLoadContent={history.loadToolEntry}
                  onExpand={onOpen}
                />
              ))}
              {!visible.length ? (
                <p>No entries match the search and filters.</p>
              ) : null}
            </>
          ) : (
            <>
              <button
                type="button"
                className="agent-chat-session-close"
                onClick={() => setPanel(null)}
              >
                Close session details
              </button>
              {error ? (
                <p role="alert">Could not read session statistics. {error}</p>
              ) : session?.status !== "ok" ? (
                <p role="status">
                  {session?.detail ?? "Loading session statistics…"}
                </p>
              ) : null}
              <HistorySessionDetails
                session={session}
                history={history.history}
                pane={pane}
                workspaceLabel={workspaceLabel}
                updatedAt={session?.updated_at ?? history.history?.updated_at}
              />
            </>
          )}
        </section>
      ) : null}
      <AgentSessionPreviewDialog
        pane={preview ? pane : null}
        summary={previewSummary}
        loading={previewLoading}
        error={previewError}
        onClose={() => setPreview(false)}
      />
    </>
  );
}
