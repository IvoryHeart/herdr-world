import { useState } from "react";
import { harnessName } from "../../../../shared/harnessLabels";
import { openSettings } from "../../settings/host";
import type { ContainersClient } from "./containersClient";
import type { ShareRunCommands } from "./shareRunCommands";
import { type RunWay, runLabel } from "./shareRunModel";
import { ShareModal } from "./ShareModal";
import type { ShareTasksTarget } from "./shareTaskRowsModel";
import { type ReadToken, useHarnessToken } from "./useHarnessToken";
import { useRunHarnesses } from "./useRunHarnesses";

/** A room of the shared container, to start the run's terminal in. */
export type RunRoom = { id: string; name: string };

/** What the dialog needs to start a run on a task. */
export type RunPorts = {
  commands: ShareRunCommands;
  client: ContainersClient;
  readToken: ReadToken;
};

/**
 * Start an agent on a task, or help with it: the harness (only those World
 * marks supported in a shared container), the prompt (the task's title and
 * description to begin with) and the room. The run starts headless with this
 * World's own token; whatever the service refuses is shown in its words,
 * with the way to fix a missing token.
 *
 * The run goes only to what the person reviewed: the container and its
 * generation when the dialog opened, and the room they chose. A restarted
 * container, a task that went or a room that went asks for a fresh choice
 * (the prompt is kept). While the start is on its way the dialog does not
 * close, so its outcome, uncertain included, is always seen.
 */
