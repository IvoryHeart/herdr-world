/** Compatible with the spatial play table: absence of a reason affords it. */
export type ElementAction = {
  id: "open-terminal" | "move-desk";
  label: string;
  why: string | null;
};

export function terminalActions(
  host: {
    stale: boolean;
    state: string;
    generation: number;
    snapshot_generation: number | null;
    actionable?: boolean;
  },
  pane: Record<string, unknown>,
): ElementAction[] {
  const unavailable =
    host.stale ||
    host.actionable === false ||
    host.state !== "ready" ||
    host.generation !== host.snapshot_generation
      ? "The host is offline, stale or has reconnected; read World again."
      : null;
  return [
    {
      id: "open-terminal",
      label: "Open terminal",
      why:
        unavailable ??
        (pane.terminal_id ? null : "This agent has no terminal."),
    },
    {
      id: "move-desk",
      label: "Move desk",
      why:
        unavailable ??
        (pane.tab_id && pane.workspace_id ? null : "This agent has no desk."),
    },
  ];
}
