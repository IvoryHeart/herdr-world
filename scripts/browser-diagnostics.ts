#!/usr/bin/env bun
// Opt-in Chrome adapter for lifecycle comparisons; preserves the caller's arguments.
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

export type DiagnosticChild = {
  stderr: ReadableStream<Uint8Array>;
  exited: Promise<number>;
  signalCode?: unknown;
  kill: (signal?: NodeJS.Signals) => void;
};
type DiagnosticSocket = Pick<
  WebSocket,
  "send" | "close" | "onopen" | "onmessage" | "onerror" | "onclose"
>;
type DiagnosticOptions = {
  executable?: string;
  directory?: string;
  mode?: string;
  args: readonly string[];
};
type DiagnosticDependencies = {
  spawn?: (argv: string[]) => DiagnosticChild;
  writeStderr?: (chunk: Uint8Array) => void;
  connect?: (endpoint: string) => DiagnosticSocket;
};

/** The CLI and in-process fixtures share observation, forwarding and drain behavior. */
export async function runBrowserDiagnostics(
  options: DiagnosticOptions,
  dependencies: DiagnosticDependencies = {},
): Promise<number> {
  const { executable, directory, args } = options;
  const mode = options.mode || "lifecycle";
  if (!executable || !directory) {
    throw new Error(
      "Set HERDR_DIAGNOSTIC_CHROME and HERDR_BROWSER_DIAGNOSTICS_DIR",
    );
  }
  if (mode !== "lifecycle" && mode !== "stderr") {
    throw new Error(
      "HERDR_BROWSER_DIAGNOSTICS_MODE must be lifecycle or stderr",
    );
  }
  mkdirSync(directory, { recursive: true });
  const output = join(directory, `browser-${crypto.randomUUID()}.ndjson`);
  const record = (event: string, data: unknown) =>
    appendFileSync(
      output,
      `${JSON.stringify({ at: Date.now(), event, data })}\n`,
    );
  record("launch", { executable, args, mode });
  const spawn =
    dependencies.spawn ??
    ((argv: string[]) =>
      Bun.spawn(argv, { stdin: "inherit", stdout: "inherit", stderr: "pipe" }));
  const writeStderr =
    dependencies.writeStderr ??
    ((chunk: Uint8Array) => process.stderr.write(chunk));
  const child = spawn([
    executable,
    "--enable-logging=stderr",
    ...(mode === "lifecycle" &&
    !args.some((arg) => arg.startsWith("--remote-debugging-port"))
      ? ["--remote-debugging-port=0"]
      : []),
    ...args,
  ]);
  let socket: DiagnosticSocket | undefined;
  let sequence = 0;
  let stopTimer: ReturnType<typeof setTimeout> | undefined;
  const pending = new Map<
    number,
    { method: string; sessionId?: string; reason?: string }
  >();
  const attached = new Set<string>();
  const pages = new Map<string, { targetId: string; pageUrl: string }>();
  const requests = new Map<
    string,
    Map<string, { url: string; method: string; type: string }>
  >();
  const send = (
    method: string,
    params = {},
    sessionId?: string,
    reason?: string,
  ) => {
    const id = ++sequence;
    pending.set(id, { method, sessionId, reason });
    socket?.send(JSON.stringify({ id, method, params, sessionId }));
  };
  const documentState = (session: string, reason: string) =>
    send(
      "Runtime.evaluate",
      {
        expression:
          "JSON.stringify({readyState:document.readyState,visibility:document.visibilityState,url:location.href,boardProgress:window.__boardTestProgress})",
        returnByValue: true,
      },
      session,
      reason,
    );
  function observe(endpoint: string) {
    if (socket) return;
    socket = dependencies.connect?.(endpoint) ?? new WebSocket(endpoint);
    socket.onopen = () => {
      record("debugger-connected", {});
      send("Target.setDiscoverTargets", { discover: true });
      send("Target.getTargets");
    };
    const attach = (target: {
      targetId: string;
      type: string;
      url: string;
    }) => {
      if (target.type !== "page" || attached.has(target.targetId)) return;
      attached.add(target.targetId);
      record("page-target", target);
      send("Target.attachToTarget", {
        targetId: target.targetId,
        flatten: true,
      });
    };
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(String(data));
      const command = message.id ? pending.get(message.id) : undefined;
      const method = command?.method ?? message.method;
      const sessionId = message.sessionId ?? command?.sessionId;
      const page = { sessionId, ...pages.get(sessionId) };
      const recordPage = (event: string, data: object) =>
        record(event, { ...page, ...data });
      if (message.id) pending.delete(message.id);
      if (message.error)
        recordPage("debugger-error", { method, error: message.error });
      if (method === "Target.getTargets") {
        for (const target of message.result?.targetInfos ?? []) attach(target);
      }
      if (method === "Target.targetCreated") attach(message.params.targetInfo);
      if (method === "Target.attachedToTarget") {
        const session = message.params.sessionId;
        pages.set(session, {
          targetId: message.params.targetInfo.targetId,
          pageUrl: message.params.targetInfo.url,
        });
        requests.set(session, new Map());
        record("page-attached", {
          sessionId: session,
          ...message.params.targetInfo,
        });
        send("Runtime.enable", {}, session);
        send("Page.enable", {}, session);
        send("Network.enable", {}, session);
        send("Log.enable", {}, session);
        send("Page.setLifecycleEventsEnabled", { enabled: true }, session);
        documentState(session, "attached");
      }
      if (method === "Runtime.evaluate")
        recordPage("document-state", {
          reason: command?.reason,
          result: message.result,
        });
      if (method === "Page.frameNavigated") {
        const frame = message.params.frame;
        if (!frame.parentId && pages.has(sessionId)) {
          pages.get(sessionId)!.pageUrl = frame.url;
          documentState(sessionId, "navigation");
        }
        recordPage(method, message.params);
      }
      if (
        method === "Page.lifecycleEvent" &&
        ["DOMContentLoaded", "load"].includes(message.params.name)
      )
        documentState(sessionId, message.params.name);
      if (method === "Runtime.exceptionThrown")
        recordPage("page-exception", message.params);
      if (method === "Log.entryAdded") recordPage("page-log", message.params);
      if (method === "Runtime.consoleAPICalled") {
        recordPage("page-console", {
          type: message.params.type,
          args: message.params.args.map(
            (arg: { value?: unknown; description?: string }) =>
              String(arg.value ?? arg.description ?? "").slice(0, 2000),
          ),
        });
      }
      if (method === "Network.requestWillBeSent") {
        const { requestId, request, type } = message.params;
        requests
          .get(sessionId)
          ?.set(requestId, { url: request.url, method: request.method, type });
        recordPage("request", {
          requestId,
          url: request.url,
          method: request.method,
          type,
          ...(new URL(request.url).pathname === "/result"
            ? { result: request.postData }
            : {}),
        });
      }
      if (method === "Network.responseReceived") {
        const { requestId, response, type } = message.params;
        recordPage("response", {
          requestId,
          url: response.url,
          status: response.status,
          mimeType: response.mimeType,
          type,
        });
      }
      if (method === "Network.loadingFailed")
        recordPage(method, {
          ...requests.get(sessionId)?.get(message.params.requestId),
          ...message.params,
        });
      if (["Network.loadingFinished", "Network.loadingFailed"].includes(method))
        requests.get(sessionId)?.delete(message.params.requestId);
      if (method === "Target.detachedFromTarget") {
        pages.delete(message.params.sessionId);
        requests.delete(message.params.sessionId);
      }
      if (
        [
          "Page.lifecycleEvent",
          "Target.targetCrashed",
          "Inspector.detached",
        ].includes(method)
      ) {
        recordPage(method, message.params);
      }
    };
    socket.onerror = () => record("debugger-connection-error", {});
    socket.onclose = () => record("debugger-closed", {});
  }
  const handlers = new Map<NodeJS.Signals, () => void>();
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    const handler = () => {
      record("signal", { signal });
      child.kill(signal);
      stopTimer ??= setTimeout(() => {
        record("forced-stop", {});
        child.kill("SIGKILL");
      }, 1000);
      stopTimer.unref();
    };
    handlers.set(signal, handler);
    process.on(signal, handler);
  }
  try {
    const stderrReader = child.stderr.getReader();
    const readStderr = (async () => {
      const decoder = new TextDecoder();
      let remainder = "";
      while (true) {
        const { value: chunk, done } = await stderrReader.read();
        if (done) break;
        writeStderr(chunk);
        remainder += decoder.decode(chunk, { stream: true });
        const lines = remainder.split("\n");
        remainder = lines.pop() ?? "";
        for (const line of lines) {
          record("chrome-stderr", line);
          const endpoint = line.match(
            /DevTools listening on (ws:\/\/\S+)/,
          )?.[1];
          if (endpoint && mode === "lifecycle") observe(endpoint);
        }
      }
      remainder += decoder.decode();
      if (remainder) record("chrome-stderr", remainder);
    })();
    const code = await child.exited;
    clearTimeout(stopTimer);
    let drainTimer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      readStderr,
      new Promise<void>((resolve) => {
        drainTimer = setTimeout(() => {
          record("stderr-drain-timeout", {});
          void stderrReader
            .cancel()
            .catch((error) => record("stderr-cancel-error", String(error)));
          resolve();
        }, 1000);
      }),
    ]);
    clearTimeout(drainTimer);
    record("exit", { code, signal: child.signalCode });
    return code;
  } finally {
    if (socket) {
      // Closing is asynchronous: no observer may write after the caller takes
      // ownership of the completed log (or removes its fixture directory).
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      socket.close();
    }
    for (const [signal, handler] of handlers) process.off(signal, handler);
  }
}

if (import.meta.main)
  process.exit(
    await runBrowserDiagnostics({
      executable: Bun.env.HERDR_DIAGNOSTIC_CHROME,
      directory: Bun.env.HERDR_BROWSER_DIAGNOSTICS_DIR,
      mode: Bun.env.HERDR_BROWSER_DIAGNOSTICS_MODE,
      args: process.argv.slice(2),
    }),
  );
