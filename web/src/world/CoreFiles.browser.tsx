import { useRef, useState } from "react";
import { answersOnCore } from "../../../shared/coreHostMethods";
import { coreInspectorTerminal } from "./coreInspectorTerminal";
import { useDrawReadiness } from "./useDrawReadiness";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { bridge, type ConnectionClient } from "../api";
import { initializeLayoutPreferences } from "../layoutPreferences";
import { initializeShortcutPreferences } from "../shortcutPreferences";
import { __storeTesting, emptyServerSessionState, store } from "../store";
import { CoreKillConfirmHost } from "./CoreKillConfirm";
import { createFileViewerTestHost } from "./testing/fileViewerHost";
import { CoreWorktreesHost, openCoreWorktrees } from "./CoreWorktrees";
import { spaceRoomActionCapabilities } from "./officeRoomActions";
import { worldRuntimeStore } from "./runtimeStore";
import WorldInspectorConversationView from "./WorldInspectorConversation";
import { TOWN_DOCK_WIDTH } from "./useWorldInspectorWindows";
import { snapGeometry } from "./windows/windowManager";
import {
  defaultOpenView,
  worldInspectorContext,
  worldIntentViews,
} from "./worldInspectorSelection";
import {
  readWorldObject,
  inspectorAdmits,
  type WorldLeafObject,
  type WorldSpaceObject,
} from "./worldObject";
import {
  type WorldInspectorConversation,
  worldInspectorForNode,
} from "./worldTerminalPresentation";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/vendor.css";
import "./world.css";

// A herdr-core agent's Files and its room's worktrees, end to end: the page
// talks to the test's real core side (an in-process core, the production
// read model, World's host consumers and worktree operations) over a real
// Git repository. `?stage=` stops at a step so the test can capture it.

const failures: string[] = [];
const check = (condition: boolean, message: string) => {
  if (!condition) failures.push(message);
};
const search = new URLSearchParams(location.search);
const stage = search.get("stage");
/** The new worktree's branch (captures make one per run). */
const branch = search.get("branch") ?? "feature-x";
window.addEventListener("error", (event) => failures.push(String(event.error)));
const consoleError = console.error;
console.error = (...args: unknown[]) => {
  const text = args.map(String).join(" ");
  // React's act() warnings are not failures of the product.
  if (!/not wrapped in act/.test(text)) failures.push(text.slice(0, 400));
  consoleError(...args);
};

type Call = {
  connection_id: string | null;
  connection_generation: number | null;
  method: string;
  params: Record<string, unknown>;
};
/** Every request the page made, as the test server received it. */
const calls: Call[] = [];
let onCoreHold: ((params: Call["params"]) => void) | undefined;
async function rpc(call: Call) {
  calls.push(call);
  const response = await fetch("/rpc", {
    method: "POST",
    body: JSON.stringify(call),
  });
  const reply = (await response.json()) as {
    result?: unknown;
    error?: { message: string; plan?: unknown };
  };
  if (reply.error) throw new Error(reply.error.message);
  if (call.method === "world.core.hold") onCoreHold?.(call.params);
  return reply.result;
}

/** `label` may be a function: it then describes the state at the deadline. */
function until(
  predicate: () => boolean,
  label: string | (() => string),
  ms = 20_000,
) {
  return new Promise<void>((resolve, reject) => {
    const started = performance.now();
    const tick = () => {
      if (predicate()) return resolve();
      if (performance.now() - started > ms)
        return reject(
          new Error(
            `timed out: ${typeof label === "function" ? label() : label}`,
          ),
        );
      setTimeout(tick, 40);
    };
    tick();
  });
}

const query = <T extends Element = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector);
const buttonNamed = (name: string, scope: ParentNode = document) =>
  [...scope.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent?.trim() === name,
  );

