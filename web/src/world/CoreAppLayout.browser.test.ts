/// <reference lib="es2022.object" />
/// <reference lib="es2022.array" />
// This Bun integration suite also executes the server CAS command adapter.
import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  launchTestBrowser,
  type TestBrowser,
} from "../../../scripts/testing/browser-session";
import { ConnectionManager } from "../../../server/src/connections/manager";
import { FakeCore } from "../../../server/src/herdr-core/testing/fake-core";
import { memoryCoreTopologyPort } from "../../../server/src/storage/core-topology";
import { migrateCoreAppLayout } from "../../../server/src/herdr-core/app-layout-migration";
import {
  createCoreRoom,
  renameCoreRoom,
} from "../../../server/src/herdr-core/operations";
import { moveCore } from "../../../server/src/herdr-core/town-move";
import { until } from "../../../server/src/herdr-core/testing/events";
import { CoreObservationStore } from "../../../server/src/herdr-core/observations";
import {
  createCoreConnectionRuntime,
  type CoreConnectionRuntime,
} from "../../../server/src/herdr-core/runtime";
import { WorldSnapshotService } from "../../../server/src/world/snapshot";
import { worldRuntimeRegistry } from "../../../server/src/world/runtime-registry";
import {
  stopChrome,
  waitForChromePort,
  withBrowserDeadline,
} from "../browserChrome";
import { buildWorldBrowserBundle } from "./testing/browserBundles";
import { chromeRenderingFlags } from "./testing/chromeRendering";
import { connectCapture } from "./testing/connectCapture";
import { captureScene, resizeCapture } from "./testing/captureScene";

const chrome =
  Bun.env.CHROME_BIN || Bun.which("google-chrome") || Bun.which("chromium");
const VIEWPORTS = [
  { name: "phone", width: 390, height: 844 },
  { name: "mac-laptop", width: 1512, height: 982 },
  { name: "linux-half", width: 1280, height: 1440 },
  { name: "linux-wide", width: 2560, height: 1440 },
  { name: "portrait", width: 1440, height: 2560 },
] as const;

async function layoutWorld(root: string) {
  const fake = new FakeCore({ heartbeatMs: 60000, name: "fixture-host" });
  const socket = await fake.listen(join(root, "state"), join(root, "run"));
  const manager = new ConnectionManager<CoreConnectionRuntime>("");
  const snapshots = new WorldSnapshotService(
    worldRuntimeRegistry(
      { list: () => [], has: () => false } as never,
      manager,
    ),
  );
  const identity = { id: "box", label: "Fixture core", source: "local" };
  manager.register({
    identity,
    createRuntime: (context) =>
      createCoreConnectionRuntime({
        identity,
        context,
        transport: { open: async () => socket, close: async () => {} },
        observations: new CoreObservationStore(() => {}),
        onFailure: () => {},
        onReadModel: () => snapshots.invalidate("box"),
      }),
  });
  const lease = () => {
    const current = manager.readyRuntimeLease("box");
    if (!current) throw new Error("no ready core generation");
    return current;
  };
  return {
    fake,
    lease,
    snapshots,
    connect: async () => {
      await manager.start("box");
      await until(() => manager.readyRuntimeLease("box") !== null);
    },
    settle: () =>
      until(() => lease().runtime.core.mirror.cursor === fake.currentSeq),
    rows: async () => {
      const ops = lease().runtime.operations;
      const [tabs, panes] = await Promise.all([
        ops.listTabs(),
        ops.listTerminals(),
      ]);
      return { tabs: tabs.tabs ?? [], panes: panes.panes ?? [] };
    },
    dispose: async () => {
      await manager.stopAll();
      fake.kill(socket);
    },
  };
}

