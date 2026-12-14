import type { FormEvent, ReactNode } from "react";
import { CloseButton } from "../../components/CloseButton";
import { useModalDialog } from "./useModalDialog";
import "./ShareDialog.css";

/**
 * The frame of a share dialog: title, close, the service's own sentence when
 * a command is refused, and the buttons. The body is the dialog's form.
 */
export function ShareModal({
  title,
  failure,
  actions,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  /** Why the last command did not go through, in the service's words. */
  failure?: string | null;
  actions: ReactNode;
  onSubmit?: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useModalDialog<HTMLFormElement>(onClose);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit?.();
  };
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form
        ref={dialog}
        className="modal share-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onSubmit={submit}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <h2>{title}</h2>
          <CloseButton onClick={onClose} />
        </div>
        {children}
        {failure ? (
          <p className="modal-error" role="alert">
            {failure}
          </p>
        ) : null}
        <div className="modal-actions">{actions}</div>
      </form>
    </div>
  );
}
