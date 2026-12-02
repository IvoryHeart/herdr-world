import { ChevronLeft } from "lucide-react";
import { useLayoutPreferences } from "../layoutPreferences";
import { useSystemBack } from "../systemBack";
import {
  WindowBackButton,
  type ManagedWindowControls,
} from "../world/windows/WindowControls";
import type { InspectorView } from "../workspaceResource";

/**
 * Back in an agent window (#1636). Chat is the window's home: every other
 * view (Terminal, Changes, Files, Commits) is an inner panel, and Back, the
 * on-screen ‹ or the browser's or phone's, returns it to Chat before the next
 * Back closes the window. A desktop window takes the browser's Back too, the
 * newest shown window first; a phone closes its windows as one screen
 * (WorldFoundationApp).
 *
 * The on-screen Back is an icon-only ‹ at the start of the bar, at every
 * width. When the bar has no room for it beside the name and the window's
 * own controls (`barRoom`), it becomes the first ⋯ item instead; Close,
 * Minimize, ⋯ and the view menu never move for it.
 */
export function useInspectorWindowBack(
  controls: ManagedWindowControls | undefined,
  {
    shown,
    innerPanel,
    barRoom,
    onView,
  }: {
    /** The window is open and on screen. */
    shown: boolean;
    /** Chat is available and another view is showing. */
    innerPanel: boolean;
    /** The bar has room for the ‹ (WorkspaceInspectorHost measures it). */
    barRoom: boolean;
    onView(view: InspectorView): void;
  },
) {
  const { mobile } = useLayoutPreferences();
  const backToChat = !!controls && shown && innerPanel;
  const toChat = () => onView("history");
  const desktopWindow = !mobile && !!controls && shown;
  useSystemBack(desktopWindow, () => controls?.onClose(), "screen", {
    desktop: true,
  });
  useSystemBack(backToChat, toChat, "panel", { desktop: true });
  return {
    /** The ‹ Back to chat is in the bar, not in ⋯. */
    backInBar: backToChat && barRoom,
    // On an inner view the window keeps its Close: Back leads to Chat, so
    // only a window whose Back closes it shows no Close of its own.
    barControls:
      backToChat && controls
        ? {
            ...controls,
            back: undefined,
            backItem: barRoom
              ? null
              : { label: "Back to chat", onBack: toChat },
          }
        : controls,
    barBack: backToChat ? (
      barRoom ? (
        <button
          type="button"
          className="world-window-back workspace-inspector-back-to-chat"
          aria-label="Back to chat"
          title="Back to chat"
          onClick={toChat}
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
      ) : null
    ) : controls ? (
      <WindowBackButton controls={controls} label="Inspector window" />
    ) : null,
  };
}