test.skipIf(!chrome)(
  "shared layout rename/move and absent folder groups reach Town and Board without reconnecting",
  async () => {
    const dir = await mkdtemp(join(tmpdir(), "core-app-layout-"));
    const backend = await layoutWorld(dir);
    const names = ["reviewer", "scout", "crew-1", "crew-2"];
    const addresses = names.map((name, index) => {
      const cwd =
        index < 2
          ? "/srv/example/web"
          : index === 2
            ? String.raw`C:\Projects\crew-1`
            : String.raw`\\server.example\share\crew-2`;
      const address = backend.fake.create({
        name,
        cwd,
        argv: ["claude"],
        labels: {
          "herdr.space": "crew",
          "herdr.tab": index > 1 ? name : "main",
          where: "crew / main",
        },
      });
      backend.fake.report(address, { state: "working", app: "claude" });
      return address;
    });
    const tab = (id: string, terminal: string) => ({
      id,
      name: id,
      root: { type: "block", content: { terminal } },
    });
    const document = (renamed = false, moved = false) => ({
      spaces: [
        {
          id: "web",
          name: renamed ? "web app" : "web",
          tabs: [
            tab("review", addresses[0]!),
            ...(!moved ? [tab("research", addresses[1]!)] : []),
          ],
        },
        {
          id: "docs",
          name: "docs",
          tabs: moved ? [tab("research", addresses[1]!)] : [],
        },
      ],
    });
    backend.fake.setDocument("herdr-app", document());
    await backend.connect();
    const generation = backend.lease().generation;
    const { snapshots } = backend;
    const { directory, assets } = await buildWorldBrowserBundle(
      "CoreAppLayout",
      dir,
    );
    let mounted = Promise.withResolvers<string[]>();
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        const path = new URL(request.url).pathname;
        if (path === "/mounted") {
          mounted.resolve(await request.json());
          return new Response("ok");
        }
        if (path === "/snapshot") {
          return Response.json(await snapshots.snapshot());
        }
        const asset =
          path === "/town" || path === "/board"
            ? Bun.file(join(directory, "index.html"))
            : assets.get(path);
        return asset
          ? new Response(asset)
          : new Response("Not found", { status: 404 });
      },
    });
    let child: TestBrowser | undefined;
    let connection: Awaited<ReturnType<typeof connectCapture>> | undefined;
    try {
      const profile = join(dir, "profile"),
        log = join(dir, "chrome.log");
      child = await launchTestBrowser(
        [
          chrome!,
          "--headless=new",
          "--remote-debugging-port=0",
          "--no-first-run",
          "--no-default-browser-check",
          `--user-data-dir=${profile}`,
          ...(await chromeRenderingFlags(chrome!)),
          `${server.url}town`,
        ],
        { stdout: "ignore", stderr: Bun.file(log) },
        // Capture deadlines measure this scene's readiness. Competing Town
        // scenes share SwiftShader and can starve its draw/paint window in CI.
        { exclusive: true },
      );
      await child.start();
      connection = await connectCapture(
        await waitForChromePort(child, profile, log),
      );
      const command = connection.command;
      const evaluate = async (expression: string) => {
        const reply = await command("Runtime.evaluate", {
          expression,
          awaitPromise: true,
          returnByValue: true,
        });
        if (reply.exceptionDetails)
          throw new Error(
            reply.exceptionDetails.exception?.description ??
              reply.exceptionDetails.text,
          );
        return reply.result.value;
      };
      try {
        expect(
          await withBrowserDeadline(
            mounted.promise,
            "core layout browser mount",
            20000,
          ),
        ).toEqual([]);
      } catch (error) {
        throw new Error(
          `${error}; ${JSON.stringify(await evaluate("({body:document.body.innerText.slice(0,1200), errors:window.__coreLayout?.failures, capture:!!window.__HERDR_WORLD_CAPTURE__, html:document.body.innerHTML.slice(0,1200)})"))}`,
          { cause: error },
        );
      }
      const captures = Bun.env.CORE_APP_LAYOUT_CAPTURES;
      if (captures) await mkdir(captures, { recursive: true });
      const receipts = new Map<string, unknown[]>();
      const save = async (
        view: "town" | "board",
        stage: string,
        viewport: (typeof VIEWPORTS)[number],
      ) => {
        if (captures) {
          // Capture each observed state on a fresh page, as the golden
          // fixture does. The ordinary check keeps its page across edits;
          // neither path reconnects the core. Actor animation stays enabled.
          mounted = Promise.withResolvers<string[]>();
          await command("Page.navigate", { url: `${server.url}${view}` });
          expect(
            await withBrowserDeadline(
              mounted.promise,
              `${view} ${stage} mount`,
              60000,
            ),
          ).toEqual([]);
          if (view === "town")
            await evaluate(`new Promise((resolve, reject) => {
              const timer = setTimeout(() => reject(new Error('Town clock tick missing')), 7000);
              addEventListener('core-layout-clock', () => { clearTimeout(timer); resolve(null); }, {once:true});
            })`);
        }
        // Every scenario stays at its page's original viewport. Navigation
        // after a resize mounts the responsive shell at its final size,
        // rather than capturing a shell still changing layout modes.
        await evaluate(
          "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))",
        );
        if (view === "town")
          await evaluate(`new Promise((resolve, reject) => {
              const timer = setTimeout(() => reject(new Error('Town camera did not settle')), 15000);
              const painted = () => {
                const renderer = window.__HERDR_TOWN_RENDERER__;
                if (renderer?.ready && !renderer.flying) {
                  clearTimeout(timer); resolve(null);
                } else requestAnimationFrame(painted);
              };
              requestAnimationFrame(painted);
            })`);
        if (!captures) {
          await evaluate(
            `window.__HERDR_WORLD_CAPTURE__.wait(${JSON.stringify({ view, width: viewport.width, height: viewport.height, timeoutMs: 15000 })})`,
          );
          return;
        }
        const shot = await captureScene(command, {
          view,
          width: viewport.width,
          height: viewport.height,
          content: {
            selector:
              view === "town"
                ? "canvas[data-office-canvas]"
                : ".board-workspace",
          },
        });
        if (captures)
          await writeFile(
            join(captures, `${view}-${stage}-${viewport.name}.png`),
            shot.bytes,
          );
        const key = `${view}-${stage}`;
        const saved = receipts.get(key) ?? [];
        saved.push({
          viewport,
          receipt: shot.receipt,
          sanity: shot.sanity,
        });
        receipts.set(key, saved);
        await writeFile(
          join(captures, `${view}-${stage}-${viewport.name}.json`),
          JSON.stringify(saved, null, 2),
        );
      };
      const setDocument = async (value: unknown) => {
        backend.fake.setDocument("herdr-app", value);
        await backend.settle();
        await until(() => {
          const state = backend.lease().runtime.appLayout.state;
          return value === null
            ? state.kind === "absent"
            : state.kind === "present" &&
                JSON.stringify(state.layout.raw) === JSON.stringify(value);
        });
        expect(backend.lease().generation).toBe(generation);
        await evaluate("window.__coreLayout.refresh()");
      };
      const selectedViewport = Bun.env.CORE_APP_LAYOUT_CAPTURE_VIEWPORT;
      if (
        selectedViewport &&
        !VIEWPORTS.some((v) => v.name === selectedViewport)
      )
        throw new Error("Unknown core layout capture viewport");
      const viewports = captures
        ? VIEWPORTS.filter(
            (v) => !selectedViewport || v.name === selectedViewport,
          )
        : [VIEWPORTS[1]];
      for (const viewport of viewports) {
        for (const view of ["town", "board"] as const) {
          await setDocument(document());
          await resizeCapture(command, viewport.width, viewport.height);
          mounted = Promise.withResolvers<string[]>();
          await command("Page.navigate", { url: `${server.url}${view}` });
          expect(
            await withBrowserDeadline(mounted.promise, `${view} mount`, 60000),
          ).toEqual([]);
          await save(view, "before", viewport);
          const labels = () =>
            evaluate(
              `Array.from(document.querySelectorAll(${JSON.stringify(view === "town" ? ".town-room-plaque" : ".board-workspace")})).map(el => el.textContent)`,
            );
          expect((await labels()).join(" ")).toContain("web");
          await setDocument(document(true));
          await save(view, "renamed", viewport);
          expect((await labels()).join(" ")).toContain("web app");
          // Malformed known fields must not replace the good membership.
          backend.fake.setDocument("herdr-app", { spaces: null });
          await until(
            () =>
              backend.lease().runtime.appLayout.state.kind === "unavailable",
          );
          await evaluate("window.__coreLayout.refresh()");
          expect((await labels()).join(" ")).toContain("web app");
          expect(
            (await backend.rows()).panes.find((p) => p.pane_id === addresses[0])
              ?.workspace_id,
          ).toBe("hc:space:web");
          await setDocument(document(true, true));
          await save(view, "after", viewport);
          const docsSummary = await evaluate(
            `Array.from(document.querySelectorAll(${JSON.stringify(view === "town" ? ".town-room-plaque" : ".board-workspace")})).map(el => el.getAttribute('aria-label')).find(label => label?.startsWith(${JSON.stringify(view === "town" ? "docs:" : "Workspace docs,")}))`,
          );
          expect(docsSummary).toContain(
            view === "town" ? "of 1 agent active" : "1 tabs",
          );
          const rows = await backend.rows();
          expect(
            rows.panes.find((p) => p.pane_id === addresses[1])?.workspace_id,
          ).toBe("hc:space:docs");
          expect(
            rows.tabs.find((t) => t.tab_id === "hc:space:docs:tab:research")
              ?.label,
          ).toBe("research");
          await setDocument(null);
          await save(view, "absent", viewport);
          const absent = (await labels()).join(" ");
          expect(absent).toContain("crew-1");
          expect(absent).toContain("crew-2");
          // Write-stage consumer: absent-document migration publishes one
          // Crew space with distinct desks; service moves/renames feed the
          // very same snapshot as external edits, on this generation.
          addresses.forEach((address, index) =>
            backend.fake.label(address, {
              "herdr.space": "crew",
              "herdr.tab": index > 1 ? names[index]! : "main",
            }),
          );
          await backend.settle();
          const topology = memoryCoreTopologyPort();
          await migrateCoreAppLayout(backend.lease(), topology);
          await backend.settle();
          await evaluate("window.__coreLayout.refresh()");
          await save(view, "migrated", viewport);
          expect((await labels()).join(" ")).toContain("Crew");
          const crew = backend
            .lease()
            .runtime.appLayout.layout!.spaces.find((s) => s.id === "crew")!;
          expect(crew.tabs.map((t) => t.id)).toContain("crew-1");
          expect(crew.tabs.map((t) => t.id)).toContain("crew-2");
          // Keep all original read-path assertions; this extra phase proves
          // that a committed World edit reaches both rendered consumers.
          const review = await createCoreRoom(
            backend.lease(),
            topology,
            "Review",
          );
          expect(
            await moveCore(backend.lease(), {
              kind: "desk",
              tab_id: "hc:space:crew:tab:crew-1",
              workspace_id: review.workspace_id,
            }),
          ).toMatchObject({ status: "moved" });
          await renameCoreRoom(
            backend.lease(),
            topology,
            review.workspace_id,
            "Shared review",
          );
          await backend.settle();
          await evaluate("window.__coreLayout.refresh()");
          await save(view, "world-edited", viewport);
          expect((await labels()).join(" ")).toContain("Shared review");
          expect(
            (await backend.rows()).panes.find((p) => p.pane_id === addresses[2])
              ?.workspace_id,
          ).toBe(review.workspace_id);
          expect(await evaluate("window.__coreLayout.failures")).toEqual([]);
        }
      }
      expect(backend.fake.calls.some((call) => call.method === "doc.set")).toBe(
        true,
      );
    } finally {
      connection?.close();
      await stopChrome(child);
      server.stop(true);
      await backend.dispose();
      await rm(dir, { recursive: true, force: true });
    }
  },
  480000,
);
