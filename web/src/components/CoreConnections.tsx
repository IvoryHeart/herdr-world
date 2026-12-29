import { CircleAlert, X } from "lucide-react";
import { useState } from "react";
import { suggestConnectionId } from "../connectionProfiles";
import { coreFixtureScenario } from "../coreFixture";
import { useStoreSelector } from "../store";
import {
  coreInstallHosts,
  type CoreInstallHost,
  hostKey,
} from "../coreInstall";
import { CoreInstallPanel } from "./CoreInstall";
import {
  type CoreConnectionSummary,
  type CoreProfileDraft,
  coreConnectionStatus,
  coreProfilePayload,
  coreTerminalLabel,
  lingerCommand,
} from "../coreConnections";

type Feedback = { kind: "success" | "error"; message: string } | null;
const LISTED = 8;

/** Add a herdr-core connection. World reads core.lock; it never starts core. */
export function CoreProfileForm({
  pending,
  feedback,
  onCancel,
  onSave,
  onTest,
  onInvalid,
}: {
  pending: string | null;
  feedback: Feedback;
  onCancel: () => void;
  onSave: (profile: unknown) => void;
  onTest: (profile: unknown) => void;
  onInvalid: (message: string) => void;
}) {
  const [draft, setDraft] = useState<CoreProfileDraft>({
    id: "",
    label: "",
    where: "local",
    sshDestination: "",
    session: "default",
    stateDir: "",
    autoConnect: true,
  });
  const [idWasEdited, setIdWasEdited] = useState(false);
  const update = <K extends keyof CoreProfileDraft>(
    key: K,
    value: CoreProfileDraft[K],
  ) => setDraft((current) => ({ ...current, [key]: value }));
  const payload = (act: (profile: unknown) => void) => {
    try {
      act(coreProfilePayload(draft));
    } catch (error) {
      onInvalid((error as Error).message);
    }
  };
  return (
    <form
      aria-busy={!!pending}
      onSubmit={(event) => {
        event.preventDefault();
        payload(onSave);
      }}
    >
      <div className="modal-head">
        <div>
          <h2 id="connection-profile-form-title">Add herdr-core connection</h2>
          <p>
            Watch a herdr-core that is already running. World never starts one.
          </p>
        </div>
        <button
          type="button"
          className="icon-button"
          onClick={onCancel}
          aria-label="Back"
          disabled={!!pending}
        >
          <X size={16} />
        </button>
      </div>
      <label className="form-field">
        <span>Label</span>
        <input
          autoFocus
          data-initial-focus
          value={draft.label}
          maxLength={80}
          onChange={(event) => {
            const label = event.target.value;
            setDraft((current) => ({
              ...current,
              label,
              id: idWasEdited ? current.id : suggestConnectionId(label),
            }));
          }}
          placeholder="Workstation core"
        />
      </label>
      <label className="form-field">
        <span>Connection ID</span>
        <input
          value={draft.id}
          maxLength={128}
          onChange={(event) => {
            setIdWasEdited(true);
            update("id", event.target.value);
          }}
          placeholder="workstation-core"
          autoCapitalize="none"
          spellCheck={false}
        />
      </label>
      <fieldset className="form-field">
        <span>Where core runs</span>
        <label className="connection-profile-checkbox">
          <input
            type="radio"
            name="core-where"
            checked={draft.where === "local"}
            onChange={() => update("where", "local")}
          />
          This computer
        </label>
        <label className="connection-profile-checkbox">
          <input
            type="radio"
            name="core-where"
            checked={draft.where === "ssh"}
            onChange={() => update("where", "ssh")}
          />
          A Unix host over SSH
        </label>
        <label className="connection-profile-checkbox">
          <input
            type="radio"
            name="core-where"
            checked={draft.where === "windows"}
            onChange={() => update("where", "windows")}
          />
          A Windows host over SSH
        </label>
      </fieldset>
      {draft.where !== "local" ? (
        <label className="form-field">
          <span>OpenSSH destination</span>
          <input
            value={draft.sshDestination}
            onChange={(event) => update("sshDestination", event.target.value)}
            placeholder="alias or user@host.example"
            autoCapitalize="none"
            spellCheck={false}
          />
        </label>
      ) : null}
      <label className="form-field">
        <span>Core session</span>
        <input
          value={draft.session}
          maxLength={64}
          onChange={(event) => update("session", event.target.value)}
          placeholder="default"
          autoCapitalize="none"
          spellCheck={false}
        />
      </label>
      <label className="form-field">
        <span>State directory (optional)</span>
        <input
          value={draft.stateDir}
          onChange={(event) => update("stateDir", event.target.value)}
          placeholder={
            draft.where === "windows"
              ? "%LOCALAPPDATA%\\herdr-core\\<session> when empty"
              : "~/.local/state/herdr-core/<session> when empty"
          }
          autoCapitalize="none"
          spellCheck={false}
        />
      </label>
      <label className="connection-profile-checkbox">
        <input
          type="checkbox"
          checked={draft.autoConnect}
          onChange={(event) => update("autoConnect", event.target.checked)}
        />
        Connect automatically when Herdr World starts
      </label>
      <p className="connection-profile-security-note">
        {draft.where === "windows"
          ? "World reads core.lock with a fixed PowerShell script, then relays core's named pipe over SSH on every attempt. It runs no program there, so a core that is not running stays unavailable until you start it."
          : "World reads core.lock and connects to that socket on every attempt. A core that is not running stays unavailable until you start it."}
      </p>
      {feedback ? (
        <div
          role={feedback.kind === "error" ? "alert" : "status"}
          aria-live="polite"
          className={
            feedback.kind === "error" ? "modal-error" : "modal-message"
          }
        >
          {feedback.message}
        </div>
      ) : null}
      <div className="modal-actions">
        <button
          type="button"
          onClick={() => payload(onTest)}
          disabled={!!pending}
        >
          {pending === "test-form" ? "Testing..." : "Test connection"}
        </button>
        <button type="button" onClick={onCancel} disabled={!!pending}>
          Cancel
        </button>
        <button type="submit" disabled={!!pending}>
          {pending === "save" ? "Saving..." : "Add connection"}
        </button>
      </div>
    </form>
  );
}

