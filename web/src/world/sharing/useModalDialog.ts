import { type RefObject, useEffect, useRef } from "react";
import { focusDialogElement } from "../../components/dialogFocus";
import { useEffectCallback } from "../../useEffectCallback";

/**
 * A dialog's focus and Escape: focuses the dialog when it opens, restores
 * focus when it closes, and closes on Escape. Give the returned ref to the
 * dialog element.
 */
export function useModalDialog<T extends HTMLElement>(
  onClose: () => void,
): RefObject<T | null> {
  const dialog = useRef<T>(null);
  const close = useEffectCallback(onClose);
  useEffect(() => {
    const cancel = focusDialogElement(dialog.current);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancel();
      window.removeEventListener("keydown", onKey);
    };
  }, [close]);
  return dialog;
}
