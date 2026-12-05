import type { ConversationDelivery } from "./types";

const preview = (text: string) =>
  text.length > 80 ? `${text.slice(0, 79)}…` : text;

/** Sends World checked and found to have reached a different session. */
export const misdeliveredNotes = (deliveries: ConversationDelivery[]) =>
  deliveries.filter(
    (delivery) =>
      delivery.kind !== "command" && delivery.state === "misdelivered",
  );

/**
 * Chat's notes about sent messages that did not land plainly in the shown
 * session: misdelivered, no longer checkable, or still checked in a session
 * the pane has since left. Each note can be dismissed.
 */
export function ChatDeliveryNotes({
  deliveries,
  fingerprint,
  dismiss,
}: {
  deliveries: ConversationDelivery[];
  fingerprint: string | null | undefined;
  dismiss: (deliveryId: string) => void;
}) {
  const misdelivered = misdeliveredNotes(deliveries);
  const unverified = deliveries.filter(
    (delivery) =>
      delivery.kind !== "command" &&
      (delivery.state === "uncertain" ||
        (delivery.state === "unverified" &&
          delivery.fingerprint !== fingerprint)),
  );
  // Sent to a session the pane has since left: still checked there.
  const elsewhere = deliveries.filter(
    (delivery) =>
      delivery.kind !== "command" &&
      delivery.state === "pending" &&
      delivery.fingerprint !== fingerprint,
  );
  return (
    <>
      {misdelivered.map((delivery) => (
        <div key={delivery.id} className="agent-chat-misdelivered" role="alert">
          {delivery.evidence === "herdr" ? (
            <>
              <strong>
                Your message may have gone to a different session.
              </strong>
              <span>
                Herdr had switched this pane to {delivery.delivered_to} when it
                took “{preview(delivery.text)}”, which you sent to{" "}
                {delivery.expected}. Check that session; Send is paused until
                you dismiss this.
              </span>
            </>
          ) : (
            <>
              <strong>
                Your message appears to have gone to a different session.
              </strong>
              <span>
                “{preview(delivery.text)}” was the first thing said in{" "}
                {delivery.delivered_to} right after you sent it to{" "}
                {delivery.expected}. Check that session; Send is paused until
                you dismiss this.
              </span>
            </>
          )}
          <button type="button" onClick={() => dismiss(delivery.id)}>
            Dismiss
          </button>
        </div>
      ))}
      {unverified.map((delivery) => (
        <div
          key={delivery.id}
          className="agent-chat-misdelivered is-unverified"
          role="status"
        >
          <strong>
            {delivery.state === "uncertain"
              ? "Chat cannot tell where this went."
              : "Chat can no longer check this."}
          </strong>
          <span>
            You sent “{preview(delivery.text)}” to {delivery.expected}.{" "}
            {delivery.detail} Look in the Terminal to see where it went.
          </span>
          <button type="button" onClick={() => dismiss(delivery.id)}>
            Dismiss
          </button>
        </div>
      ))}
      {elsewhere.map((delivery) => (
        <p
          key={delivery.id}
          className="agent-chat-elsewhere"
          role="status"
          data-delivery="elsewhere"
        >
          Still checking {delivery.expected} for “{preview(delivery.text)}”,
          sent before this pane moved on.{" "}
          <button
            type="button"
            className="agent-chat-pending-dismiss"
            onClick={() => dismiss(delivery.id)}
          >
            Stop checking
          </button>
        </p>
      ))}
    </>
  );
}