/** herdr-core connections with their live or stale observation. */
export function CoreConnectionCards({
  connections,
  pending,
  act,
  onRemove,
}: {
  connections: CoreConnectionSummary[];
  pending: string | null;
  act: (key: string, method: string, id: string, success: string) => void;
  onRemove: (connection: CoreConnectionSummary) => void;
}) {
  const [installing, setInstalling] = useState<string | null>(null);
  return (
    <>
      {connections.map((connection) => {
        const observed = connection.observation;
        const live = connection.state === "ready";
        const listed = observed?.terminals.filter((t) => !t.remote) ?? [];
        return (
          <section
            className="connection-manager-card"
            key={connection.id}
            data-core-connection={connection.id}
          >
            <div className="connection-manager-card-head">
              <span
                className={`connection-runtime-dot connection-runtime-${
                  live && observed?.state === "live"
                    ? "ready"
                    : connection.state === "ready"
                      ? "reconnecting"
                      : connection.state
                }`}
              />
              <div>
                <strong>{connection.label}</strong>
                <span>
                  herdr-core ·{" "}
                  {connection.type === "ssh"
                    ? `${connection.ssh_destination}${
                        connection.remote_platform === "windows"
                          ? " (Windows)"
                          : ""
                      }`
                    : "this computer"}
                </span>
              </div>
              <div className="connection-profile-badges">
                <span>{coreConnectionStatus(connection)}</span>
              </div>
            </div>
            <div className="connection-profile-paths">
              <code>Session: {connection.core_session}</code>
              <code>
                State: {connection.core_state_dir || "default for the session"}
              </code>
              {observed?.core ? (
                <code title={observed.core.id}>
                  Core: {observed.core.name} · pid {observed.core.pid}
                </code>
              ) : null}
            </div>
            {listed.length > 0 ? (
              <ul
                className="connection-core-terminals"
                aria-label={`${connection.label} terminals${
                  observed?.state === "stale" ? " (stale)" : ""
                }`}
              >
                {listed.slice(0, LISTED).map((terminal) => (
                  <li key={terminal.address}>
                    <code>{coreTerminalLabel(terminal)}</code>
                  </li>
                ))}
                {listed.length > LISTED ? (
                  <li>and {listed.length - LISTED} more</li>
                ) : null}
              </ul>
            ) : null}
            {connection.error?.message ? (
              <div className="connection-profile-error">
                <CircleAlert size={13} /> {connection.error.message}
              </div>
            ) : null}
            {installing === connection.id ? (
              <CoreInstallPanel
                host={
                  connection.type === "ssh"
                    ? {
                        type: "ssh",
                        destination: connection.ssh_destination ?? "",
                      }
                    : { type: "local" }
                }
                connection={{
                  id: connection.id,
                  session: connection.core_session,
                }}
                onClose={() => setInstalling(null)}
              />
            ) : null}
            {observed?.stops_at_logout ? (
              <div className="connection-core-logout" role="note">
                <span>
                  <CircleAlert size={13} /> Programs on{" "}
                  {connection.type === "ssh"
                    ? connection.ssh_destination
                    : "this computer"}{" "}
                  stop when your last login there ends. To keep them running,
                  run this there once:
                </span>
                <code>
                  {lingerCommand(observed.stops_at_logout.linger_user)}
                </code>
              </div>
            ) : null}
            {observed && observed.unknown_events.length > 0 ? (
              <div className="connection-profile-policy">
                Newer core events not shown yet:{" "}
                {observed.unknown_events.join(", ")}
              </div>
            ) : null}
            <div className="connection-profile-actions">
              <button
                type="button"
                disabled={!!pending}
                onClick={() =>
                  act(
                    `test-${connection.id}`,
                    "connections.test",
                    connection.id,
                    "Core answered.",
                  )
                }
              >
                {pending === `test-${connection.id}` ? "Testing..." : "Test"}
              </button>
              {connection.state === "error" ||
              connection.state === "reconnecting" ? (
                // Try it now and reset the backoff (#1869).
                <button
                  type="button"
                  disabled={!!pending}
                  onClick={() =>
                    act(
                      `try-${connection.id}`,
                      "connections.reconnect_host",
                      connection.id,
                      "Trying it now.",
                    )
                  }
                >
                  Reconnect
                </button>
              ) : null}
              {connection.state === "disconnected" ? (
                <button
                  type="button"
                  disabled={!!pending}
                  onClick={() =>
                    act(
                      `connect-${connection.id}`,
                      "connections.connect",
                      connection.id,
                      "Connection started.",
                    )
                  }
                >
                  Connect
                </button>
              ) : connection.state === "error" ? null : (
                <button
                  type="button"
                  disabled={!!pending}
                  onClick={() =>
                    act(
                      `disconnect-${connection.id}`,
                      "connections.disconnect",
                      connection.id,
                      "Disconnected.",
                    )
                  }
                >
                  Disconnect
                </button>
              )}
              {live && observed?.state === "live" ? (
                <button
                  type="button"
                  disabled={!!pending}
                  data-help="world.core-layout"
                  title="Adds World's own rooms and desks that Herdr's shared layout lacks. Nothing is removed or renamed."
                  onClick={() =>
                    act(
                      `import-layout-${connection.id}`,
                      "connections.core_import_layout",
                      connection.id,
                      "Legacy layout published.",
                    )
                  }
                >
                  {pending === `import-layout-${connection.id}`
                    ? "Publishing..."
                    : "Publish legacy layout"}
                </button>
              ) : null}
              {offersInstall(connection) && installing !== connection.id ? (
                <button
                  type="button"
                  disabled={!!pending || !!installing}
                  onClick={() => setInstalling(connection.id)}
                >
                  Install herdr-core…
                </button>
              ) : null}
              {connection.read_only ? null : (
                <button
                  type="button"
                  disabled={!!pending}
                  onClick={() => onRemove(connection)}
                >
                  Remove
                </button>
              )}
            </div>
          </section>
        );
      })}
      <CoreInstallHosts cores={connections} disabled={!!pending} />
    </>
  );
}

