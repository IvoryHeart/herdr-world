import type { ComponentProps } from "react";
import type { Pane } from "../types";
import { ChatLoadingFrame } from "./chat/ChatLoading";
import { useChatFocusIntent } from "../chatFocus";
import { AgentChat } from "./AgentChat";
import {
  InspectorSourceFiles,
  type InspectorSourceFilesProps,
} from "./InspectorSourceFiles";

/** Keep opening intent outside the session-keyed conversation lifetime. */
export function InspectorChat({
  sourceFiles,
  ...props
}: ComponentProps<typeof AgentChat> & {
  sourceFiles?: InspectorSourceFilesProps;
}) {
  const focusIntent = useChatFocusIntent(props.active, props.focusIntent);
  const chat = (
    <AgentChat
      key={JSON.stringify([
        props.pane.pane_id,
        props.workSessionFingerprint ?? null,
      ])}
      {...props}
      focusIntent={focusIntent}
    />
  );
  return sourceFiles ? (
    <InspectorSourceFiles source={sourceFiles}>{chat}</InspectorSourceFiles>
  ) : (
    chat
  );
}

/**
 * The Inspector's Chat view: Chat's placeholders while the window learns
 * whether Chat can open (#1847), the agent's Chat, or a note when no agent is
 * selected.
 */
export function InspectorHistory({
  pending,
  pane,
  ...props
}: Omit<ComponentProps<typeof InspectorChat>, "pane"> & {
  pending: boolean;
  pane: Pane | null;
}) {
  if (pending) return <ChatLoadingFrame />;
  if (!pane)
    return (
      <div className="workspace-inspector-unavailable">
        <strong>No agent selected</strong>
        <span>Select an agent pane to chat with it.</span>
      </div>
    );
  return <InspectorChat pane={pane} {...props} />;
}
