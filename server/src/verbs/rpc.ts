import { CORE_LOCAL_ADDRESS_PATTERN } from "../../../shared/coreAddress";
import { RUNTIME_GROUPING_SETTING_KEY } from "../../../shared/hostGrouping";
import { NETWORK_ACCESS_SETTING_KEY } from "../../../shared/networkAccess";
import { CHAT_NATIVE_SENDS_SETTING_KEY } from "../../../shared/worldShares";
import { Type } from "typebox";
import {
  AGENT_ORDER_LIMITS,
  AGENT_ORDER_SETTING_KEY,
} from "../../../shared/worldAgentOrder";
import { WORLD_ACTIONS } from "../../../shared/worldActions";
import {
  USAGE_OWN_RATES_LIMIT,
  USAGE_PRICE_RATES_SETTING_KEY,
  USAGE_PRICE_REFRESH_SETTING_KEY,
  USAGE_RATE_MAX,
} from "../../../shared/usagePrices";
import { USAGE_PING_SETTING_KEY } from "../../../shared/usagePing";
import { declare, object, policies, text } from "./declaration";
import { rpcInput, rpcOutput } from "./rpc-contracts";
import { WORLD_COMMAND_LIMITS } from "../world/commands";
import type { Recovery } from "./types";

/** An encoded order is World's longest command text. */
const WORLD_COMMAND_TEXT = WORLD_COMMAND_LIMITS.order;
/** A runtime entity a World command names, on its connection and generation. */
const worldEntity = (kind: string, id: string) =>
  object({
    kind: Type.Literal(kind),
    connection_id: text,
    generation: Type.Integer({ minimum: 0 }),
    [id]: text,
  });
/** Spaces' agent order: connection/pane entries (shared/worldAgentOrder.ts). */
const agentOrder = Type.Array(
  Type.String({ minLength: 1, maxLength: AGENT_ORDER_LIMITS.ref }),
  { maxItems: AGENT_ORDER_LIMITS.entries },
);
/** Your own usage prices: USD per million tokens by model (shared/usagePrices.ts). */
const usageRate = Type.Number({ minimum: 0, maximum: USAGE_RATE_MAX });
const usagePriceRates = object({
  models: Type.Record(
    Type.String({ minLength: 1, maxLength: 160 }),
    object({
      input: usageRate,
      output: usageRate,
      cache_read: usageRate,
      cache_write: usageRate,
    }),
    { maxProperties: USAGE_OWN_RATES_LIMIT },
  ),
});
const usagePriceRefresh = Type.Union([Type.Literal("on"), Type.Literal("off")]);
const usagePingChoice = Type.Union([
  Type.Literal("on"),
  Type.Literal("off"),
  Type.Literal("later"),
]);
const chatNativeSends = Type.Union([
  Type.Literal("wait"),
  Type.Literal("chat"),
]);

const browser = policies({ browser: "allow" });
const rpc = (
  name: string,
  recovery: Recovery,
  capability: string,
  input = rpcInput(name),
) =>
  declare(
    "rpc",
    name,
    input,
    rpcOutput(name),
    recovery,
    browser,
    [capability],
    capability === "world"
      ? ["operation owner validation"]
      : ["current runtime lease", "operation owner validation"],
  );

/**
 * A runtime-tier write that World's own route replaced: no actor may send it
 * (world-one-object 14.1). The service still makes the write on the runtime
 * itself, after World's checks (`world.create`, `world.launch`, `world.command`).
 */
const closed = (name: string, recovery: Recovery, input = rpcInput(name)) =>
  declare(
    "rpc",
    name,
    input,
    rpcOutput(name),
    recovery,
    policies({}),
    ["runtime"],
    ["current runtime lease", "operation owner validation"],
  );

/**
 * The browser's own terminal session on a host: input, its output stream and
 * focus (world-one-object 14.1 keeps them direct). They change no fact World
 * publishes from its sources of record beyond focus, which the service fences
 * like any runtime write, so they are not runtime-tier writes.
 */
const terminal = (name: string, recovery: Recovery, input = rpcInput(name)) =>
  declare(
    "rpc",
    name,
    input,
    rpcOutput(name),
    recovery,
    browser,
    ["terminal"],
    ["current runtime lease", "operation owner validation"],
  );

