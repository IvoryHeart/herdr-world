import type { ReactNode } from "react";
import type { WorldCanvasAnchor } from "../worldConnectorGeometry";

/**
 * What the shell gives a spatial view (Town, and any view feature that
 * declares `spatial: true`) beyond what every view receives: the shared
 * search slot, World's selection, the Inspector and terminals that stay open
 * across view switches, and the anchors their connectors follow. The shell
 * checks the capability, never a view's name (world-view design D1).
 */
export type SpatialViewProps = {
  /** The shell's one view-control slot (the search box). */
  toolbarPortal: Element | null;
  selectedId: string | null;
  onSelect(id: string, signal?: AbortSignal): void | Promise<boolean>;
  /**
   * Open World's Inspector on a view (files, changes, history = Chat) for a
   * node. `focus` false opens it without focusing the node's pane.
   */
  onOpenInspectorView(
    id: string,
    view: "files" | "changes" | "history",
    focus?: boolean,
  ): void;
  onOpenTerminal(id: string, signal?: AbortSignal): Promise<void>;
  /**
   * Close a node's Inspector window, as its own Close does: the World view's
   * Escape closes the one its building press opened (owner try 5).
   */
  onCloseInspector?(id: string): void;
  /** The open Inspector windows, whose nodes the view anchors. */
  floatingTerminals: readonly { nodeId: string }[];
  onConversationNodeAnchorsChange(
    anchors: Record<string, WorldCanvasAnchor> | null,
  ): void;
  /** Switch to Town (the World view's fallback offers it). */
  onGoToTown?: () => void;
  /**
   * The shell's view-neutral stage slot (the runtime setup offer and the
   * Town master), rendered for the view to place on its stage, so a view
   * feature never imports the feature index. Town hosts it itself.
   */
  stage?: ReactNode;
};
