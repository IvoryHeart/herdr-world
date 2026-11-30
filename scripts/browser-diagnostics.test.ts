import { expect, test } from "bun:test";
import { chmod, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withBrowserDeadline } from "../web/src/browserChrome";
import {
  runBrowserDiagnostics,
  type DiagnosticChild,
} from "./browser-diagnostics";

const adapter = new URL("./browser-diagnostics.ts", import.meta.url).pathname;

function fakeChrome(exit: Promise<number>, stderr: string): DiagnosticChild {
  return {
    exited: exit,
    signalCode: null,
    stderr: new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(stderr));
        void exit.then(() => controller.close());
      },
    }),
    kill: () => {},
  };
}

test("browser diagnostics preserve Chrome arguments and exit status while recording lifecycle", async () => {
  const directory = await mkdtemp(join(tmpdir(), "browser-diagnostics-test-"));
  const ready = Promise.withResolvers<void>();
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request, server) {
      if (new URL(request.url).pathname === "/ready") {
        await ready.promise;
        return new Response("ready");
      }
      if (server.upgrade(request)) return;
      return new Response("not found", { status: 404 });
    },
    websocket: {
      message(socket, data) {
        const message = JSON.parse(String(data));
        const target = {
          targetId: "synthetic-page",
          type: "page",
          url: "http://fixture.example.test/",
        };
        const result =
          message.method === "Target.getTargets"
            ? { targetInfos: [target] }
            : message.method === "Runtime.evaluate"
              ? { result: { value: '{"readyState":"complete"}' } }
              : {};
        socket.send(JSON.stringify({ id: message.id, result }));
        if (message.method === "Target.attachToTarget") {
          socket.send(
            JSON.stringify({
              method: "Target.attachedToTarget",
              params: { sessionId: "synthetic-session", targetInfo: target },
            }),
          );
        }
        if (message.method === "Page.setLifecycleEventsEnabled") {
          socket.send(
            JSON.stringify({
              method: "Page.lifecycleEvent",
              params: { name: "DOMContentLoaded" },
            }),
          );
        }
        if (message.method === "Runtime.enable") {
          socket.send(
            JSON.stringify({
              method: "Runtime.exceptionThrown",
              params: { exceptionDetails: { text: "synthetic fixture error" } },
            }),
          );
        }
        if (message.method === "Runtime.evaluate") ready.resolve();
      },
    },
  });
  try {
    let forwarded: string[] = [];
    const stderr: Uint8Array[] = [];
    const listeners = [
      process.listenerCount("SIGTERM"),
      process.listenerCount("SIGINT"),
    ];
    const loggedPageAttached = async () => {
      const files = await readdir(join(directory, "logs")).catch(() => []);
      for (const file of files)
        if (
          (await readFile(join(directory, "logs", file), "utf8")).includes(
            '"document-state"',
          )
        )
          return true;
      return false;
    };
    const result = runBrowserDiagnostics(
      {
        executable: "fake-chrome",
        directory: join(directory, "logs"),
        args: ["--window-size=1440,900", "http://fixture.example.test/"],
      },
      {
        spawn: (argv) => {
          forwarded = argv.slice(1);
          return fakeChrome(
            ready.promise
              .then(async () => {
                // Exit once the adapter has logged the document-state reply it has received.
                const deadline = Date.now() + 5_000;
                while (!(await loggedPageAttached()) && Date.now() < deadline)
                  await new Promise<void>((resolve) => setImmediate(resolve));
              })
              .then(() => 7),
            "DevTools listening on " +
              server.url.href.replace("http:", "ws:") +
              "\n",
          );
        },
        writeStderr: (chunk) => {
          stderr.push(chunk);
        },
      },
    );
    expect(await withBrowserDeadline(result, "diagnostic adapter", 5000)).toBe(
      7,
    );
    expect(forwarded).toEqual([
      "--enable-logging=stderr",
      "--remote-debugging-port=0",
      "--window-size=1440,900",
      "http://fixture.example.test/",
    ]);
    expect(Buffer.concat(stderr).toString()).toContain("DevTools listening on");
    expect([
      process.listenerCount("SIGTERM"),
      process.listenerCount("SIGINT"),
    ]).toEqual(listeners);
    const files = await readdir(join(directory, "logs"));
    expect(files).toHaveLength(1);
    const events = (await readFile(join(directory, "logs", files[0]!), "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(events[0]).toMatchObject({
      event: "launch",
      data: { executable: "fake-chrome" },
    });
    expect(events.map((event) => event.event)).toEqual(
      expect.arrayContaining([
        "launch",
        "debugger-connected",
        "page-target",
        "page-attached",
        "document-state",
        "page-exception",
        "Page.lifecycleEvent",
        "exit",
      ]),
    );
    expect(events.find((event) => event.event === "exit").data.code).toBe(7);
  } finally {
    server.stop(true);
    await rm(directory, { recursive: true, force: true });
  }
});

