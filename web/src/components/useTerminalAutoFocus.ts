import { useCallback, useRef, type RefObject } from "react";
import type { Terminal } from "@xterm/xterm";
import type { ConnectionClient } from "../api";
import { clock } from "../clock";
import {
  terminalFocusBlockedByOverlay,
  terminalOutputFocusBlockedBySelection,
} from "../terminalFocus";
import {
  isEditableElement,
  shouldAvoidVirtualKeyboard,
} from "./terminalViewState";

/** Deferred keyboard focus belongs only to the current presentation. */
export function useTerminalAutoFocus(
  connectionClient: ConnectionClient,
  container: HTMLElement | null,
  autoFocus: boolean,
  isActivePaneRef: RefObject<boolean>,
  chatShownRef: RefObject<boolean>,
  composerEditingRef: RefObject<boolean>,
  touchSelectionRef: RefObject<{ active: boolean } | null>,
  termRef: RefObject<Terminal | null>,
) {
  const autoFocusRef = useRef(autoFocus);
  autoFocusRef.current = autoFocus;
  // Output frames must not clear text the user is selecting in an overlay;
  // activating a pane always reclaims keyboard focus.
  return useCallback(
    (reason?: "output") => {
      if (
        !autoFocusRef.current ||
        chatShownRef.current ||
        !isActivePaneRef.current ||
        composerEditingRef.current ||
        touchSelectionRef.current?.active === true
      )
        return;
      if (shouldAvoidVirtualKeyboard()) return;
      clock.requestAnimationFrame(() => {
        clock.setTimeout(() => {
          if (
            !autoFocusRef.current ||
            chatShownRef.current ||
            !connectionClient.isCurrent() ||
            !isActivePaneRef.current ||
            composerEditingRef.current ||
            touchSelectionRef.current?.active === true ||
            shouldAvoidVirtualKeyboard()
          )
            return;
          const term = termRef.current;
          const bounds = container?.getBoundingClientRect();
          if (!bounds || bounds.width <= 0 || bounds.height <= 0) return;
          const active = document.activeElement;
          const activeElement = active instanceof HTMLElement ? active : null;
          const activeIsTerminalInput = !!activeElement?.closest(".xterm");
          const focusedOwner = activeElement?.closest<HTMLElement>(
            "[data-terminal-owner]",
          )?.dataset.terminalOwner;
          if (
            activeIsTerminalInput &&
            focusedOwner &&
            focusedOwner !== connectionClient.connectionId
          )
            return;
          if (
            reason === "output" &&
            activeIsTerminalInput &&
            !container?.contains(activeElement)
          )
            return;
          if (!term || (isEditableElement(active) && !activeIsTerminalInput))
            return;
          // Streaming frames must not steal focus from an open popover, dialog,
          // or menu: moving focus out of an overlay dismisses it.
          if (terminalFocusBlockedByOverlay(activeElement, document)) return;
          if (
            reason === "output" &&
            terminalOutputFocusBlockedBySelection(document)
          )
            return;
          term.focus();
        }, 0);
      });
    },
    [
      connectionClient,
      container,
      isActivePaneRef,
      chatShownRef,
      composerEditingRef,
      touchSelectionRef,
      termRef,
    ],
  );
}
