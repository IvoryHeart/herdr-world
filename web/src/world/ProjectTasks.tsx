import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { CloseButton } from "../components/CloseButton";
import { focusDialogElement } from "../components/dialogFocus";
import { store } from "../store";
import { handToChat } from "../components/chat/chatHandoff";
import { holdTerminalComposerDraftScope } from "../terminalComposer";
import {
  type TaskListing,
  type TaskRoom,
  listProjectTasks,
  runProjectTask,
  taskFixPrompt,
} from "./projectTaskCalls";
import { publishedTaskRun } from "./publishedRows";
import { useWorldPublishedHost } from "./runtimeHooks";
import { BadgePopover } from "./town/DeskWorkBadge";
import type {
  WorldLeafObject,
  WorldObject,
  WorldSpaceObject,
} from "./worldObject";
import "./ProjectTasks.css";

/**
 * A room's project tasks (openspec project-tasks). One dialog for the
 * whole World, opened from a room's menu, Code's bar, search or a run's
 * badge: it lists the tasks the project's own files define, shows each
 * exact command, and runs one only when pressed. "Ask agent to fix" puts
 * the failing command and the run's last lines in the message box of the
 * agent you choose; it never sends.
 */

type Request =
  | {
      kind: "run";
      room: TaskRoom;
      /** Show this task only (Run again, or search's "run test"). */
      only?: { name: string; from?: string };
      /** Run it again in this terminal when its shell is free. */
      paneId?: string;
      /** Words searched for ("run test"): tasks they name list first. */
      prefer?: string[];
    }
  | { kind: "fix"; room: TaskRoom; paneId: string; runName: string };

let pending: Request | null = null;
const listeners = new Set<() => void>();
const publish = () => {
  for (const listener of listeners) listener();
};
const close = () => {
  pending = null;
  publish();
};

/** Opens the task list of a room (or one task of it). */
export function openProjectTasks(
  room: TaskRoom,
  options: {
    only?: { name: string; from?: string };
    paneId?: string;
    prefer?: string[];
  } = {},
) {
  pending = { kind: "run", room, ...options };
  publish();
}

/** Opens "Ask agent to fix" for a failed run's terminal. */
function openTaskFix(room: TaskRoom, paneId: string, runName: string) {
  pending = { kind: "fix", room, paneId, runName };
  publish();
}

/** A room as the task dialog names it. */
export const taskRoomOf = (space: WorldSpaceObject): TaskRoom => ({
  connectionId: space.connectionId,
  generation: space.generation,
  workspaceId: space.nativeId,
  name: space.label,
});

const why = (cause: unknown) =>
  cause instanceof Error ? cause.message : String(cause);

type Listing =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | ({ kind: "ready" } & TaskListing);

