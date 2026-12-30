import { WEATHER_CLI_PATH, handleWeatherCliEndpoint } from "../weather/cli";
import { handleCoreFileHttpRequest } from "./core-files-http";
import {
  CONNECTIONS_CLI_PATH,
  handleConnectionsCliEndpoint,
} from "../http/connections-cli";
import type { Server, ServerWebSocket, WebSocketHandler } from "bun";
import { runInSshLane } from "../terminal/ssh-sessions";
import { isHtmlPath } from "../../../shared/filePreview";
import {
  flushCoalescedMessages,
  WS_PER_MESSAGE_DEFLATE,
} from "../terminal/websocket-send";
import { productionAdapterDescriptors } from "../adapters/registry";
import type { WorldSnapshotAdmission } from "../terminal/world-snapshot-admission";
import type { GuiSettingsStore } from "../config/gui-settings";
import type { ServerConfig } from "../config/server-config";
import {
  connectionRoutingErrorResponse,
  type ParsedConnectionHttpRoute,
  parseConnectionHttpRoute,
  publishConnectionHttpResponse,
  rawRequestPathname,
  resolveConnectionHttpRoute,
} from "../connections/http-routing";
import type { ConnectionManager } from "../connections/manager";
import {
  ConnectionRoutingError,
  type createLegacyRoutingLogger,
  isBridgeGlobalMethod,
  serializeConnectionEnvelope,
  validateConnectionId,
} from "../connections/protocol";
import type { LegacyConnectionRuntime } from "../connections/runtime";
import {
  type createAuthHandlers,
  unauthenticatedLoginRedirect,
} from "../http/auth";
import { browserRequestAdmissionError } from "../http/browser-admission";
import { pushSessionBinding } from "../notifications/web-push";
import type { SignIns } from "../http/sign-in";
import {
  createSignInHttp,
  SIGN_IN_CLI_PATH,
  SIGN_IN_PATH,
} from "../http/sign-in-http";
import type { createHerdrSetupHandlers } from "../http/herdr-setup";
import { handleInstanceSettings } from "../http/instance-settings";
import { parseRpcMeta } from "../http/rpc-meta";
import { serveStatic } from "../http/static-files";
import {
  IdeSocketBridge,
  type IdeSocketData,
  ideSocketTarget,
  parseIdeRoute,
  proxyIdeHttp,
} from "../ide/proxy";
import { ideBlockedPath } from "../ide/providers";
import type { IdeService } from "../ide/service";
import {
  TERMINAL_UPLOAD_TIMEOUT_MS,
  terminalUploadRequestBodyLimit,
} from "../http/terminal-upload";
import {
  type createUpdateHandlers,
  UPDATE_HTTP_IDLE_TIMEOUT_SECONDS,
} from "../http/update";
import { workspaceFileParams } from "../http/workspace-file-params";
import {
  WORLD_CLI_IDLE_TIMEOUT_SECONDS,
  WORLD_CLI_PATH,
} from "../http/world-cli-endpoint";
import type { createWebPushService } from "../notifications/web-push";
import type { createSourcesHttpHandler } from "../sources/http";
import type { Logger } from "../utils/logger";
import {
  createNetworkListeners,
  type NetworkListeners,
  offersNetworkSwitch,
} from "./network-listeners";
import { DOWNLOAD_TIMEOUT_MS } from "../workspace/file-constants";
import { canRevealFiles, isLoopbackAddress } from "../workspace/file-manager";
import type { createOfficeObservabilityHttpHandler } from "../world/observability-http";
import type { createWorldCliService } from "../world/world-cli-service";
import { ASK_PEER_PATH } from "../world/ask-peers";
import type { BrowserClients } from "./clients";
import type { Clock } from "./ports";
import {
  SHIPYARD_CLI_PATH,
  handleShipyardCli,
  type createShipyardHttp,
} from "../shipyard/http";
import type { ShipyardService } from "../shipyard/service";
import { serveShare, type ShareCopies } from "../features/shares/serve";

/** Why World closed a browser's IDE socket; the server may run on. */
const IDE_SOCKET_CLOSED = "World disconnected from the IDE server";
/**
 * Close code for a page whose session the person just renewed (a password
 * change): it reconnects with its new cookie instead of signing out.
 */
