import { createRoot } from "react-dom/client";
import { bridge } from "../api";
import type { BoardDocument } from "./board/boardDocument";
import "../styles/tokens.css";
import "../styles/base.css";
import "./world.css";

// Standalone browser fixture: the test serves the production World snapshot
// from an isolated fake core. No World server or owner runtime is involved.
const failures: string[] = [];
window.__HERDR_WORLD_RENDERER_DEBUG__ = "counters";
// Observe Town's real attention-clock tick without changing its cadence or
// freezing actor animation. Captures start after that commit, rather than
// straddling its five-second update on large software-rendered viewports.
const interval = window.setInterval.bind(window);
window.setInterval = ((
  handler: TimerHandler,
  ms?: number,
  ...args: unknown[]
) => {
  if (typeof handler !== "function") return interval(handler, ms, ...args);
  return interval(() => {
    handler.apply(window, args);
    if (ms === 5000) window.dispatchEvent(new Event("core-layout-clock"));
  }, ms);
}) as typeof window.setInterval;
window.addEventListener("error", (event) =>
  failures.push(event.error?.stack ?? String(event.error)),
);
const board: BoardDocument = {
  version: 1,
  revision: 1,
  layout: { anchors: {}, offsets: {}, pinned: {}, folded: [], colors: {} },
  notes: [],
  strings: [],
  relations: { spawns: [], groups: [] },
};
let observed: unknown = null;
Object.assign(bridge, {
  call: async (method: string) => {
    if (method === "world.snapshot") return observed;
    if (method === "world.board.get") return structuredClone(board);
    return null;
  },
  connection: (connectionId: string) => ({
    connectionId,
    isCurrent: () => false,
    call: async () => null,
  }),
  onControl: () => () => {},
  onStatus: () => () => {},
});

async function run() {
  const [
    { __storeTesting, emptyServerSessionState, store },
    { worldRuntimeStore },
    { initializeLayoutPreferences },
    { initializeShortcutPreferences },
    { quietGreetingForTest },
    { default: WorldFoundationApp },
  ] = await Promise.all([
    import("../store"),
    import("./runtimeStore"),
    import("../layoutPreferences"),
    import("../shortcutPreferences"),
    import("./townMasterGreeting"),
    import("./WorldFoundationApp"),
  ]);
  quietGreetingForTest();
  initializeLayoutPreferences();
  initializeShortcutPreferences();
  store.init = () => {};
  __storeTesting.replaceState({
    ...store.get(),
    ...emptyServerSessionState(1),
    status: "connected",
    catalogueReady: true,
    activeConnectionId: "box",
    defaultConnectionId: "box",
    connections: [
      {
        id: "box",
        label: "Fixture core",
        source: "local-profile",
        state: "ready",
        generation: 1,
        is_default: true,
      },
    ],
    coreConnections: [
      {
        id: "box",
        label: "Fixture core",
        type: "local",
        runtime: "herdr-core",
        state: "ready",
        generation: 1,
        core_session: "fixture",
        core_state_dir: "",
        auto_connect: true,
        read_only: false,
      },
    ],
  });
  const refresh = async () => {
    observed = await (await fetch("/snapshot")).json();
    await worldRuntimeStore.refresh();
  };
  await refresh();
  Object.assign(window, {
    __coreLayout: { failures, refresh },
  });
  createRoot(document.body.appendChild(document.createElement("div"))).render(
    <WorldFoundationApp />,
  );
  // Resolve on the actual surface mount; the shared capture helper owns draw
  // and asset readiness. No timeout or fixed settling sleep authorizes a shot.
  const selector =
    location.pathname === "/board"
      ? ".board-workspace"
      : "canvas[data-office-canvas]";
  await new Promise<void>((resolve) => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector(selector)) return;
      observer.disconnect();
      resolve();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    if (document.querySelector(selector)) {
      observer.disconnect();
      resolve();
    }
  });
}

void run()
  .catch((error) => failures.push(String(error)))
  .finally(() =>
    fetch("/mounted", { method: "POST", body: JSON.stringify(failures) }),
  );
