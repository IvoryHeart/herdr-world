import {
  type SpacesTabWindow,
  type WorkspaceSurfaceSelection,
  type WorkspaceSurfaceInspectorControl,
} from "./appSurface";
import { type ReactNode } from "react";
import type { CommandExtension } from "./components/CommandCombobox";
import type { WindowArrangementControl } from "./components/TabBar";
import { OperationalContext } from "./store";
import {
  type InspectorView,
  type WorkspaceInspectorContext,
} from "./workspaceResource";
import { type WorldTerminalPresentation } from "./world/worldTerminalPresentation";

export type AppProps = {
  operationalShortcutsEnabled?: boolean;
  shellActionsEnabled?: boolean;
  inspectorPortal?: Element | null;
  topbarPortal?: Element | null;
  visualActionExtension?: CommandExtension;
  primaryViewControl?: ReactNode;
  connectionControl?: ReactNode;
  workspaceNavigator?:
    | ReactNode
    | ((onSelectionAdmitted: () => void) => ReactNode);
  workspaceSurface?: ReactNode;
  workspaceSurfaceVisible?: boolean;
  workspaceSurfaceInspector?: WorkspaceSurfaceInspectorControl | null;
  workspaceSurfaceContext?: OperationalContext | null;
  onWorkspaceSurfaceSelect?: (
    selection: WorkspaceSurfaceSelection,
  ) => void | Promise<unknown>;
  worldTerminalPresentations?: readonly WorldTerminalPresentation[];
  spacesTabWindows?: readonly SpacesTabWindow[];
  arrangementControl?: WindowArrangementControl;
  onFocusSpacesTabWindow?: (tabId: string, paneId: string | null) => void;
  spacesWindowsSuspended?: boolean;
  presentedSpacesTabId?: string | null;
  onSelectSpacesTab?: (tabId: string) => void;
  onSpacesWindowLayerReady?: (element: HTMLDivElement | null) => void;
  /**
   * What Spaces shows in place of a Herdr TUI tab: a herdr-core terminal
   * (#1329). A new key brings the phone to it from the list. `tabs` replace
   * the TUI tab strip; the tab keys go to `selectTab` (#1390).
   */
  spacesSurface?: {
    key: string;
    content: ReactNode;
    tabs?: ReactNode;
    selectTab?(step: "previous" | "next" | number): void;
  } | null;
  /**
   * Each new value reveals Spaces' terminal, as choosing a terminal does: an
   * Inspector that would hide it (expanded, or any on a phone) closes and the
   * phone leaves its list. World bumps it whenever a found or chosen terminal
   * opens in Spaces, on any runtime (#1329).
   */
  revealTerminal?: number;
  onInspectorVisibilityChange?: (open: boolean) => void;
  onInspectorViewChange?: (view: InspectorView) => void;
  onTerminalPopOut?: () => void;
  inspectorContext?: WorkspaceInspectorContext | null;
  /** Slides the topbar away while the host's own window bar stands in. */
  topbarHidden?: boolean;
  /** Leaves out the terminal tab strip, while a view needs the width. */
  tabBarHidden?: boolean;
  /**
   * The navigator's fold while a view keeps its own (Code, #1942): shown
   * as given, and toggling it tells the view instead of the shell.
   */
  navigatorFold?: { hidden: boolean; onChange(hidden: boolean): void } | null;
  /** Keeps a separate Zen choice for this surface, e.g. one World view. */
  zenScope?: string;
  /** Zen for a scope the user has not toggled yet. */
  zenDefault?: boolean;
  /** Lets Zen hide the topbar on a phone, where it is otherwise desktop-only. */
  zenOnMobile?: boolean;
  /** Lets Zen hide the topbar over the phone's workspace list (a root screen). */
  zenOnMobileList?: boolean;
  /** Extra Zen controls, shown with Exit Zen while Zen is on. */
  renderZenControl?: (exitZen: () => void) => ReactNode;
  onZenActiveChange?: (active: boolean) => void;
};
