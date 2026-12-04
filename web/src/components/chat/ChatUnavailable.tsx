import { Copy, RefreshCw, SquareTerminal } from "lucide-react";
import type { ConnectionClient } from "../../api";
import { copyTextWithFeedback } from "../../copyText";
import { CodexSessionLink } from "../CodexSessionLink";
import type { Conversation } from "./types";

/** Why Chat cannot read the conversation, and what the person can do. */
export function ChatUnavailable({
  unavailable,
  paneId,
  client,
  load,
  loading,
  onOpenTerminal,
}: {
  unavailable: NonNullable<Conversation["unavailable"]>;
  paneId: string;
  client: ConnectionClient;
  load: () => void;
  loading: boolean;
  onOpenTerminal?: () => void;
}) {
  return (
    <div className="agent-chat-unavailable" role="status">
      <strong>Conversation unavailable</strong>
      <span>{unavailable.detail}</span>
      {unavailable.command ? (
        <span className="agent-chat-command">
          <code>{unavailable.command}</code>
          <button
            type="button"
            onClick={() => void copyTextWithFeedback(unavailable.command!)}
          >
            <Copy size={13} /> Copy command
          </button>
        </span>
      ) : null}
      {unavailable.reason === "codex_unlinked" ? (
        <div className="agent-chat-link">
          <CodexSessionLink paneId={paneId} client={client} onLinked={load} />
        </div>
      ) : null}
      <span className="agent-chat-actions">
        <button type="button" onClick={load} disabled={loading}>
          <RefreshCw size={13} /> Refresh
        </button>
        {onOpenTerminal ? (
          <button type="button" onClick={onOpenTerminal}>
            <SquareTerminal size={13} /> Open Terminal
          </button>
        ) : null}
      </span>
      {unavailable.issue ? (
        <a href={unavailable.issue} target="_blank" rel="noreferrer">
          Known issue
        </a>
      ) : null}
    </div>
  );
}
