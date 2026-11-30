import { Suspense } from "react";
import type { ITheme } from "@xterm/xterm";
import type { TerminalWorkspaceFileRequest } from "./TerminalView";
import type {
  MobileTerminalShortcutRows,
  MobileTerminalSideShortcuts,
} from "../mobileTerminalShortcuts";
import { lazyWithReload } from "../lazyWithReload";
import { useStoreSelector } from "../store";
import { defaultPaneView, paneView } from "../paneView";
import { paneHasAgentHistory } from "./agentSession";

const LazyTerminalView = lazyWithReload("terminal-view", () =>
  import("./TerminalView").then((module) => ({
    default: module.TerminalView,
  })),
);

type TerminalViewProps = {
  paneId?: string;
  terminalTheme: ITheme;
  terminalFontFamily: string;
  terminalFontScale: number;
  showMobileKeys?: boolean;
  mobileShortcuts?: MobileTerminalShortcutRows;
  mobileSideShortcuts?: MobileTerminalSideShortcuts;
  composerOpen?: boolean;
  onComposerOpenChange?: (open: boolean) => void;
  agentHistoryOpen?: boolean;
  onAgentHistoryOpenChange?: (open: boolean) => void;
  onOpenWorkspaceFile?: (request: TerminalWorkspaceFileRequest) => void;
};

export function TerminalLoadingFallback({
  label = "Loading terminal",
}: {
  label?: string;
}) {
  return (
    <div className="terminal-loading" role="status">
      <span className="terminal-loading-dot" />
      {label}
    </div>
  );
}

export function TerminalView(props: TerminalViewProps) {
  // A pane that opens as a chat never says it loads a terminal; nor does one
  // not known yet, which may be one when agents open as a chat.
  const chat = useStoreSelector((state) => {
    if (state.panes.length === 0) return defaultPaneView() === "chat";
    const selected =
      state.selectedPaneId &&
      state.layout?.panes.some((p) => p.pane_id === state.selectedPaneId)
        ? state.selectedPaneId
        : null;
    const paneId =
      props.paneId ?? selected ?? state.layout?.focused_pane_id ?? null;
    const pane = state.panes.find((p) => p.pane_id === paneId);
    return (
      paneHasAgentHistory(pane) &&
      paneView(state.activeConnectionId, pane.pane_id) === "chat"
    );
  });
  return (
    <Suspense fallback={chat ? null : <TerminalLoadingFallback />}>
      <LazyTerminalView {...props} />
    </Suspense>
  );
}
