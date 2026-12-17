import type { ServerWebSocket } from "bun";
import { resolveReadyConnection } from "../connections/protocol";
import type { LegacyConnectionRuntime } from "../connections/runtime";
import { inspectRuntimeWorkspacePath } from "../workspace/path";
import type { BridgeRpcContext } from "./context";
import { handleCoreRpc } from "./core";
import type { WorldCreated } from "../../../shared/worldCreated";

/**
 * One creation route (openspec world-one-object 11.2). Every view creates a
 * room or a tab with `world.create` on the host's own connection and the
 * runtime generation it showed. The service runs it on that host's runtime,
 * never another connection: on Herdr a `workspace.create` or `tab.create`
 * (from the browser's own terminal session when the browser names one), on
 * herdr-core a room or a plain shell. The reply names what was made, qualified
 * by connection and generation, and the outcome is one history entry.
 */

type Kind = "room" | "tab";

const text = (value: unknown) =>
  typeof value === "string" && value ? value : undefined;

/** @internal The IDs a runtime's creation reply names, on either runtime. */
export function createdIds(result: unknown) {
  const r = (result ?? {}) as Record<string, Record<string, unknown> | unknown>;
  const pane = (r.root_pane ?? r.pane ?? {}) as Record<string, unknown>;
  const tab = (r.tab ?? {}) as Record<string, unknown>;
  const workspace = (r.workspace ?? {}) as Record<string, unknown>;
  const ids = {
    workspace_id:
      text(pane.workspace_id) ??
      text(tab.workspace_id) ??
      text(workspace.workspace_id) ??
      text(r.workspace_id),
    tab_id: text(pane.tab_id) ?? text(tab.tab_id) ?? text(r.tab_id),
    pane_id: text(pane.pane_id) ?? text(r.pane_id),
    terminal_id: text(pane.terminal_id) ?? text(r.terminal_id),
  };
  return Object.fromEntries(
    Object.entries(ids).filter(([, value]) => value !== undefined),
  ) as Omit<WorldCreated, "connection_id" | "connection_generation">;
}

/** @internal The history line for one creation's outcome. */
export function createSummary(
  kind: Kind,
  params: Record<string, unknown>,
  failure?: string,
) {
  const label = text(String(params.label ?? "").trim());
  const what =
    kind === "room"
      ? label
        ? `room “${label}”`
        : "a room"
      : label
        ? `tab “${label}”`
        : "a tab";
  return failure === undefined
    ? `Created ${what}`
    : `Creating ${what} failed: ${failure.slice(0, 200)}`;
}

/**
 * A Herdr creation on one connection's runtime: a new room's folder is
 * checked on that host, and a browser source creates from the browser's own
 * terminal session (endpoint creation), never another socket's.
 */
async function runRuntimeCreation(args: {
  ws: ServerWebSocket<unknown>;
  connection: Pick<
    LegacyConnectionRuntime,
    | "tui"
    | "terminalBridge"
    | "sshHost"
    | "remotePlatform"
    | "runProcessWithCodeTimeout"
  >;
  method: "tab.create" | "workspace.create";
  params: Record<string, unknown>;
  requestIsCurrent(): boolean;
  recheck(): void;
}) {
  const { connection, method, requestIsCurrent, recheck } = args;
  let params = args.params;
  const folder = method === "workspace.create" ? params.cwd : undefined;
  const checkFolder = async () => {
    const info = await inspectRuntimeWorkspacePath(connection, folder, false);
    if (info.error) throw new Error(`${info.error} ${info.path}`);
    return info.path;
  };
  if (folder != null && folder !== "") {
    params = { ...params, cwd: await checkFolder() };
    if (!requestIsCurrent())
      throw new Error("Creation connection changed. Reconnect and retry.");
  }
  if (Object.hasOwn(params, "browser_source"))
    return connection.terminalBridge.createFromTerminal(
      args.ws,
      method,
      params,
      requestIsCurrent,
      async () => {
        recheck();
        if (folder != null && folder !== "") await checkFolder();
      },
    );
  return connection.tui.call(method, params, 8000, recheck);
}