test("browser diagnostics require explicit configuration", async () => {
  const child = Bun.spawn([process.execPath, adapter], {
    stdout: "ignore",
    stderr: "pipe",
    env: {
      ...process.env,
      HERDR_DIAGNOSTIC_CHROME: "",
      HERDR_BROWSER_DIAGNOSTICS_DIR: "",
    },
  });
  expect(await child.exited).not.toBe(0);
  expect(await new Response(child.stderr).text()).toContain(
    "Set HERDR_DIAGNOSTIC_CHROME",
  );
});

test("lifecycle evidence identifies pre-fixture document and request failures across isolated pages", async () => {
  const directory = await mkdtemp(join(tmpdir(), "diagnostic-startup-"));
  const exit = Promise.withResolvers<number>();
  const connected = Promise.withResolvers<void>();
  const commands: { id: number; method: string; sessionId?: string }[] = [];
  const socket = {
    send: (message: string) => commands.push(JSON.parse(message)),
    close: () => {},
    onopen: null,
    onmessage: null,
    onerror: null,
    onclose: null,
  } as Pick<
    WebSocket,
    "send" | "close" | "onopen" | "onmessage" | "onerror" | "onclose"
  >;
  const emit = (message: object) =>
    socket.onmessage?.call(
      socket as WebSocket,
      new MessageEvent("message", { data: JSON.stringify(message) }),
    );
  const result = runBrowserDiagnostics(
    { executable: "synthetic", directory, args: [] },
    {
      spawn: () =>
        fakeChrome(
          exit.promise,
          "DevTools listening on ws://fixture.example.test/\n",
        ),
      writeStderr: () => {},
      connect: () => {
        connected.resolve();
        return socket;
      },
    },
  );
  try {
    await connected.promise;
    socket.onopen?.call(socket as WebSocket, new Event("open"));
    for (const sessionId of ["page-a", "page-b"]) {
      emit({
        method: "Target.attachedToTarget",
        params: {
          sessionId,
          targetInfo: {
            targetId: sessionId + "-target",
            type: "page",
            url: "about:blank",
          },
        },
      });
      emit({
        method: "Page.frameNavigated",
        sessionId,
        params: {
          frame: {
            id: "main",
            url: `http://fixture.example.test/${sessionId}`,
          },
        },
      });
      emit({
        method: "Network.requestWillBeSent",
        sessionId,
        params: {
          requestId: "same-id",
          type: "Script",
          request: {
            url: `http://fixture.example.test/${sessionId}.js`,
            method: "GET",
          },
        },
      });
    }
    emit({
      method: "Network.loadingFailed",
      sessionId: "page-a",
      params: {
        requestId: "same-id",
        type: "Script",
        errorText: "net::ERR_CONNECTION_RESET",
      },
    });
    emit({
      method: "Network.responseReceived",
      sessionId: "page-b",
      params: {
        requestId: "same-id",
        type: "Script",
        response: {
          url: "http://fixture.example.test/page-b.js",
          status: 503,
          mimeType: "text/plain",
        },
      },
    });
    emit({
      method: "Runtime.exceptionThrown",
      sessionId: "page-b",
      params: {
        exceptionDetails: {
          text: "Uncaught SyntaxError",
          url: "http://fixture.example.test/page-b.js",
        },
      },
    });
    emit({
      method: "Log.entryAdded",
      sessionId: "page-a",
      params: {
        entry: { level: "error", text: "Failed to load module script" },
      },
    });
    emit({
      method: "Page.lifecycleEvent",
      sessionId: "page-a",
      params: { name: "DOMContentLoaded" },
    });
    const evaluations = commands.filter(
      (command) => command.method === "Runtime.evaluate",
    );
    for (const command of evaluations)
      emit({
        id: command.id,
        sessionId: command.sessionId,
        result: {
          result: {
            value: JSON.stringify({
              url: `http://fixture.example.test/${command.sessionId}`,
              readyState: "interactive",
              visibility: "visible",
            }),
          },
        },
      });
    exit.resolve(0);
    expect(await result).toBe(0);
    const [file] = await readdir(directory);
    const events = (await readFile(join(directory, file!), "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(
      events.find((event) => event.event === "Network.loadingFailed").data,
    ).toMatchObject({
      sessionId: "page-a",
      targetId: "page-a-target",
      requestId: "same-id",
      url: "http://fixture.example.test/page-a.js",
      errorText: "net::ERR_CONNECTION_RESET",
    });
    expect(
      events.find((event) => event.event === "response").data,
    ).toMatchObject({
      sessionId: "page-b",
      targetId: "page-b-target",
      requestId: "same-id",
      status: 503,
    });
    expect(
      events.find((event) => event.event === "page-exception").data,
    ).toMatchObject({
      sessionId: "page-b",
      targetId: "page-b-target",
      exceptionDetails: { text: "Uncaught SyntaxError" },
    });
    expect(
      events.find((event) => event.event === "page-log").data,
    ).toMatchObject({ sessionId: "page-a", entry: { level: "error" } });
    for (const sessionId of ["page-a", "page-b"]) {
      const states = events.filter(
        (event) =>
          event.event === "document-state" &&
          event.data.sessionId === sessionId,
      );
      expect(states.map((event) => event.data.reason)).toContain("navigation");
      expect(
        states.some((event) =>
          event.data.result.result.value.includes('"readyState":"interactive"'),
        ),
      ).toBe(true);
    }
    expect(
      events.filter(
        (event) =>
          event.event === "document-state" &&
          event.data.reason === "DOMContentLoaded",
      ),
    ).toHaveLength(1);
    expect(
      commands.filter((command) => command.method === "Log.enable"),
    ).toHaveLength(2);
  } finally {
    exit.resolve(0);
    await result;
    await rm(directory, { recursive: true, force: true });
  }
});

test("diagnostic completion releases observer callbacks before its log can be removed", async () => {
  const directory = await mkdtemp(join(tmpdir(), "diagnostic-observer-"));
  const socket = {
    send: () => {},
    close: () => {},
    onopen: null,
    onmessage: null,
    onerror: null,
    onclose: null,
  } as Pick<
    WebSocket,
    "send" | "close" | "onopen" | "onmessage" | "onerror" | "onclose"
  >;
  const exit = Promise.withResolvers<number>();
  const connected = Promise.withResolvers<void>();
  try {
    const result = runBrowserDiagnostics(
      { executable: "synthetic", directory, args: [] },
      {
        spawn: () =>
          fakeChrome(
            exit.promise,
            "DevTools listening on ws://fixture.example.test/\n",
          ),
        writeStderr: () => {},
        connect: () => {
          connected.resolve();
          return socket;
        },
      },
    );
    await connected.promise;
    exit.resolve(7);
    expect(await result).toBe(7);
    await rm(directory, { recursive: true, force: true });
    // The peer may finish its close handshake after the caller removes the log.
    expect(() =>
      socket.onclose?.call(socket as WebSocket, new CloseEvent("close")),
    ).not.toThrow();
    expect([
      socket.onopen,
      socket.onmessage,
      socket.onerror,
      socket.onclose,
    ]).toEqual([null, null, null, null]);
  } finally {
    exit.resolve(7);
    await rm(directory, { recursive: true, force: true });
  }
});

test("stderr control mode preserves existing debugging flags without attaching an observer", async () => {
  const directory = await mkdtemp(
    join(tmpdir(), "browser-diagnostics-control-"),
  );
  try {
    let forwarded: string[] = [];
    const code = await runBrowserDiagnostics(
      {
        executable: "fake-chrome",
        directory: join(directory, "logs"),
        mode: "stderr",
        args: ["--remote-debugging-port=4321", "http://fixture.example.test/"],
      },
      {
        spawn: (argv) => {
          forwarded = argv.slice(1);
          return fakeChrome(Promise.resolve(7), "");
        },
      },
    );
    expect(code).toBe(7);
    expect(forwarded).toEqual([
      "--enable-logging=stderr",
      "--remote-debugging-port=4321",
      "http://fixture.example.test/",
    ]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("browser diagnostics exit when a descendant holds Chrome stderr open", async () => {
  const directory = await mkdtemp(join(tmpdir(), "browser-diagnostics-drain-"));
  const pidFile = join(directory, "descendant.pid");
  let adapterProcess: ReturnType<typeof Bun.spawn> | undefined;
  try {
    const fake = join(directory, "fake-chrome");
    await Bun.write(
      fake,
      process.platform === "win32"
        ? `#!/usr/bin/env bun
const descendant = Bun.spawn([process.execPath, "-e", "setTimeout(() => {}, 30000)"], { stdin: "ignore", stdout: "ignore", stderr: "inherit" });
await Bun.write(Bun.env.FAKE_PID_FILE, String(descendant.pid));
console.error("synthetic descendant retains stderr");
process.exit(7);
`
        : `#!/bin/sh
sleep 30 &
printf '%s' "$!" > "$FAKE_PID_FILE"
printf '%s\n' 'synthetic descendant retains stderr' >&2
exit 7
`,
    );
    await chmod(fake, 0o755);
    adapterProcess = Bun.spawn([process.execPath, adapter], {
      stdout: "ignore",
      stderr: "ignore",
      env: {
        ...process.env,
        HERDR_DIAGNOSTIC_CHROME: fake,
        HERDR_BROWSER_DIAGNOSTICS_DIR: join(directory, "logs"),
        FAKE_PID_FILE: pidFile,
      },
    });
    expect(
      await withBrowserDeadline(adapterProcess.exited, "stderr drain", 3000),
    ).toBe(7);
    const files = await readdir(join(directory, "logs"));
    expect(
      await readFile(join(directory, "logs", files[0]!), "utf8"),
    ).toContain('"event":"stderr-drain-timeout"');
  } finally {
    const pid = Number(await readFile(pidFile, "utf8").catch(() => "0"));
    if (pid > 0) {
      try {
        process.kill(pid, "SIGKILL");
      } catch {}
    }
    adapterProcess?.kill("SIGKILL");
    if (adapterProcess) await adapterProcess.exited;
    await rm(directory, { recursive: true, force: true });
  }
});

test("diagnostic CLI preserves argument boundaries, stdout, stderr and exit status", async () => {
  const directory = await mkdtemp(join(tmpdir(), "diagnostic-cli-"));
  try {
    const fake = join(directory, "fake chrome");
    await Bun.write(
      fake,
      process.platform === "win32"
        ? '#!/usr/bin/env bun\nconsole.log(JSON.stringify(process.argv.slice(2)));\nconsole.error("synthetic chrome stderr boundary");\nprocess.exit(7);\n'
        : "#!/bin/sh\nprintf '%s\\0' \"$@\"\nprintf '%s\\n' 'synthetic chrome stderr boundary' >&2\nexit 7\n",
    );
    await chmod(fake, 0o755);
    const args = [
      "--window-size=1440,900",
      "http://fixture.example.test/a b",
      "",
      "synthetic\nargument",
    ];
    const child = Bun.spawn([process.execPath, adapter, ...args], {
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...process.env,
        HERDR_DIAGNOSTIC_CHROME: fake,
        HERDR_BROWSER_DIAGNOSTICS_DIR: join(directory, "logs"),
        HERDR_BROWSER_DIAGNOSTICS_MODE: "lifecycle",
      },
    });
    expect(await child.exited).toBe(7);
    expect(await new Response(child.stderr).text()).toContain(
      "synthetic chrome stderr boundary",
    );
    const output = await new Response(child.stdout).text();
    expect(
      process.platform === "win32"
        ? JSON.parse(output)
        : output.split("\0").slice(0, -1),
    ).toEqual([
      "--enable-logging=stderr",
      "--remote-debugging-port=0",
      ...args,
    ]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
