import { ShareModal } from "./ShareModal";

/** What a finished change did, in the service's words, until it is read. */
export function ShareOutcome({
  title,
  outcome,
  onClose,
}: {
  title: string;
  outcome: string;
  onClose: () => void;
}) {
  return (
    <ShareModal
      title={title}
      onClose={onClose}
      actions={
        <button type="button" onClick={onClose}>
          Done
        </button>
      }
    >
      <p className="share-note" role="status">
        {outcome}
      </p>
    </ShareModal>
  );
}