export async function handleWorldCreate(rpc: BridgeRpcContext): Promise<void> {
  const p = (rpc.params ?? {}) as Record<string, unknown>;
  const { services } = rpc;
  const kind: Kind = p.kind === "room" ? "room" : "tab";
  const connectionId = text(p.connection_id) ?? "";
  const record = (failure?: unknown) =>
    services.worldCli
      .recordRuntimeChange({
        command: kind === "room" ? "room create" : "tab create",
        connection_id: connectionId,
        summary: createSummary(
          kind,
          p,
          failure === undefined ? undefined : (failure as Error).message,
        ),
      })
      .catch((error) =>
        services.logger.warn("creation history not recorded", {
          error: (error as Error).message,
        }),
      );
  const reply = (result: unknown, generation: number) => {
    void record();
    const created: WorldCreated = {
      connection_id: connectionId,
      connection_generation: generation,
      ...createdIds(result),
    };
    rpc.sendReply(
      {
        id: rpc.id,
        result: { ...((result ?? {}) as object), created },
      },
      "world.create",
    );
  };
  const fail = (context: string, error: unknown) => {
    void record(error);
    rpc.sendError(context, error);
  };

  if (
    !services.connectionManager.has(connectionId) &&
    services.coreControl?.manager.has(connectionId)
  ) {
    const label = String(p.label ?? "");
    const generation = Number(p.connection_generation);
    return handleCoreRpc({
      ...rpc,
      ...(kind === "room"
        ? {
            method: "world.core.room.create",
            params: {
              connection_id: connectionId,
              connection_generation: p.connection_generation,
              label,
              ...(text(p.cwd) ? { folder: p.cwd } : {}),
            },
          }
        : {
            // A core tab is a plain shell at its own desk in that room,
            // placed in the shared layout and kept, as a TUI tab is (#1841).
            method: "world.core.launch",
            params: {
              connection_id: connectionId,
              connection_generation: p.connection_generation,
              workspace_id: p.workspace_id,
              label: label || "Shell",
              text: "",
              shell: true,
              place: true,
            },
          }),
      sendReply: (message) => {
        const outcome = (message.result ?? {}) as { status?: unknown };
        if (
          kind === "tab" &&
          outcome.status !== "started" &&
          outcome.status !== "sent"
        ) {
          const why = (message.result as { message?: unknown })?.message;
          fail(
            "world-create-error",
            new Error(
              typeof why === "string" && why
                ? why
                : "herdr-core did not start the shell",
            ),
          );
          return true;
        }
        reply(message.result, generation);
        return true;
      },
      sendError: fail,
    });
  }

  let route;
  try {
    route = resolveReadyConnection(
      services.connectionManager,
      connectionId,
      p.connection_generation,
    );
  } catch (error) {
    rpc.sendError("world-create-error", error);
    return;
  }
  const isCurrent = () => rpc.requestIsCurrent() && route.isCurrent();
  const connection = route.runtime;
  const method = kind === "room" ? "workspace.create" : "tab.create";
  const params: Record<string, unknown> = {
    ...(kind === "room" ? { cwd: p.cwd } : { workspace_id: p.workspace_id }),
    ...(text(p.label) ? { label: p.label } : {}),
    focus: p.focus !== false,
    ...(Object.hasOwn(p, "browser_source")
      ? { browser_source: p.browser_source }
      : {}),
  };
  // Socket authority and the captured runtime, checked again immediately
  // before each native dispatch (the socket opens asynchronously).
  const recheck = () => {
    if (!isCurrent())
      throw new Error("Creation connection changed. Reconnect and retry.");
  };
  // The next World read must start after this write (the epoch fence).
  const fence = () => {
    if (route.isCurrent())
      services.publishWorldInvalidation(route.connectionId, route.generation);
  };
  let result: unknown;
  try {
    result = await runRuntimeCreation({
      ws: rpc.ws,
      connection,
      method,
      params,
      requestIsCurrent: isCurrent,
      recheck,
    });
  } catch (error) {
    fail("world-create-error", error);
    return;
  }
  fence();
  const numbered = numberedTab(result);
  if (kind === "tab" && p.numbered_label === true && numbered && isCurrent()) {
    // A new tab is named for its number, as Herdr's own new tab is.
    connection.tabAutoRenamer.markManualRename(numbered.tabId, numbered.label);
    try {
      await connection.tui.call(
        "tab.rename",
        { tab_id: numbered.tabId, label: numbered.label },
        8000,
        recheck,
      );
    } catch (error) {
      // The tab exists; the view says its naming failed.
      result = {
        ...((result ?? {}) as object),
        naming_failed: (error as Error).message,
      };
    }
    // The naming is the final mutation: a read begun before its
    // acknowledgement (or before a refused or lost rename settled) must not
    // be admitted, or it would publish the unnamed label.
    fence();
  }
  reply(result, route.generation);
}

/** @internal A created Herdr tab's number, which names it "Tab N". */
export function numberedTab(result: unknown) {
  const response = (result ?? {}) as { type?: unknown; tab?: unknown };
  if (response.type !== "tab_created" || !response.tab) return null;
  const { tab_id: tabId, number } = response.tab as {
    tab_id?: unknown;
    number?: unknown;
  };
  if (typeof tabId !== "string" || !tabId) return null;
  if (typeof number !== "number" || !Number.isInteger(number) || number < 1)
    return null;
  return { tabId, label: `Tab ${number}` };
}
