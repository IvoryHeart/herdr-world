import { useState } from "react";
import { Field } from "./CopyInParts";
import {
  checkNewTask,
  EMPTY_NEW_TASK,
  type NewTaskDraft,
} from "./shareTaskForm";
import type { NewShareTask } from "./shareTaskCommands";

/**
 * New task: a title, an optional description and the repository folder copied
 * into the container, from which World makes the task's own branch and
 * worktree. What is typed stays here until it is sent.
 */
export function ShareTaskNew({
  busy,
  onCreate,
}: {
  busy: boolean;
  /** Sends the task; answers why it was refused, or null. */
  onCreate: (task: NewShareTask) => Promise<string | null>;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<NewTaskDraft>(EMPTY_NEW_TASK);
  const [touched, setTouched] = useState(false);
  const checked = checkNewTask(draft);
  const problems = touched && "problems" in checked ? checked.problems : {};
  if (!open)
    return (
      <button
        type="button"
        className="ghost"
        disabled={busy}
        onClick={() => setOpen(true)}
      >
        New task…
      </button>
    );
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (busy || !("task" in checked)) return;
    const failure = await onCreate(checked.task);
    if (failure === null) {
      setDraft(EMPTY_NEW_TASK);
      setTouched(false);
      setOpen(false);
    }
  };
  return (
    <form
      className="world-share-new"
      aria-label="New shared task"
      onSubmit={(event) => void submit(event)}
    >
      <Field
        label="Task title"
        value={draft.title}
        placeholder="Fix the login form"
        problem={problems.title}
        disabled={busy}
        onChange={(title) => setDraft((now) => ({ ...now, title }))}
      />
      <Field
        label="Repository folder"
        value={draft.repository}
        placeholder="app"
        problem={problems.repository}
        disabled={busy}
        onChange={(repository) => setDraft((now) => ({ ...now, repository }))}
      />
      <label className="form-field">
        <span>Description (optional)</span>
        <textarea
          aria-label="Task description"
          rows={3}
          value={draft.body}
          disabled={busy}
          onChange={(event) =>
            setDraft((now) => ({ ...now, body: event.target.value }))
          }
        />
        {problems.body ? (
          <small className="modal-error" role="alert">
            {problems.body}
          </small>
        ) : null}
      </label>
      <span className="world-share-actions">
        <button type="submit" disabled={busy}>
          Create task
        </button>
        <button
          type="button"
          className="ghost"
          disabled={busy}
          onClick={() => setOpen(false)}
        >
          Cancel
        </button>
      </span>
    </form>
  );
}
