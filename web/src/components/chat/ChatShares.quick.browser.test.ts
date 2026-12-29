import { sharedBrowserBuild } from "../../world/testing/sharedBrowserBuild";
import {
  endpointForTarget,
  launchTestBrowser,
  type TestBrowser,
} from "../../../../scripts/testing/browser-session";
import { expect, test } from "bun:test";
import { existsSync, realpathSync, statSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import type { WorldShare } from "../../../../shared/worldShares";
import { serveShare } from "../../../../server/src/features/shares/serve";
import {
  fileIdentity,
  openStoredCopy,
} from "../../../../server/src/features/shares/opened";

const chrome =
  Bun.env.CHROME_BIN ||
  (process.platform === "darwin" &&
  existsSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : Bun.which("google-chrome") || Bun.which("chromium"));

const HOUR = 60 * 60 * 1000;
/** Chrome's built-in PDF viewer. */
const PDF_VIEWER = "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/";
/** The shared picture: 1200 × 800, larger than a phone. */
const PICTURE = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="#4a7"/></svg>`;

/** A small, valid one-page PDF: its cross-reference offsets are exact. */
function pdf(text: string) {
  const content = `BT /F1 18 Tf 20 100 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const at = out.length;
    out += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets
    .map((at) => `${String(at).padStart(10, "0")} 00000 n \n`)
    .join("");
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return out;
}

/** A page that tries every way out: a stylesheet, an import, a picture, a script. */
const page = (outside: string) =>
  `<!doctype html><html><head><title>Survey</title>
<link rel="stylesheet" href="${outside}/style.css">
<style>@import url("${outside}/import.css"); body { color: rgb(10, 20, 30); }</style>
<script>document.title = "ran"; parent.postMessage("ran", "*"); fetch("${outside}/sentinel");</script>
</head><body><h1>Survey results</h1><img src="${outside}/pixel.png" alt="">
<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="inline"></body></html>`;

/** A minimal DevTools client for one target. */
async function devtools(url: string) {
  const socket = new WebSocket(url);
  await new Promise<void>((resolve, reject) => {
    socket.onopen = () => resolve();
    socket.onerror = () => reject(new Error("DevTools connection failed"));
  });
  let next = 0;
  const waiting = new Map<number, (value: unknown) => void>();
  const events: { method: string; params: unknown }[] = [];
  const listeners = new Set<() => void>();
  socket.onmessage = (event) => {
    const message = JSON.parse(String(event.data));
    if (message.id !== undefined) waiting.get(message.id)?.(message);
    else {
      events.push(message);
      for (const listener of listeners) listener();
    }
  };
  const call = (method: string, params: object = {}) =>
    new Promise<{ result?: Record<string, unknown>; error?: unknown }>(
      (resolve) => {
        const id = ++next;
        waiting.set(id, resolve as never);
        socket.send(JSON.stringify({ id, method, params }));
      },
    );
  /** The first event of `method` (whose params match), past or to come. */
  const event = <T = unknown>(
    method: string,
    matches: (params: T) => boolean = () => true,
  ) =>
    new Promise<T>((resolve) => {
      const check = () => {
        const found = events.find(
          (one) => one.method === method && matches(one.params as T),
        );
        if (found) {
          listeners.delete(check);
          resolve(found.params as T);
        }
      };
      listeners.add(check);
      check();
    });
  return { call, event, close: () => socket.close() };
}

/** What the document shows, read from an isolated world (scripts there are off). */
async function documentOf(target: Awaited<ReturnType<typeof devtools>>) {
  const tree = await target.call("Page.getFrameTree");
  const frameId = (tree.result!.frameTree as { frame: { id: string } }).frame
    .id;
  const world = await target.call("Page.createIsolatedWorld", {
    frameId,
    worldName: "check",
  });
  const read = await target.call("Runtime.evaluate", {
    contextId: world.result!.executionContextId,
    returnByValue: true,
    expression: `({ text: document.body.innerText.trim(), title: document.title, origin: self.origin, color: getComputedStyle(document.body).color })`,
  });
  return (read.result as { result: { value: unknown } }).result.value;
}

