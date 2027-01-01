import { WorldCommandRefused } from "./commands";
import { CliError } from "./world-cli-errors";
import type { WorldCliDeps } from "./world-cli";
import type { CliActor } from "./world-ledger";

const CLOSES_ROOM = "--allow-close-room";

/**
 * World's refusal as the command line gives it. Each runtime words a room's
 * last desk its own way; here every one names the flag that confirms it, which
 * is also how the Herdr app's view knows to ask.
 */
function moveRefused(message: string, result: unknown) {
  const closes =
    (result as { reason?: unknown } | undefined)?.reason === "room_would_close";
  return new CliError(
    "refused",
    closes && !message.includes(CLOSES_ROOM)
      ? `${message} Use ${CLOSES_ROOM} to confirm.`
      : message,
    result,
  );
}

/** Resolve against one publication, retaining its owner through admission. */
export async function moveDesk(
  deps: WorldCliDeps,
  kind: "agent" | "pane",
  params: Record<string, unknown>,
  actor: CliActor,
) {
  const world = await deps.snapshot();
  const parse = (value: unknown) => {
    if (typeof value !== "string" || !value.trim())
      throw new CliError("usage", "Name a target and destination room");
    const qualified = /^([^#]+)#(\d+)\/(.*)$/u.exec(value);
    return qualified
      ? {
          connection: qualified[1],
          generation: Number(qualified[2]),
          id: qualified[3]!,
        }
      : { connection: params.connection, generation: undefined, id: value };
  };
  const target = parse(params.target);
  const destination = parse(params.destination);
  if (target.id === "me" && !actor.verified)
    throw new CliError("refused", "me requires a verified current terminal");

  const matches = world.connections.flatMap((connection) => {
    if (target.connection && connection.connection_id !== target.connection)
      return [];
    return (connection.snapshot?.panes ?? []).flatMap((pane) => {
      const agent = world.agents?.find(
        (entry) => entry.agent_id === pane.agent_id,
      );
      const id = target.id.replace(/^(agent|pane):/u, "");
      const me =
        target.id === "me" &&
        actor.verified &&
        actor.connection_id === connection.connection_id &&
        actor.connection_generation === connection.generation &&
        (actor.pane_id === pane.pane_id ||
          actor.terminal_id === pane.terminal_id);
      if (target.id === "me" && !me) return [];
      if (kind === "agent" && !pane.agent && !agent) return [];
      if (
        !me &&
        id !== pane.pane_id &&
        id !== pane.terminal_id &&
        id !== agent?.agent_id &&
        id !== (agent?.name ?? pane.name)
      )
        return [];
      return [{ connection, pane }];
    });
  });
  if (matches.length !== 1)
    throw new CliError(
      matches.length ? "refused" : "not_found",
      matches.length
        ? "Ambiguous target; use CONNECTION#GENERATION/pane:ID"
        : "No such agent or pane in World",
    );
  const { connection, pane } = matches[0]!;
  if (
    target.generation !== undefined &&
    target.generation !== connection.generation
  )
    throw new CliError(
      "refused",
      "The host reconnected since you read it; look again",
    );
  if (
    connection.stale ||
    !connection.actionable ||
    connection.state !== "ready" ||
    connection.snapshot_generation !== connection.generation
  )
    throw new CliError(
      "refused",
      "The desk's host is offline or stale; look again",
    );
  const rooms = world.connections.flatMap((owner) =>
    (owner.snapshot?.workspaces ?? []).flatMap((room) => {
      if (
        destination.connection &&
        owner.connection_id !== destination.connection
      )
        return [];
      const id = destination.id.replace(/^(room|workspace):/u, "");
      return id === room.workspace_id || id === room.name
        ? [{ owner, room }]
        : [];
    }),
  );
  const local = rooms.filter(
    ({ owner }) => owner.connection_id === connection.connection_id,
  );
  const chosen =
    local.length === 1 ? local[0] : rooms.length === 1 ? rooms[0] : undefined;
  if (!chosen)
    throw new CliError(
      rooms.length ? "refused" : "not_found",
      rooms.length
        ? "Ambiguous room; use CONNECTION#GENERATION/room:ID"
        : "No such destination room in World",
    );
  if (chosen.owner.connection_id !== connection.connection_id)
    throw new CliError(
      "refused",
      "Desks move only within their own computer and runtime",
    );
  if (
    destination.generation !== undefined &&
    destination.generation !== connection.generation
  )
    throw new CliError(
      "refused",
      "The destination host reconnected; look again",
    );
  if (
    params.expected_room !== undefined &&
    params.expected_room !== pane.workspace_id
  )
    throw new CliError(
      "refused",
      "The desk changed rooms since you read it; look again",
    );
  if (!deps.appearance)
    throw new CliError("unavailable", "World commands are unavailable");
  let outcome;
  try {
    outcome = await deps.appearance(
      {
        entity: {
          kind: "tab",
          connection_id: connection.connection_id,
          generation: connection.generation,
          tab_id: String(pane.tab_id),
        },
        field: "placement",
        expected: String(pane.workspace_id),
        value: String(chosen.room.workspace_id),
        options: { allow_close_room: params.allow_close_room === true },
      },
      actor,
    );
  } catch (error) {
    if (error instanceof WorldCommandRefused)
      throw moveRefused(error.message, error.result);
    throw error;
  }
  const command = outcome.command;
  if (command.state === "refused")
    throw moveRefused(command.detail ?? "Move refused", command.result);
  const result = command.result;
  if (
    command.state === "uncertain" ||
    (command.state === "sent" && !result) ||
    (result?.status === "failed" && result.topology_known === false)
  )
    return {
      status: "unknown",
      message:
        command.detail ?? "The move outcome is unknown; read World again",
      command,
    };
  if (result?.status === "failed" && result.rolled_back !== true)
    return {
      status: "partial",
      message: command.detail ?? "The desk only partly moved; read World again",
      result,
      command,
    };
  if (command.state === "failed" || result?.status === "failed")
    throw new CliError("refused", command.detail ?? "Move failed", result);
  return {
    status: "moved",
    address: {
      connection_id: connection.connection_id,
      connection_generation: connection.generation,
      workspace_id: result?.workspace_id ?? chosen.room.workspace_id,
      tab_id: result?.tab_id ?? pane.tab_id,
      panes: result?.panes ?? [],
    },
    command,
  };
}
