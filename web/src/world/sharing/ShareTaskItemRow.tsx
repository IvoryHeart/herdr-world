import { useState } from "react";
import {
  type ShareTaskRow,
  shareTaskLine,
} from "../../../../shared/shareTaskRows";
import type { ShareTaskUserAction } from "../../../../shared/shareTaskRules";
import type { Person } from "../../../../shared/shareTasks";
import type { RunWay, TaskRun } from "./shareRunModel";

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

/** Each way's button text and the name a screen reader hears. */
const RUN_LABELS: Record<
  RunWay,
  { text: string; name: (title: string) => string }
> = {
  start: { text: "Start agent", name: (title) => `Start agent on “${title}”` },
  help: { text: "Help with this", name: (title) => `Help with “${title}”` },
};

/** The run's own buttons: start (or help) when allowed, and open its terminal. */
function RunButtons({
  title,
  run,
  disabled,
  onRun,
  onOpenTerminal,
}: {
  title: string;
  run: TaskRun;
  disabled: boolean;
  onRun: (way: RunWay) => void;
  onOpenTerminal: (() => void) | undefined;
}) {
  const way = run.way;
  return (
    <>
      {way ? (
        <button
          type="button"
          className="ghost"
          disabled={disabled}
          aria-label={RUN_LABELS[way].name(title)}
          onClick={() => onRun(way)}
        >
          {RUN_LABELS[way].text}
        </button>
      ) : null}
      {onOpenTerminal ? (
        <button
          type="button"
          className="ghost"
          aria-label={`Open the terminal of “${title}”`}
          onClick={onOpenTerminal}
        >
          Open terminal
        </button>
      ) : null}
    </>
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
  run,
  onChange,
  onOffer,
  onRemove,
  onRun,
  onOpenTerminal,
}: {
  row: ShareTaskRow;
  /** What this World's person may do to the task now. */
  actions: ShareTaskUserAction[];
  people: Person[];
  /** Words for a change in flight on this task, or undefined. */
  pending: string | undefined;
  /** How a run may start and where one goes; none while the list is not ready. */
  run: TaskRun | undefined;
  onChange: (field: Exclude<ShareTaskUserAction, "offer" | "remove">) => void;
  onOffer: (to: Person) => void;
  onRemove: () => void;
  onRun: (way: RunWay) => void;
  /** Opens the going run's terminal, when this view can show it. */
  onOpenTerminal: (() => void) | undefined;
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
        {run ? (
          <RunButtons
            title={row.title}
            run={run}
            disabled={busy}
            onRun={onRun}
            onOpenTerminal={onOpenTerminal}
          />
        ) : null}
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