const SESSION_RENEWED = 4003;
/** Sign-in routes, reachable signed out. */
const LOGIN_ROUTES: Record<string, "password" | "pin" | "link" | "code"> = {
  "/api/login": "password",
  "/api/login/pin": "pin",
  "/api/login/link": "link",
  "/api/login/code": "code",
};

/** What the HTTP and WebSocket listener uses from its service. */
export type ListenerDeps = {
  serviceIncarnation: string;
  config: ServerConfig;
  clock: Clock;
  logger: Logger;
  auth: ReturnType<typeof createAuthHandlers>;
  /** Signed-in devices: each signed-out one loses its sockets at once. */
  signIns: SignIns;
  /** The network switch's listeners, so the service stops them too. */
  networkReady?(network: NetworkListeners): void;
  browsers: BrowserClients;
  connectionManager: ConnectionManager<LegacyConnectionRuntime>;
  /** herdr-core connections: their file transfers (P4). */
  core?: import("../rpc/context").RpcServices["coreControl"];
  legacyRoutingLogger: ReturnType<typeof createLegacyRoutingLogger>;
  snapshotAdmission: WorldSnapshotAdmission;
  handleRpc(ws: ServerWebSocket<unknown>, raw: string): Promise<unknown>;
  webPush: ReturnType<typeof createWebPushService>;
  worldCli: ReturnType<typeof createWorldCliService>;
  connectionCli: Pick<
    Parameters<typeof handleConnectionsCliEndpoint>[2],
    "profiles" | "registryPath" | "snapshot"
  >;
  settings: GuiSettingsStore;
  update: ReturnType<typeof createUpdateHandlers>;
  herdrSetup: ReturnType<typeof createHerdrSetupHandlers>;
  officeObservability: ReturnType<typeof createOfficeObservabilityHttpHandler>;
  sources: ReturnType<typeof createSourcesHttpHandler>;
  /** Files agents shared, under `/api/world/shares/` (features/shares). */
  shares?: ShareCopies;
  /** Installed web IDEs proxied under `/ide/<instance>/` (Code view). */
  ide?: IdeService;
  weatherCli?: Parameters<typeof handleWeatherCliEndpoint>[2]["handle"];
  shipyard: {
    service: ShipyardService;
    http: ReturnType<typeof createShipyardHttp>;
  };
  /** Counts a request or message as in flight until it settles. */
  track<T>(work: Promise<T>): Promise<T>;
  /** True once the service is stopping: nothing new is admitted. */
  stopping(): boolean;
};

type BrowserSocketData = { sessionToken: string | null; ide?: undefined };
type ListenerSocketData = BrowserSocketData | IdeSocketData;

