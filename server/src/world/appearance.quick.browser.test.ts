import { sharedBrowserBuild } from "../../../web/src/world/testing/sharedBrowserBuild";
import {
  launchTestBrowser,
  type TestBrowser,
} from "../../../scripts/testing/browser-session";
import { herdrRuntimeFixture } from "../adapters/testing/runtime";
import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import { BoardStore } from "./board-store";
import { savedBoardRows } from "../service/world-appearance";
import { createGuiSettingsStore } from "../config/gui-settings";
import { composeWorldPublication } from "../service/world-commands";
import { parseObservationBase } from "./observation-v1";
import { WorldSnapshotService } from "./snapshot";
import { WorldLedger } from "./world-ledger";
import {
  stopChrome,
  waitForChromePort,
  withBrowserDeadline,
  BROWSER_STARTUP_TIMEOUT_MS,
} from "../../../web/src/browserChrome";
const chrome =
  Bun.env.CHROME_BIN || Bun.which("google-chrome") || Bun.which("chromium");

test.skipIf(!chrome)(
  "shared appearance survives independent desktop and phone clients, native failure and per-pane reset",
  async () => {
    await mkdir(".agents/delivery", { recursive: true });
    const dir = await mkdtemp(
      join(process.cwd(), ".agents/delivery/appearance-browser-"),
    );
    const board = new BoardStore(join(dir, "board.json"));
    const events = new Set<ReadableStreamDefaultController<Uint8Array>>();
    const streamRequested = Promise.withResolvers<void>();
    const openStreams = Promise.withResolvers<void>();
    const publish = (control: Record<string, unknown>) => {
      const event = new TextEncoder().encode(
        `data: ${JSON.stringify(control)}\n\n`,
      );
      for (const stream of events) stream.enqueue(event);
    };
    const results = [
      Promise.withResolvers<string[]>(),
      Promise.withResolvers<string[]>(),
    ];
    const adapterResult = Promise.withResolvers<string[]>();
    const adapterTools =
      Promise.withResolvers<
        (
          method: string,
          params?: Record<string, unknown>,
        ) => Promise<Record<string, unknown>>
      >();
    const calls: { method: string; params: Record<string, unknown> }[] = [];
    const manualRenames: { tabId: string; label: string }[] = [];
    let destination = false,
      moved = false;
    let label = "Analysis",
      failName = false;
    const assets = new Map<string, Blob>();
    /** The one Herdr connection, `alpha`, on runtime generation 3. */
    const lease = (connectionId: string) =>
      connectionId !== "alpha"
        ? null
        : {
            connectionId,
            generation: 3,
            isCurrent: () => true,
            runtime: {
              tabAutoRenamer: {
                markManualRename: (tabId: string, label: string) =>
                  manualRenames.push({ tabId, label }),
              },
              ...herdrRuntimeFixture({
                call: async (
                  method: string,
                  params: Record<string, unknown>,
                ) => {
                  if (method === "pane.list")
                    return {
                      panes: (destination ? [1, 2, 3] : [1, 2]).map(
                        (number) => ({
                          workspace_id: "space-1",
                          pane_id: `pane-${number}`,
                          terminal_id: `terminal-${number}`,
                          tab_id:
                            number === 3 || (moved && number === 2)
                              ? "tab-2"
                              : "tab-1",
                        }),
                      ),
                    };
                  if (method === "tab.list")
                    return {
                      tabs: [
                        { workspace_id: "space-1", tab_id: "tab-1", label },
                        ...(destination
                          ? [
                              {
                                workspace_id: "space-1",
                                tab_id: "tab-2",
                                label: "Destination",
                              },
                            ]
                          : []),
                      ],
                    };
                  if (method === "workspace.list")
                    return {
                      workspaces: [{ workspace_id: "space-1" }],
                    };
                  if (method === "tab.rename") {
                    if (failName) {
                      failName = false;
                      throw new Error("Synthetic native rename refused");
                    }
                    label = String(params.label);
                    return {};
                  }
                  throw new Error("unexpected native method");
                },
              }),
            },
          };
    const connectionManager = {
      has: (connectionId: string) => connectionId === "alpha",
      readyRuntimeLease: lease,
    } as never;
    // World itself, as the service composes it: the editor renames the tab
    // through `world.command`, settled by World's next read of Herdr.
    let now = 1_000;
    const snapshots = new WorldSnapshotService(
      {
        list: () => [
          {
            id: "alpha",
            label: "Example connection",
            source: "synthetic",
            is_default: true,
            state: "ready" as const,
            generation: 3,
          },
        ],
        readyRuntimeLease: lease,
      } as never,
      () => now,
    );
    const ledger = new WorldLedger(join(dir, "ledger.json"), {
      persist: false,
      now: () => now,
    });
    const deskPins = savedBoardRows(() => board);
    // Synthetic agents seated on the two panes: an avatar is an agent's look.
    const seats: {
      id: string;
      seat: { connection_id: string; terminal_id: string };
      appearance?: Record<string, string | null>;
    }[] = [1, 2].map((number) => ({
      id: `agent-${number}`,
      seat: { connection_id: "alpha", terminal_id: `terminal-${number}` },
    }));
    const seated = (pane: Record<string, unknown>) => {
      const agent = seats.find(
        (each) => each.seat.terminal_id === pane.terminal_id,
      );
      return agent ? { ...pane, agent_id: agent.id } : pane;
    };
    const world = composeWorldPublication({
      // The agents port's list and appearance write (agent-store.ts): a
      // colour, status or look command is each seated agent's own fact.
      agentStore: () =>
        ({
          list: () => structuredClone(seats),
          appearance: async (
            agent: string,
            field: string,
            value: string | null,
          ) => {
            const record = seats.find((each) => each.id === agent)!;
            record.appearance = { ...record.appearance, [field]: value };
            return [structuredClone(record)];
          },
        }) as never,
      agents: {
        publish: (connections) => ({
          agents: [],
          connections: connections.map((connection) =>
            connection.snapshot
              ? {
                  ...connection,
                  snapshot: {
                    ...connection.snapshot,
                    panes: connection.snapshot.panes.map(seated),
                  },
                }
              : connection,
          ),
        }),
      },
      now: () => (now += 1),
      connectionManager,
      board: () => board,
      publishBoard: (revision) => {
        void deskPins.refresh();
        publish({ type: "world_board_changed", revision });
      },
      deskPins: deskPins.saved,
      core: () => undefined,
      snapshots: snapshots as never,
      ledger: () => ledger,
      invalidate: (connectionId) => {
        snapshots.invalidate(connectionId);
        publish({ type: "world_invalidated" });
      },
      log: () => {},
      settings: createGuiSettingsStore(join(dir, "settings.json")),
      broadcast: (line) => publish(JSON.parse(line).control),
    });
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request, served) {
        const url = new URL(request.url);
        if (url.pathname === "/events") {
          // A publication stream is quiet between edits. Bun.serve resets a
          // request idle for 10 s, and the publications sent while
          // EventSource reconnects are lost (a save then never confirms).
          served.timeout(request, 0);
          streamRequested.resolve();
          await openStreams.promise;
          let stream: ReadableStreamDefaultController<Uint8Array> | undefined;
          return new Response(
            new ReadableStream<Uint8Array>({
              start(controller) {
                stream = controller;
                events.add(controller);
                // Flush the response so EventSource opens before any edit
                // needs to publish its result (comments are not messages).
                controller.enqueue(new TextEncoder().encode(": ready\n\n"));
              },
              cancel() {
                if (stream) events.delete(stream);
              },
            }),
            { headers: { "Content-Type": "text/event-stream" } },
          );
        }
        if (url.pathname === "/native")
          return Response.json({ label, destination, moved });
        if (url.pathname === "/inspection") return Response.json(calls);
        if (url.pathname === "/adapter-mobile") {
          const cdp = await adapterTools.promise;
          await cdp("Emulation.setDeviceMetricsOverride", {
            width: 390,
            height: 844,
            deviceScaleFactor: 1,
            mobile: true,
          });
          return new Response(null, { status: 204 });
        }
        if (url.pathname === "/move-pane") {
          moved = true;
          snapshots.invalidate("alpha");
          publish({ type: "world_invalidated" });
          return new Response(null, { status: 204 });
        }
        if (url.pathname === "/fail-next-name") {
          failName = true;
          return new Response("ok");
        }
        if (url.pathname === "/result") {
          const result = (await request.json()) as {
            receiver: boolean;
            adapters?: boolean;
            failures: string[];
          };
          if (result.adapters) adapterResult.resolve(result.failures);
          else results[result.receiver ? 1 : 0]!.resolve(result.failures);
          return new Response("ok");
        }
        if (url.pathname === "/rpc") {
          const { method, params } = (await request.json()) as {
            method: string;
            params: Record<string, unknown>;
          };
          calls.push({ method, params: params ?? {} });
          if (method === "world.board.get")
            return Response.json({ result: board.get() });
          if (method === "world.snapshot")
            return Response.json({
              result: snapshots.observation.reply(
                await snapshots.snapshot(params),
                parseObservationBase(params),
              ),
            });
          if (method === "world.command")
            try {
              return Response.json({
                result: await world.worldCommands.submit(params as never),
              });
            } catch (error) {
              return Response.json({ error: String(error) });
            }
          // Colour, status and look change only through `world.command`.
          return Response.json({ error: `unknown method ${method}` });
        }
        const asset = assets.get(url.pathname);
        if (asset) return new Response(asset);
        if (url.pathname === "/")
          return new Response(
            '<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/TerminalAppearance.browser.css"><div id="root"></div><script type="module" src="/TerminalAppearance.browser.js"></script>',
            { headers: { "Content-Type": "text/html" } },
          );
        return new Response("not found", { status: 404 });
      },
    });
    const children: TestBrowser[] = [],
      sockets: WebSocket[] = [];
    async function start(
      name: string,
      width: number,
      height: number,
      receiver: boolean,
      adapters = false,
    ) {
      const profile = join(dir, name),
        log = join(dir, `${name}.log`);
      const child = await launchTestBrowser(
        [
          chrome!,
          "--headless=new",
          "--remote-debugging-port=0",
          "--no-first-run",
          "--no-default-browser-check",
          `--user-data-dir=${profile}`,
          "about:blank",
        ],
        { stdout: "ignore", stderr: Bun.file(log) },
      );
      await child.start();
      children.push(child);
      const port = await waitForChromePort(child, profile, log);
      const targets = (await fetch(`http://127.0.0.1:${port}/json/list`).then(
        (response) => response.json(),
      )) as { type: string; webSocketDebuggerUrl: string }[];
      const socket = new WebSocket(
        targets.find((target) => target.type === "page")!.webSocketDebuggerUrl,
      );
      sockets.push(socket);
      await withBrowserDeadline(
        new Promise<void>((resolve, reject) => {
          socket.onopen = () => resolve();
          socket.onerror = () =>
            reject(new Error("appearance debugger failed"));
        }),
        "appearance debugger",
      );
      let id = 0;
      const pending = new Map<
        number,
        {
          resolve(value: Record<string, unknown>): void;
          reject(error: Error): void;
        }
      >();
      socket.onmessage = (event) => {
        const message = JSON.parse(String(event.data));
        const waiter = pending.get(message.id);
        if (!waiter) return;
        pending.delete(message.id);
        if (message.error) waiter.reject(new Error(message.error.message));
        else waiter.resolve(message.result);
      };
      const cdp = (method: string, params: Record<string, unknown> = {}) =>
        withBrowserDeadline(
          new Promise<Record<string, unknown>>((resolve, reject) => {
            pending.set(++id, { resolve, reject });
            socket.send(JSON.stringify({ id, method, params }));
          }),
          `appearance ${method}`,
        );
      await cdp("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: receiver,
      });
      await cdp("Page.navigate", {
        url: `${server.url.href}${adapters ? "?adapters=1" : receiver ? "?receiver=1" : ""}`,
      });
      return cdp;
    }
    try {
      const build = await sharedBrowserBuild(import.meta.path, {
        entrypoints: [
          join(process.cwd(), "web/src/world/TerminalAppearance.browser.tsx"),
        ],
        outdir: dir,
        target: "browser",
        plugins: [
          {
            name: "raw-icons",
            setup(build) {
              build.onResolve({ filter: /\?raw$/ }, (args) => ({
                path: Bun.resolveSync(args.path.slice(0, -4), args.resolveDir),
                namespace: "raw",
              }));
              build.onLoad(
                { filter: /.*/, namespace: "raw" },
                async (args) => ({
                  contents: await readFile(args.path, "utf8"),
                  loader: "text",
                }),
              );
            },
          },
        ],
      });
      if (!build.success)
        throw new AggregateError(build.logs, "appearance fixture build failed");
      for (const output of build.outputs)
        assets.set(`/${basename(output.path)}`, output);
      const desktop = await start("desktop", 1200, 900, false);
      await withBrowserDeadline(
        streamRequested.promise,
        "appearance stream request",
      );
      // Hold SSE closed until the fixture has mounted. A snapshot or edit
      // before release would race publications on its independent HTTP path.
      await desktop("Runtime.evaluate", {
        awaitPromise: true,
        expression: `new Promise(resolve => {
          const observer = new MutationObserver(check);
          function check() {
            if (!document.querySelector("[data-pane]")) return;
            observer.disconnect();
            resolve();
          }
          observer.observe(document.body, { childList: true, subtree: true });
          check();
        })`,
      });
      expect(calls).toEqual([]);
      openStreams.resolve();
      const phone = await start("phone", 375, 812, true);
      const outcomes = await withBrowserDeadline(
        Promise.all(results.map((result) => result.promise)),
        "two browser appearance exchange",
        30000,
      );
      expect(outcomes).toEqual([[], []]);
      expect(manualRenames).toContainEqual({
        tabId: "tab-1",
        label: "Shared native tab",
      });
      for (const [name, cdp] of [
        ["desktop", desktop],
        ["phone", phone],
      ] as const) {
        await cdp("Runtime.evaluate", {
          expression:
            "document.querySelector('[data-pane=\"2\"] .mobile-appearance-button').click()",
        });
        await cdp("Runtime.evaluate", {
          awaitPromise: true,
          expression:
            "new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))",
        });
        const measured = await cdp("Runtime.evaluate", {
          returnByValue: true,
          expression:
            "(()=>{const r=document.querySelector('.terminal-appearance-editor').getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:innerWidth,height:innerHeight}})()",
        });
        const rect = (
          measured.result as {
            value: {
              x: number;
              y: number;
              right: number;
              bottom: number;
              width: number;
              height: number;
            };
          }
        ).value;
        expect(rect.x).toBeGreaterThanOrEqual(0);
        expect(rect.y).toBeGreaterThanOrEqual(0);
        expect(rect.right).toBeLessThanOrEqual(rect.width);
        expect(rect.bottom).toBeLessThanOrEqual(rect.height);
        const shot = await cdp("Page.captureScreenshot", { format: "png" });
        await Bun.write(
          join(dir, `${name}.png`),
          Buffer.from(String(shot.data), "base64"),
        );
      }
      for (const socket of sockets) socket.close();
      await Promise.all(children.map((child) => stopChrome(child)));
      destination = true;
      snapshots.invalidate("alpha");
      calls.length = 0;
      board.patch([
        {
          op: "appearance.set",
          target: {
            connection_id: "alpha",
            kind: "tab",
            native_id: "tab-2",
            color_key: "alpha:tab-2",
            witness: ["terminal-3"],
          },
          fields: { status: "Destination status" },
        },
      ]);
      const adapter = await start("adapters", 1200, 900, false, true);
      adapterTools.resolve(adapter);
      expect(
        await withBrowserDeadline(
          adapterResult.promise,
          "actual Spaces and mobile appearance adapters",
          30000,
        ),
      ).toEqual([]);
    } finally {
      for (const socket of sockets) socket.close();
      for (const stream of events) {
        try {
          stream.close();
        } catch {}
      }
      server.stop(true);
      await Promise.all(children.map((child) => stopChrome(child)));
      // Keep requested visual evidence only; routine CI leaves no browser profiles.
      if (!Bun.env.APPEARANCE_KEEP_CAPTURE)
        await rm(dir, { recursive: true, force: true });
    }
  },
  60000 + BROWSER_STARTUP_TIMEOUT_MS,
);
