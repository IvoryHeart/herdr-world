/** One data-only definition for every built-in World/Board kind. */
const native = <K extends string>(
  kind: K,
  source: string,
  identity: string,
  fields: readonly string[],
  actions: readonly string[],
) => ({
  kind,
  source,
  identity,
  fields,
  actions,
  renderer: kind,
  placement: "existing" as const,
});
const placed = <K extends string>(kind: K, source: string) => ({
  kind,
  source,
  identity: "id",
  fields: ["title", "x", "y", "rev", "source"],
  actions: ["read", "edit", "move", "remove"] as const,
  renderer: kind,
  placement: "element" as const,
});
export const ELEMENT_TYPES = Object.freeze(
  [
    native(
      "host",
      "world.snapshot",
      "connection_id + generation",
      ["name", "state"],
      ["inspect"],
    ),
    native(
      "workspace",
      "world.snapshot",
      "connection_id + generation + workspace_id",
      ["name", "tabs", "appearance"],
      ["inspect", "move", "fold", "colour"],
    ),
    native(
      "tab",
      "world.snapshot",
      "connection_id + generation + tab_id",
      ["name", "workspace_id", "panes", "appearance"],
      ["inspect", "move", "pin", "colour"],
    ),
    native(
      "pane",
      "world.snapshot",
      "connection_id + generation + terminal_id",
      ["name", "status", "tab_id", "actions"],
      ["inspect"],
    ),
    native(
      "note",
      "world.board.notes",
      "id",
      ["text", "color", "x", "y", "rev"],
      ["edit", "move", "remove", "send"],
    ),
    native(
      "string",
      "world.board.strings",
      "id",
      ["from", "to", "detached"],
      ["edit", "remove"],
    ),
    native(
      "work",
      "world.sources",
      "key",
      ["name", "status", "source"],
      ["inspect", "open"],
    ),
    placed("memory", "project-memory-files"),
    placed("log", "saved-project-transcript"),
    placed("document", "inline-or-project-file"),
    placed("link", "http-url"),
    native(
      "agent",
      "world.snapshot.agents",
      "agent_id",
      ["name", "seat", "state", "desk", "actions"],
      ["open-terminal", "move-desk"],
    ),
    native(
      "drawing",
      "world.board.shapes",
      "id",
      ["kind", "x", "y", "w", "h", "text", "points", "from", "to", "rev"],
      ["read", "edit", "move", "remove"],
    ),
    native("zone", "world.groups", "key", ["members", "name"], ["read"]),
  ].map((entry) =>
    Object.freeze({
      ...entry,
      fields: Object.freeze(entry.fields),
      actions: Object.freeze(entry.actions),
    }),
  ),
);
