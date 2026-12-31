/**
 * The selection's card, at the bottom centre of a spatial view: who it is,
 * its state, its question and how full it is, then what can be done, nine
 * places that never move, each with its key. What can't run is dimmed where
 * it stands and says why. On a phone it is a sheet with the six most used,
 * and no keys. For the building that is open it is one row with what can be
 * done now, so it hides nothing of what is inside; its keys all still work.
 */

import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { formatShortcut } from "../../../shortcutBindings";
import { useShortcutPreferences } from "../../../shortcutPreferences";
import type { PlayQuestion } from "./usePlayAnswer";
import type { PlayAction, PlayActionId } from "./playTable";
import "../../town/townOverlay.css";
import "./play.css";

/** How a shortcut reads on this platform, or null when it was taken off. */
export function usePlayKeyText() {
  const { preset, platform } = useShortcutPreferences();
  return (id: PlayAction["shortcut"]) => {
    const key = preset.bindings[id][0];
    return key ? formatShortcut(key, platform).replace("Delete", "Del") : null;
  };
}

type PlayCardAnswer = {
  open: boolean;
  /** It waits on something World can't read as a question. */
  unreadable: boolean;
  /** The question is still being read. */
  reading: boolean;
  question: PlayQuestion | null;
  marked: number | null;
  text: string;
  wantsText: boolean;
  ready: boolean;
  sending: boolean;
  notice: string;
  mark(number: number, byPointer: boolean): void;
  type(text: string): void;
  send(): void;
  cancel(): void;
};

type Props = {
  phone: boolean;
  /** One row: its building is open round it. */
  small?: boolean;
  /** Hidden, in its place, while a window it opened is up. */
  under: boolean;
  name: string;
  /** Its state in a word, and where it is. */
  state: string;
  status: string;
  where: string;
  /** Its context and fuel bars. */
  bars?: ReactNode;
  actions: readonly PlayAction[];
  answer: PlayCardAnswer;
  /** What a second press confirms, such as the bin; null when nothing waits. */
  confirm: { text: string; label: string; run(): void; cancel(): void } | null;
  /** The key to use next time, after a press on a button. */
  hint: { label: string; key: string } | null;
  onAction(action: PlayAction, byPointer: boolean): void;
  /** The phone sheet's Next. */
  onNext(): void;
  onClose(): void;
};

/** The phone's row; the others are behind More. */
const PHONE: readonly PlayActionId[] = ["answer", "chat", "terminal", "move"];

export function PlayCard(props: Props) {
  const { phone, name, state, status, where, actions, answer, confirm } = props;
  const keyText = usePlayKeyText();
  const [more, setMore] = useState(false);
  // Another selection starts with its own first row.
  useEffect(() => setMore(false), [name]);
  const shown = phone && !more ? PHONE : actions.map(({ id }) => id);
  const small = !!props.small && !answer.open && !confirm;
  const button = (action: PlayAction) => (
    <PlayButton
      key={action.id}
      action={action}
      keyText={phone ? null : keyText(action.shortcut)}
      onPress={(byPointer) => props.onAction(action, byPointer)}
    />
  );
  // The open building's Open is done; what can't run now keeps its place in
  // the full card, and says why on its key.
  const row = actions.filter(({ id, why }) => !why && id !== "chat");
  const next = (
    <button
      type="button"
      className="play-button is-next"
      onClick={props.onNext}
    >
      Next
    </button>
  );
  return (
    <section
      className={`play-card${phone ? " is-phone" : ""}${small ? " is-small" : ""}`}
      data-status={status}
      data-under={props.under || undefined}
      tabIndex={-1}
      aria-label={`${name}, ${state}`}
    >
      <header className="play-card-head">
        <span className="play-card-state" data-status={status} aria-hidden />
        <div>
          <b>{name}</b>
          <small>
            {state}
            {where ? ` · ${where}` : ""}
          </small>
        </div>
        {props.bars}
        {small && row.length + (phone ? 1 : 0) ? (
          <div
            className="play-card-row"
            role="group"
            aria-label={`What to do with ${name}`}
          >
            {row.map(button)}
            {phone ? next : null}
          </div>
        ) : null}
        <button
          type="button"
          className="play-card-close"
          aria-label="Clear the selection"
          onClick={props.onClose}
        >
          ×
        </button>
      </header>
      {small ? null : answer.question && !confirm ? (
        <PlayAnswer answer={answer} phone={phone} />
      ) : answer.open && !confirm ? (
        <p className="play-card-note" role="status">
          {answer.reading
            ? "Reading its question…"
            : answer.unreadable
              ? "World can't read its question. Answer it in its terminal."
              : "It isn't asking now"}
        </p>
      ) : null}
      {confirm ? (
        <div
          className="play-card-confirm"
          role="alertdialog"
          aria-label={confirm.text}
        >
          <p>{confirm.text}</p>
          <button type="button" className="is-danger" onClick={confirm.run}>
            {confirm.label}
            {phone ? null : <kbd aria-hidden="true">Enter</kbd>}
          </button>
          <button type="button" onClick={confirm.cancel}>
            Keep
            {phone ? null : <kbd aria-hidden="true">Esc</kbd>}
          </button>
        </div>
      ) : null}
      {small ? null : (
        <div
          className="play-card-grid"
          role="group"
          aria-label={`What to do with ${name}`}
        >
          {phone && !more ? (
            <>
              {actions
                .filter(({ id }) => shown.includes(id))
                .slice(0, 2)
                .map(button)}
              {next}
              {actions
                .filter(({ id }) => shown.includes(id))
                .slice(2)
                .map(button)}
              <button
                type="button"
                className="play-button"
                aria-expanded={false}
                onClick={() => setMore(true)}
              >
                More
              </button>
            </>
          ) : (
            actions.map(button)
          )}
        </div>
      )}
      {props.hint && !phone ? (
        <p className="play-card-hint" role="status">
          Next time: <kbd>{props.hint.key}</kbd> {props.hint.label}
        </p>
      ) : null}
    </section>
  );
}