export function ShareRunDialog({
  task,
  way,
  target,
  current = target,
  taskListed = true,
  rooms,
  ports,
  onClose,
}: {
  task: { id: string; title: string; prompt: string };
  way: RunWay;
  /** The container and generation the dialog was opened on. */
  target: ShareTasksTarget;
  /** The container and generation World publishes now. */
  current?: ShareTasksTarget;
  /** Whether World still lists the task. */
  taskListed?: boolean;
  rooms: readonly RunRoom[];
  ports: RunPorts;
  onClose: () => void;
}) {
  const harnesses = useRunHarnesses(ports.client);
  const [chosen, setChosen] = useState("");
  const [prompt, setPrompt] = useState(task.prompt);
  const [room, setRoom] = useState(() => rooms[0]?.id ?? "");
  const [reviewed, setReviewed] = useState(target);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [started, setStarted] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const supported = harnesses.state === "ready" ? harnesses.supported : [];
  const roomGone = room !== "" && !rooms.some(({ id }) => id === room);
  const roomChosen = room !== "" && !roomGone;
  const restarted =
    reviewed.connection_id !== current.connection_id ||
    reviewed.generation !== current.generation;
  const kind = supported.includes(chosen) ? chosen : (supported[0] ?? "");
  const token = useHarnessToken(kind, ports.readToken);
  const title = way === "help" ? "Help with this" : "Start agent";
  const ready =
    kind !== "" &&
    roomChosen &&
    !restarted &&
    taskListed &&
    prompt.trim() !== "";
  // Nothing closes the dialog while World has not answered.
  const dismiss = () => {
    if (!busy) onClose();
  };

  const submit = async () => {
    if (!ready || busy || token.set === false) return;
    setBusy(true);
    setFailure(null);
    const sent = await ports.commands.start(reviewed, task, {
      workspaceId: room,
      kind,
      label: runLabel(task.title),
      prompt,
      help: way === "help",
    });
    setBusy(false);
    if ("why" in sent) {
      setFailure(sent.why);
      return token.recheck();
    }
    const { outcome } = sent;
    if (outcome.note) setNote(outcome.note);
    if (outcome.status === "failed") {
      setFailure(outcome.message ?? "The run did not start.");
      return token.recheck();
    }
    setStarted(
      outcome.status === "uncertain"
        ? (outcome.message ??
            "World could not tell whether the run started. Look at the task before starting another.")
        : "The agent is running in the task's worktree.",
    );
  };

  if (started !== null)
    return (
      <ShareModal
        title={title}
        onClose={dismiss}
        actions={
          <button type="button" onClick={onClose}>
            Done
          </button>
        }
      >
        <p className="share-note" role="status">
          {started}
        </p>
        {note ? <p className="share-note">{note}</p> : null}
      </ShareModal>
    );
  return (
    <ShareModal
      title={title}
      failure={failure}
      onSubmit={() => void submit()}
      onClose={dismiss}
      actions={
        <>
          <button
            type="button"
            className="ghost"
            disabled={busy}
            onClick={dismiss}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !ready || token.set === false}
          >
            {way === "help" ? "Help with this" : "Start agent"}
          </button>
        </>
      }
    >
      <p className="share-note">
        {way === "help"
          ? `You help with “${task.title}”: the run is recorded as help, on your own token.`
          : `Runs on “${task.title}” on its own copy of the project (its own branch), so it changes no one else's files. It works in the background, on your own token.`}
      </p>
      <p className="share-warning" role="note">
        Everyone in this share logs in as the same account, so they can watch
        this run and use it while it goes on.
      </p>
      {busy ? (
        <p className="share-note" role="status">
          Starting… This stays open until World answers.
        </p>
      ) : null}
      {!taskListed ? (
        <p className="modal-error" role="alert">
          This task is no longer listed, so nothing will start on it.
        </p>
      ) : restarted ? (
        <p className="share-warning" role="alert" data-field="target">
          The container restarted since you opened this. Your prompt is kept;
          start on the container as it is now?{" "}
          <button
            type="button"
            className="ghost"
            onClick={() => setReviewed(current)}
          >
            Use the restarted container
          </button>
        </p>
      ) : null}
      <HarnessChoice
        harnesses={harnesses}
        supported={supported}
        kind={kind}
        disabled={busy}
        onChoose={setChosen}
      />
      {kind !== "" && token.set === false ? (
        <p className="share-warning" role="alert" data-field="token">
          You have no {harnessName(kind)} token in your Vault, and a shared
          container runs only on the token of the person who starts the run. Add
          it in the Vault, then start again.{" "}
          <button
            type="button"
            className="ghost"
            onClick={() => openSettings("integrations.vault")}
          >
            Open Vault
          </button>
        </p>
      ) : null}
      {rooms.length > 1 || (rooms.length > 0 && !roomChosen) ? (
        <label className="form-field" data-field="room">
          <span>Room</span>
          <select
            aria-label="Room"
            value={roomChosen ? room : ""}
            disabled={busy}
            onChange={(event) => setRoom(event.target.value)}
          >
            {roomChosen ? null : (
              <option value="" disabled>
                Choose a room
              </option>
            )}
            {rooms.map((each) => (
              <option key={each.id} value={each.id}>
                {each.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {roomGone && rooms.length ? (
        <p className="modal-error" role="alert">
          The room you chose is gone. Choose another.
        </p>
      ) : null}
      {rooms.length === 0 ? (
        <p className="modal-error" role="alert">
          This container has no room yet. Make a room in it first, then start
          the run there.
        </p>
      ) : null}
      <label className="form-field" data-field="prompt">
        <span>What the agent is asked to do</span>
        <textarea
          aria-label="Prompt"
          rows={6}
          value={prompt}
          disabled={busy}
          onChange={(event) => setPrompt(event.target.value)}
        />
      </label>
    </ShareModal>
  );
}

/** Which harness runs: a choice among the supported, or why there is none. */
function HarnessChoice({
  harnesses,
  supported,
  kind,
  disabled,
  onChoose,
}: {
  harnesses: ReturnType<typeof useRunHarnesses>;
  supported: readonly string[];
  kind: string;
  disabled: boolean;
  onChoose: (id: string) => void;
}) {
  if (harnesses.state === "loading")
    return <p className="share-note">Reading which agents can run there…</p>;
  if (harnesses.state === "failed")
    return (
      <p className="modal-error" role="alert">
        {harnesses.why}
      </p>
    );
  if (!supported.length)
    return (
      <p className="modal-error" role="alert">
        No agent can run in a shared container yet.
      </p>
    );
  if (supported.length === 1)
    return <p className="share-note">Agent: {harnessName(kind)}</p>;
  return (
    <label className="form-field" data-field="harness">
      <span>Agent</span>
      <select
        aria-label="Agent"
        value={kind}
        disabled={disabled}
        onChange={(event) => onChoose(event.target.value)}
      >
        {supported.map((id) => (
          <option key={id} value={id}>
            {harnessName(id)}
          </option>
        ))}
      </select>
    </label>
  );
}