/**
 * A connection that found no running core on a Unix host offers to install
 * or start it there. Connecting itself never installs or starts core.
 */
function offersInstall(connection: CoreConnectionSummary) {
  return (
    connection.remote_platform !== "windows" &&
    connection.id !== CORE_FIXTURE_ID &&
    connection.state !== "ready" &&
    connection.state !== "disconnected" &&
    !!connection.error
  );
}
const CORE_FIXTURE_ID = "core-fixture";

/** The `?coreFixture` testing switch: drive the stand-in core. */
export function CoreFixturePanel({
  pending,
  run,
}: {
  pending: string | null;
  run: (
    action:
      | "start"
      | "kill"
      | "remove"
      | "pane"
      | "turn"
      | "unread"
      | "pin"
      | "replace"
      | "lose-reply"
      | "logout"
      | "arm-layout-conflict"
      | "rename-space"
      | "move-scout"
      | "crew-arrive"
      | "crew-leave",
    success: string,
  ) => void;
}) {
  return (
    <section className="connection-manager-card" data-core-fixture>
      <div className="connection-manager-card-head">
        <div>
          <strong>Fixture core (testing)</strong>
          <span>
            {coreFixtureScenario() === "migration"
              ? "Migration scenario: no shared document until you click Publish legacy layout on the fixture core's card. Crew desks and legacy rooms are imported without restarting programs. "
              : coreFixtureScenario() === "layout-conflict"
                ? "Conflict scenario: the next layout edit races an editor renaming infra. Both edits must survive. "
                : coreFixtureScenario() === "alphabet"
                  ? "Alphabet scenario: reviewer is t1b, after t19. "
                  : coreFixtureScenario() === "first-run"
                    ? "First-run scenario: checks that a fresh World discovers only core and saves it as the default. "
                    : coreFixtureScenario() === "headless"
                      ? "Headless scenario: builder (codex exec) and reviewer (claude -p) expose synthetic conversations through real open files. "
                      : coreFixtureScenario() === "no-layout-windows"
                        ? "Windows no-layout scenario: crew-1 uses a drive path and crew-2 a UNC share, in separate folder rooms despite matching crew labels. "
                        : coreFixtureScenario() === "no-layout"
                          ? "No-layout scenario: Herdr's shared layout is absent, so rooms are working folders; both crew agents carry the same crew labels. "
                          : ""}
            A stand-in herdr-core inside this World service with synthetic
            agents and shells, placed by Herdr's shared app layout. Nothing is
            installed; the headless scenario runs only disposable transcript
            holders. Its placed agents have a desktop-app pane at 96×28; the
            reviewer's pane can be resized or closed below.
          </span>
        </div>
      </div>
      <div className="connection-profile-actions">
        <button
          type="button"
          disabled={!!pending}
          onClick={() =>
            run(
              "start",
              coreFixtureScenario() === "first-run"
                ? "Core-only first run discovered and saved core-local. Fixture core is running."
                : "Fixture core is running.",
            )
          }
        >
          Start fixture core
        </button>
        <button
          type="button"
          disabled={!!pending}
          onClick={() =>
            run(
              "replace",
              "Reviewer was replaced with a shell. Its open Chat must refuse sending.",
            )
          }
        >
          Replace reviewer with shell
        </button>
        <button
          type="button"
          disabled={!!pending}
          onClick={() =>
            run(
              "lose-reply",
              "The next input loses its reply. Expect Uncertain; it will not retry.",
            )
          }
        >
          Lose next input reply
        </button>
        <button
          type="button"
          disabled={!!pending}
          onClick={() =>
            run(
              "logout",
              "Fixture core's logout report changed. Its card updates within 10 seconds.",
            )
          }
        >
          Toggle stops at logout
        </button>
        <button
          type="button"
          disabled={!!pending}
          onClick={() => run("kill", "Fixture core was killed.")}
        >
          Kill fixture core
        </button>
        <button
          type="button"
          disabled={!!pending}
          onClick={() => run("pane", "The reviewer's app pane changed size.")}
        >
          Resize reviewer's app pane
        </button>
        <button
          type="button"
          disabled={!!pending}
          onClick={() => run("remove", "Fixture core removed.")}
        >
          Remove fixture
        </button>
      </div>
      <span>
        Scout's seen and pin are shared with Herdr's apps. These stand in for a
        person using the phone or desktop app:
      </span>
      <div className="connection-profile-actions">
        <button
          type="button"
          disabled={!!pending}
          onClick={() =>
            run(
              "arm-layout-conflict",
              "The next layout edit will race another editor; Infra edited elsewhere must survive.",
            )
          }
        >
          Race next layout edit
        </button>
        <button
          type="button"
          disabled={!!pending}
          onClick={() =>
            run("turn", "Scout is working; it finishes in about 3 seconds.")
          }
        >
          Scout: finish another turn
        </button>
        <button
          type="button"
          disabled={!!pending}
          onClick={() => run("unread", "Another app marked scout unread.")}
        >
          Another app: mark scout unread
        </button>
        <button
          type="button"
          disabled={!!pending}
          onClick={() => run("pin", "Another app pinned or unpinned scout.")}
        >
          Another app: pin or unpin scout
        </button>
      </div>
      <span>
        Herdr's app edits its shared layout while World stays connected:
      </span>
      <div className="connection-profile-actions">
        <button
          type="button"
          disabled={!!pending}
          onClick={() =>
            run("rename-space", "Herdr's app renamed the web space.")
          }
        >
          Herdr app: rename web space
        </button>
        <button
          type="button"
          disabled={!!pending}
          onClick={() =>
            run("move-scout", "Herdr's app moved scout to another space.")
          }
        >
          Herdr app: move scout
        </button>
      </div>
      <span>
        Core itself adds or removes a crew desk, as a dispatcher would:
      </span>
      <div className="connection-profile-actions">
        <button
          type="button"
          disabled={!!pending}
          onClick={() =>
            run("crew-arrive", "Core added a desk labelled for Crew.")
          }
        >
          Core: add a crew desk
        </button>
        <button
          type="button"
          disabled={!!pending}
          onClick={() => run("crew-leave", "Core removed a crew desk.")}
        >
          Core: remove a crew desk
        </button>
      </div>
    </section>
  );
}

