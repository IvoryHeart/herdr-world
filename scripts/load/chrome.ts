import { localTestChrome } from "../test-chrome";
import {
  endpointForTarget,
  toolBrowserSession,
} from "../testing/browser-session";
import { TabFrames } from "./tab-metrics";

type Listener = (params: any) => void;

/** One CDP socket: calls with replies, and events by method. */
class Cdp {
  private sequence = 0;
  private replies = new Map<
    number,
    { resolve(value: any): void; reject(error: Error): void }
  >();
  private listeners = new Map<string, Listener[]>();
  private constructor(private readonly socket: WebSocket) {
    socket.onmessage = (event) => {
      const message = JSON.parse(String(event.data));
      if (message.id !== undefined) {
        const reply = this.replies.get(message.id);
        this.replies.delete(message.id);
        if (message.error)
          reply?.reject(new Error(JSON.stringify(message.error)));
        else reply?.resolve(message.result);
        return;
      }
      for (const listener of this.listeners.get(message.method) ?? [])
        listener(message.params);
    };
  }
  static open(url: string) {
    const socket = new WebSocket(url);
    return new Promise<Cdp>((resolve, reject) => {
      socket.onopen = () => resolve(new Cdp(socket));
      socket.onerror = () => reject(new Error(`CDP connect failed: ${url}`));
    });
  }
  call(method: string, params: Record<string, unknown> = {}) {
    const id = ++this.sequence;
    return new Promise<any>((resolve, reject) => {
      this.replies.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
  on(method: string, listener: Listener) {
    this.listeners.set(method, [
      ...(this.listeners.get(method) ?? []),
      listener,
    ]);
  }
  async evaluate(expression: string) {
    const value = await this.call("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (value.exceptionDetails)
      throw new Error(JSON.stringify(value.exceptionDetails).slice(0, 2000));
    return value.result.value;
  }
  close() {
    this.socket.close();
  }
}

/**
 * Long tasks on the page's own main thread, and long animation frames with
 * where their time went (script versus rendering), read back at the end.
 */
const INSTRUMENT = `(() => {
  const load = window.__load = { longTasks: [], frames: [] };
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries())
        load.longTasks.push({ at: e.startTime, ms: Math.round(e.duration) });
    }).observe({ type: "longtask", buffered: true });
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        const scripts = [...e.scripts].sort((a, b) => b.duration - a.duration);
        load.frames.push({
          at: e.startTime,
          ms: Math.round(e.duration),
          scriptMs: Math.round(scripts.reduce((sum, s) => sum + s.duration, 0)),
          renderMs: Math.round(e.renderStart ? e.startTime + e.duration - e.renderStart : 0),
          layoutMs: Math.round(e.styleAndLayoutStart ? e.startTime + e.duration - e.styleAndLayoutStart : 0),
          top: scripts.slice(0, 3).map((s) => ({
            ms: Math.round(s.duration),
            invoker: s.invoker,
            fn: s.sourceFunctionName,
            url: String(s.sourceURL).split("/").pop(),
          })),
        });
      }
    }).observe({ type: "long-animation-frame", buffered: true });
  } catch {}
})();`;

/**
 * Which components React rendered, counted per commit through the DevTools
 * hook: a component rendered when its fiber is new to the committed tree and
 * did work (a bailed-out or untouched fiber is not counted).
 */
const RENDERS = `(() => {
  const counts = new Map();
  let previous = new WeakSet();
  const nameOf = (f) => {
    const t = f.type;
    if (!t || typeof t === "string") return null;
    return t.displayName || t.name || (t.render && (t.render.displayName || t.render.name)) || (t.type && (t.type.displayName || t.type.name)) || null;
  };
  const changed = new Map();
  const roots = new Map();
  window.__renders = { counts, changed, roots, commits: 0, reset() { counts.clear(); changed.clear(); roots.clear(); this.commits = 0; } };
  const renderedIn = (f) => !previous.has(f) && (f.flags & 1);
  const why = (n, f) => {
    const a = f.alternate;
    if (!a) return;
    let by = changed.get(n);
    if (!by) changed.set(n, (by = {}));
    const p = f.memoizedProps || {}, q = a.memoizedProps || {};
    let any = false;
    if (p !== q && typeof p === "object" && typeof q === "object")
      for (const k of new Set([...Object.keys(p), ...Object.keys(q)]))
        if (k !== "children" && p[k] !== q[k]) { by[k] = (by[k] || 0) + 1; any = true; }
    if (!any && p === q) {
      let h = f.memoizedState, g = a.memoizedState, i = 0, key = "(context)";
      while (h && g && typeof h === "object" && "next" in h) {
        const m = h.memoizedState;
        const effect = m && typeof m === "object" && "create" in m && "tag" in m;
        if (!effect && m !== g.memoizedState) {
          const s = h.queue && h.queue.getSnapshot;
          let v;
          try { v = Array.isArray(m) ? "array(" + m.length + ")" + JSON.stringify(m[0]).slice(0, 50) : JSON.stringify(m).slice(0, 70); } catch { v = typeof m; }
          key = "(hook " + i + (s ? " " + String(s).slice(0, 60) : "") + " = " + v + ")";
          break;
        }
        h = h.next; g = g.next; i++;
      }
      by[key] = (by[key] || 0) + 1;
      return;
    }
    if (!any) by["(children)"] = (by["(children)"] || 0) + 1;
  };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true, renderers: new Map(), isDisabled: false,
    inject(r) { this.renderers.set(this.renderers.size + 1, r); return this.renderers.size; },
    onScheduleFiberRoot() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, checkDCE() {},
    onCommitFiberRoot(_id, root) {
      window.__renders.commits += 1;
      const seen = new WeakSet();
      const stack = [root.current];
      while (stack.length) {
        const f = stack.pop();
        seen.add(f);
        if (!previous.has(f) && (f.flags & 1)) {
          const n = nameOf(f);
          if (n) {
            counts.set(n, (counts.get(n) || 0) + 1);
            why(n, f);
            let up = f.return;
            while (up && !(nameOf(up) && [0, 1, 11, 14, 15].includes(up.tag))) up = up.return;
            if (!up || !renderedIn(up)) {
              const by = changed.get(n);
              const k = n + " < " + (up ? nameOf(up) : "root");
              roots.set(k, (roots.get(k) || 0) + 1);
            }
          }
        }
        if (f.sibling) stack.push(f.sibling);
        if (f.child) stack.push(f.child);
      }
      previous = seen;
    },
  };
})();`;

/** A long animation frame and where its time went. */
export type LongFrame = {
  at: number;
  ms: number;
  scriptMs: number;
  renderMs: number;
  layoutMs: number;
  top: { ms: number; invoker: string; fn: string; url: string }[];
};

export type TabSpec = {
  id: string;
  path: string;
  width: number;
  height: number;
};

/** One measured page: its frames, its long tasks and its CDP session. */
export class LoadTab {
  readonly frames = new TabFrames();
  private constructor(
    readonly spec: TabSpec,
    readonly cdp: Cdp,
  ) {
    cdp.on("Network.webSocketCreated", () => this.frames.opened());
    cdp.on("Network.webSocketClosed", () => this.frames.closed());
    cdp.on("Network.webSocketFrameSent", (p) => {
      if (p.response.opcode === 1)
        this.frames.sent(p.response.payloadData, p.timestamp);
    });
    cdp.on("Network.webSocketFrameReceived", (p) => {
      if (p.response.opcode === 1)
        this.frames.received(p.response.payloadData, p.timestamp);
      else if (p.response.opcode === 2)
        this.frames.receivedBinary(p.response.payloadData);
    });
  }
  static async open(page: string, spec: TabSpec, base: string, cookie: string) {
    const cdp = await Cdp.open(page);
    const tab = new LoadTab(spec, cdp);
    for (const domain of ["Page", "Network", "Runtime"])
      await cdp.call(`${domain}.enable`);
    await cdp.call("Emulation.setDeviceMetricsOverride", {
      width: spec.width,
      height: spec.height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    // Every tab is a visible, focused page: none is throttled as hidden.
    await cdp.call("Emulation.setFocusEmulationEnabled", { enabled: true });
    const [name, ...value] = cookie.split("=");
    await cdp.call("Network.setCookie", {
      url: base,
      name,
      value: value.join("="),
      httpOnly: true,
      sameSite: "Lax",
    });
    await cdp.call("Page.addScriptToEvaluateOnNewDocument", {
      source: process.env.LOAD_RENDERS ? INSTRUMENT + RENDERS : INSTRUMENT,
    });
    await cdp.call("Page.navigate", { url: new URL(spec.path, base).href });
    return tab;
  }
  evaluate(expression: string) {
    return this.cdp.evaluate(expression);
  }
  /**
   * Clicks the first element matching `selector` once the page renders it
   * (a MutationObserver, not a poll), within `timeoutMs`.
   */
  click(selector: string, timeoutMs = 30_000) {
    return this.evaluate(`new Promise((resolve, reject) => {
      const selector = ${JSON.stringify(selector)};
      const press = () => {
        const element = document.querySelector(selector);
        if (!element) return false;
        observer.disconnect();
        clearTimeout(timer);
        element.click();
        resolve(element.getAttribute("aria-label") ?? selector);
        return true;
      };
      const observer = new MutationObserver(press);
      const timer = setTimeout(() => {
        observer.disconnect();
        reject(new Error("not rendered: " + selector));
      }, ${timeoutMs});
      if (!press())
        observer.observe(document, { subtree: true, childList: true, attributes: true });
    })`);
  }
  /** Resolves once this page's frames satisfy `done`, within `timeoutMs`. */
  until(done: () => boolean, what: string, timeoutMs = 60_000) {
    return new Promise<void>((resolve, reject) => {
      if (done()) return resolve();
      const timer = setTimeout(() => {
        stop();
        reject(new Error(`${this.spec.id}: ${what} timed out`));
      }, timeoutMs);
      const stop = this.frames.onChange(() => {
        if (!done()) return;
        stop();
        clearTimeout(timer);
        resolve();
      });
    });
  }
  /** Long tasks that started at or after `since` (page ms). */
  async longTasks(since: number): Promise<number[]> {
    const tasks: { at: number; ms: number }[] = await this.evaluate(
      "window.__load.longTasks",
    );
    return tasks.filter((t) => t.at >= since).map((t) => t.ms);
  }
  /** Long animation frames that started at or after `since` (page ms). */
  async longFrames(since: number): Promise<LongFrame[]> {
    const frames: LongFrame[] = await this.evaluate("window.__load.frames");
    return frames.filter((f) => f.at >= since);
  }
  now(): Promise<number> {
    return this.evaluate("performance.now()");
  }
}

/**
 * How the page draws. A person's browser draws Town's canvas on its GPU;
 * headless Chrome uses software GL (SwiftShader) unless told to use the
 * host's GPU through Vulkan.
 */
export type Graphics = "gpu" | "software";

/** The WebGL renderer a page gets, as `WEBGL_debug_renderer_info` names it. */
export const GL_RENDERER = `(() => {
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) return "no WebGL2";
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
})()`;

/**
 * A private browser context in the repository's shared, pinned Chrome
 * (`CHROME_BIN` or the cached pin), queued with other browser work.
 */
export async function launchChrome(graphics: Graphics = "gpu") {
  const binary = await localTestChrome();
  if (!binary) throw new Error("Chrome is required (set CHROME_BIN)");
  const session = await toolBrowserSession(binary, {
    gpu: graphics === "gpu",
  });
  try {
    const { browser: context } = session;
    const browser = await Cdp.open(context.browserEndpoint);
    const version = await browser.call("Browser.getVersion");
    return {
      browser,
      version: String(version.product),
      /** A new page in this context and the CDP address that drives it. */
      async page() {
        const { targetId } = await browser.call("Target.createTarget", {
          browserContextId: context.contextId,
          url: "about:blank",
        });
        return endpointForTarget(context.browserEndpoint, targetId);
      },
      async close() {
        browser.close();
        await session.close();
      },
    };
  } catch (error) {
    await session.close();
    throw error;
  }
}
