import { X } from "lucide-react";
import type { ReactNode } from "react";
import type { WorkspaceInspectorContext } from "../workspaceResource";
import { ChatLoadingFrame } from "./chat/ChatLoading";
import {
  WindowBackButton,
  WindowControls,
  type ManagedWindowControls,
} from "../world/windows/WindowControls";
import "./WorkspaceInspectorFrame.css";

/**
 * The Inspector's frame and bar while its code downloads: its name, Back and
 * the window controls (or Close) stay usable, so a cold first open never
 * shows an empty window. An agent's window shows the identity its bar will
 * show, and one opening on Chat shows Chat's own placeholders, so the window
 * looks the same from its first frame (#1847).
 */
export function InspectorLoadingShell({
  title,
  context,
  chat = false,
  dock,
  floating,
  windowControls,
  onClose,
  notice,
}: {
  title: string;
  context?: WorkspaceInspectorContext;
  /** The window opens on Chat: show Chat's placeholders. */
  chat?: boolean;
  dock: string;
  floating: boolean;
  windowControls?: ManagedWindowControls;
  onClose: () => void;
  notice?: ReactNode;
}) {
  const agent = context?.kind === "agent" ? context : null;
  // The Inspector's own frame and bar classes, so World's managed-window,
  // Town and phone styles apply to the shell exactly as to the Inspector.
  return (
    <aside
      className={`workspace-inspector workspace-inspector-${dock}`}
      aria-label="Workspace Inspector"
      aria-busy="true"
    >
      <header
        className={`workspace-inspector-head ${
          floating ? "is-window-drag-handle" : ""
        }`}
      >
        {windowControls ? (
          <WindowBackButton
            controls={windowControls}
            label="Inspector window"
          />
        ) : null}
        {agent ? (
          <div
            className="workspace-inspector-identity workspace-inspector-agent-identity"
            data-kind="agent"
          >
            <span className="workspace-inspector-agent-avatar">
              {agent.portrait ? (
                <img
                  className="workspace-inspector-portrait"
                  data-smooth={agent.portraitSmooth || undefined}
                  src={agent.portrait}
                  alt=""
                />
              ) : null}
            </span>
            <span className="workspace-inspector-checkout">{agent.label}</span>
            <span className="inspector-loading-where">
              {agent.locationLabel}
            </span>
          </div>
        ) : (
          <div className="workspace-inspector-identity">
            <span className="workspace-inspector-repo">{title}</span>
          </div>
        )}
        {windowControls ? (
          <WindowControls
            controls={windowControls}
            label="Inspector window"
            appMenu
          />
        ) : (
          <div className="workspace-inspector-actions">
            <button
              type="button"
              title="Close Inspector"
              aria-label="Close Workspace Inspector"
              onClick={onClose}
            >
              <X size={16} />
            </button>
          </div>
        )}
      </header>
      {notice}
      {chat ? (
        <ChatLoadingFrame />
      ) : (
        <div className="terminal-loading" role="status">
          <span className="terminal-loading-dot" />
          Loading Inspector
        </div>
      )}
    </aside>
  );
}
