/**
 * World's action route (openspec world-one-object 14.1). A view changes a
 * host's runtime only through World: the runtime-tier writes below are
 * closed to the browser, and a view asks for one with `world.act` on the
 * host's own connection and the runtime generation it showed. The service
 * refuses another connection or a changed generation, sends the action on
 * that connection, records the outcome in World's history and fences the
 * host's next read, so every view and the CLI see what it changed.
 *
 * Names, room and desk order have their own World commands
 * (`world.command`), and creation and launch theirs (`world.create`,
 * `world.launch`); those runtime verbs are closed with no action form.
 * Terminal input, its output stream and focus are the browser's own
 * terminal session, not World facts, and stay direct (the verb registry's
 * "terminal" tier).
 */

export const WORLD_ACT_METHOD = "world.act";

export const WORLD_ACTIONS = [
  "agent_session.link",
  "board.send_note",
  "file.mkdir",
  "file.move",
  "file.reveal",
  "file.write",
  "forward.close",
  "forward.open",
  "git.file_action",
  "git.pull",
  "git.repo_action",
  "integration.install",
  "integration.uninstall",
  "launcher.login",
  "pane.close",
  "pane.move",
  "pane.resize",
  "pane.split",
  "pane.swap",
  "pane.zoom",
  "plugin.action.invoke",
  "settings.agent_auto_rename.update",
  "settings.terminal_transport.update",
  "settings.update_repo",
  "settings.workspace_auto_sync.update",
  "settings.workspace_auto_sync.update_key",
  "settings.worktree_command.update",
  "tab.close",
  "workspace.close",
  "worktree.create",
  "worktree.open",
  "worktree.remove",
] as const;

export type WorldAction = (typeof WORLD_ACTIONS)[number];

const ACTIONS = new Set<string>(WORLD_ACTIONS);

const isWorldAction = (verb: unknown): verb is WorldAction =>
  typeof verb === "string" && ACTIONS.has(verb);

/**
 * The entity each action names (any one alternative, every key a non-empty
 * string). World refuses an action without it before the runtime sees it, so
 * a runtime never picks the target itself (its focused room, tab or pane).
 * An empty alternative means the host itself is the target.
 */
const HOST: readonly (readonly string[])[] = [[]];
const WORLD_ACTION_TARGETS: Record<
  WorldAction,
  readonly (readonly string[])[]
> = {
  "agent_session.link": [["pane_id"]],
  "board.send_note": [["pane_id"], ["terminal_id"]],
  "file.mkdir": [["workspace_id"]],
  "file.move": [["workspace_id", "path"]],
  "file.reveal": [["workspace_id", "path"]],
  "file.write": [["workspace_id", "path"]],
  "forward.close": [["id"]],
  "forward.open": HOST,
  "git.file_action": [["workspace_id", "path"]],
  "git.pull": [["workspace_id"]],
  "git.repo_action": [["workspace_id"]],
  "integration.install": [["target"]],
  "integration.uninstall": [["target"]],
  "launcher.login": [["workspace_id"]],
  "pane.close": [["pane_id"]],
  "pane.move": [["pane_id"]],
  "pane.resize": [["pane_id"]],
  "pane.split": [["target_pane_id"], ["pane_id"]],
  "pane.swap": [["source_pane_id", "target_pane_id"], ["pane_id"]],
  "pane.zoom": [["pane_id"]],
  "plugin.action.invoke": [["plugin_id", "action_id"]],
  "settings.agent_auto_rename.update": HOST,
  "settings.terminal_transport.update": HOST,
  "settings.update_repo": [["key"]],
  "settings.workspace_auto_sync.update": HOST,
  "settings.workspace_auto_sync.update_key": [["key"]],
  "settings.worktree_command.update": HOST,
  "tab.close": [["tab_id"]],
  "workspace.close": [["workspace_id"]],
  "worktree.create": [["workspace_id"]],
  "worktree.open": [["workspace_id"], ["cwd"]],
  "worktree.remove": [["workspace_id"]],
};

/** Why an action's parameters name no target, or null when they name one. */
export function missingActionTarget(
  verb: WorldAction,
  params: Record<string, unknown>,
): string | null {
  const alternatives = WORLD_ACTION_TARGETS[verb];
  const named = alternatives.some((keys) =>
    keys.every((key) => typeof params[key] === "string" && params[key] !== ""),
  );
  return named
    ? null
    : `${verb} needs its target: ${alternatives
        .map((keys) => keys.join(" and "))
        .join(" or ")}`;
}

/** The `world.act` parameters for one action. */
export function worldAct(
  verb: WorldAction,
  params: Record<string, unknown> = {},
): { verb: WorldAction; params: Record<string, unknown> } {
  return { verb, params };
}

/** The action a `world.act` request names, if it names one. */
export function actedVerb(
  method: string,
  params: Record<string, unknown> | undefined,
): WorldAction | null {
  return method === WORLD_ACT_METHOD && isWorldAction(params?.verb)
    ? params.verb
    : null;
}

/** One line of World's history for an action's outcome. */
export function actionSummary(verb: WorldAction, failure?: string): string {
  const what = verb.replace(/[._]/g, " ");
  return failure === undefined
    ? `Ran ${what}`
    : `Running ${what} failed: ${failure.slice(0, 200)}`;
}
