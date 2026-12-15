import { Container, Play, RefreshCw, Square, Trash2 } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { CONTAINER_ENGINE_LABELS } from "../../../../shared/containerEngine";
import { SHARE_NETWORK_WORDS } from "../../../../shared/containerShare";
import {
  type RetainedVolume,
  retainedDisposal,
  SHARE_CONTAINER_STATE_LABELS,
} from "../../../../shared/shareContainers";
import { ConfirmDialog } from "../../components/ModalDialogs";
import { containerEngineControl } from "../containerEngine";
import { CopyInDialog } from "./CopyInDialog";
import {
  bridgeContainersClient,
  type ContainersClient,
} from "./containersClient";
import type { SharedContainer } from "./containersReply";
import { ImageBuild } from "./ImageBuild";
import { ShareDialog } from "./ShareDialog";
import { SharesSection } from "./SharesSection";
import { UpdateDialog } from "./UpdateDialog";
import type { UpdateDirection } from "./updateReply";
import "./ShareDialog.css";
import {
  failureText,
  type InventorySource,
  useSharedContainers,
} from "./useSharedContainers";

function ContainerRow({
  container,
  busy,
  onCopyIn,
  onUpdate,
  onStart,
  onStop,
  onRemove,
}: {
  container: SharedContainer;
  busy: boolean;
  onCopyIn: () => void;
  onUpdate: (direction: UpdateDirection) => void;
  onStart: () => void;
  onStop: () => void;
  onRemove: () => void;
}) {
  return (
    <li className="integration-row" data-share={container.shareId}>
      <span className="integration-icon" aria-hidden="true">
        <Container size={15} />
      </span>
      <div className="integration-row-copy">
        <span className="integration-row-title">
          <strong>{container.shareId}</strong>
        </span>
        <p className="integration-row-detail">
          {SHARE_CONTAINER_STATE_LABELS[container.state]} ·{" "}
          {CONTAINER_ENGINE_LABELS[container.engine]} ·{" "}
          {SHARE_NETWORK_WORDS[container.network]}
          {container.status ? ` · ${container.status}` : ""}
        </p>
      </div>
      <span className="integration-row-actions">
        {container.state === "running" ? (
          <>
            <button
              type="button"
              className="ghost"
              disabled={busy}
              onClick={onCopyIn}
            >
              Copy in…
            </button>
            <button
              type="button"
              className="ghost"
              disabled={busy}
              onClick={() => onUpdate("push")}
            >
              Push…
            </button>
            <button
              type="button"
              className="ghost"
              disabled={busy}
              onClick={() => onUpdate("pull")}
            >
              Pull…
            </button>
            <button
              type="button"
              className="ghost"
              disabled={busy}
              onClick={onStop}
            >
              <Square size={12} aria-hidden="true" /> Stop
            </button>
          </>
        ) : null}
        {container.state === "stopped" ? (
          <button
            type="button"
            className="ghost"
            disabled={busy}
            onClick={onStart}
          >
            <Play size={12} aria-hidden="true" /> Start
          </button>
        ) : null}
        <button
          type="button"
          className="ghost"
          disabled={busy}
          onClick={onRemove}
        >
          <Trash2 size={12} aria-hidden="true" /> Remove
        </button>
      </span>
    </li>
  );
}

/**
 * A volume no container uses now, and the one command that removes it.
 * World never removes it by itself (R2-D3).
 */
function RetainedRow({ volume }: { volume: RetainedVolume }) {
  return (
    <li className="integration-row" data-volume={volume.volume}>
      <span className="integration-icon" aria-hidden="true">
        <Trash2 size={15} />
      </span>
      <div className="integration-row-copy">
        <span className="integration-row-title">
          <strong>{volume.share_id}</strong>
        </span>
        <p className="integration-row-detail">
          {volume.kind === "workspace"
            ? "Workspace files kept"
            : "SSH host key kept"}{" "}
          · {CONTAINER_ENGINE_LABELS[volume.engine]} · remove them with{" "}
          <code>{retainedDisposal(volume)}</code>
        </p>
      </div>
    </li>
  );
}

/**
 * Integrations → Containers: the shared containers on this computer, each
 * with Stop, or Start when stopped, and Remove, and Share… to start one. The
 * list is the one World publishes in `world.snapshot` (shared/shareContainers.ts),
 * the same in every Settings window; this panel keeps only what is open and
 * what is pending.
 */
