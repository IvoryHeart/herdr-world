import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Download, Eye, Info, ListTree } from "lucide-react";
import type { ConnectionClient } from "../api";
import type { Pane } from "../types";
import { useStoreSelector } from "../store";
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
import "./AgentHistoryDrawer.css";

/** Session inspection stays inside Chat; its composer and conversation stay mounted. */
export function ChatSessionTools({
  pane,
  client,
  active,
  history,
  onOpen,
  renderToolbar,
}: {
  pane: Pane;
  client: ConnectionClient;
  active: boolean;
  history: ReturnType<typeof useAgentHistoryWindow>;
  onOpen(entry: HistoryEntry): void;
  renderToolbar(tools: ReactNode): ReactNode;
}) {
  const workspaceLabel = useStoreSelector(
    (state) =>
      state.workspaces.find(
        (workspace) => workspace.workspace_id === pane.workspace_id,
      )?.label ?? pane.workspace_id,
  );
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
          <button
            type="button"
            aria-label="Session stats"
            aria-expanded={panel === "stats"}
            onClick={() => setPanel(panel === "stats" ? null : "stats")}
            title="Tokens, session file and records"
          >
            <Info size={14} /> Session
          </button>
          <button
            type="button"
            aria-label="Open transcript"
            title="Open transcript"
            disabled={session?.status !== "ok"}
            onClick={() => setPreview(true)}
          >
            <Eye size={14} />
          </button>
          <button
            type="button"
            aria-label="Export raw session"
            title="Export raw session"
            disabled={session?.status !== "ok" || !session.session?.value}
            onClick={() =>
              downloadSession(pane, client, session?.session?.value)
            }
          >
            <Download size={14} />
          </button>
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