/** Manage connections: each host that could take herdr-core. */
function CoreInstallHosts({
  cores,
  disabled,
}: {
  cores: Parameters<typeof coreInstallHosts>[1];
  disabled: boolean;
}) {
  const connections = useStoreSelector((snapshot) => snapshot.connections);
  const [open, setOpen] = useState<CoreInstallHost | null>(null);
  const hosts = coreInstallHosts(connections, cores);
  // A host that just got a ready core keeps its panel until it is closed.
  if (open && !hosts.some((host) => hostKey(host) === hostKey(open)))
    hosts.push(open);
  return (
    <section
      className="connection-manager-card core-install-hosts"
      aria-label="Install herdr-core"
    >
      <div className="connection-manager-card-head">
        <div>
          <strong>herdr-core</strong>
          <span>
            Install herdr-core where it is missing, or start an installed one.
            World asks first and never replaces a runtime.
          </span>
        </div>
      </div>
      <ul className="core-install-host-list">
        {hosts.map((host) => (
          <li key={hostKey(host)}>
            <span>
              {host.type === "local" ? "This computer" : host.destination}
            </span>
            {open && hostKey(open) === hostKey(host) ? (
              <CoreInstallPanel host={host} onClose={() => setOpen(null)} />
            ) : (
              <button
                type="button"
                disabled={disabled || !!open}
                onClick={() => setOpen(host)}
              >
                Install herdr-core…
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
