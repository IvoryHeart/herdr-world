import { type RefObject, useEffect, useRef } from "react";
import {
  focusDialogElement,
  isTopModal,
  openModal,
  trapDialogTab,
} from "../../components/dialogFocus";
import { useEffectCallback } from "../../useEffectCallback";

/**
 * A dialog's focus and keys: focuses the dialog when it opens (never taking
 * focus back from a field the person chose), keeps Tab inside it, closes on
 * Escape before Settings or a dialog below hears it, and on close returns
 * focus to the control that opened it while that is still there. Give the
 * returned ref to the dialog element.
 */
export function useModalDialog<T extends HTMLElement>(
  onClose: () => void,
): RefObject<T | null> {
  const dialog = useRef<T>(null);
  const close = useEffectCallback(onClose);
  useEffect(() => {
    const element = dialog.current;
    const document = element?.ownerDocument ?? window.document;
    const opener =
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
        ? document.activeElement
        : null;
    const closed = element ? openModal(element) : () => {};
    const cancel = focusDialogElement(element);
    const onKey = (event: KeyboardEvent) => {
      if (!isTopModal(element)) return;
      if (event.key === "Tab") trapDialogTab(event, element);
      else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancel();
      closed();
      window.removeEventListener("keydown", onKey);
      const active = document.activeElement;
      if (
        opener?.isConnected &&
        (!active || active === document.body || element?.contains(active))
      )
        opener.focus({ preventScroll: true });
    };
  }, [close]);
  return dialog;
}