function RunDialog({
  request,
}: {
  request: Extract<Request, { kind: "run" }>;
}) {
  const [listing, setListing] = useState<Listing>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLDivElement>(null);
  const { room } = request;
  useEffect(() => {
    let live = true;
    listProjectTasks(room).then(
      (list) => live && setListing({ kind: "ready", ...list }),
      (cause: unknown) =>
        live && setListing({ kind: "error", message: why(cause) }),
    );
    return () => {
      live = false;
    };
  }, [room]);
  useEffect(() => focusDialogElement(first.current), [listing.kind]);
  const only = request.only;
  const named = (task: TaskListing["tasks"][number]) =>
    request.prefer?.some((word) => task.name.toLowerCase().includes(word))
      ? 0
      : 1;
  const tasks =
    listing.kind === "ready"
      ? listing.tasks
          .filter(
            (task) =>
              !only ||
              (task.name === only.name &&
                (!only.from || task.from === only.from)),
          )
          .sort((left, right) => named(left) - named(right))
      : [];
  const run = (task: TaskListing["tasks"][number]) => {
    setBusy(true);
    close();
    store.notify({
      kind: "info",
      message: `Running ${task.name}`,
      detail: task.command,
      loading: true,
    });
    runProjectTask(room, task, request.paneId).then(
      (started) =>
        store.notify(
          started.status === "started"
            ? {
                kind: "success",
                message: `${task.name} is running`,
                detail: started.reused
                  ? "Again in the terminal of its last run."
                  : `In a new terminal in ${room.name}.`,
                autoDismissMs: 4000,
              }
            : {
                kind: "error",
                message: `${task.name} may not have started`,
                detail: started.message ?? "",
              },
        ),
      (cause: unknown) =>
        store.notify({
          kind: "error",
          message: `Could not run ${task.name}`,
          detail: why(cause),
        }),
    );
  };
  return (
    <>
      {listing.kind === "loading" ? (
        <p className="modal-body-text" role="status">
          Reading the project's tasks…
        </p>
      ) : listing.kind === "error" ? (
        <p className="modal-body-text project-tasks-error" role="alert">
          {listing.message}
        </p>
      ) : (
        <div ref={first} className="project-tasks-body">
          {listing.problems.map((problem) => (
            <p
              key={problem.file}
              className="modal-body-text project-tasks-error"
              role="alert"
            >
              {problem.file}: {problem.message}
            </p>
          ))}
          {tasks.length === 0 ? (
            <p className="modal-body-text">
              {only
                ? `${only.name} is no longer a task here.`
                : "This project's package.json and .vscode/tasks.json define no tasks."}
            </p>
          ) : (
            <ul className="project-tasks-list" aria-label="Tasks">
              {tasks.map((task) => (
                <li key={`${task.from}\n${task.name}`}>
                  <span className="project-tasks-entry">
                    <b>{task.name}</b>
                    <small>{task.from}</small>
                    <code title="The exact command World runs">
                      {task.command}
                    </code>
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`Run ${task.name}: ${task.command}`}
                    onClick={() => run(task)}
                  >
                    {request.paneId ? "Run again" : "Run"}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="modal-body-text project-tasks-note">
            A task is the project's own code. It runs in a terminal in this room
            {listing.root ? `, in ${listing.root}` : ""}, where you can watch
            it, type and stop it.
          </p>
        </div>
      )}
    </>
  );
}

/** Drafts written for agents of a core connection stay while it is current. */
const heldScopes = new Map<string, () => void>();

function FixDialog({
  request,
  world,
  openChat,
}: {
  request: Extract<Request, { kind: "fix" }>;
  world: Pick<WorldObject, "leaves">;
  openChat(id: string): void;
}) {
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLUListElement>(null);
  useEffect(() => focusDialogElement(first.current), []);
  const agents = world.leaves
    .filter(
      (leaf) =>
        leaf.kind === "agent" && !leaf.stale && leaf.capabilities.agentHistory,
    )
    .sort(
      (left, right) =>
        Number(right.connectionId === request.room.connectionId) -
          Number(left.connectionId === request.room.connectionId) ||
        Number(right.workspaceId === request.room.workspaceId) -
          Number(left.workspaceId === request.room.workspaceId),
    );
  const ask = async (agent: WorldLeafObject) => {
    setBusy(true);
    try {
      const prompt = await taskFixPrompt(request.room, request.paneId);
      if (agent.runtime === "herdr-core") {
        const scope = JSON.stringify([agent.connectionId, agent.generation]);
        if (!heldScopes.has(scope))
          heldScopes.set(
            scope,
            holdTerminalComposerDraftScope(
              agent.connectionId,
              agent.generation,
            ),
          );
      }
      handToChat(
        {
          connectionId: agent.connectionId,
          generation: agent.generation,
          paneId: agent.pane.pane_id,
          terminalId: agent.terminalId,
        },
        prompt,
      );
      close();
      openChat(agent.id);
      store.notify({
        kind: "success",
        message: `Message ready in ${agent.name}'s Chat`,
        detail: "Review it there, then send it. World has not sent it.",
        autoDismissMs: 6000,
      });
    } catch (cause) {
      setBusy(false);
      store.notify({
        kind: "error",
        message: "Could not prepare the message",
        detail: why(cause),
      });
    }
  };
  return agents.length === 0 ? (
    <p className="modal-body-text">
      No agent with a Chat is running. Start one, then ask again.
    </p>
  ) : (
    <ul ref={first} className="project-tasks-list" aria-label="Agents">
      {agents.map((agent) => (
        <li key={agent.id}>
          <span className="project-tasks-entry">
            <b>{agent.name}</b>
            <small>
              {agent.spaceLabel} · {agent.hostLabel}
            </small>
          </span>
          <button
            type="button"
            disabled={busy}
            aria-label={`Ask ${agent.name} to fix ${request.runName}`}
            onClick={() => void ask(agent)}
          >
            Ask
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Mounted once in World, beside the other host dialogs. */
export function ProjectTasksHost({
  world,
  openChat,
}: {
  world: Pick<WorldObject, "leaves" | "hosts">;
  openChat(id: string): void;
}) {
  const request = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => pending,
  );
  // A held draft scope goes when its connection generation leaves World.
  const current = world.hosts
    .map((host) => JSON.stringify([host.connectionId, host.generation]))
    .sort()
    .join("\n");
  useEffect(() => {
    const live = new Set(current.split("\n"));
    for (const [scope, release] of heldScopes)
      if (!live.has(scope)) {
        heldScopes.delete(scope);
        release();
      }
  }, [current]);
  useEffect(() => {
    if (!request) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [request]);
  if (!request) return null;
  const title =
    request.kind === "fix"
      ? `Ask an agent to fix ${request.runName}`
      : request.only
        ? `Run ${request.only.name}`
        : "Run a task";
  return (
    <div className="modal-backdrop" onMouseDown={close}>
      <div
        className="modal compact-modal project-tasks"
        role="dialog"
        aria-modal="true"
        aria-label={`${title} · ${request.room.name}`}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <h2>
            {title} · {request.room.name}
          </h2>
          <CloseButton onClick={close} />
        </div>
        {request.kind === "fix" ? (
          <FixDialog
            key={JSON.stringify(request)}
            request={request}
            world={world}
            openChat={openChat}
          />
        ) : (
          <RunDialog key={JSON.stringify(request)} request={request} />
        )}
        <div className="modal-actions">
          <button type="button" className="ghost" onClick={close}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * A terminal's task run as World published it: running, passed or failed
 * with its exit code and time, or unknown once World lost the host
 * (publishedRows.ts). Pressed, it offers Run again and, after a failure,
 * Ask agent to fix. Town's desk nameplate, Board's card and Desk show this
 * one badge.
 */
export function TaskRunBadge({
  connectionId,
  paneId,
  label,
  className = "",
}: {
  connectionId: string;
  paneId: string;
  /** Where it is, for its accessible name (a desk's or card's name). */
  label: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement | null>(null);
  const host = useWorldPublishedHost(connectionId);
  const shown = publishedTaskRun(host, paneId);
  if (!host || !shown) return null;
  const { run, state, text: words } = shown;
  const lost = state === "unknown";
  const room: TaskRoom = {
    connectionId,
    generation: host.snapshotGeneration ?? host.generation,
    workspaceId: shown.workspaceId,
    name: shown.roomName,
  };
  const runnable =
    !host.stale && (host.actionable || host.runtime === "herdr-core");
  return (
    <>
      <button
        ref={anchor}
        type="button"
        className={`task-run-badge ${className}`.trim()}
        data-state={state}
        aria-label={`${words}, at ${label}`}
        aria-expanded={open}
        title={words}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((value) => !value);
        }}
      >
        {words}
      </button>
      {open
        ? createPortal(
            <BadgePopover
              anchor={anchor}
              label={`Task run: ${words}`}
              onClose={() => setOpen(false)}
            >
              <div className="task-run-popover">
                <p>{words}</p>
                <div className="task-run-actions">
                  <button
                    type="button"
                    disabled={!runnable}
                    onClick={() => {
                      setOpen(false);
                      openProjectTasks(room, {
                        only: { name: run.name, from: run.from },
                        paneId,
                      });
                    }}
                  >
                    Run again
                  </button>
                  {run.state === "failed" && !lost ? (
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        openTaskFix(room, paneId, run.name);
                      }}
                    >
                      Ask agent to fix
                    </button>
                  ) : null}
                </div>
              </div>
            </BadgePopover>,
            document.body,
          )
        : null}
    </>
  );
}

/**
 * A list of task runs in a Desk lane (web/src/world/deskPartition.ts
 * `partitionTaskRuns` decides which): each terminal World ran a task in,
 * with its published run's badge.
 */
export function DeskTaskRuns({
  leaves,
  label,
  onOpen,
  onError,
}: {
  leaves: readonly WorldLeafObject[];
  label: string;
  onOpen(id: string): Promise<unknown>;
  onError(message: string): void;
}) {
  if (!leaves.length) return null;
  return (
    <ul className="desk-rows desk-task-runs" aria-label={label}>
      {leaves.map((leaf) => (
        <li key={leaf.id} className="desk-task-run">
          <button
            type="button"
            className="desk-link"
            onClick={() =>
              void onOpen(leaf.id).catch((reason: unknown) =>
                onError(
                  reason instanceof Error
                    ? reason.message
                    : "Could not open this terminal",
                ),
              )
            }
          >
            {leaf.spaceLabel} · {leaf.name}
          </button>
          <TaskRunBadge
            connectionId={leaf.connectionId}
            paneId={leaf.pane.pane_id}
            label={leaf.name}
          />
        </li>
      ))}
    </ul>
  );
}