/** Bind the service's one origin: login, HTTP routes and the browser socket. */
export function listen(deps: ListenerDeps) {
  const {
    config,
    clock,
    logger,
    browsers,
    connectionManager,
    legacyRoutingLogger,
    snapshotAdmission,
    handleRpc,
    webPush,
    worldCli,
    settings,
    track,
    stopping,
  } = deps;
  const {
    clients,
    clientSessions,
    conversationWatchers,
    webSocketCleanup,
    safeSend,
    logOpened,
    logClosed,
    notifyBrowserClientCount,
    takeRpcOutcome,
    logRpc,
  } = browsers;
  const {
    isAuthed,
    sessionToken,
    handleTokenLogin,
    handleLogin,
    handlePinLogin,
    handleLinkLogin,
    handleCodeLogin,
    sessionLive,
    handleLogout,
    loginPage,
    sessionCookieRefresh,
    bearerAuth,
  } = deps.auth;
  const { handleUpdateCheck, handleUpdateInstall } = deps.update;
  const {
    handleHerdrStatus,
    handleHerdrSetup,
    handleHerdrUpgrade,
    handleHerdrUpgradeStatus,
  } = deps.herdrSetup;
  const handleOfficeObservability = deps.officeObservability;
  const handleWorldSources = deps.sources;
  // Browser IDE sockets, piped to their server; never World RPC clients.
  const ideBridges = new Map<ServerWebSocket<IdeSocketData>, IdeSocketBridge>();
  const isIdeSocket = (
    ws: ServerWebSocket<ListenerSocketData>,
  ): ws is ServerWebSocket<IdeSocketData> =>
    (ws.data as IdeSocketData).kind === "ide";
  // A stopped IDE, or one World let go of (a reconnect, a change of host),
  // loses its open sockets at once; a server World let go of runs on.
  deps.ide?.onRevoked((instanceId) => {
    for (const [socket, bridge] of ideBridges)
      if (socket.data.instanceId === instanceId)
        bridge.close(1000, IDE_SOCKET_CLOSED);
  });

  /** Whether the request came from this computer, by its own address. */
  function onThisComputer(url: URL, clientIp: string): boolean {
    const host = url.hostname.replace(/^\[|\]$/g, "");
    return (
      isLoopbackAddress(clientIp) &&
      (host === "localhost" || isLoopbackAddress(host))
    );
  }

  /**
   * Close everything a signed-out device has open, and its alerts: by the
   * digest of its session token, the only form the device list keeps. A
   * renewed session's pages reconnect (with the new cookie) instead of
   * signing out.
   */
  function dropSession(binding: string, renewed = false) {
    const signedOut = (token: string | null) =>
      token !== null && pushSessionBinding(token) === binding;
    const [code, reason] = renewed
      ? [SESSION_RENEWED, "Session renewed"]
      : [4001, "Logged out"];
    for (const client of clients) {
      if (!signedOut(clientSessions.get(client) ?? null)) continue;
      webSocketCleanup.cleanup(client);
      client.close(code, reason);
    }
    for (const [socket, bridge] of ideBridges)
      if (signedOut(socket.data.sessionToken)) bridge.close(code, reason);
    try {
      webPush.revokeBinding(binding);
    } catch (error) {
      logger.warn("Web Push sign-out revocation failed", {
        error: (error as Error).message,
      });
    }
  }
  deps.signIns.onSignedOut(dropSession);

  function handleIdeRequest(
    req: Request,
    url: URL,
    server: Server<ListenerSocketData>,
  ): Promise<Response> | Response | undefined {
    const route = parseIdeRoute(url.pathname);
    const upstream = route ? deps.ide?.upstream(route.instanceId) : null;
    if (!route || !upstream)
      return new Response("This IDE isn't running. Open it again from Code.", {
        status: 404,
        headers: { "cache-control": "no-store" },
      });
    // Never another local service through the IDE (code-server's proxies).
    if (ideBlockedPath(upstream.provider, route.rest))
      return new Response("World doesn't forward port proxies.", {
        status: 403,
        headers: { "cache-control": "no-store" },
      });
    if (req.headers.get("upgrade")?.toLowerCase() === "websocket") {
      const data: IdeSocketData = {
        kind: "ide",
        sessionToken: sessionToken(req),
        instanceId: route.instanceId,
        ...ideSocketTarget(req, url, upstream),
      };
      const protocol = req.headers.get("sec-websocket-protocol");
      if (
        server.upgrade(req, {
          data,
          ...(protocol
            ? {
                headers: {
                  "sec-websocket-protocol": protocol.split(",")[0].trim(),
                },
              }
            : {}),
        })
      )
        return undefined;
      return new Response("websocket upgrade failed", { status: 400 });
    }
    return proxyIdeHttp(req, url, upstream);
  }

  async function handleConnectionHttpRequest(
    route: ParsedConnectionHttpRoute,
    url: URL,
    req: Request,
  ): Promise<Response> {
    if (route.kind === "error") {
      return connectionRoutingErrorResponse(route.error);
    }
    const coreId = route.requestedConnectionId;
    if (
      coreId !== undefined &&
      !connectionManager.has(coreId) &&
      deps.core?.manager.has(coreId)
    )
      return handleCoreFileHttpRequest(deps.core, route, url, req);

    let resolved: ReturnType<
      typeof resolveConnectionHttpRoute<LegacyConnectionRuntime>
    >;
    const generationText = url.searchParams.get("connection_generation");
    const requestedGeneration =
      generationText === null
        ? undefined
        : /^(0|[1-9]\d*)$/.test(generationText)
          ? Number(generationText)
          : generationText;
    try {
      resolved = resolveConnectionHttpRoute({
        route,
        requestedGeneration,
        registry: connectionManager,
        legacyLogger: legacyRoutingLogger,
      });
    } catch (error) {
      if (error instanceof ConnectionRoutingError) {
        return connectionRoutingErrorResponse(error);
      }
      return Response.json(
        { error: "connection routing failed" },
        { status: 500 },
      );
    }

    const { runtime: connection, endpoint } = resolved;
    if (connection.remotePlatform === "windows" && endpoint !== "herdr-info") {
      return publishConnectionHttpResponse(
        resolved,
        Response.json(
          {
            error:
              "Remote file transfers and agent history require a Unix SSH host.",
          },
          { status: 501 },
        ),
      );
    }
    try {
      let response: Response;
      if (endpoint === "herdr-info") {
        response = await connection.handleHerdrInfo();
      } else if (endpoint === "upload-image") {
        response = await connection.handleImageUpload(req);
      } else if (endpoint === "terminal-upload") {
        response = await connection.handleTerminalUpload(
          req,
          url.searchParams.get("filename"),
          resolved.isCurrent,
        );
      } else if (endpoint === "agent-session-download") {
        response = await connection.agentSessions.downloadFile({
          pane_id: url.searchParams.get("pane_id"),
          agent: url.searchParams.get("agent"),
          expected_session: url.searchParams.get("expected_session"),
        });
      } else if (endpoint === "agent-session-atif") {
        response = await connection.agentSessions.downloadAtif({
          pane_id: url.searchParams.get("pane_id"),
          agent: url.searchParams.get("agent"),
          expected_session: url.searchParams.get("expected_session"),
        });
      } else if (endpoint === "file-download") {
        try {
          response = await connection.files.downloadWorkspaceFile({
            ...workspaceFileParams(url),
            range: req.headers.get("range") ?? undefined,
            if_range: req.headers.get("if-range") ?? undefined,
          });
        } catch (error) {
          response = new Response((error as Error).message, { status: 400 });
        }
      } else if (endpoint === "file-upload") {
        try {
          const result = await connection.files.uploadWorkspaceFile(
            workspaceFileParams(url),
            req,
          );
          response = Response.json(result);
        } catch (error) {
          response = Response.json(
            { error: (error as Error).message },
            { status: 400 },
          );
        }
      } else {
        try {
          const result = await connection.files.deleteWorkspaceFile(
            workspaceFileParams(url),
          );
          response = Response.json(result);
        } catch (error) {
          response = Response.json(
            { error: (error as Error).message },
            { status: 400 },
          );
        }
      }
      return publishConnectionHttpResponse(resolved, response);
    } catch (error) {
      return publishConnectionHttpResponse(
        resolved,
        Response.json({ error: (error as Error).message }, { status: 500 }),
      );
    }
  }

  async function respond(
    req: Request,
    server: Server<ListenerSocketData>,
    /** The address this request's listener is bound to. */
    listenerHost: string,
  ): Promise<Response | undefined> {
    const requestPathname = rawRequestPathname(req.url);
    let url: URL;
    try {
      url = new URL(req.url);
    } catch {
      return new Response("invalid request URL", { status: 400 });
    }

    // Forwarded headers are untrusted; use the actual TCP peer address.
    const clientIp = server.requestIP(req)?.address ?? "unknown";
    const tokenLoginResponse = handleTokenLogin(req, clientIp);
    if (tokenLoginResponse) return tokenLoginResponse;

    if (url.pathname === "/health" || url.pathname === "/healthz") {
      return new Response("Ok", {
        status: 200,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }

    // Auth endpoints are reachable signed out, but only from World's own
    // origin: another site's page must neither guess a password, PIN or
    // code here nor sign this browser into a session of its choosing.
    const login = req.method === "POST" ? LOGIN_ROUTES[url.pathname] : null;
    if (login)
      return (
        browserRequestAdmissionError(req, listenerHost, config.publicOrigin) ??
        {
          password: handleLogin,
          pin: handlePinLogin,
          link: handleLinkLogin,
          code: handleCodeLogin,
        }[login](req, clientIp)
      );
    if (url.pathname === "/login") {
      return loginPage(req, onThisComputer(url, clientIp));
    }
    // The login page's logo and favicon must also work before login.
    if (url.pathname === "/herdr-world-icon-192.png") {
      return serveStatic(req, config.publicDir);
    }
    if (url.pathname === "/api/logout") {
      const response = handleLogout(req);
      const token = sessionToken(req);
      if (response.ok && config.authRequired && token) {
        // Its device leaves the list; dropSession closes what it has open.
        deps.signIns.forget(token);
        try {
          webPush.revokeSession(token);
        } catch (error) {
          logger.warn("Web Push logout revocation failed", {
            error: (error as Error).message,
          });
          return new Response("Unable to revoke push notifications", {
            status: 503,
            headers: { "cache-control": "no-store" },
          });
        }
        for (const client of clients) {
          if (clientSessions.get(client) !== token) continue;
          webSocketCleanup.cleanup(client);
          client.close(4001, "Logged out");
        }
        for (const [socket, bridge] of ideBridges)
          if (socket.data.sessionToken === token)
            bridge.close(4001, "Logged out");
      }
      return response;
    }

    if (url.pathname === SIGN_IN_CLI_PATH)
      return signInHttp.cli(
        req,
        server.requestIP(req),
        server.port ?? config.port,
        bearerAuth,
      );
    if (url.pathname === CONNECTIONS_CLI_PATH) {
      server.timeout(req, 70);
      return handleConnectionsCliEndpoint(req, server.requestIP(req), {
        ...deps.connectionCli,
        serverPort: server.port ?? config.port,
        bearerAuth,
      });
    }
    if (url.pathname === WEATHER_CLI_PATH && deps.weatherCli) {
      return handleWeatherCliEndpoint(req, server.requestIP(req), {
        serverPort: server.port ?? config.port,
        bearerAuth,
        handle: deps.weatherCli,
      });
    }
    if (url.pathname === SHIPYARD_CLI_PATH) {
      return handleShipyardCli(req, server.requestIP(req), {
        serverPort: server.port ?? config.port,
        bearerAuth,
        service: deps.shipyard.service,
      });
    }
    if (url.pathname === ASK_PEER_PATH)
      // Sibling World instances on this machine: their own per-run token.
      return worldCli.peerHttp(req, server.requestIP(req)?.address);
    if (url.pathname === WORLD_CLI_PATH) {
      // `ask --wait` holds a call for up to 20 s; Bun's default idle
      // timeout (10 s) would cut it.
      server.timeout(req, WORLD_CLI_IDLE_TIMEOUT_SECONDS);
      return worldCli.http(
        req,
        server.requestIP(req),
        server.port ?? config.port,
        bearerAuth,
      );
    }

    // Loopback listeners retain World's trusted local access policy.
    if (!isAuthed(req)) {
      const accept = req.headers.get("accept") ?? "";
      if (req.method === "GET" && accept.includes("text/html")) {
        return unauthenticatedLoginRedirect(req);
      }
      return new Response("unauthorized", { status: 401 });
    }

    const admissionError = browserRequestAdmissionError(
      req,
      listenerHost,
      config.publicOrigin,
    );
    if (admissionError) return admissionError;

    if (
      url.pathname === SIGN_IN_PATH ||
      url.pathname.startsWith(`${SIGN_IN_PATH}/`)
    )
      return signInHttp.handle(
        req,
        url,
        server.port ?? config.port,
        sessionToken(req),
      );

    if (url.pathname.startsWith("/ide/"))
      return handleIdeRequest(req, url, server);

    if (url.pathname === "/api/notifications/push") {
      return webPush.handle(req, sessionToken(req));
    }

    if (url.pathname === "/ws") {
      if (server.upgrade(req, { data: { sessionToken: sessionToken(req) } }))
        return undefined;
      return new Response("websocket upgrade failed", { status: 400 });
    }
    if (url.pathname === "/api/instance-settings")
      return handleInstanceSettings(req, settings);
    if (url.pathname === "/api/health") {
      return Response.json({
        ok: true,
        version: config.appVersion,
        socket: config.socketPath,
        auth_required: config.authRequired,
      });
    }
    if (url.pathname === "/api/update/check" && req.method === "GET") {
      server.timeout(req, UPDATE_HTTP_IDLE_TIMEOUT_SECONDS);
      return handleUpdateCheck(req);
    }
    if (url.pathname === "/api/update/install" && req.method === "POST") {
      // Binary download and verification can exceed Bun's default ten-second
      // request timeout. Keep the larger budget scoped to update requests.
      server.timeout(req, UPDATE_HTTP_IDLE_TIMEOUT_SECONDS);
      return handleUpdateInstall(req);
    }
    if (url.pathname === "/api/herdr/status" && req.method === "GET") {
      return handleHerdrStatus();
    }
    if (url.pathname === "/api/herdr/setup" && req.method === "POST") {
      // Herdr download plus service start shares the update budget.
      server.timeout(req, UPDATE_HTTP_IDLE_TIMEOUT_SECONDS);
      return handleHerdrSetup(req);
    }
    if (url.pathname === "/api/herdr/upgrade") {
      if (req.method === "POST") return handleHerdrUpgrade(req);
      if (req.method === "GET") return handleHerdrUpgradeStatus();
    }
    const officeObservabilityResponse = await handleOfficeObservability(
      req,
      url.pathname,
    );
    if (officeObservabilityResponse) return officeObservabilityResponse;
    const sharesResponse =
      deps.shares && (await serveShare(deps.shares, req, url.pathname));
    if (sharesResponse) return sharesResponse;
    const sourcesResponse = await handleWorldSources(req, url.pathname);
    if (sourcesResponse) return sourcesResponse;
    const shipyardResponse = await deps.shipyard.http(req, url.pathname);
    if (shipyardResponse) return shipyardResponse;
    const connectionRoute = parseConnectionHttpRoute(
      requestPathname,
      req.method,
    );
    if (connectionRoute) {
      if (
        connectionRoute.kind === "connection" &&
        connectionRoute.endpoint === "terminal-upload"
      ) {
        server.timeout(req, TERMINAL_UPLOAD_TIMEOUT_MS / 1000);
      }
      if (
        connectionRoute.kind === "connection" &&
        connectionRoute.endpoint === "file-download" &&
        url.searchParams.get("inline") === "1" &&
        isHtmlPath(url.searchParams.get("path") ?? "")
      ) {
        // HTML preparation can require several bounded SSH resource reads.
        server.timeout(req, DOWNLOAD_TIMEOUT_MS / 1000);
      }
      return handleConnectionHttpRequest(connectionRoute, url, req);
    }
    // Everything else: serve the built frontend (embedded or on-disk).
    const page = await serveStatic(
      req,
      config.publicDir,
      (await settings.read()).title_suffix,
    );
    // A page load keeps this World's session cookie current (#1250).
    if (req.headers.get("accept")?.includes("text/html"))
      for (const [name, value] of sessionCookieRefresh(req))
        page.headers.append(name, value);
    return page;
  }

  const websocket: WebSocketHandler<ListenerSocketData> = {
    perMessageDeflate: WS_PER_MESSAGE_DEFLATE,
    open(ws) {
      if (isIdeSocket(ws)) {
        const bridge = new IdeSocketBridge(ws);
        ideBridges.set(ws, bridge);
        // Revoked between the upgrade and now: close, don't connect.
        if (deps.ide?.upstream(ws.data.instanceId)) bridge.open();
        else bridge.close(1000, IDE_SOCKET_CLOSED);
        return;
      }
      clients.add(ws);
      clientSessions.set(ws, ws.data.sessionToken);
      logOpened(ws);
      notifyBrowserClientCount();
      safeSend(
        ws,
        JSON.stringify({
          hello: true,
          service_incarnation: deps.serviceIncarnation,
          socket: config.socketPath,
          bridge_protocol_version: 2,
          adapters: productionAdapterDescriptors(),
          default_connection_id: connectionManager.defaultId(),
          capabilities: {
            connection_id: true,
            connection_scoped_http: true,
            file_reveal: canRevealFiles(ws.remoteAddress),
            connection_runtime_generation: true,
            world_snapshot_chunks: true,
            world_snapshot_chunk_admission: true,
            world_snapshot: true,
            world_observation_v1: true,
            world_shared_acquisition: true,
            embedded_assistant: true,
            herdr_task_notifications: config.taskNotificationSource === "herdr",
          },
        }),
        "hello",
      );
    },
    drain(ws) {
      if (isIdeSocket(ws)) return;
      browsers.drained(ws);
      // The viewer caught up: send the newest repaint we held back.
      flushCoalescedMessages(ws, {
        cleanup: () => {
          webSocketCleanup.cleanup(ws);
        },
        warn: (detail) =>
          logger.warn("websocket send failed", {
            detail: detail.replace(/^\[bridge\] /, ""),
          }),
      });
    },
    message(ws, message) {
      // A session past its lifetime, or signed out, ends here even while
      // its socket stays open; a live one counts as the device in use.
      if (!sessionLive(ws.data.sessionToken)) {
        if (isIdeSocket(ws)) ideBridges.get(ws)?.close(4001, "Logged out");
        else {
          webSocketCleanup.cleanup(ws);
          ws.close(4001, "Logged out");
        }
        return;
      }
      if (isIdeSocket(ws)) {
        ideBridges.get(ws)?.message(message);
        return;
      }
      if (!clients.has(ws) || stopping()) return;
      const text = typeof message === "string" ? message : message.toString();
      const { id, method, connectionId, connectionGeneration, lane } =
        parseRpcMeta(text);
      const startedAt = clock.monotonic();
      let responseConnectionId: string | null = null;
      let logConnectionId: string | null = null;
      if (method && !isBridgeGlobalMethod(method)) {
        if (connectionId === undefined) {
          responseConnectionId = connectionManager.defaultId();
          logConnectionId = responseConnectionId;
        } else {
          try {
            responseConnectionId = validateConnectionId(connectionId);
            logConnectionId = responseConnectionId;
          } catch {
            logConnectionId = "invalid";
          }
        }
      }
      void track(
        runInSshLane(lane, () => handleRpc(ws, text))
          .then(() => {
            const outcome = takeRpcOutcome(ws, id);
            logRpc(
              ws,
              method,
              startedAt,
              outcome?.status ?? "ok",
              logConnectionId,
              outcome?.detail,
            );
          })
          .catch((e) => {
            logRpc(
              ws,
              method,
              startedAt,
              "error",
              logConnectionId,
              (e as Error).message,
            );
            const errorMessage: Record<string, unknown> = {
              error: { message: (e as Error).message },
            };
            if (id) errorMessage.id = id;
            safeSend(
              ws,
              responseConnectionId
                ? serializeConnectionEnvelope(
                    responseConnectionId,
                    errorMessage,
                    typeof connectionGeneration === "number"
                      ? connectionGeneration
                      : undefined,
                  )
                : JSON.stringify(errorMessage),
              "message-error",
            );
          }),
      );
    },
    close(ws, code, reason) {
      if (isIdeSocket(ws)) {
        ideBridges.get(ws)?.close(code, reason);
        ideBridges.delete(ws);
        return;
      }
      snapshotAdmission.retire(ws);
      for (const watcher of conversationWatchers.get(ws) ?? [])
        watcher.unwatch(ws);
      conversationWatchers.delete(ws);
      logClosed(ws, code, reason);
    },
  };

  const serveOn = (hostname: string, port: number) =>
    Bun.serve<ListenerSocketData>({
      port,
      hostname,
      tls: config.tls,
      maxRequestBodySize: terminalUploadRequestBodyLimit(),
      fetch: (req, server) =>
        stopping()
          ? new Response("World is stopping", {
              status: 503,
              headers: { "cache-control": "no-store", "retry-after": "1" },
            })
          : track(respond(req, server, hostname)),
      websocket,
    });
  const main = serveOn(config.host, config.port);
  // "Let devices on my network connect": more listeners on the same port.
  const network = createNetworkListeners({
    offered: offersNetworkSwitch(config),
    open: (address) => serveOn(address, main.port ?? config.port),
    log: (message) => logger.warn(message),
  });
  const signInHttp = createSignInHttp({
    config,
    signIns: deps.signIns,
    network,
    renew: (req, how) => deps.auth.newSessionHeaders(req, how),
  });
  const listening = signInHttp.applyNetwork();
  if (listening.length)
    logger.info("Devices on the network can connect", {
      addresses: listening.join(" "),
    });
  deps.networkReady?.(network);
  return main;
}
