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
 */
export function ShareRunDialog({
  task,
  way,
  target,
  rooms,
  ports,
  onClose,
}: {
  task: { id: string; title: string; prompt: string };
  way: RunWay;
  target: ShareTasksTarget;
  rooms: readonly RunRoom[];
  ports: RunPorts;
  onClose: () => void;
}) {
  const harnesses = useRunHarnesses(ports.client);
  const [chosen, setChosen] = useState("");
  const [prompt, setPrompt] = useState(task.prompt);
  const [chosenRoom, setRoom] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [started, setStarted] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const supported = harnesses.state === "ready" ? harnesses.supported : [];
  const room = rooms.some(({ id }) => id === chosenRoom)
    ? chosenRoom
    : (rooms[0]?.id ?? "");
  const kind = supported.includes(chosen) ? chosen : (supported[0] ?? "");
  const token = useHarnessToken(kind, ports.readToken);
  const title = way === "help" ? "Help with this" : "Start agent";
  const ready = kind !== "" && room !== "" && prompt.trim() !== "";

  const submit = async () => {
    if (!ready || busy || token.set === false) return;
    setBusy(true);
    setFailure(null);
    const sent = await ports.commands.start(target, task, {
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
        onClose={onClose}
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
      onClose={onClose}
      actions={
        <>
          <button type="button" className="ghost" onClick={onClose}>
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
          : `Runs on “${task.title}” in its own branch and worktree, headless, on your own token.`}
      </p>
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
          it in Integrations, Vault, then start again.{" "}
          <button
            type="button"
            className="ghost"
            onClick={() => openSettings("integrations.all")}
          >
            Open Integrations
          </button>
        </p>
      ) : null}
      {rooms.length > 1 ? (
        <label className="form-field" data-field="room">
          <span>Room</span>
          <select
            aria-label="Room"
            value={room}
            disabled={busy}
            onChange={(event) => setRoom(event.target.value)}
          >
            {rooms.map((each) => (
              <option key={each.id} value={each.id}>
                {each.name}
              </option>
            ))}
          </select>
        </label>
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
