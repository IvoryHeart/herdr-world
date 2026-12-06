import { observeCondition } from "./testing/browserEvents";
import { Profiler } from "react";
import { setTownDaylightMode } from "./town/townDaylight";
// Transport/readiness work must have the same lighting on every runner.
setTownDaylightMode("day");
import { Application } from "pixi.js";
import { createRoot } from "react-dom/client";
import { bridge, type ConnectionClient } from "../api";
import { TerminalEndpointPresentation } from "../terminalEndpointPresentation";
import { TerminalView } from "../components/TerminalView";
import { PopupOverlay } from "../components/PopupOverlay";
import { initializeLayoutPreferences } from "../layoutPreferences";
import { initializeShortcutPreferences } from "../shortcutPreferences";
import {
  __storeTesting,
  emptyServerSessionState,
  OperationalContext,
  store,
  useStore,
} from "../store";
import type { Pane, Tab, Workspace } from "../types";
import BoardView from "./BoardView";
import TownView from "./TownView";
import { WorldRuntimeStore } from "./runtimeStore";
import { readWorldObject, type WorldObject } from "./worldObject";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/vendor.css";
import "./world.css";

const view = new URL(location.href).searchParams.get("view")!;
const maximumScale =
  new URL(location.href).searchParams.get("entry") === "maximum-scale";
const traceEnabled = new URL(location.href).searchParams.has("trace");
const failures: string[] = [];
window.__HERDR_WORLD_RENDERER_DEBUG__ = "counters";
document.addEventListener("securitypolicyviolation", (event) => {
  if (event.violatedDirective.startsWith("worker-src"))
    failures.push("production policy blocked snapshot decoder");
});
const check = (value: unknown, message: string) => {
  if (!value) failures.push(message);
};
const acknowledgements: {
  id: string;
  phase: string;
  receivedAt: number;
  host: string;
}[] = [];
const phases: Record<string, number> = {};
const nativeInputs: {
  phase: string;
  sequence: number;
  nativeAt: number;
  target: string;
}[] = [];
const socketInputs: { id: string; phase: string; sentAt: number }[] = [];
const socketReplies: { id: string; receivedAt: number }[] = [];
const bridgeReplies: { id: string; beganAt: number; completedAt: number }[] =
  [];
const cloneAdmissions: {
  worker: number;
  index: number;
  host: string;
  phase: string | null;
  beganAt: number;
  completedAt: number;
  durationMs: number;
}[] = [];
if (traceEnabled)
  document.addEventListener(
    "keydown",
    (event) => {
      if (!phase || event.key !== "z") return;
      const detail = {
        phase,
        sequence: nativeInputs.filter((input) => input.phase === phase).length,
        nativeAt: Date.now(),
        target:
          (event.target as HTMLElement)?.closest<HTMLElement>("[data-host]")
            ?.dataset.host ?? "other",
      };
      nativeInputs.push(detail);
      performance.mark("acceptance-native-keydown", { detail });
    },
    true,
  );
new PerformanceObserver((list) => {
  for (const entry of list.getEntries())
    if (entry.name === "world-snapshot-worker-decoded" && phase)
      phases["worker-parse-" + phase] = (
        entry as PerformanceMark
      ).detail.parseMs;
    else if (entry.name === "world-snapshot-worker-posted" && phase)
      phases["worker-post-" + phase] = (entry as PerformanceMark).detail.postMs;
}).observe({ type: "mark" });
const parse = JSON.parse;
JSON.parse = function (
  text: string,
  reviver?: (this: any, key: string, value: any) => any,
) {
  const began = performance.now();
  const value = parse(text, reviver);
  if (text.length > 1000000)
    phases["parse-" + (phase ?? "none")] = performance.now() - began;
  return value;
};
let phase: string | null = null,
  paints = 0,
  notices = 0;
const frameStalls: {
  phase: string | null;
  startAt: number;
  durationMs: number;
  blockingMs: number;
  source: string;
}[] = [];
if (PerformanceObserver.supportedEntryTypes.includes("long-animation-frame")) {
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      const frame = entry as PerformanceEntry & {
        blockingDuration?: number;
        scripts?: { duration: number; sourceFunctionName?: string }[];
      };
      const script = [...(frame.scripts ?? [])].sort(
        (a, b) => b.duration - a.duration,
      )[0];
      frameStalls.push({
        phase,
        startAt: performance.timeOrigin + frame.startTime,
        durationMs: frame.duration,
        blockingMs: frame.blockingDuration ?? 0,
        source: script?.sourceFunctionName ?? "render/layout",
      });
    }
    frameStalls.sort((a, b) => b.durationMs - a.durationMs);
    frameStalls.length = Math.min(5, frameStalls.length);
  }).observe({ type: "long-animation-frame" });
}
let receivedFrames = 0,
  presentedFrames = 0;