function typeInto(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

async function world() {
  await worldRuntimeStore.refresh();
  return readWorldObject(worldRuntimeStore.get().connections);
}

/** The window as WorldControlPlane wires it: its view changes stick, a core
 * agent's Chat is the shared Chat, its Terminal is core's watch
 * (coreInspectorTerminal), and Chat's terminal button opens that tab. */
function CoreAgentWindow({
  agent,
  initial,
  target,
  floating = false,
}: {
  agent: WorldLeafObject;
  initial: WorldInspectorConversation;
  target: HTMLElement;
  /** A managed window (Town's docked agent window), not Desk's stage. */
  floating?: boolean;
}) {
  const [conversation, setConversation] = useState(initial);
  return (
    <WorldInspectorConversationView
      conversation={conversation}
      target={target}
      floating={floating}
      townSkin={floating}
      terminalActive={false}
      terminal={coreInspectorTerminal(agent, {
        selected: conversation.view === "terminal",
        shown: true,
      })}
      onChange={(change) =>
        setConversation((current) => ({ ...current, ...change }))
      }
      onClose={() => {}}
      onTerminalPortalChange={() => {}}
    />
  );
}

function CaptureSurface({ element }: { element: HTMLElement }) {
  const root = useRef(element);
  useDrawReadiness("desk", root);
  return null;
}

async function run() {
  const viewport = document.createElement("meta");
  viewport.name = "viewport";
  viewport.content = "width=device-width, initial-scale=1";
  document.head.append(viewport);
  window.focus();
  initializeLayoutPreferences();
  initializeShortcutPreferences();
  Object.assign(bridge, {
    // Bridge-global: World's observation and world.core.*.
    call: async (method: string, params: Record<string, unknown> = {}) =>
      method === "world.snapshot"
        ? (await fetch("/snapshot")).json()
        : rpc({
            connection_id: null,
            connection_generation: null,
            method,
            params,
          }),
    // A core connection's generation-qualified client (Files, Git).
    connection: (
      connectionId: string,
      generation: number | null = null,
    ): ConnectionClient => ({
      connectionId,
      generation: 1,
      serverRuntimeGeneration: generation,
      call: (method: string, params: Record<string, unknown> = {}) =>
        rpc({
          connection_id: connectionId,
          connection_generation: generation,
          method,
          params,
        }),
      isCurrent: () => true,
      acceptsServerGeneration: (value: unknown) => value === generation,
    }),
    onControl: () => () => {},
    onStatus: () => () => {},
  });
  __storeTesting.replaceState({
    ...store.get(),
    ...emptyServerSessionState(null),
    status: "connected",
    connectionPaused: false,
    catalogueReady: true,
  });
  const before = await world();
  const agent = before.leaves.find(
    (leaf) => leaf.kind === "agent" && leaf.agentName === "builder",
  ) as WorldLeafObject | undefined;
  if (!agent) throw new Error("the read model lists the core agent");
  // The capability rule: Files and Changes, never a Herdr terminal or Herdr
  // history; Chat is the shared Chat, answered through core.
  check(
    agent.capabilities.files &&
      agent.capabilities.changes &&
      !agent.capabilities.openTerminal &&
      !agent.capabilities.agentHistory &&
      !agent.capabilities.openSpaces,
    `a core agent offers only Files and Changes: ${JSON.stringify(agent.capabilities)}`,
  );
  check(
    !agent.actionable && Boolean(agent.viewOnly) && inspectorAdmits(agent),
    "a core agent stays view-only yet its window opens",
  );
  check(
    JSON.stringify(worldIntentViews(agent)) ===
      '["history","terminal","files","changes"]',
    `its window has Chat, Terminal, Files and Changes: ${JSON.stringify(worldIntentViews(agent))}`,
  );
  if (stage === "docked") return dockedTerminal(agent);
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0;display:flex";
  document.body.append(host);
  const target = document.createElement("div");
  target.style.cssText = "flex:1;min-width:0;height:100%";
  host.append(target);
  const conversation = worldInspectorForNode(
    agent,
    "files",
    worldIntentViews(agent),
    worldInspectorContext(agent)!,
    { dock: "right", expanded: true, size: 640 },
  );
  if (!conversation) throw new Error("the core agent's window opens on Files");
  // Files opens a file in the room's file viewer (#1988), read on core.
  const fileViewer = createFileViewerTestHost(before.spaces);
  const root = document.createElement("div");
  document.body.append(root);
  flushSync(() =>
    createRoot(root).render(
      <fileViewer.Provider>
        <CaptureSurface element={host} />
        <CoreAgentWindow agent={agent} initial={conversation} target={target} />
        <CoreWorktreesHost />
        <CoreKillConfirmHost />
      </fileViewer.Provider>,
    ),
  );
  // Files lists the agent's worktree (its live folder), and opens a file.
  await until(
    () =>
      [...document.querySelectorAll(".file-name")].some(
        (name) => name.textContent === "README.md",
      ),
    "Files lists the agent's checkout",
  );
  // The drawn window is a look: the agent's finished turn is shared as seen
  // with Herdr's apps, qualified by its generation and turn (coreSeen.ts).
  await until(
    () => calls.some((call) => call.method === "world.core.seen"),
    "the open window shares the agent's turn as seen",
  );
  const seen = calls.find((call) => call.method === "world.core.seen")!;
  check(
    JSON.stringify(seen.params) ===
      JSON.stringify({
        connection_id: "box",
        connection_generation: agent.generation,
        terminal: agent.nativeId,
        turn: agent.kind === "agent" ? agent.pane.turn : null,
        seen: null,
      }),
    `one seen write for the open window's turn: ${JSON.stringify(seen.params)}`,
  );
  const worktreeRead = calls.find(
    (call) => call.method === "agent_worktree.get",
  );
  const subject = worktreeRead?.params.subject as
    | Record<string, unknown>
    | undefined;
  check(
    worktreeRead?.connection_id === "box" &&
      worktreeRead.connection_generation === agent.generation &&
      subject?.paneId === agent.nativeId &&
      subject?.terminalId === agent.terminalId &&
      subject?.sessionFingerprint === null,
    `the worktree read names the core terminal and its generation: ${JSON.stringify(worktreeRead)}`,
  );
  const fileCalls = calls.filter((call) => call.method.startsWith("file."));
  check(
    fileCalls.length > 0 &&
      fileCalls.every(
        (call) =>
          call.connection_id === "box" &&
          call.connection_generation === agent.generation,
      ),
    "every file read names the core connection and its generation",
  );
  [...document.querySelectorAll<HTMLElement>(".file-name")]
    .find((name) => name.textContent === "README.md")
    ?.closest<HTMLElement>("button, [role=treeitem], .file-row")
    ?.click();
  await until(
    () => fileViewer.element.textContent?.includes("hello from core") === true,
    "the file viewer shows the file",
  );
  // Its tabs: Chat first, then core's Terminal, Files and Changes.
  const tabs = () =>
    [
      ...target.querySelectorAll<HTMLElement>(
        ".workspace-inspector-tabs [role=tab]",
      ),
    ].map((tab) => tab.getAttribute("aria-label") ?? "");
  check(
    tabs().join() === "Chat,Terminal,Files,Changes",
    `the core agent's window has a Herdr agent's tabs, in order: ${tabs().join()}`,
  );
  if (stage === "files") return;
  // Chat is the shared Chat, read through core, with the terminal a tap away.
  target.querySelector<HTMLElement>("[role=tab][aria-label=Chat]")!.click();
  await until(
    () =>
      target.querySelector(".agent-chat") !== null &&
      target.textContent?.includes(
        "World has not found where this agent saves its conversation",
      ) === true,
    "Chat reads the core agent's conversation through the shared handlers",
  );
  check(
    !target.textContent?.includes("integration install"),
    "a core agent is not told to install Herdr's integration",
  );
  // Core takes a message for every harness, even one Chat cannot read.
  await until(
    () => target.querySelector("[aria-label='Chat input']") !== null,
    "Chat has the shared composer",
  );
  check(!target.querySelector(".core-chat"), "no separate core Chat is drawn");
  if (stage === "chat") return;
  // Chat's terminal button opens the Terminal tab in this same window: core's
  // watch, never a Herdr terminal or a second window.
  check(
    !target.querySelector(".core-watch"),
    "the terminal is not watched before its tab is shown",
  );
  buttonNamed("Open Terminal", target)!.click();
  await until(
    () => target.querySelector(".core-watch") !== null,
    "Open Terminal opens the Terminal tab with core's watch",
  );
  check(
    target
      .querySelector("[role=tab][aria-label=Terminal]")
      ?.getAttribute("aria-selected") === "true",
    "the Terminal tab is selected",
  );
  check(
    !target.querySelector(".workspace-inspector-terminal-detached"),
    "no Herdr terminal placeholder stands in",
  );
  const watchCall = () => calls.find((c) => c.method === "world.core.watch");
  await until(() => Boolean(watchCall()), "the tab watches the terminal");
  const watch = watchCall()!.params;
  check(
    watch.connection_id === "box" &&
      watch.generation === agent.generation &&
      watch.address === agent.nativeId,
    `the watch names the agent's terminal and generation: ${JSON.stringify(watch)}`,
  );
  // World's relay answers the watch, then the screen arrives.
  await until(
    () => calls.some((c) => c.method === "world.core.hold"),
    "the open view holds its fitted size",
  );
  (
    bridge as unknown as { helloAcceptedForSocket: boolean }
  ).helloAcceptedForSocket = true;
  const hold = calls.find((c) => c.method === "world.core.hold")!.params;
  const push = (body: Record<string, unknown>) =>
    (bridge as unknown as { onMessage(raw: string): void }).onMessage(
      JSON.stringify({ core_terminal: { stream: watch.stream, ...body } }),
    );
  // No Herdr app has it: core gives World the size it holds.
  push({ grid: { cols: hold.cols, rows: hold.rows } });
  push({
    bytes: btoa(
      [
        "builder ready",
        "$ bun test src/report.test.ts",
        "bun test v1.4.3",
        "",
        "src/report.test.ts:",
        "\x1b[32m(pass)\x1b[0m report > sums the totals [0.41ms]",
        "\x1b[32m(pass)\x1b[0m report > keeps empty rows [0.12ms]",
        "\x1b[32m(pass)\x1b[0m report > names every column [0.09ms]",
        "",
        " 3 pass",
        " 0 fail",
        "Ran 3 tests across 1 file. [18.00ms]",
        "$ ",
      ].join("\r\n"),
    ),
  });
  await until(
    () =>
      target
        .querySelector(".core-watch .xterm-rows")
        ?.textContent?.includes("builder ready") === true,
    "the watch draws core's screen",
  );
  // Back to Chat and to Terminal again: the one watch stays.
  target.querySelector<HTMLElement>("[role=tab][aria-label=Chat]")!.click();
  await until(
    () =>
      target.querySelector(".agent-chat [aria-label='Chat input']") !== null,
    "Chat shows again",
  );
  target.querySelector<HTMLElement>("[role=tab][aria-label=Terminal]")!.click();
  await new Promise((resolve) => requestAnimationFrame(resolve));
  check(
    calls.filter((c) => c.method === "world.core.watch").length === 1 &&
      !calls.some((c) => c.method === "world.core.unwatch"),
    "switching tabs keeps the one watch",
  );
  if (stage === "terminal") return;
  // Nothing the window did asked core for a Herdr-only method.
  const herdrOnly = calls.filter(
    (call) => call.connection_id !== null && !answersOnCore(call.method),
  );
  check(
    herdrOnly.length === 0,
    `no Herdr-only call reaches the core connection: ${JSON.stringify(herdrOnly.map((call) => call.method))}`,
  );
  target.style.display = "none";

  // Worktrees of the agent's room: list, create, open, remove.
  const room = (w: typeof before, label: string) =>
    w.spaces.find((space) => space.label === label) as
      | WorldSpaceObject
      | undefined;
  const home = before.spaces.find(
    (space) => space.nativeId === agent.workspaceId,
  )!;
  const homeCan = spaceRoomActionCapabilities(home);
  check(
    homeCan.worktrees === true && homeCan.linkedWorktree !== true,
    `a core room offers worktrees and is not one: ${JSON.stringify(homeCan)}`,
  );
  openCoreWorktrees({
    connectionId: home.connectionId,
    generation: home.generation,
    workspaceId: home.nativeId,
    label: home.label,
    linked: false,
  });
  await until(
    () => document.querySelectorAll(".core-worktrees-list li").length >= 2,
    "the dialog lists the repository's worktrees",
  );
  check(
    document
      .querySelector(".core-worktrees-list")
      ?.textContent?.includes("existing-wt") === true,
    "the dialog lists a worktree Git already has",
  );
  if (stage === "dialog") return;
  typeInto(query<HTMLInputElement>(".core-worktrees-new input")!, branch);
  await new Promise((resolve) => requestAnimationFrame(resolve));
  buttonNamed("Create worktree")!.click();
  let after = before;
  const poll = setInterval(() => {
    void world().then((next) => (after = next));
  }, 150);
  try {
    await until(
      () => Boolean(room(after, branch)),
      "the new worktree is a room",
    );
    const created = room(after, branch)!;
    const createdCan = spaceRoomActionCapabilities(created);
    check(
      createdCan.linkedWorktree === true &&
        created.workspace.worktree?.is_linked_worktree === true &&
        created.workspace.worktree?.checkout_path?.endsWith(`/${branch}`) ===
          true,
      `the new room is the linked checkout: ${JSON.stringify(created.workspace)}`,
    );
    // Open the worktree Git already lists, as a room.
    openCoreWorktrees({
      connectionId: home.connectionId,
      generation: home.generation,
      workspaceId: home.nativeId,
      label: home.label,
      linked: false,
    });
    await until(
      () => document.querySelectorAll(".core-worktrees-list li").length >= 3,
      "the dialog lists the new worktree too",
    );
    const existingRow = [
      ...document.querySelectorAll<HTMLElement>(".core-worktrees-list li"),
    ].find((row) => row.textContent?.includes("existing-wt"))!;
    // Already a room when an earlier run opened it.
    const openButton = buttonNamed("Open", existingRow);
    check(
      Boolean(openButton) || Boolean(room(after, "existing-wt")),
      "an existing worktree that is not a room offers Open",
    );
    openButton?.click();
    await until(
      () => Boolean(room(after, "existing-wt")),
      "the existing worktree is a room",
    );
    // Remove the new one: the confirmation names what ends (nothing here).
    openCoreWorktrees({
      connectionId: created.connectionId,
      generation: created.generation,
      workspaceId: created.nativeId,
      label: created.label,
      linked: true,
    });
    await until(
      () => Boolean(buttonNamed("Remove this worktree…")),
      "the dialog offers Remove for a linked worktree",
    );
    buttonNamed("Remove this worktree…")!.click();
    await until(
      () =>
        query(".modal[aria-label='Remove worktree']") !== null &&
        query(".modal[aria-label='Remove worktree']")!.textContent!.includes(
          "no running terminals",
        ),
      "the removal asks first",
    );
    if (stage === "remove") return;
    buttonNamed("Remove worktree")!.click();
    await until(
      () => !room(after, branch) && Boolean(room(after, "existing-wt")),
      "the removed worktree's room is gone",
    );
    const removal = calls.find(
      (call) => call.method === "world.core.worktree.remove",
    );
    check(
      removal?.params.connection_id === "box" &&
        removal.params.connection_generation === created.generation &&
        removal.params.workspace_id === created.nativeId &&
        removal.params.confirmation === undefined,
      `removal names its room and generation: ${JSON.stringify(removal)}`,
    );
  } finally {
    clearInterval(poll);
  }
  // Opening a core agent follows the Agents-open setting as a Herdr agent's
  // does: Chat, waiting on Terminal only until its conversation reads.
  document.querySelector<HTMLElement>(".core-worktrees")?.remove();
  const now = await world();
  const reader = now.leaves.find(
    (leaf) => leaf.kind === "agent" && leaf.agentName === "reader",
  ) as WorldLeafObject | undefined;
  if (!reader) throw new Error("the read model lists the readable agent");
  const opening = worldInspectorForNode(
    reader,
    defaultOpenView(reader)!,
    worldIntentViews(reader),
    worldInspectorContext(reader)!,
    { dock: "right", expanded: true, size: 640 },
  );
  check(
    opening?.view === "terminal" && opening.awaitChatSession === true,
    `the window waits on Terminal for Chat: ${JSON.stringify(opening?.view)}`,
  );
  if (!opening) throw new Error("the readable agent's window opens");
  const chatTarget = document.createElement("div");
  chatTarget.style.cssText = "flex:1;min-width:0;height:100%";
  host.append(chatTarget);
  const chatRoot = document.createElement("div");
  document.body.append(chatRoot);
  flushSync(() =>
    createRoot(chatRoot).render(
      <CoreAgentWindow agent={reader} initial={opening} target={chatTarget} />,
    ),
  );
  await until(
    () =>
      chatTarget.querySelector(
        "[role=tab][aria-label=Chat][aria-selected=true]",
      ) !== null &&
      chatTarget.textContent?.includes("It describes the demo project.") ===
        true,
    "the core agent's window turns to Chat once its conversation reads",
  );
}

/**
 * #1392/#1656: the agent's Terminal in Town's docked agent window, the real
 * window chain inside a managed window snapped to the right as Town docks it.
 * The terminal stays inside the window; the grid World holds fits what the
 * window shows; a wider grid says so, and a scrollbar reaches its last column.
 */
async function dockedTerminal(agent: WorldLeafObject) {
  const rect = snapGeometry(
    "right",
    { width: window.innerWidth, height: window.innerHeight },
    { width: TOWN_DOCK_WIDTH, upToHalf: true },
  );
  const frame = document.createElement("section");
  frame.className = "world-managed-window world-floating-terminal";
  frame.style.cssText = `position:fixed;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`;
  const target = document.createElement("div");
  target.className = "world-window-content";
  frame.append(target);
  document.body.append(frame);
  const conversation = worldInspectorForNode(
    agent,
    "terminal",
    worldIntentViews(agent),
    worldInspectorContext(agent)!,
    { dock: "right", expanded: true, size: rect.width },
  );
  if (!conversation) throw new Error("the core agent's window opens");
  const root = document.createElement("div");
  document.body.append(root);
  flushSync(() =>
    createRoot(root).render(
      <CoreAgentWindow
        agent={agent}
        initial={conversation}
        target={target}
        floating
      />,
    ),
  );
  const watchCall = () => calls.find((c) => c.method === "world.core.watch");
  await until(() => Boolean(watchCall()), "the docked window watches");
  const stream = watchCall()!.params.stream;
  const section = () => target.querySelector<HTMLElement>(".core-watch")!;
  const view = () => target.querySelector<HTMLElement>(".core-watch-view")!;
  const drawing = () => target.querySelector<HTMLElement>(".core-watch-frame")!;
  const host = () => target.querySelector<HTMLElement>(".core-watch-host");
  const line = () =>
    target.querySelector("[data-core-watch-grid]")?.textContent ?? "";
  const innerWidth = () => {
    const pad = getComputedStyle(view());
    return (
      view().clientWidth -
      parseFloat(pad.paddingLeft) -
      parseFloat(pad.paddingRight)
    );
  };
  /** xterm draws `grid`, and the drawing is measured for it and scaled. */
  const settled = (grid: string) => {
    const screen = target.querySelector<HTMLElement>(".xterm-screen");
    if (!screen || screen.offsetWidth <= 0 || host()?.dataset.termGrid !== grid)
      return false;
    const scaled = screen.offsetWidth * Number(host()!.dataset.scale);
    return Math.abs(drawing().getBoundingClientRect().width - scaled) < 1;
  };
  /** The line and what the window shows agree. */
  const honest = (label: string) => {
    const shown = frame.getBoundingClientRect();
    const box = section().getBoundingClientRect();
    check(
      box.left >= shown.left - 1 && box.right <= shown.right + 1,
      `${label}: the terminal stays inside the window: ${box.left}…${box.right} in ${shown.left}…${shown.right}`,
    );
    const wider = drawing().getBoundingClientRect().width > innerWidth() + 1;
    if (!wider) {
      check(
        !line().includes("scroll"),
        `${label}: a drawing that fits is not said to scroll: ${line()}`,
      );
      return;
    }
    check(
      /(wider|larger) than this window, so scroll to see the rest/.test(
        line(),
      ) && !line().includes("fits this window"),
      `${label}: a wider drawing says to scroll: ${line()}`,
    );
    const scroller = view();
    check(
      scroller.scrollWidth > scroller.clientWidth,
      `${label}: the view scrolls sideways: ${scroller.scrollWidth} > ${scroller.clientWidth}`,
    );
    scroller.scrollLeft = scroller.scrollWidth;
    const visibleRight =
      scroller.getBoundingClientRect().left +
      scroller.clientLeft +
      scroller.clientWidth;
    const right = drawing().getBoundingClientRect().right;
    check(
      right <= visibleRight + 1 && visibleRight <= shown.right + 1,
      `${label}: the last column scrolls into view: ${right} ≤ ${visibleRight}`,
    );
    scroller.scrollLeft = 0;
  };
  (
    bridge as unknown as { helloAcceptedForSocket: boolean }
  ).helloAcceptedForSocket = true;
  const push = (body: Record<string, unknown>) =>
    (bridge as unknown as { onMessage(raw: string): void }).onMessage(
      JSON.stringify({ core_terminal: { stream, ...body } }),
    );
  // Core's grid when World starts watching (as reported, 200×46), before it
  // gives World the size it holds: the line matches what the window shows.
  push({ grid: { cols: 200, rows: 46 } });
  await until(
    () => line().startsWith("200×46") && settled("200x46"),
    "core's grid is drawn",
  );
  honest("core's grid");
  await until(
    () => calls.some((c) => c.method === "world.core.hold"),
    "the docked window holds its fitted size",
  );
  let hold = calls.filter((c) => c.method === "world.core.hold").at(-1)!.params;
  const firstRows = Number(hold.rows);
  // The fake relay must announce every accepted hold, including a later
  // fit after layout changes; echoing just the first leaves core's grid stale.
  onCoreHold = (params) => {
    if (params.stream !== stream) return;
    hold = params;
    push({ grid: { cols: hold.cols, rows: hold.rows } });
  };
  // Make CI's late layout change deterministic, after the first hold. The
  // first hold is fitted while the grid line is long (two lines in a docked
  // window); once the held grid is drawn the line is one line, and the view
  // gains that line back (16 px). A 24 px shrink then crossed a row boundary
  // only for some view heights, so CI kept the first size and no second hold
  // came (#1750). Shrink by several rows more than the line can give back.
  frame.style.height = `${rect.height - 120}px`;
  push({ grid: { cols: hold.cols, rows: hold.rows } });
  const holdCount = () =>
    calls.filter((c) => c.method === "world.core.hold").length;
  await until(
    () =>
      Number(hold.rows) < firstRows &&
      line().startsWith(`${hold.cols}×${hold.rows}: fits this window`) &&
      settled(`${hold.cols}x${hold.rows}`),
    () =>
      `the held grid fits the window: ${line()}; held ${hold.cols}×${hold.rows} (first ${firstRows} rows, ${holdCount()} holds); view ${view().clientHeight} px; xterm ${host()?.dataset.termGrid}`,
  );
  const held = `${hold.cols}×${hold.rows}`;
  const cell = drawing().getBoundingClientRect().width / Number(hold.cols);
  check(
    Number(hold.cols) * cell <= innerWidth() + 0.5 &&
      (Number(hold.cols) + 1) * cell > innerWidth(),
    `the held ${held} is as wide as the window shows: ${Number(hold.cols) * cell} of ${innerWidth()} px`,
  );
  check(
    view().scrollWidth <= view().clientWidth,
    `a held grid needs no sideways scroll: ${view().scrollWidth} > ${view().clientWidth}`,
  );
  honest("held");
  onCoreHold = undefined;
  // A Herdr app's pane holds a wider grid: World draws it and says so.
  push({ grid: { cols: 120, rows: 30 } });
  await until(
    () =>
      line().startsWith("120×30") &&
      line().includes("scroll") &&
      settled("120x30"),
    () => `a wider grid says to scroll: ${line()}`,
  );
  check(
    section().dataset.overflow === "wider" ||
      section().dataset.overflow === "larger",
    `the view knows it is wider: ${section().dataset.overflow}`,
  );
  honest("app grid");
}

void run()
  .catch((error) => {
    failures.push(String(error));
    failures.push(document.body.innerText.slice(0, 2500));
    failures.push(JSON.stringify(calls).slice(-3500));
  })
  .finally(() =>
    fetch("/result", {
      method: "POST",
      body: JSON.stringify({ failures, calls: calls.map((c) => c.method) }),
    }),
  );
