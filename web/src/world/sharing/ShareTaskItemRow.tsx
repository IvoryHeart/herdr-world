import { useState } from "react";
import {
  type ShareTaskRow,
  shareTaskLine,
} from "../../../../shared/shareTaskRows";
import type { ShareTaskUserAction } from "../../../../shared/shareTaskRules";
import type { Person } from "../../../../shared/shareTasks";

const LABELS: Record<Exclude<ShareTaskUserAction, "offer">, string> = {
  accept: "Accept",
  decline: "Decline",
  withdraw: "Withdraw offer",
  help: "Help",
  remove: "Remove",
};

/** The handover's recipient, from the people the share already names. */
function OfferChoice({
  people,
  title,
  disabled,
  onOffer,
}: {
  people: Person[];
  title: string;
  disabled: boolean;
  onOffer: (to: Person) => void;
}) {
  const [chosen, setChosen] = useState("");
  if (!people.length)
    return (
      <small className="muted" data-share-task-offer="unavailable">
        Can't offer “{title}” yet: no one else appears in this share.
      </small>
    );
  const person = people.find((each) => each.world === chosen);
  return (
    <span className="world-share-offer">
      <select
        aria-label={`Offer “${title}” to`}
        value={chosen}
        disabled={disabled}
        onChange={(event) => setChosen(event.target.value)}
      >
        <option value="">Offer to…</option>
        {people.map((each) => (
          <option key={each.world} value={each.world}>
            {each.name}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="ghost"
        disabled={disabled || !person}
        onClick={() => person && onOffer(person)}
      >
        Offer
      </button>
    </span>
  );
}

/**
 * One task: its line as World published it, what is pending on it, and the
 * changes the rules allow this World's person. Only the callbacks send.
 */
export function ShareTaskItemRow({
  row,
  actions,
  people,
  pending,
  onChange,
  onOffer,
  onRemove,
}: {
  row: ShareTaskRow;
  /** What this World's person may do to the task now. */
  actions: ShareTaskUserAction[];
  people: Person[];
  /** Words for a change in flight on this task, or undefined. */
  pending: string | undefined;
  onChange: (field: Exclude<ShareTaskUserAction, "offer" | "remove">) => void;
  onOffer: (to: Person) => void;
  onRemove: () => void;
}) {
  const busy = pending !== undefined;
  return (
    <li
      data-share-task={row.id}
      data-share-task-mine={row.mine ? "true" : undefined}
    >
      <span>{shareTaskLine(row)}</span>
      {pending ? (
        <small className="muted" role="status">
          {" "}
          {pending}
        </small>
      ) : null}
      <span className="world-share-actions">
        {actions.includes("offer") ? (
          <OfferChoice
            people={people}
            title={row.title}
            disabled={busy}
            onOffer={onOffer}
          />
        ) : null}
        {(["accept", "decline", "withdraw", "help"] as const).map((field) =>
          actions.includes(field) ? (
            <button
              key={field}
              type="button"
              className="ghost"
              disabled={busy}
              aria-label={`${LABELS[field]} “${row.title}”`}
              onClick={() => onChange(field)}
            >
              {LABELS[field]}
            </button>
          ) : null,
        )}
        {actions.includes("remove") ? (
          <button
            type="button"
            className="ghost"
            disabled={busy}
            aria-label={`Remove “${row.title}”`}
            onClick={onRemove}
          >
            Remove
          </button>
        ) : null}
      </span>
    </li>
  );
}