/** Production World work per stage (devtools counters; see renderer.ts). */
const worldWork: Record<string, Record<string, number>> = {};
bridge.onTerminal((frame) => {
  if (frame.connection_id === "alpha") receivedFrames++;
});
const present = TerminalEndpointPresentation.prototype.update;
TerminalEndpointPresentation.prototype.update = function (...args) {
  presentedFrames++;
  return present.apply(this, args);
};
const pendingInputs = new Set<Promise<unknown>>();
const attached = new Set<string>();
let lastInputRequestId = "";
const socketSend = WebSocket.prototype.send;
WebSocket.prototype.send = function (data) {
  if (typeof data === "string" && data.length < 10000) {
    const request = JSON.parse(data);
    if (request.method === "terminal.input") {
      lastInputRequestId = request.id;
      if (traceEnabled && phase) {
        const detail = { id: request.id, phase, sentAt: Date.now() };
        socketInputs.push(detail);
        performance.mark("acceptance-input-socket-send", { detail });
      }
    }
  }
  return socketSend.call(this, data);
};
if (traceEnabled) {
  const NativeWorker = window.Worker;
  let nextWorker = 0;
  window.Worker = class extends NativeWorker {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options);
      const worker = ++nextWorker;
      this.addEventListener("message", (event) => {
        const began = performance.now();
        const beganAt = Date.now();
        // MessageEvent.data performs the native structured-clone admission.
        // Capture it before the decoder's onmessage handler reads the value.
        const data = event.data;
        const completed = performance.now();
        const completedAt = Date.now();
        if (!data?.connection || !Number.isInteger(data.index)) return;
        const detail = {
          worker,
          index: data.index,
          host:
            data.connection.connection_id ?? data.connection.id ?? "unknown",
          phase,
          beganAt,
          completedAt,
          durationMs: completed - began,
        };
        cloneAdmissions.push(detail);
        performance.mark("acceptance-native-clone-start", {
          startTime: began,
          detail,
        });
        performance.mark("acceptance-native-clone-end", {
          startTime: completed,
          detail,
        });
      });
    }
  };
  const NativeWebSocket = window.WebSocket;
  window.WebSocket = class extends NativeWebSocket {
    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols);
      this.addEventListener(
        "message",
        (event) => {
          const receivedAt = Date.now();
          if (
            typeof event.data !== "string" ||
            event.data.length >= 10000 ||
            !event.data.startsWith('{"id":')
          )
            return;
          const message = parse(event.data);
          if (!socketInputs.some((input) => input.id === message.id)) return;
          const detail = { id: message.id, receivedAt };
          socketReplies.push(detail);
          performance.mark("acceptance-input-socket-received", { detail });
        },
        true,
      );
    }
  };
  const tracedBridge = bridge as unknown as { onMessage(raw: string): void };
  const handleMessage = tracedBridge.onMessage.bind(bridge);
  tracedBridge.onMessage = (raw) => {
    const beganAt = Date.now();
    const id =
      typeof raw === "string" && raw.length < 10000 && raw.startsWith('{"id":')
        ? parse(raw).id
        : undefined;
    try {
      return handleMessage(raw);
    } finally {
      if (id && socketInputs.some((input) => input.id === id)) {
        const detail = { id, beganAt, completedAt: Date.now() };
        bridgeReplies.push(detail);
        performance.mark("acceptance-input-bridge-processed", { detail });
      }
    }
  };
}
// Transparent instrumentation: every call and acknowledgement uses the original
// production Bridge client, socket, lease and JSON admission.
const connection = bridge.connection.bind(bridge);
bridge.connection = (...args) => {
  const client = connection(...args);
  return {
    ...client,
    call(method, params) {
      const ownerPhase = phase;
      const promise = client.call(
        method,
        params,
        method === "terminal.input" ? 5000 : undefined,
      );
      const requestId = lastInputRequestId;
      if (method === "terminal.attach")
        void promise
          .then(() => attached.add(client.connectionId))
          .catch(() => {});
      if (method === "terminal.input" && ownerPhase) {
        const admitted = promise.then(() => {
          if (traceEnabled)
            performance.mark("acceptance-input-ack", {
              detail: { id: requestId, phase: ownerPhase, at: Date.now() },
            });
          acknowledgements.push({
            id: requestId,
            phase: ownerPhase,
            receivedAt: Date.now(),
            host: client.connectionId,
          });
        });
        pendingInputs.add(admitted);
        void admitted
          .finally(() => pendingInputs.delete(admitted))
          .catch((error) =>
            failures.push(`Admitted input RPC: ${String(error)}`),
          );
      }
      return promise;
    },
  } as ConnectionClient;
};
for (const context of [WebGLRenderingContext, WebGL2RenderingContext]) {
  const clear = context.prototype.clear;
  context.prototype.clear = function (mask: number) {
    if (
      this.canvas instanceof HTMLCanvasElement &&
      this.canvas.closest("[data-scene]")
    )
      paints++;
    return clear.call(this, mask);
  };
}
const applicationRender = Application.prototype.render;
Application.prototype.render = function () {
  const began = performance.now();
  if (traceEnabled)
    performance.mark("acceptance-office-paint-start", {
      detail: { at: Date.now(), ready: window.__HERDR_TOWN_RENDERER__?.ready },
    });
  const result = applicationRender.call(this);
  if (traceEnabled)
    performance.mark("acceptance-office-paint-end", {
      detail: { at: Date.now(), ready: window.__HERDR_TOWN_RENDERER__?.ready },
    });
  if (phase)
    phases["paint-" + phase] = Math.max(
      phases["paint-" + phase] ?? 0,
      performance.now() - began,
    );
  return result;
};
const originalClear = CanvasRenderingContext2D.prototype.clearRect;
CanvasRenderingContext2D.prototype.clearRect = function (...args) {
  if (this.canvas.closest("[data-scene]")) paints++;
  return originalClear.apply(this, args);
};
function waitFor(
  condition: () => boolean,
  message: string,
  timeout = 10000,
): Promise<void> {
  if (condition()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      observer.disconnect();
      reject(Error(message));
    }, timeout);
    const observer = new MutationObserver(() => {
      if (condition()) {
        clearTimeout(timer);
        observer.disconnect();
        resolve();
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
    });
    // Store notices and canvas callbacks do not necessarily mutate DOM.
    const unsubscribe = store.subscribe(() => {
      if (condition()) {
        clearTimeout(timer);
        observer.disconnect();
        unsubscribe();
        resolve();
      }
    });
    setTimeout(unsubscribe, timeout + 1);
  });
}
const frames = async (count = 2) => {
  for (let index = 0; index < count; index++)
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
};
const workspace: Workspace = {
  workspace_id: "shared",
  number: 1,
  label: "Synthetic workspace",
  focused: true,
  agent_status: "idle",
  pane_count: 1,
  tab_count: 1,
};
const tab: Tab = {
  workspace_id: "shared",
  tab_id: "shared",
  number: 1,
  label: "Synthetic tab",
  focused: true,
  agent_status: "idle",
  pane_count: 1,
};
const pane: Pane = {
  workspace_id: "shared",
  tab_id: "shared",
  pane_id: "shared",
  terminal_id: "shared",
  focused: true,
  agent_status: "idle",
  revision: 1,
};
function seed(popup = false) {
  const session = () => ({
    ...emptyServerSessionState(7),
    navigationMode: "browser-local" as const,
    workspaces: [workspace],
    tabs: [tab],
    panes: [pane],
    selectedPaneId: "shared",
    layout: {
      workspace_id: "shared",
      tab_id: "shared",
      zoomed: false,
      area: { x: 0, y: 0, width: 80, height: 24 },
      focused_pane_id: "shared",
      panes: [
        {
          pane_id: "shared",
          focused: true,
          rect: { x: 0, y: 0, width: 80, height: 24 },
        },
      ],
      splits: [],
    },
  });
  const alpha = session(),
    beta = session();
  if (popup)
    alpha.popup = {
      terminal_id: "popup",
      title: "Synthetic alpha popup",
      width: null,
      height: null,
    };
  __storeTesting.replaceState({
    ...store.get(),
    ...alpha,
    status: "connected",
    connectionPaused: false,
    activeConnectionId: "alpha",
    serverRuntimeGeneration: 7,
    connectionGeneration: store.get().connectionGeneration + 1,
    notice: null,
    connections: [
      "alpha",
      "beta",
      ...Array.from({ length: 62 }, (_, index) => "synthetic-" + index),
    ].map((id) => ({
      id,
      label: "Synthetic " + id,
      source: "fixture",
      is_default: id === "alpha",
      state: "ready" as const,
      generation: 7,
    })),
    sessionsByConnectionId: { alpha, beta },
  });
}
function Notice() {
  const state = useStore();
  return (
    <output role="status">
      {state.notice?.message} {state.notice?.detail}
    </output>
  );
}
function Terminals({ revision }: { revision: number }) {
  return (
    <>
      <Notice />
      {["alpha", "beta"].map((host) => (
        <OperationalContext.Provider
          key={host + revision}
          value={{ connectionId: host, runtimeGeneration: 7 }}
        >
          <section
            data-host={host}
            style={{ width: "min(450px, 100vw)", height: 320 }}
          >
            <TerminalView
              paneId="shared"
              terminalTheme={{}}
              terminalFontScale={1}
              showMobileKeys={false}
            />
          </section>
          <PopupOverlay terminalTheme={{}} terminalFontScale={1} />
        </OperationalContext.Provider>
      ))}
    </>
  );
}
async function connect() {
  const ready = Promise.withResolvers<void>();
  const off = bridge.onStatus((status) => {
    if (status === "connected") ready.resolve();
  });
  bridge.connect();
  await ready.promise;
  off();
}
function input(selector: string, key: string) {
  const textarea = document.querySelector<HTMLTextAreaElement>(selector)!;
  textarea.focus();
  textarea.dispatchEvent(
    new KeyboardEvent("keydown", {
      key,
      code: "Key" + key.toUpperCase(),
      keyCode: key.toUpperCase().charCodeAt(0),
      which: key.toUpperCase().charCodeAt(0),
      bubbles: true,
    }),
  );
}
async function run() {
  initializeLayoutPreferences();
  initializeShortcutPreferences();
  await connect();
  seed();
  const terminals = createRoot(
    document.body.appendChild(document.createElement("div")),
  );
  terminals.render(<Terminals revision={0} />);
  await waitFor(
    () => document.querySelectorAll(".xterm-helper-textarea").length === 2,
    "Terminals not mounted",
  );
  await waitFor(
    () => attached.has("alpha") && attached.has("beta"),
    "Both terminal attachments were not admitted",
  );
  await frames(4);
  if (view === "uncertain") {
    for (const [revision, kind] of [
      new URL(location.href).searchParams.get("entry")!,
    ].entries()) {
      if (kind === "popup") {
        seed(true);
        terminals.render(<Terminals revision={1} />);
        await frames(6);
      }
      await fetch("/drop-next");
      if (kind === "fallback") {
        const textarea = document.querySelector<HTMLTextAreaElement>(
          '[data-host="alpha"] .xterm-helper-textarea',
        )!;
        textarea.focus();
        // A cancellable punctuation beforeinput is handled by TerminalView's
        // explicit textarea fallback/sendText path, without xterm onData.
        textarea.dispatchEvent(
          new InputEvent("beforeinput", {
            inputType: "insertText",
            data: "。",
            cancelable: true,
            bubbles: true,
          }),
        );
      } else
        input(
          kind === "popup"
            ? ".popup-overlay-backdrop .xterm-helper-textarea"
            : '[data-host="alpha"] .xterm-helper-textarea',
          "a",
        );
      await waitFor(
        () => !!store.get().notice?.message.includes("uncertain"),
        kind + " input has no visible uncertainty notice",
        3000,
      );
      notices++;
      check(
        document
          .querySelector("output")
          ?.textContent?.includes("Synthetic alpha"),
        kind + " notice lost original owner",
      );
      check(
        store.get().notice?.detail?.toLowerCase().includes("refresh"),
        kind + " notice lacks refresh-before-retry",
      );
      check(
        !store.get().notice?.actionPaneId,
        kind + " notice exposes replacement navigation",
      );
      bridge.disconnect();
      await connect();
      seed();
      terminals.render(<Terminals revision={revision + 100} />);
      await frames(6);
      await bridge
        .connection("beta", 7)
        .call("terminal.input", { terminal_id: "shared", data: btoa("b") });
      check(
        bridge.connection("beta", 7).isCurrent(),
        "Sibling unavailable after reconnect",
      );
      bridge.disconnect();
    }
  } else {
    check(
      bridge.hello?.capabilities.world_observation_v1 === true,
      "Acceptance transport omitted production observation negotiation",
    );
    const runtime = new WorldRuntimeStore(bridge);
    // This fixture owns one mounted surface and its observation store.
    const releaseView = runtime.retainView(view === "board" ? "board" : "town");
    const scene = document.body.appendChild(document.createElement("div"));
    scene.dataset.scene = view;
    scene.className = "world-stage-scroll";
    scene.style.cssText = "width:100%;height:700px;position:relative";
    const root = createRoot(scene);
    const render = root.render.bind(root);
    root.render = (node) =>
      render(
        <Profiler
          id={view}
          onRender={(_id, _renderPhase, duration) => {
            if (phase)
              phases["react-" + phase] = Math.max(
                phases["react-" + phase] ?? 0,
                duration,
              );
          }}
        >
          {node}
        </Profiler>,
      );
    for (const stage of ["initial", "refresh"]) {
      phase = stage;
      const workBefore = { ...window.__HERDR_WORLD_WORK__ };
      await fetch("/input-ready?phase=" + stage);
      const began = performance.now();
      if (traceEnabled)
        performance.mark("acceptance-projection-start", {
          detail: { phase: stage },
        });
      const retained = new Map(
        runtime
          .get()
          .connections.map((host) => [host.connectionId, host.snapshot]),
      );
      await runtime.refresh();
      check(
        runtime.get().status === "ready",
        stage + " snapshot unavailable: " + runtime.get().error,
      );
      if (traceEnabled)
        performance.mark("acceptance-projection-complete", {
          detail: { phase: stage },
        });
      const world: WorldObject = readWorldObject(runtime.get().connections);
      check(
        world.hosts.length === (maximumScale ? 3 : 64),
        "Actual Bridge lost catalogue roots",
      );
      if (stage === "refresh") {
        check(
          runtime.get().serviceIncarnation ===
            bridge.hello?.service_incarnation &&
            !!runtime.get().serviceIncarnation,
          "Refresh lost production observation incarnation",
        );
        check(
          runtime
            .get()
            .connections.every(
              (host) =>
                host.connectionId === "alpha" ||
                host.snapshot === retained.get(host.connectionId),
            ),
          "Refresh decoded unchanged peer topology again",
        );
        check(
          runtime.get().connections.filter((connection) => connection.stale)
            .length === (maximumScale ? 2 : 3),
          "Stalled owners did not retain stale cached coverage",
        );
        check(
          world.leaves
            .filter((leaf) => leaf.connectionId === "alpha")
            .some((leaf) => leaf.status === "working"),
          "Attention refresh was not observed",
        );
      }
      const selectedId = world.leaves[0]?.id ?? null;
      let anchored = false;
      if (view === "board")
        root.render(
          <BoardView
            world={world}
            selectedId={selectedId}
            conversationNodeIds={selectedId ? [selectedId] : []}
            onSelect={() => {}}
            onOpen={async () => {}}
            onSelectedAnchorChange={(anchor) => {
              anchored = !!anchor;
            }}
            onNodeAnchorsChange={() => {}}
          />,
        );
      if (view === "town")
        root.render(
          <TownView
            world={world}
            selectedId={selectedId}
            floatingTerminals={selectedId ? [{ nodeId: selectedId }] : []}
            onSelect={async () => true}
            onOpenTerminal={async () => {}}
            onSelectedAnchorChange={(anchor) => {
              anchored = !!anchor;
            }}
            onConversationNodeAnchorsChange={() => {}}
          />,
        );
      await frames(4);
      if (view === "board")
        await waitFor(
          () => !!scene.querySelector(".board-card"),
          "Board did not render its cards",
        );
      if (view === "town")
        await waitFor(
          () =>
            !!scene.querySelector(
              '.world-semantic-targets-overlay[aria-busy="false"]',
            ),
          `${view} did not finish progressive controls`,
        );
      // Keep native input and pushes running until both have made observable
      // progress through the mounted application, including the actual paints.
      await observeCondition(
        () =>
          acknowledgements.some((ack) => ack.phase === stage) &&
          receivedFrames > 0 &&
          presentedFrames > 0 &&
          // The fast scale fixture can finish before the output workload has
          // exercised its existing minimum. Admit that work before stopping it.
          (stage !== "refresh" ||
            (receivedFrames > 500 && presentedFrames > 10)),
        "Mounted input and terminal frames did not complete",
      );
      await frames(4);
      if (view === "town") {
        const renderer = window.__HERDR_TOWN_RENDERER__;
        if (new URL(location.href).searchParams.get("entry") === "animated") {
          check(
            (renderer?.frames ?? 0) > 0 || renderer?.interactionPaused === true,
            "Working Town never animated during native typing",
          );
          check(
            (renderer?.animation.characters ?? 0) > 0,
            "Working Town lost its animated characters",
          );
        }
        phases["town-frames-" + stage] = renderer?.frames ?? 0;
        phases["town-animated-nodes-" + stage] = renderer
          ? Object.values(renderer.animation).reduce(
              (sum, count) => sum + count,
              0,
            )
          : 0;
      }
      // The view publishes its anchor from its own frame loop (#1750).
      await observeCondition(
        () => anchored,
        `${view} did not publish its selected rendered anchor for ${selectedId}`,
      ).catch((error: Error) => check(false, error.message));
      phases[stage] = performance.now() - began;
      const { count } = await (
        await fetch("/input-complete?phase=" + stage)
      ).json();
      // CDP can acknowledge a key dispatch before the page receives its
      // keydown task. A snapshot of pendingInputs misses that admitted key
      // under concurrent rendering. Drain the actual acknowledgements before
      // retiring the phase; keep the exact count assertion below.
      await observeCondition(
        () =>
          acknowledgements.filter((ack) => ack.phase === stage).length >= count,
        "Admitted native input did not receive its acknowledgement",
      );
      await Promise.all([...pendingInputs]);
      check(
        acknowledgements.filter((ack) => ack.phase === stage).length === count,
        "Missing admitted input acknowledgement",
      );
      const work: Record<string, number> = {};
      for (const [kind, total] of Object.entries(
        window.__HERDR_WORLD_WORK__ ?? {},
      ))
        if (total !== (workBefore[kind] ?? 0))
          work[kind] = total - (workBefore[kind] ?? 0);
      worldWork[stage] = work;
      phase = null;
      if (
        view === "town" &&
        new URL(location.href).searchParams.get("entry") === "animated"
      ) {
        const renderedFrames = () =>
          window.__HERDR_TOWN_RENDERER__?.frames ?? 0;
        const beforeResume = renderedFrames();
        // Observe an actual resumed frame: a fixed number of browser rAFs can
        // precede Pixi's timer/rAF pair on a busy renderer. This wait starts only
        // after all timed input acknowledgements and does not exclude any keys.
        await new Promise<void>((resolve) => {
          let frame = 0;
          const deadline = setTimeout(() => {
            cancelAnimationFrame(frame);
            resolve();
          }, 1000);
          const observe = () => {
            if (renderedFrames() > beforeResume) {
              clearTimeout(deadline);
              resolve();
            } else frame = requestAnimationFrame(observe);
          };
          frame = requestAnimationFrame(observe);
        });
        check(
          renderedFrames() > beforeResume,
          `${view} animation did not resume after terminal input`,
        );
      }
    }
    root.unmount();
    releaseView();
    runtime.stop();
  }
  terminals.unmount();
  bridge.disconnect();
  await fetch("/result", {
    method: "POST",
    body: JSON.stringify({
      failures,
      acknowledgements,
      nativeInputs,
      socketInputs,
      socketReplies,
      cloneAdmissions,
      bridgeReplies,
      phases,
      frameStalls,
      paints,
      notices,
      receivedFrames,
      presentedFrames,
      worldWork,
    }),
  });
}
void run().catch(async (error) => {
  failures.push(String(error));
  bridge.disconnect();
  await fetch("/result", {
    method: "POST",
    body: JSON.stringify({
      failures,
      acknowledgements,
      nativeInputs,
      socketInputs,
      socketReplies,
      cloneAdmissions,
      bridgeReplies,
      phases,
      paints,
      notices,
      receivedFrames,
      presentedFrames,
      worldWork,
    }),
  });
});
