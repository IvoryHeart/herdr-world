import { useLayoutEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { bridge } from "../api";
import { __storeTesting, store } from "../store";
import {
  DEFAULT_OFFICE_PREFERENCES,
  writeOfficePreferences,
} from "./officePreferences";
import { enqueueFocusAction } from "../store/refresh";
import type { Pane, Tab, Workspace } from "../types";
import { worldRuntimeStore } from "./runtimeStore";
import { useWorldInspectorController } from "./useWorldInspectorController";
import type { WorldInspectorConversation } from "./worldTerminalPresentation";
import Inspector from "./WorldInspectorConversation";
import { observeCondition } from "./testing/browserEvents";
import { runInspectorChatAcceptance } from "./testing/inspectorChatAcceptance";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/vendor.css";

const noop = () => {};
const intentRevision = { current: 0 };
const workspace: Workspace = {
  workspace_id: "w",
  number: 1,
  label: "Fixture",
  focused: true,
  pane_count: 1,
  tab_count: 1,
  agent_status: "idle",
  active_tab_id: "t",
};
const tab: Tab = {
  tab_id: "t",
  workspace_id: "w",
  number: 1,
  label: "Builder",
  focused: true,
  pane_count: 1,
  agent_status: "idle",
};
const pane: Pane = {
  pane_id: "p",
  workspace_id: "w",
  tab_id: "t",
  terminal_id: "terminal",
  cwd: "/fixture",
  focused: true,
  agent: "codex",
  agent_name: "Builder",
  agent_status: "idle",
  revision: 1,
};
const owner = {
  id: "fixture",
  label: "Fixture",
  source: "test",
  is_default: true,
  state: "ready" as const,
  generation: 7,
};
const counts = { working: 0, idle: 1, blocked: 0, done: 0, unknown: 0 };
const coverage = {
  workspaces: 1,
  tabs: 1,
  panes: 1,
  agent_panes: 1,
  status: counts,
  by_workspace: [
    { workspace_id: "w", tabs: 1, panes: 1, agent_panes: 1, status: counts },
  ],
};
const calls: { method: string; start: number; end: number; server: number }[] =
  [];
let clickAt = 0,
  queueEnd = 0;
let failFocus = false;
const rpc = async (method: string): Promise<any> => {
  if (
    ["pane.get", "agent_session.get", "workspace.focus", "tab.focus"].includes(
      method,
    )
  ) {
    const start = performance.now();
    // The regression uses completion events, without wall-clock waits.
    const server = performance.now() - start;
    calls.push({ method, start, end: performance.now(), server });
    if (failFocus) throw new Error("Synthetic runtime focus failure");
  }
  if (method === "pane.get") return { pane };
  if (method === "agent_session.get")
    return { session: { value: "fixture-session" } };
  if (method === "world.snapshot")
    return {
      revision: 1,
      observed_at: 1,
      connections: [
        {
          connection_id: owner.id,
          label: owner.label,
          source: "test",
          is_default: true,
          state: "ready",
          generation: 7,
          snapshot_generation: 7,
          stale: false,
          actionable: true,
          snapshot: {
            workspaces: [workspace],
            tabs: [tab],
            panes: [pane],
            agents: [],
            coverage,
          },
        },
      ],
    };
  if (method === "workspace.list") return { workspaces: [workspace] };
  if (method === "tab.list") return { tabs: [tab] };
  if (method === "pane.list") return { panes: [pane] };
  if (method === "world.watches.get") return { records: [] };
  if (method === "agent_conversation.latest")
    return {
      status: "unavailable",
      unavailable: { reason: "no_session", detail: "Synthetic startup" },
    };
  return {};
};
bridge.call = rpc as typeof bridge.call;
bridge.connection = (() => ({
  connectionId: "fixture",
  generation: 1,
  serverRuntimeGeneration: 7,
  isCurrent: () => true,
  acceptsServerGeneration: (generation: number) => generation === 7,
  call: rpc,
  onEvent: () => noop,
  onControl: () => noop,
})) as typeof bridge.connection;
bridge.onControl = () => noop;
bridge.onEvent = () => noop;
bridge.onStatus = () => noop;
await worldRuntimeStore.refresh();

__storeTesting.replaceState({
  ...store.get(),
  status: "connected",
  catalogueReady: true,
  activeConnectionId: "fixture",
  defaultConnectionId: "fixture",
  connectionGeneration: 1,
  serverRuntimeGeneration: 7,
  navigationMode: "shared",
  connections: [owner],
  workspaces: [workspace],
  tabs: [tab],
  panes: [pane],
  selectedPaneId: "p",
  lastRefresh: 1,
});
writeOfficePreferences(localStorage, {
  ...DEFAULT_OFFICE_PREFERENCES,
  inspectorPresentation: "floating",
});
const host = document.createElement("div");
host.style.cssText =
  "position:fixed;inset:0;display:flex;flex-direction:column";
document.body.append(host);
let open: (() => Promise<boolean>) | undefined;
let reset: (() => void) | undefined;
let openFloating: (() => Promise<void>) | undefined;
function Fixture() {
  const [conversations, change] = useState<WorldInspectorConversation[]>([]);
  const controller = useWorldInspectorController({
    creationIntentRevision: intentRevision,
    view: "town",
    active: true,
    inspectorConversations: conversations,
    dockedInspectorId: null,
    onDockedInspectorIdChange: noop,
    onInspectorConversationsChange: change,
    onInspectorTerminalPortal: noop,
    onWorkspaceSurfaceSelectionReady: noop,
    onInspectorPaneFocusReady: noop,
    onActiveInspectorChange: noop,
    onVisualArrangementControlReady: noop,
    onVisualActionExtensionReady: noop,
    viewToolbarPortal: null,
    onGoToSpaces: noop,
    onGoToTown: noop,
    onPresentedWorldChange: noop,
  });
  useLayoutEffect(() => {
    const leaf = controller.aggregateWorld.leaves[0];
    open = leaf
      ? () =>
          controller.applySelection(
            leaf!.id,
            "terminal",
            true,
            controller.aggregateWorld,
            undefined,
            "fixture-session",
          )
      : undefined;
    openFloating = leaf
      ? () =>
          controller.openTerminalById(
            leaf.id,
            undefined,
            controller.aggregateWorld,
            "terminal",
          )
      : undefined;
    reset = () => change([]);
  });
  return (
    <>
      <p id="intent-error">{controller.intentError}</p>
      <button
        id="open"
        onClick={() => {
          clickAt = performance.now();
          void open?.();
        }}
      >
        Open Builder
      </button>
      {conversations.map((conversation) => (
        <Inspector
          key={conversation.nodeId}
          conversation={conversation}
          target={host}
          floating
          terminalActive={false}
          onChange={(patch) =>
            change((current) => current.map((c) => ({ ...c, ...patch })))
          }
          onClose={() => change([])}
          onResourceFocus={noop}
          onTerminalPortalChange={noop}
        />
      ))}
    </>
  );
}
flushSync(() => createRoot(host).render(<Fixture />));
const failures: string[] = [];
try {
  await observeCondition(() => !!open, "Inspector controller ready");
  const queued = Promise.withResolvers<void>();
  const queue = enqueueFocusAction(async () => {
    await queued.promise;
    queueEnd = performance.now();
  }, "fixture");
  document.querySelector<HTMLButtonElement>("#open")!.click();
  await observeCondition(
    () =>
      !!document.querySelector(".workspace-inspector") ||
      !!document.querySelector("#intent-error")?.textContent,
    "Inspector frame mounted",
  );
  if (document.querySelector("#intent-error")?.textContent)
    throw new Error(document.querySelector("#intent-error")!.textContent!);
  // A native frame after layout witnesses the frame becoming paintable.
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const painted = performance.now();
  const completedAtPaint = calls.length;
  queued.resolve();
  await queue;
  await observeCondition(
    () => calls.some((c) => c.method === "tab.focus"),
    "Runtime focus completed",
  );
  const render =
    painted -
    Math.max(
      clickAt,
      ...calls.filter((c) => c.end <= painted).map((c) => c.end),
    );
  const measurement = {
    width: innerWidth,
    clickToPaint: +(painted - clickAt).toFixed(1),
    queue: +(queueEnd - clickAt).toFixed(1),
    calls: calls.map((c) => ({
      method: c.method,
      total: +(c.end - c.start).toFixed(1),
      server: +c.server.toFixed(1),
    })),
    render: +render.toFixed(1),
    completedAtPaint,
  };
  if (completedAtPaint !== 0)
    failures.push("Window waited for runtime focus before painting");
  Object.assign(window, { measurement });
  {
    flushSync(() => reset!());
    failFocus = true;
    void openFloating!().catch(() => {});
    await observeCondition(
      () => !!document.querySelector('.workspace-inspector [role="alert"]'),
      "Focus failure shown inside the Inspector",
    );
    flushSync(() => reset!());
    failFocus = false;
    const held = Promise.withResolvers<void>();
    const heldQueue = enqueueFocusAction(() => held.promise, "fixture");
    const before = calls.length;
    const opening = openFloating!().catch(() => {});
    await observeCondition(
      () => !!document.querySelector(".workspace-inspector"),
      "Floating window paints while focus is blocked",
    );
    flushSync(() => reset!());
    held.resolve();
    await heldQueue;
    await opening;
    if (calls.length !== before)
      failures.push("Closed window dispatched delayed runtime focus");
    await runInspectorChatAcceptance((ok, message) => {
      if (!ok) failures.push(message);
    });
  }
} catch (error) {
  failures.push(String(error) + " calls=" + JSON.stringify(calls));
}
await fetch("/result", {
  method: "POST",
  body: JSON.stringify({ failures, measurement: (window as any).measurement }),
});