/** Static reviewed inventory; never generated from a live adapter or its capabilities. */
export const rpcVerbs = [
  rpc("forward.list", "read", "runtime"),
  rpc("forward.candidates", "read", "runtime"),
  closed("forward.open", "reconcilable"),
  closed("forward.close", "reconcilable", object({ id: text })),
  rpc("agent.list", "read", "runtime"),
  rpc("agent_checkout.get", "read", "runtime"),
  terminal("agent_conversation.answer", "opaque", object({ pane_id: text })),
  terminal(
    "agent_conversation.dismiss",
    "reconcilable",
    object({ pane_id: text }),
  ),
  rpc("agent_conversation.get", "read", "runtime", object({ pane_id: text })),
  rpc("agent_conversation.latest", "read", "runtime"),
  terminal("agent_conversation.press", "opaque", object({ pane_id: text })),
  terminal("agent_conversation.send", "opaque", object({ pane_id: text })),
  rpc("agent_conversation.steps", "read", "runtime", object({ pane_id: text })),
  terminal("agent_conversation.trust", "opaque", object({ pane_id: text })),
  terminal(
    "agent_conversation.unwatch",
    "reconcilable",
    object({ pane_id: text }),
  ),
  terminal(
    "agent_conversation.watch",
    "reconcilable",
    object({ pane_id: text }),
  ),
  rpc("agent_commands.get", "read", "runtime", object({ pane_id: text })),
  rpc("agent_artifacts.get", "read", "runtime", object({ pane_id: text })),
  rpc("agent_history.entry", "read", "runtime"),
  rpc("agent_history.get", "read", "runtime"),
  rpc("agent_quest.list", "read", "runtime"),
  rpc("agent_session.get", "read", "runtime"),
  closed("agent_session.link", "reconcilable"),
  rpc("agent_session.link_preview", "read", "runtime"),
  rpc("agent_turn.get", "read", "runtime"),
  rpc("agent_worktree.get", "read", "runtime"),
  rpc("board.check_anchor", "read", "runtime"),
  closed("board.send_note", "opaque"),
  rpc("bridge.assistant.action.cancel", "reconcilable", "world"),
  rpc("bridge.assistant.action.confirm", "reconcilable", "world"),
  rpc("bridge.assistant.auth.cancel", "reconcilable", "world"),
  rpc("bridge.assistant.auth.respond", "reconcilable", "world"),
  rpc("bridge.assistant.auth.start", "reconcilable", "world"),
  rpc("bridge.assistant.configure", "reconcilable", "world"),
  rpc("bridge.assistant.configure_approval", "reconcilable", "world"),
  rpc("bridge.assistant.configure_chat", "reconcilable", "world"),
  rpc("bridge.assistant.configure_model", "reconcilable", "world"),
  rpc("bridge.assistant.context", "read", "world"),
  rpc("bridge.assistant.get", "read", "world"),
  rpc("bridge.assistant.mentions", "read", "world"),
  rpc("bridge.assistant.new_session", "reconcilable", "world"),
  rpc("bridge.assistant.queue.remove", "reconcilable", "world"),
  rpc("bridge.assistant.queue.resume", "reconcilable", "world"),
  rpc("bridge.assistant.select_session", "reconcilable", "world"),
  rpc("bridge.assistant.send", "opaque", "world"),
  rpc("bridge.assistant.stop", "reconcilable", "world"),
  rpc("bridge.assistant.task.action.cancel", "reconcilable", "world"),
  rpc("bridge.assistant.task.action.confirm", "reconcilable", "world"),
  rpc("bridge.assistant.task.cancel", "reconcilable", "world"),
  rpc("bridge.assistant.task.cancel_proposal", "reconcilable", "world"),
  rpc("bridge.assistant.task.confirm_proposal", "reconcilable", "world"),
  rpc("bridge.assistant.task.create", "reconcilable", "world"),
  rpc("bridge.assistant.task.delete", "reconcilable", "world"),
  rpc("bridge.assistant.task.get", "read", "world"),
  rpc("bridge.assistant.task.pause", "reconcilable", "world"),
  rpc("bridge.assistant.task.resume", "reconcilable", "world"),
  rpc("bridge.assistant.task.run_now", "opaque", "world"),
  rpc("bridge.assistant.task.stop", "reconcilable", "world"),
  rpc("bridge.assistant.task.update", "reconcilable", "world"),
  rpc("bridge.pause_others", "reconcilable", "world"),
  rpc("bridge.ping", "read", "world", object()),
  rpc("bridge.status", "read", "world"),
  rpc("bridge.ui_settings.get", "read", "world"),
  rpc("bridge.ui_settings.update", "reconcilable", "world"),
  rpc("connections.connect", "reconcilable", "world"),
  rpc("connections.add_host", "reconcilable", "world"),
  rpc("connections.connect_host", "reconcilable", "world"),
  rpc("connections.discover_host", "reconcilable", "world"),
  rpc("connections.disconnect_host", "reconcilable", "world"),
  // Reconnect now with the backoff reset (#1869): a host or connection ID.
  rpc("connections.reconnect_host", "reconcilable", "world"),
  rpc("connections.remove_host", "reconcilable", "world"),
  rpc("connections.host_integrations", "read", "world"),
  // Testing switch: the in-process herdr-core stand-in (start/kill/remove).
  rpc("connections.core_fixture", "reconcilable", "world"),
  // Probe, then a confirmed herdr-core install on this computer or an SSH host.
  rpc("connections.core_install", "reconcilable", "world"),
  // The owner's explicit "Publish legacy layout" for one core; never automatic.
  rpc(
    "connections.core_import_layout",
    "opaque",
    "world",
    object({ id: text }),
  ),
  rpc("connections.create", "reconcilable", "world"),
  rpc("connections.disconnect", "reconcilable", "world"),
  rpc("connections.list", "read", "world"),
  rpc("connections.remove", "reconcilable", "world"),
  rpc("connections.set_default", "reconcilable", "world"),
  rpc("connections.test", "read", "world"),
  rpc("connections.update", "reconcilable", "world"),
  rpc("file.list", "read", "runtime"),
  closed("file.mkdir", "reconcilable"),
  closed("file.move", "reconcilable"),
  rpc("file.read", "read", "runtime"),
  rpc("file.resolve", "read", "runtime"),
  closed("file.reveal", "opaque"),
  rpc("file.search", "read", "runtime"),
  rpc("git.commit", "read", "runtime"),
  rpc("git.commit_file", "read", "runtime"),
  rpc("git.commit_preview", "read", "runtime"),
  rpc("git.commits", "read", "runtime"),
  rpc("git.diff_file", "read", "runtime"),
  rpc("git.diff_summary", "read", "runtime"),
  closed("git.file_action", "reconcilable"),
  closed("git.pull", "reconcilable"),
  rpc("git.pull_request", "read", "runtime"),
  closed("git.repo_action", "reconcilable"),
  closed("integration.install", "reconcilable"),
  rpc("integration.list", "read", "runtime"),
  closed("integration.uninstall", "reconcilable"),
  rpc("launcher.catalog", "read", "runtime"),
  closed("launcher.login", "reconcilable"),
  rpc("launcher.readiness", "read", "runtime"),
  closed("launcher.start", "opaque"),
  closed("pane.close", "reconcilable"),
  terminal("pane.focus", "reconcilable"),
  terminal("pane.focus_direction", "reconcilable"),
  rpc("pane.get", "read", "runtime"),
  rpc("pane.layout", "read", "runtime"),
  terminal("pane.link.activate", "reconcilable"),
  rpc("pane.link.resolve", "read", "runtime"),
  rpc("pane.list", "read", "runtime"),
  closed("pane.move", "reconcilable"),
  rpc("pane.read", "read", "runtime"),
  closed("pane.resize", "reconcilable"),
  terminal("pane.scroll", "reconcilable"),
  terminal("pane.send_input", "opaque"),
  terminal("pane.send_keys", "opaque"),
  terminal("pane.send_text", "opaque"),
  closed("pane.split", "reconcilable"),
  closed("pane.swap", "reconcilable"),
  closed("pane.zoom", "reconcilable"),
  closed("plugin.action.invoke", "opaque"),
  terminal("popup.close", "reconcilable"),
  rpc("settings.get", "read", "runtime"),
  rpc("settings.agent_auto_rename.get", "read", "runtime"),
  closed(
    "settings.agent_auto_rename.update",
    "reconcilable",
    object({ enabled: Type.Boolean() }),
  ),
  rpc("settings.terminal_transport.get", "read", "runtime"),
  closed(
    "settings.terminal_transport.update",
    "reconcilable",
    object({ surface_codecs: Type.Boolean() }),
  ),
  closed("settings.update_repo", "reconcilable"),
  rpc("settings.workspace_auto_sync.get", "read", "runtime"),
  rpc("settings.workspace_auto_sync.list", "read", "runtime"),
  closed("settings.workspace_auto_sync.update", "reconcilable"),
  closed("settings.workspace_auto_sync.update_key", "reconcilable"),
  closed("settings.worktree_command.update", "reconcilable"),
  rpc("settings.worktree_directory.get", "read", "runtime"),
  rpc("settings.worktree_hooks.get", "read", "runtime"),
  closed("tab.close", "reconcilable"),
  closed("tab.create", "reconcilable"),
  terminal("tab.focus", "reconcilable"),
  rpc("tab.list", "read", "runtime"),
  closed("tab.move", "reconcilable"),
  terminal("tab.next", "reconcilable"),
  terminal("tab.previous", "reconcilable"),
  closed("tab.rename", "reconcilable"),
  terminal("terminal.attach", "reconcilable"),
  terminal("terminal.detach", "reconcilable"),
  terminal("terminal.focus", "reconcilable"),
  terminal("terminal.input", "opaque"),
  rpc("terminal.link.resolve", "read", "runtime"),
  terminal("terminal.relay_resize", "reconcilable"),
  terminal("terminal.resize", "reconcilable"),
  terminal("terminal.scroll", "opaque"),
  terminal("terminal.watch_popup", "reconcilable"),
  closed("workspace.close", "reconcilable"),
  closed("workspace.create", "reconcilable"),
  terminal("workspace.focus", "reconcilable"),
  rpc("workspace.get", "read", "runtime"),
  rpc("workspace.list", "read", "runtime"),
  closed("workspace.move", "reconcilable"),
  rpc("workspace.path", "read", "runtime"),
  closed("workspace.rename", "reconcilable"),
  rpc("worktree.before_remove", "read", "runtime"),
  closed("worktree.create", "reconcilable"),
  rpc("worktree.list", "read", "runtime"),
  closed("worktree.open", "reconcilable"),
  closed("worktree.remove", "reconcilable"),
  rpc(
    "world.agent.move",
    "opaque",
    "world",
    object({ source: Type.Unknown(), destination: Type.Unknown() }),
  ),
  rpc("world.ask.answer", "reconcilable", "world"),
  rpc("world.ask.deliveries.get", "read", "world"),
  rpc("world.ask.delivery.close", "reconcilable", "world"),
  rpc("world.ask.delivery.get", "read", "world"),
  rpc("world.ask.delivery.resend", "reconcilable", "world"),
  rpc("world.ask.dismiss", "reconcilable", "world"),
  rpc("world.asks.get", "read", "world"),
  // The History panel: World's history, undo through World, and the clear
  // the user chooses (older than 0, 1, 7 or 30 days).
  rpc("world.history.get", "read", "world"),
  rpc("world.history.undo", "reconcilable", "world", object({ id: text })),
  rpc(
    "world.history.clear",
    "reconcilable",
    "world",
    object({
      older_than_days: Type.Union([
        Type.Literal(0),
        Type.Literal(1),
        Type.Literal(7),
        Type.Literal(30),
      ]),
    }),
  ),
  // The handler qualifies the named host's current runtime itself: world.*
  // requests are bridge-global and never carry the runtime capability.
  rpc(
    "world.bin.add",
    "reconcilable",
    "world",
    object({
      connection_id: text,
      connection_generation: Type.Integer({ minimum: 0 }),
      workspace_id: text,
      tab_id: text,
      pane_id: text,
      terminal_id: text,
      label: Type.Optional(Type.String({ maxLength: 200 })),
      view: Type.Optional(Type.String({ maxLength: 16 })),
      preserve_tab: Type.Optional(Type.Boolean()),
      runtime: Type.Optional(Type.Literal("herdr-core")),
      confirmation: Type.Optional(Type.Unknown()),
    }),
  ),
  rpc(
    "world.bin.close_now",
    "reconcilable",
    "world",
    // Explicit IDs of one service run: never an unscoped "everything".
    object({ ids: Type.Array(text, { minItems: 1, maxItems: 64 }) }),
  ),
  rpc("world.bin.list", "read", "world"),
  // Stop the bus on the map (pause) so riders can be put back, or let it go.
  rpc("world.bin.pause", "reconcilable", "world"),
  rpc("world.bin.restore", "reconcilable", "world", object({ id: text })),
  rpc("world.bin.resume", "reconcilable", "world"),
  // A Town's measure of the next bus's route past the waiting agents' stops.
  rpc(
    "world.bin.route",
    "reconcilable",
    "world",
    object({
      ids: Type.Array(text, { minItems: 1, maxItems: 64 }),
      route_m: Type.Number({ minimum: 0, maximum: 50_000 }),
      stops: Type.Integer({ minimum: 1, maximum: 64 }),
    }),
  ),
  rpc("world.board.elements.types", "read", "world"),
  rpc("world.board.elements.list", "read", "world"),
  rpc(
    "world.board.elements.put",
    "reconcilable",
    "world",
    object({ element: object() }),
  ),
  rpc(
    "world.board.elements.delete",
    "reconcilable",
    "world",
    object({ id: text, rev: Type.Integer({ minimum: 1 }) }),
  ),
  rpc("world.board.elements.read", "read", "world", object({ id: text })),
  rpc("world.board.get", "read", "world"),
  // herdr-core control: the handler takes the lease from the core manager
  // only and checks the generation the browser saw (rpc/core.ts).
  rpc(
    "world.core.catalog",
    "read",
    "world",
    object({
      connection_id: text,
      connection_generation: Type.Integer({ minimum: 0 }),
    }),
  ),
  // One launch route on the room's own connection (world-one-object 11.2).
  rpc(
    "world.launch",
    "opaque",
    "world",
    object({
      connection_id: text,
      connection_generation: Type.Integer({ minimum: 0 }),
      workspace_id: text,
    }),
  ),
  // World's action route (world-one-object 14.1, shared/worldActions.ts): a
  // closed runtime write on the host's own connection and generation, which
  // the request envelope names, never the active one.
  rpc(
    "world.act",
    "opaque",
    "world",
    object({
      verb: Type.Union(WORLD_ACTIONS.map((verb) => Type.Literal(verb))),
      params: Type.Optional(object()),
    }),
  ),
  // One creation route on the host's own connection (world-one-object 11.2).
  rpc(
    "world.create",
    "reconcilable",
    "world",
    object({
      connection_id: text,
      connection_generation: Type.Integer({ minimum: 0 }),
      kind: Type.Union([Type.Literal("room"), Type.Literal("tab")]),
    }),
  ),
  // A project's tasks (openspec project-tasks): read a room's task files,
  // run the exact command shown in a new terminal of that room, and build
  // the "Ask agent to fix" message from a run's terminal, each on the host's own connection and generation.
  rpc(
    "world.task.list",
    "read",
    "world",
    object({
      connection_id: text,
      connection_generation: Type.Integer({ minimum: 0 }),
      workspace_id: text,
    }),
  ),
  rpc(
    "world.task.run",
    "opaque",
    "world",
    object({
      connection_id: text,
      connection_generation: Type.Integer({ minimum: 0 }),
      workspace_id: text,
      from: text,
      name: text,
      command: text,
      pane_id: Type.Optional(text),
    }),
  ),
  rpc(
    "world.task.fix",
    "read",
    "world",
    object({
      connection_id: text,
      connection_generation: Type.Integer({ minimum: 0 }),
      workspace_id: text,
      pane_id: text,
    }),
  ),
  rpc(
    "world.core.launch",
    "opaque",
    "world",
    object({
      connection_id: text,
      connection_generation: Type.Integer({ minimum: 0 }),
      workspace_id: text,
    }),
  ),
  rpc(
    "world.core.move",
    "reconcilable",
    "world",
    Type.Union([
      object({
        connection_id: text,
        connection_generation: Type.Integer({ minimum: 0 }),
        kind: Type.Literal("pane"),
        pane_id: Type.String({ pattern: CORE_LOCAL_ADDRESS_PATTERN }),
        tab_id: text,
      }),
      object({
        connection_id: text,
        connection_generation: Type.Integer({ minimum: 0 }),
        kind: Type.Literal("desk"),
        tab_id: text,
        workspace_id: text,
      }),
    ]),
  ),
  rpc(
    "world.core.kill_plan",
    "read",
    "world",
    object({
      connection_id: text,
      connection_generation: Type.Integer({ minimum: 0 }),
    }),
  ),
  rpc(
    "world.core.kill",
    "reconcilable",
    "world",
    object({
      connection_id: text,
      connection_generation: Type.Integer({ minimum: 0 }),
      terminals: Type.Array(text, { minItems: 1, maxItems: 64 }),
      confirmation: Type.Unknown(),
    }),
  ),
  rpc(
    "world.core.room.create",
    "reconcilable",
    "world",
    object({
      connection_id: text,
      connection_generation: Type.Integer({ minimum: 0 }),
    }),
  ),
  rpc(
    "world.core.room.close",
    "reconcilable",
    "world",
    object({
      connection_id: text,
      connection_generation: Type.Integer({ minimum: 0 }),
      workspace_id: text,
      confirmation: Type.Unknown(),
    }),
  ),
  // Worktrees of a core room (P4): host Git and World's own rooms.
  rpc(
    "world.core.worktree.list",
    "read",
    "world",
    object({
      connection_id: text,
      connection_generation: Type.Integer({ minimum: 0 }),
      workspace_id: text,
    }),
  ),
  rpc(
    "world.core.worktree.create",
    "reconcilable",
    "world",
    object({
      connection_id: text,
      connection_generation: Type.Integer({ minimum: 0 }),
      workspace_id: text,
      branch: text,
    }),
  ),
  rpc(
    "world.core.worktree.open",
    "reconcilable",
    "world",
    object({
      connection_id: text,
      connection_generation: Type.Integer({ minimum: 0 }),
      workspace_id: text,
      path: text,
    }),
  ),
  rpc(
    "world.core.worktree.remove",
    "reconcilable",
    "world",
    object({
      connection_id: text,
      connection_generation: Type.Integer({ minimum: 0 }),
      workspace_id: text,
      force: Type.Optional(Type.Boolean()),
      confirmation: Type.Optional(Type.Unknown()),
    }),
  ),
  rpc(
    "world.board.patch",
    "reconcilable",
    "world",
    object({ ops: Type.Array(Type.Unknown()) }),
  ),
  rpc("world.chimes.save", "reconcilable", "world"),
  // Seen and favourite shared with Herdr's apps: one label on one live local
  // herdr-core agent, under the runtime fence (rpc/core-shared.ts).
  rpc(
    "world.core.favourite",
    "reconcilable",
    "world",
    object({
      connection_id: text,
      connection_generation: Type.Integer({ minimum: 0 }),
      terminal: Type.String({ pattern: CORE_LOCAL_ADDRESS_PATTERN }),
      favourite: Type.Boolean(),
    }),
  ),
  rpc(
    "world.core.seen",
    "reconcilable",
    "world",
    object({
      connection_id: text,
      connection_generation: Type.Integer({ minimum: 0 }),
      terminal: Type.String({ pattern: CORE_LOCAL_ADDRESS_PATTERN }),
      turn: Type.Integer({ minimum: 0 }),
      seen: Type.Union([Type.Integer({ minimum: 0 }), Type.Null()]),
    }),
  ),
  // Observe-only streams of herdr-core terminals; the handler fences each.
  rpc("world.core.unwatch", "reconcilable", "world"),
  rpc("world.core.watch", "reconcilable", "world"),
  // Typing into a watched core terminal: never retried (keys go once).
  rpc(
    "world.core.input",
    "opaque",
    "world",
    // Base64 of at most 64 KiB of keys.
    object({
      stream: text,
      data: Type.String({ minLength: 1, maxLength: 90_000 }),
      cols: Type.Integer({ minimum: 1, maximum: 65535 }),
      rows: Type.Integer({ minimum: 1, maximum: 65535 }),
      automatic: Type.Optional(Type.Boolean()),
    }),
  ),
  // World's seat at the page's fitted grid while its view is open (size only
  // while no Herdr app pane has the terminal); a repeat is a no-op.
  rpc(
    "world.core.hold",
    "reconcilable",
    "world",
    object({
      stream: text,
      cols: Type.Integer({ minimum: 1, maximum: 65535 }),
      rows: Type.Integer({ minimum: 1, maximum: 65535 }),
    }),
  ),
  // World's float shell on herdr-core (the TUI's Herdr Float popup there).
  // The handler qualifies the named core connection's lease itself.
  rpc(
    "world.float.open",
    "reconcilable",
    "world",
    object({
      connection_id: text,
      connection_generation: Type.Integer({ minimum: 0 }),
      terminal_id: text,
      // The agent's room (World workspace); the service refuses another.
      room: Type.Optional(Type.String({ minLength: 1, maxLength: 600 })),
      cols: Type.Integer({ minimum: 1, maximum: 65535 }),
      rows: Type.Integer({ minimum: 1, maximum: 65535 }),
    }),
  ),
  rpc(
    "world.float.input",
    "opaque",
    "world",
    // Base64 of at most 64 KiB of keys.
    object({ stream: text, data: Type.String({ maxLength: 90_000 }) }),
  ),
  rpc(
    "world.float.resize",
    "reconcilable",
    "world",
    object({
      stream: text,
      cols: Type.Integer({ minimum: 1, maximum: 65535 }),
      rows: Type.Integer({ minimum: 1, maximum: 65535 }),
    }),
  ),
  rpc("world.float.hide", "reconcilable", "world", object({ stream: text })),
  rpc("world.float.stop", "reconcilable", "world", object({ stream: text })),
  // Installed web IDEs for the Code view and their World-owned servers.
  rpc("world.ide.status", "read", "world"),
  rpc("world.ide.enable", "reconcilable", "world", object({ provider: text })),
  rpc("world.ide.disable", "reconcilable", "world", object({ provider: text })),
  rpc(
    "world.ide.configure",
    "reconcilable",
    "world",
    object({ provider: text }),
  ),
  rpc("world.ide.open", "reconcilable", "world", object({ folder: text })),
  // Open in Code (#1942): a file in the workbench one Code page shows.
  rpc(
    "world.ide.reveal",
    "reconcilable",
    "world",
    object({ instanceId: text, page: text, path: text }),
  ),
  rpc("world.ide.stop", "reconcilable", "world", object({ instanceId: text })),
  rpc(
    "world.ide.forget",
    "reconcilable",
    "world",
    object({ instanceId: text }),
  ),
  // The owner's focus session (#1131): held interruptions, then one recap.
  rpc("world.focus.end", "reconcilable", "world"),
  rpc("world.focus.get", "read", "world"),
  rpc(
    "world.focus.start",
    "reconcilable",
    "world",
    object({
      minutes: Type.Union([
        Type.Null(),
        Type.Integer({ minimum: 1, maximum: 720 }),
      ]),
    }),
  ),
  // The owner's last sighting across browsers, for "Since you left".
  rpc("world.profiles.delete", "reconcilable", "world"),
  rpc("world.profiles.get", "read", "world"),
  rpc("world.profiles.save", "reconcilable", "world"),
  // A change through World: entity, field, expected and new value. The
  // shapes are every entity World commands name (world/commands.ts and
  // world/setting-commands.ts parse each field); a value may be empty, as a
  // cleared colour is.
  rpc(
    "world.command",
    "reconcilable",
    "world",
    Type.Union([
      object({
        id: text,
        entity: Type.Union([
          worldEntity("host", "connection_id"),
          worldEntity("room", "room_id"),
          worldEntity("tab", "tab_id"),
          worldEntity("agent", "agent_id"),
          worldEntity("pane", "pane_id"),
        ]),
        field: text,
        expected: Type.String({ maxLength: WORLD_COMMAND_TEXT }),
        value: Type.String({ maxLength: WORLD_COMMAND_TEXT }),
        options: Type.Optional(
          object({
            allow_close_room: Type.Optional(Type.Boolean()),
            inherited_color: Type.Optional(Type.Boolean()),
            spots_follow: Type.Optional(Type.Boolean()),
          }),
        ),
      }),
      // A World setting: "Group runtimes" (world-one-object step 2).
      object({
        id: text,
        entity: object({
          kind: Type.Literal("setting"),
          key: Type.Literal(RUNTIME_GROUPING_SETTING_KEY),
        }),
        field: Type.Literal("value"),
        expected: Type.Union([
          Type.Literal("machine"),
          Type.Literal("runtime"),
          Type.Null(),
        ]),
        value: Type.Union([Type.Literal("machine"), Type.Literal("runtime")]),
      }),
      // A World setting: Spaces' manual agent order (world-one-object 9.2).
      object({
        id: text,
        entity: object({
          kind: Type.Literal("setting"),
          key: Type.Literal(AGENT_ORDER_SETTING_KEY),
        }),
        field: Type.Literal("value"),
        expected: Type.Union([agentOrder, Type.Null()]),
        value: agentOrder,
      }),
      // A World setting: "Let devices on my network connect" (world-easy-sign-in).
      object({
        id: text,
        entity: object({
          kind: Type.Literal("setting"),
          key: Type.Literal(NETWORK_ACCESS_SETTING_KEY),
        }),
        field: Type.Literal("value"),
        expected: Type.Union([Type.Boolean(), Type.Null()]),
        value: Type.Boolean(),
      }),
      // World settings: your own usage prices and the daily price download.
      object({
        id: text,
        entity: object({
          kind: Type.Literal("setting"),
          key: Type.Literal(USAGE_PRICE_RATES_SETTING_KEY),
        }),
        field: Type.Literal("value"),
        expected: Type.Union([usagePriceRates, Type.Null()]),
        value: usagePriceRates,
      }),
      object({
        id: text,
        entity: object({
          kind: Type.Literal("setting"),
          key: Type.Literal(USAGE_PRICE_REFRESH_SETTING_KEY),
        }),
        field: Type.Literal("value"),
        expected: Type.Union([usagePriceRefresh, Type.Null()]),
        value: usagePriceRefresh,
      }),
      // A World setting: the opt-in usage ping (#1936).
      object({
        id: text,
        entity: object({
          kind: Type.Literal("setting"),
          key: Type.Literal(USAGE_PING_SETTING_KEY),
        }),
        field: Type.Literal("value"),
        expected: Type.Union([usagePingChoice, Type.Null()]),
        value: usagePingChoice,
      }),
      // Where a harness's own send-file call lands in Chat (#1983).
      object({
        id: text,
        entity: object({
          kind: Type.Literal("setting"),
          key: Type.Literal(CHAT_NATIVE_SENDS_SETTING_KEY),
        }),
        field: Type.Literal("value"),
        expected: Type.Union([chatNativeSends, Type.Null()]),
        value: chatNativeSends,
      }),
      // Teach a skill at another harness (agent-university D12).
      object({
        id: text,
        entity: object({
          kind: Type.Literal("skill"),
          connection_id: text,
          generation: Type.Integer({ minimum: 0 }),
          harness: text,
          source: text,
          name: text,
        }),
        field: Type.Literal("teach"),
        value: text,
      }),
    ]),
  ),
  rpc("world.snapshot", "read", "world"),
  rpc("world.town_master.set", "reconcilable", "world"),
  rpc("world.watchlist.list", "read", "world"),
  rpc("world.watchlist.pin", "reconcilable", "world"),
  rpc("world.watchlist.unpin", "reconcilable", "world"),
] as const;