function PlayButton({
  action,
  keyText,
  onPress,
}: {
  action: PlayAction;
  keyText: string | null;
  onPress(byPointer: boolean): void;
}) {
  const why = useId();
  // Dimmed, not `disabled`: it keeps its place in the focus order and a
  // press on it says why, on a phone too, where nothing hovers.
  return (
    <button
      type="button"
      className="play-button"
      data-action={action.id}
      aria-disabled={action.why !== null}
      aria-describedby={action.why ? why : undefined}
      aria-keyshortcuts={keyText ?? undefined}
      title={action.why ?? undefined}
      onClick={(event) => onPress(event.detail > 0)}
    >
      <span>{action.label}</span>
      {keyText ? <kbd aria-hidden="true">{keyText}</kbd> : null}
      {action.why ? (
        <span id={why} hidden>
          {action.why}
        </span>
      ) : null}
    </button>
  );
}

function PlayAnswer({
  answer,
  phone,
}: {
  answer: PlayCardAnswer;
  phone: boolean;
}) {
  const question = answer.question!;
  const input = useRef<HTMLInputElement>(null);
  const typing = answer.open && answer.wantsText;
  useEffect(() => {
    if (typing) input.current?.focus({ preventScroll: true });
  }, [typing]);
  return (
    <div className="play-answer">
      <p className="play-answer-question">{question.text}</p>
      {!answer.open ? null : question.elsewhere ? (
        <p className="play-card-note">{question.elsewhere}</p>
      ) : (
        <>
          {question.choices.length ? (
            <div
              className="play-answer-choices"
              role="radiogroup"
              aria-label="Answers"
            >
              {question.choices.map((choice) => (
                <button
                  key={choice.number}
                  type="button"
                  role="radio"
                  aria-checked={answer.marked === choice.number}
                  title={choice.description}
                  onClick={(event) =>
                    answer.mark(choice.number, event.detail > 0)
                  }
                >
                  {phone ? null : <kbd aria-hidden="true">{choice.number}</kbd>}
                  <span>{choice.label}</span>
                </button>
              ))}
            </div>
          ) : null}
          {answer.wantsText ? (
            <input
              ref={input}
              type="text"
              aria-label="Your answer"
              value={answer.text}
              onChange={(event) => answer.type(event.target.value)}
              onKeyDown={(event) => {
                // An Enter that ends a composition is the input method's.
                if (event.key !== "Enter" || event.nativeEvent.isComposing)
                  return;
                event.preventDefault();
                if (!event.repeat) answer.send();
              }}
            />
          ) : null}
          <div className="play-answer-send">
            <button
              type="button"
              aria-disabled={!answer.ready || answer.sending}
              onClick={answer.send}
            >
              {answer.sending ? "Sending…" : "Send"}
              {phone ? null : <kbd aria-hidden="true">Enter</kbd>}
            </button>
            <button type="button" onClick={answer.cancel}>
              Cancel
            </button>
          </div>
        </>
      )}
      {answer.notice ? (
        <p className="play-card-note is-error" role="alert">
          {answer.notice}
        </p>
      ) : null}
    </div>
  );
}