export function SharedContainersPanel({
  client = bridgeContainersClient,
  source,
}: {
  client?: ContainersClient;
  /** Where the published inventory is read; World's replica by default. */
  source?: InventorySource;
}) {
  const { list, error, loading, refresh } = useSharedContainers(client, source);
  const engine = useSyncExternalStore(
    containerEngineControl.subscribe,
    containerEngineControl.get,
    containerEngineControl.get,
  );
  const [sharing, setSharing] = useState(false);
  const [copyingInto, setCopyingInto] = useState<SharedContainer | null>(null);
  const [updating, setUpdating] = useState<{
    container: SharedContainer;
    direction: UpdateDirection;
  } | null>(null);
  const [justStarted, setJustStarted] = useState<SharedContainer | null>(null);
  const [removing, setRemoving] = useState<SharedContainer | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const act = async (task: () => Promise<void>) => {
    setBusy(true);
    setFailure(null);
    try {
      await task();
    } catch (cause) {
      setFailure(failureText(cause, "World could not change the container."));
    } finally {
      setBusy(false);
      void refresh();
    }
  };

  // No engine ready and nothing of an engine to show: one line says so.
  // (Only an engine that answered has an image entry.)
  const noEngine =
    !!list && !list.containers.length && !list.image.engines.length;
  // As World lists it now: one that stopped or went is not said to run.
  const started = list?.containers.find(
    ({ engine, shareId, state }) =>
      state === "running" &&
      engine === justStarted?.engine &&
      shareId === justStarted.shareId,
  );

  return (
    <section className="shared-containers" aria-label="Shared containers">
      <div className="shared-containers-head">
        <h3>Shared containers</h3>
        <button
          type="button"
          className="ghost"
          disabled={!list || noEngine}
          onClick={() => setSharing(true)}
        >
          <Play size={12} aria-hidden="true" /> Share…
        </button>
      </div>
      {loading || (!list && !error) ? (
        <p className="integrations-help" role="status">
          Looking at the container engines…
        </p>
      ) : null}
      {error ? (
        <p className="modal-error" role="alert">
          {error}{" "}
          <button
            type="button"
            className="ghost"
            onClick={() => void refresh()}
          >
            <RefreshCw size={12} aria-hidden="true" /> Try again
          </button>
        </p>
      ) : null}
      {noEngine ? (
        <p className="integrations-empty">
          Neither Docker nor Podman is ready on this computer, so it can't run a
          shared container. Install or start one, then{" "}
          <button
            type="button"
            className="ghost"
            onClick={() => void refresh()}
          >
            look again
          </button>
          . You can still accept an invitation to someone else's below.
        </p>
      ) : null}
      {list && !noEngine
        ? list.unavailable.map((problem) => (
            <p key={problem.engine} className="integrations-help">
              {CONTAINER_ENGINE_LABELS[problem.engine]}: {problem.reason}
            </p>
          ))
        : null}
      {list && !noEngine ? (
        <ImageBuild
          engine={engine}
          image={list.image}
          client={client}
          onChanged={() => void refresh()}
        />
      ) : null}
      {list && !noEngine && !list.containers.length && !list.retained.length ? (
        <p className="integrations-empty">
          Nothing is shared yet. Share… starts a container your teammates log in
          to.
        </p>
      ) : null}
      {list?.containers.length ? (
        <ul
          className="integrations-list"
          aria-label="Shared containers on this computer"
        >
          {list.containers.map((container) => (
            <ContainerRow
              key={`${container.engine}:${container.id}`}
              container={container}
              busy={busy}
              onCopyIn={() => setCopyingInto(container)}
              onUpdate={(direction) => setUpdating({ container, direction })}
              onStart={() =>
                void act(async () => {
                  await client.startAgain(container);
                })
              }
              onStop={() => void act(() => client.stop(container))}
              onRemove={() => setRemoving(container)}
            />
          ))}
        </ul>
      ) : null}
      {list?.retained.length ? (
        <>
          <p className="integrations-help">
            Removed containers' files World keeps until you remove them:
          </p>
          <ul className="integrations-list" aria-label="Kept container files">
            {list.retained.map((volume) => (
              <RetainedRow
                key={`${volume.engine}:${volume.volume}`}
                volume={volume}
              />
            ))}
          </ul>
        </>
      ) : null}
      {list && (list.omitted.containers || list.omitted.retained) ? (
        <p className="integrations-help">
          {list.omitted.containers + list.omitted.retained} more are not listed
          here; look in the engine itself.
        </p>
      ) : null}
      {failure ? (
        <p className="modal-error" role="alert">
          {failure}
        </p>
      ) : null}
      {started ? (
        <p className="integrations-help" role="status">
          {started.shareId} is running.{" "}
          <button
            type="button"
            className="ghost"
            onClick={() => {
              setCopyingInto(started);
              setJustStarted(null);
            }}
          >
            Copy items in now
          </button>
        </p>
      ) : null}
      {copyingInto ? (
        <CopyInDialog
          container={copyingInto}
          client={client}
          onClose={() => setCopyingInto(null)}
        />
      ) : null}
      {updating ? (
        <UpdateDialog
          container={updating.container}
          direction={updating.direction}
          client={client}
          onClose={() => setUpdating(null)}
        />
      ) : null}
      {list ? <SharesSection /> : null}
      {sharing && list ? (
        <ShareDialog
          engine={engine}
          info={list}
          client={client}
          onChooseEngine={containerEngineControl.set}
          onStarted={(container) => {
            setSharing(false);
            setJustStarted(container);
            void refresh();
          }}
          onClose={() => setSharing(false)}
        />
      ) : null}
      <ConfirmDialog
        open={!!removing}
        title="Remove shared container"
        message={`Remove ${removing?.shareId ?? "this container"}? Its workspace volume is kept, so starting the same share name again finds the files. It stays listed below with the command that removes it.`}
        confirmLabel="Remove"
        danger
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          const target = removing;
          if (target) void act(() => client.remove(target));
        }}
      />
    </section>
  );
}

// Integrations loads the direct-connection card with this panel (D18).
export { DirectConnections } from "./DirectConnections";
