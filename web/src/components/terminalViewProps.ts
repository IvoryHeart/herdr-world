import type { ITheme } from "@xterm/xterm";
import type {
  MobileTerminalShortcutRows,
  MobileTerminalSideShortcuts,
} from "../mobileTerminalShortcuts";
import type { TerminalWorkspaceFileRequest } from "../sourceFileLinks";

export type TerminalViewProps = {
  paneId?: string;
  visible?: boolean;
  autoFocus?: boolean;
  mobileInputTarget?: HTMLElement | null;
  onActivateTerminalSurface?: () => void;
  terminalTheme: ITheme;
  terminalFontFamily?: string;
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
