import { useState, useSyncExternalStore, type ReactNode } from "react";
import { AVATAR_CHOICES } from "../../../shared/appearance";
import { terminalKey } from "../../../shared/relations";
import { TERMINAL_COLOR_NAMES } from "../../../shared/terminalColor";
import { ColorSwatches } from "../components/ColorSwatch";
import { AppearanceAvatar } from "./AppearanceAvatar";
import { worldRuntimeStore } from "./runtimeStore";
import {
  colourThroughWorld,
  lookThroughWorld,
  renameTabThroughWorld,
  statusThroughWorld,
} from "./worldCommands";
import type { ManagedWindowControls } from "./windows/WindowControls";
import "./appearance.css";

export type TerminalAppearanceEditorProps = {
  connectionId: string;
  generation: number;
  tabId: string;
  paneId: string;
  terminalId: string;
  tabTerminals?: readonly string[];
  workspaceIds: readonly string[];
  tabName: string;
  color: NonNullable<ManagedWindowControls["color"]>;
  disabled?: boolean;
  children?: ReactNode;
};
/** Separate native-name and metadata saves keep failures attributable and drafts intact. */
export function TerminalAppearanceEditor(props: TerminalAppearanceEditorProps) {
  const {
    connectionId,
    tabId,
    terminalId,
    tabName,
    color,
    disabled,
    children,
  } = props;
  // The status and avatar World publishes for this agent, and its record.
  const shown = useSyncExternalStore(
    worldRuntimeStore.subscribe,
    () =>
      worldRuntimeStore.get().appearance?.terminals[
        terminalKey({ connection_id: connectionId, terminal_id: terminalId })
      ],
  );
  const agentId = useSyncExternalStore(
    worldRuntimeStore.subscribe,
    () =>
      worldRuntimeStore
        .get()
        .connections.find((each) => each.connectionId === connectionId)
        ?.snapshot?.panes.find((pane) => pane.terminal_id === terminalId)
        ?.agent_id,
  );
  const savedStatus = shown?.status_text ?? "";
  const avatar = shown?.avatar;
  // A draft is null until edited, so a field shows the shared value. Deriving
  // it, rather than copying the value in an effect, keeps a remote change that
  // lands just before a keystroke from overwriting what the keystroke typed.
  const [nameDraft, setNameDraft] = useState<string | null>(null),
    [statusDraft, setStatusDraft] = useState<string | null>(null);
  const name = nameDraft ?? tabName,
    status = statusDraft ?? savedStatus;
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<string | null>(null),
    [notice, setNotice] = useState("");
  const run = async (action: () => Promise<void>, success: string) => {
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await action();
      setNotice(success);
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  /** Through World; a refusal shows here rather than as a notice. */
  const save = async (change: Promise<string | null>) => {
    const failure = await change;
    if (failure) throw new Error(failure);
  };
  const setLook = (id: string | null) =>
      agentId
        ? save(lookThroughWorld(connectionId, agentId, id, true))
        : Promise.reject(new Error("Only an agent has an avatar.")),
    setStatus = (text: string) =>
      save(statusThroughWorld(connectionId, tabId, text, true));
  return (
    <section
      className="terminal-appearance-editor"
      aria-label="Terminal appearance"
    >
      <fieldset disabled={disabled || busy}>
        <legend>Tab appearance</legend>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              // One rename for every view, through World (world-one-object 5.2).
              const refused = await renameTabThroughWorld(
                connectionId,
                tabId,
                name.trim(),
                true,
              );
              if (refused) throw new Error(refused);
              setNameDraft(null);
            }, "Tab name saved");
          }}
        >
          <label>
            Tab name
            <input
              aria-label="Tab name"
              value={name}
              maxLength={100}
              onChange={(event) => setNameDraft(event.target.value)}
            />
          </label>
          <button type="submit" disabled={!name.trim() || nameDraft === null}>
            Save name
          </button>
        </form>
        <ColorSwatches
          label="Terminal colour"
          palette={color.palette}
          current={color.current}
          onColor={(id) => {
            if (
              id !== null &&
              !(TERMINAL_COLOR_NAMES as readonly string[]).includes(id)
            )
              return;
            void run(
              () =>
                save(
                  colourThroughWorld(
                    { kind: "tab", connectionId, tabId },
                    id,
                    true,
                  ),
                ),
              "Tab colour saved",
            );
          }}
        />
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              await setStatus(status);
              setStatusDraft(null);
            }, "Tab status saved");
          }}
        >
          <label>
            Status message
            <input
              aria-label="Tab status message"
              value={status}
              maxLength={160}
              onChange={(event) => setStatusDraft(event.target.value)}
            />
          </label>
          <button type="submit" disabled={statusDraft === null}>
            Save status
          </button>
          <button
            type="button"
            disabled={!savedStatus && !status}
            onClick={() =>
              void run(async () => {
                await setStatus("");
                setStatusDraft(null);
              }, "Tab status reset")
            }
          >
            Clear status
          </button>
        </form>
        <div role="group" aria-label="Pane avatar">
          <strong>Pane avatar</strong>
          <div className="appearance-avatars">
            {AVATAR_CHOICES.map((choice) => (
              <button
                type="button"
                key={choice.id}
                aria-label={`Avatar ${choice.name}`}
                aria-pressed={avatar === choice.id}
                onClick={() =>
                  void run(() => setLook(choice.id), "Pane avatar saved")
                }
              >
                <AppearanceAvatar id={choice.id} />
                <span>{choice.name}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={!avatar}
            onClick={() => void run(() => setLook(null), "Pane avatar reset")}
          >
            Default avatar
          </button>
        </div>
        {children}
      </fieldset>
      {disabled ? (
        <p>Appearance is unavailable while this terminal is stale.</p>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}
      {notice ? <p role="status">{notice}</p> : null}
    </section>
  );
}