for (const [layout, viewport] of [
  ["desktop", { width: 1280, height: 800 }],
  ["phone", { width: 390, height: 844 }],
] as const)
  test.skipIf(!chrome)(
    `Chat shows shared files through World's own route and follows World's expiry without a remount (${layout})`,
    async () => {
      const dir = realpathSync(await mkdtemp(join(tmpdir(), "chat-shares-")));
      const assets = new Map<string, Blob>();
      const result = Promise.withResolvers<unknown>();
      const served: string[] = [];
      const outsideHits: string[] = [];
      // Another origin a shared page might try to reach.
      const outside = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        fetch(request) {
          outsideHits.push(new URL(request.url).pathname);
          return new Response("body { color: red }");
        },
      });
      const outsideUrl = outside.url.href.replace(/\/$/, "");
      // The World fixture: its clock, its copies in an upload store laid
      // out as World's (upload-<id>/<name>), its published shares.
      let now = 1_000_000;
      const root = join(dir, "uploads");
      type Fixture = Omit<WorldShare, "agent_id" | "state"> & {
        stored: string;
        stored_id: string;
      };
      const fixtures = new Map<string, Fixture>();
      const add = async (
        id: string,
        name: string,
        body: string,
        record: Partial<Fixture> = {},
      ) => {
        const folder = join(root, `upload-${id.slice(-6)}`);
        await mkdir(folder, { recursive: true });
        const stored = join(folder, name);
        await writeFile(stored, body);
        fixtures.set(id, {
          id,
          name,
          size: Buffer.byteLength(body),
          type: name.endsWith(".svg")
            ? "image/svg+xml"
            : name.endsWith(".png")
              ? "image/png"
              : name.endsWith(".pdf")
                ? "application/pdf"
                : name.endsWith(".html")
                  ? "text/html; charset=utf-8"
                  : "text/csv; charset=utf-8",
          kind: /\.(svg|png)$/.test(name)
            ? "image"
            : name.endsWith(".pdf")
              ? "pdf"
              : name.endsWith(".html")
                ? "html"
                : "file",
          caption: null,
          by: "agent",
          shared_at: 1000,
          expires_at: now + 24 * HOUR,
          stored,
          stored_id: fileIdentity(statSync(stored, { bigint: true })),
          ...record,
        });
      };
      await add("share-aaaaaaaaaaaaaaaaaaaa", "before-vs-after.svg", PICTURE, {
        caption: "Before vs after",
        shared_at: 3000,
      });
      await add(
        "share-bbbbbbbbbbbbbbbbbbbb",
        "release-report-with-a-long-name-for-small-screens.pdf",
        pdf("Release report"),
        { caption: "Before vs after", shared_at: 3000 },
      );
      await add("share-cccccccccccccccccccc", "usage.csv", "a,b\n1,2\n", {
        shared_at: 2000,
      });
      await add("share-dddddddddddddddddddd", "old-shot.png", "old", {
        shared_at: 900,
        expires_at: 0,
      });
      await add("share-eeeeeeeeeeeeeeeeeeee", "survey.html", page(outsideUrl), {
        shared_at: 1500,
      });
      await add("share-ffffffffffffffffffff", "broken.png", "not a picture", {
        shared_at: 1200,
      });
      await add("share-11111111111111111111", "soon.svg", PICTURE, {
        shared_at: 1100,
        expires_at: now + HOUR,
      });
      // As World publishes them: no path, and the state by World's clock.
      const published = (): WorldShare[] =>
        [...fixtures.values()]
          .map((share) => ({
            id: share.id,
            agent_id: "a-1",
            name: share.name,
            size: share.size,
            type: share.type,
            kind: share.kind,
            caption: share.caption,
            by: share.by,
            shared_at: share.shared_at,
            expires_at: share.expires_at,
            state:
              now < share.expires_at
                ? ("shared" as const)
                : ("expired" as const),
          }))
          .sort((a, b) => b.shared_at - a.shared_at);
      let advancedAt = Infinity;
      let browser: TestBrowser | undefined;
      const server: ReturnType<typeof Bun.serve> = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        async fetch(request): Promise<Response> {
          const url = new URL(request.url);
          if (url.pathname === "/result" && request.method === "POST") {
            result.resolve(await request.json());
            return new Response("ok");
          }
          if (url.pathname === "/world") return Response.json(published());
          if (url.pathname === "/advance") {
            now += 2 * HOUR;
            advancedAt = served.length;
            return Response.json(published());
          }
          if (url.pathname === "/pdf-check") {
            // Chrome's PDF viewer opened for the frame and read the document.
            // The browser endpoint sees every case sharing this Chrome, so
            // only this case's own context counts.
            const main = await devtools(browser!.browserEndpoint);
            type Info = {
              targetInfo: {
                targetId: string;
                type: string;
                url: string;
                parentFrameId?: string;
                browserContextId?: string;
              };
            };
            const ours = ({ targetInfo }: Info) =>
              targetInfo.browserContextId === browser!.contextId;
            const isViewer = (info: Info) =>
              ours(info) && info.targetInfo.url.startsWith(PDF_VIEWER);
            // The document frame inside the viewer: the shared PDF itself.
            const pdfUrl = `${server.url.href}api/world/shares/share-bbbbbbbbbbbbbbbbbbbb`;
            const isDocument = (info: Info) =>
              ours(info) &&
              info.targetInfo.type === "iframe" &&
              info.targetInfo.url === pdfUrl &&
              !!info.targetInfo.parentFrameId;
            const announced = (matches: (info: Info) => boolean) =>
              Promise.race([
                main.event<Info>("Target.targetCreated", matches),
                main.event<Info>("Target.targetInfoChanged", matches),
              ]);
            /** The viewer in Chrome's target list, which makes its target. */
            const listed = async () => {
              const { targetInfos } = (await main.call("Target.getTargets"))
                .result as { targetInfos: Info["targetInfo"][] };
              return targetInfos.find((targetInfo) => isViewer({ targetInfo }))
                ?.targetId;
            };
            const viewerAnnounced = announced(isViewer).then(
              ({ targetInfo }) => targetInfo.targetId,
            );
            // Discovery does not always announce the viewer's own frame: not
            // one that opened before it, and not always one that opens after
            // it (Chrome makes that frame's target only when asked). It does
            // announce the document frame inside the viewer, so once that
            // exists the target list holds the viewer. Waiting for the viewer
            // alone left this request open until Bun timed it out and Chrome
            // sent it again (#1903).
            const viewerBehindDocument = announced(isDocument).then(listed);
            await main.call("Target.setDiscoverTargets", { discover: true });
            const viewerId =
              (await listed()) ??
              (await Promise.race([viewerAnnounced, viewerBehindDocument]));
            if (!viewerId)
              throw new Error(
                "Chrome lists the PDF document without its viewer",
              );
            const viewer = await devtools(
              endpointForTarget(browser!.browserEndpoint, viewerId),
            );
            // The viewer's page count, once it has one (observed per frame).
            const read = await viewer.call("Runtime.evaluate", {
              returnByValue: true,
              awaitPromise: true,
              expression: `new Promise((resolve) => {
                const step = () => {
                  const pages = document.querySelector("pdf-viewer")?.shadowRoot
                    ?.querySelector("viewer-toolbar")?.shadowRoot
                    ?.querySelector("viewer-page-selector")?.docLength;
                  if (pages) resolve(pages);
                  else requestAnimationFrame(step);
                };
                step();
              })`,
            });
            viewer.close();
            main.close();
            return Response.json({
              pages: (read.result as { result: { value: number } }).result
                .value,
            });
          }
          if (url.pathname === "/page-check") {
            // The Chat frame, and the page opened on its own, in this
            // case's own browser context.
            const shareUrl = `${server.url.href}api/world/shares/share-eeeeeeeeeeeeeeeeeeee`;
            const main = await devtools(browser!.browserEndpoint);
            const { targetInfos } = (await main.call("Target.getTargets"))
              .result as {
              targetInfos: { targetId: string; type: string; url: string }[];
            };
            const framed = targetInfos.find(
              (one) => one.type === "iframe" && one.url === shareUrl,
            );
            let frame: unknown = null;
            if (framed) {
              const target = await devtools(
                endpointForTarget(browser!.browserEndpoint, framed.targetId),
              );
              frame = await documentOf(target);
              target.close();
            }
            const created = await main.call("Target.createTarget", {
              url: "about:blank",
              browserContextId: browser!.contextId,
            });
            const targetId = created.result!.targetId as string;
            const target = await devtools(
              endpointForTarget(browser!.browserEndpoint, targetId),
            );
            await target.call("Page.enable");
            const load = target.event("Page.loadEventFired");
            await target.call("Page.navigate", { url: shareUrl });
            await load;
            const top = await documentOf(target);
            target.close();
            await main.call("Target.closeTarget", { targetId });
            main.close();
            return Response.json({ frame, framed: !!framed, top });
          }
          if (url.pathname.startsWith("/api/world/shares/")) {
            served.push(url.pathname + url.search);
            // World's own route, over the fixture's copies and clock.
            return (await serveShare(
              {
                copy: async (id) => {
                  const share = fixtures.get(id);
                  if (!share) return "missing";
                  if (now >= share.expires_at) return "expired";
                  const opened = await openStoredCopy(
                    share.stored,
                    share.stored_id,
                    root,
                  );
                  return opened ? { share, ...opened } : "gone";
                },
              },
              request,
              url.pathname,
            ))!;
          }
          const asset = assets.get(url.pathname);
          if (asset) return new Response(asset);
          return new Response(
            '<head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/ChatShares.browser.css"><script type="module" src="/ChatShares.browser.js"></script></head><body><div id="root"></div></body>',
            { headers: { "Content-Type": "text/html" } },
          );
        },
      });
      try {
        const build = await sharedBrowserBuild(import.meta.path, {
          entrypoints: [join(import.meta.dir, "ChatShares.browser.tsx")],
          outdir: join(dir, "build"),
          target: "browser",
        });
        expect(build.success).toBe(true);
        for (const output of build.outputs)
          assets.set(`/${basename(output.path)}`, output);
        const browserLog = join(dir, "browser.log");
        browser = await launchTestBrowser(
          [
            chrome!,
            "--headless=new",
            "--disable-gpu",
            "--disable-background-networking",
            "--no-first-run",
            "--no-default-browser-check",
            `--user-data-dir=${join(dir, "profile")}`,
            server.url.href,
          ],
          { stdout: "ignore", stderr: Bun.file(browserLog) },
          { viewport },
        );
        await browser.start();
        const observed = (await Promise.race([
          result.promise,
          browser.exited.then(async (code) => {
            throw new Error(
              `Browser exited (${code}): ${await readFile(browserLog, "utf8")}`,
            );
          }),
          new Promise<never>((_, reject) =>
            setTimeout(
              () => reject(new Error("Chat shares page timed out")),
              20_000,
            ),
          ),
        ])) as Record<string, unknown>;
        expect(observed.error).toBeUndefined();
        const shown = {
          text: "Survey results",
          title: "Survey",
          // An opaque origin of its own, not World's.
          origin: "null",
          // Its own inline style applies; the outside stylesheet never loads.
          color: "rgb(10, 20, 30)",
        };
        expect(observed).toMatchObject({
          width: layout === "phone" ? 390 : 1280,
          // The picture and PDF of one share are one card; every other
          // file its own.
          groups: 6,
          caption: "Before vs after",
          inlineLoaded: true,
          inlineFits: true,
          noSideScroll: true,
          download: "/api/world/shares/share-cccccccccccccccccccc?download=1",
          expired: true,
          broken: {
            text: "broken.pngPreview unavailable",
            download: "/api/world/shares/share-ffffffffffffffffffff?download=1",
            retry: true,
          },
          // Every live share stays live with the browser's clock 10 days on
          // (the picture that does not decode is live but unavailable).
          liveWithSkew: 5,
          viewer: {
            natural: 1200,
            fits: true,
            fullWidth: true,
            focused: "Close",
            pdf: {
              src: "/api/world/shares/share-bbbbbbbbbbbbbbbbbbbb",
              sandboxed: false,
              // Chrome's viewer shows the document: its one page.
              shown: { pages: 1 },
              fits: true,
            },
          },
          page: {
            sandbox: "",
            opaque: true,
            // The frame in Chat (its own process) and the page opened alone.
            checked: { framed: true, frame: shown, top: shown },
            // No script ran: nothing reached World's page.
            messages: [],
          },
          expiry: {
            // The open viewer now says the copy expired, with nothing to
            // open or download; the card likewise.
            viewerOpen: true,
            viewerSays: "soon.svgExpired: the agent can share it again",
            viewerActionable: false,
            cardActionable: false,
          },
        });
        // Every control can be tapped on a phone.
        expect(observed.smallestTarget as number).toBeGreaterThanOrEqual(36);
        // The page reached nothing outside, from Chat or opened alone.
        expect(outsideHits).toEqual([]);
        // The expired copy is never asked for, nor the expiring one after
        // World published its expiry.
        expect(served.some((path) => path.includes("dddddddddddd"))).toBe(
          false,
        );
        expect(
          served.slice(advancedAt).some((path) => path.includes("1111111111")),
        ).toBe(false);
      } finally {
        browser?.kill();
        server.stop(true);
        outside.stop(true);
        await rm(dir, { recursive: true, force: true });
      }
    },
    30_000,
  );
