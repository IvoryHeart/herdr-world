import { clock as fixtureTime } from "./world/testing/installTestClock";
import { shellWorldFixture } from "./world/testing/shellWorldFixture";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import App from "./App";
import { bridge, type ConnectionClient, type TerminalPush } from "./api";
import { store } from "./store";
import { selectShortcutPreset } from "./shortcutPreferences";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/vendor.css";

const failures: string[] = [];
const check = (condition: boolean, message: string) => {
  if (!condition) failures.push(message);
};
const boundary = () => fixtureTime.frame();
async function until(predicate: () => unknown) {
  await fixtureTime.until(
    () => !!predicate(),
    "Pane switcher did not reach the expected state",
    3840,
  );
}
async function input(method: string, params: Record<string, unknown>) {
  const response = await fetch("/input", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ method, params }),
  });
  if (!response.ok) throw new Error("Browser input failed");
  await boundary();
}
async function key(
  value: string,
  code: string,
  modifiers = 0,
  type = "keyDown",
  autoRepeat = false,
) {
  await input("Input.dispatchKeyEvent", {
    type,
    key: value,
    code,
    modifiers,
    autoRepeat,
  });
}

function checkSearchAccessibility() {
  const field = document.querySelector<HTMLInputElement>(".pane-jump-search")!;
  const selected = document.querySelector(".pane-jump-item.is-selected");
  check(field.getAttribute("role") === "combobox", "Search is not a combobox");
  check(
    field.getAttribute("aria-expanded") === "true",
    "Search is not expanded",
  );
  check(
    field.getAttribute("aria-autocomplete") === "list",
    "Search autocomplete is missing",
  );
  check(
    document
      .getElementById(field.getAttribute("aria-controls")!)
      ?.getAttribute("role") === "listbox",
    "Search does not control its listbox",
  );
  const activeId = field.getAttribute("aria-activedescendant");
  check(
    selected
      ? !!activeId && document.getElementById(activeId) === selected
      : activeId === null,
    "Accessible focus does not match the selected result",
  );
  check(
    document.activeElement === field,
    "Result navigation moved DOM focus out of search",
  );
}

function checkPaneIdsVisible() {
  const rows = document.querySelectorAll<HTMLElement>(".pane-jump-item");
  check(rows.length === 2, "Expected two same-tab panes");
  for (const row of rows) {
    const label = row.querySelector<HTMLElement>(".pane-jump-id");
    check(!!label, "Pane ID has no independent label");
    if (!label) continue;
    const range = document.createRange();
    range.selectNodeContents(label);
    const text = range.getBoundingClientRect();
    const box = row.getBoundingClientRect();
    check(
      text.width > 0 &&
        text.left >= box.left &&
        text.right <= box.right &&
        text.right <= innerWidth,
      "Long tab name clipped the pane ID",
    );
    check(
      label.clientWidth >= label.scrollWidth,
      "Pane ID text is internally clipped",
    );
  }
}

async function run() {
  const world = shellWorldFixture();
  const outside = document.createElement("input");
  outside.setAttribute("aria-label", "Outside focus target");
  outside.style.cssText =
    "position:fixed;left:0;top:0;width:120px;height:30px;z-index:10000";
  document.body.append(outside);
  const focused: string[] = [];
  let requestedPaneId = "";
  const terminalListeners = new Set<(frame: TerminalPush) => void>();
  const client: ConnectionClient = {
    connectionId: "pane-jump-test",
    generation: 1,
    serverRuntimeGeneration: 1,
    isCurrent: () => true,
    acceptsServerGeneration: (generation) => generation === 1,
    call: async (method, params = {}) => {
      if (method === "terminal.attach") {
        // A successful attach includes a first frame. Otherwise the real
        // no-frame watchdog retries and resets input during the focus checks.
        const frame: TerminalPush = {
          connection_id: client.connectionId,
          connection_generation: 1,
          terminal_id: String(params.terminal_id),
          width: Number(params.cols),
          height: Number(params.rows),
          full: true,
          mouse_reporting: false,
          bytes: btoa("ready"),
        };
        for (const listener of terminalListeners) listener(frame);
        return {};
      }
      if (method === "pane.get") {
        requestedPaneId = String(params.pane_id);
        return {
          pane: store
            .get()
            .panes.find((pane) => pane.pane_id === requestedPaneId),
        };
      }
      if (method === "tab.focus") {
        focused.push(requestedPaneId);
        outside.focus();
      }
      if (method === "workspace.list")
        return { workspaces: store.get().workspaces };
      if (method === "tab.list") return { tabs: store.get().tabs };
      if (method === "pane.list") return { panes: store.get().panes };
      if (method === "pane.layout") return { layout: store.get().layout };
      return {};
    },
  };
  store.init = () => {};
  bridge.connection = () => client;
  bridge.onTerminal = (listener) => {
    terminalListeners.add(listener);
    return () => {
      terminalListeners.delete(listener);
    };
  };
  bridge.onTerminalClosed = () => () => {};
  world.replaceState({
    ...store.get(),
    status: "connected",
    catalogueReady: true,
    activeConnectionId: client.connectionId,
    connectionGeneration: 1,
    serverRuntimeGeneration: 1,
    lastRefresh: 1,
    workspaces: [
      {
        workspace_id: "w1",
        number: 1,
        label: "Old workspace label",
        name: "Project",
        focused: true,
        pane_count: 2,
        tab_count: 1,
        agent_status: "idle",
        active_tab_id: "w1:t1",
      },
    ],
    tabs: [
      {
        tab_id: "w1:t1",
        workspace_id: "w1",
        number: 1,
        label: "Old tab label",
        name: "W".repeat(80),
        focused: true,
        pane_count: 2,
        agent_status: "idle",
      },
    ],
    panes: [1, 2].map((n) => ({
      pane_id: `w1:p${n}`,
      name: `Pane p${n}`,
      terminal_id: `terminal-${n}`,
      workspace_id: "w1",
      tab_id: "w1:t1",
      cwd: "/repo",
      focused: n === 1,
      agent_status: "idle",
      revision: 1,
    })),
    recentPaneIds: ["w1:p1", "w1:p2"],
    selectedPaneId: "w1:p1",
    connections: [
      {
        id: client.connectionId,
        label: "Test",
        source: "test",
        is_default: true,
        state: "ready",
        generation: 1,
      },
    ],
    layout: {
      workspace_id: "w1",
      tab_id: "w1:t1",
      zoomed: false,
      splits: [
        {
          id: "w1:split",
          direction: "right",
          rect: { x: 0, y: 0, width: 80, height: 24 },
          ratio: 0.5,
        },
      ],
      area: { x: 0, y: 0, width: 80, height: 24 },
      focused_pane_id: "w1:p1",
      panes: [
        {
          pane_id: "w1:p1",
          focused: true,
          rect: { x: 0, y: 0, width: 40, height: 24 },
        },
        {
          pane_id: "w1:p2",
          focused: false,
          rect: { x: 40, y: 0, width: 40, height: 24 },
        },
      ],
    },
  });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  flushSync(() => root.render(<App />));
  try {
    // The selected pane's terminal, not merely the first one: after a jump
    // the newly active pane focuses its own terminal a frame and a timer
    // later, which can land after the next step on a loaded machine.
    const activeTerminal = () =>
      document.querySelector<HTMLTextAreaElement>(
        `.terminal-shell[data-pane-id="${CSS.escape(store.get().selectedPaneId ?? "")}"] .xterm-helper-textarea`,
      );
    await until(activeTerminal);
    let terminal = activeTerminal()!;
    const focusTerminal = async () => {
      await until(activeTerminal);
      terminal = activeTerminal()!;
      terminal.focus();
    };
    const search = () =>
      document.querySelector<HTMLInputElement>(".pane-jump-search");
    for (const platform of ["mac", "windows", "linux"] as const) {
      flushSync(() => selectShortcutPreset(platform));
      for (const reverse of [false, true]) {
        flushSync(() =>
          world.replaceState({
            ...store.get(),
            selectedPaneId: "w1:p1",
            recentPaneIds: ["w1:p1", "w1:p2"],
          }),
        );
        await focusTerminal();
        const openingModifiers = platform === "mac" ? 2 : 3;
        const heldModifiers = openingModifiers | (reverse ? 8 : 0);
        await key(
          platform === "mac" ? "Tab" : "j",
          platform === "mac" ? "Tab" : "KeyJ",
          platform === "mac" ? heldModifiers : openingModifiers,
        );
        check(
          !!document.querySelector(".pane-jump-backdrop"),
          `${platform}: recent switcher did not open`,
        );
        check(!search(), `${platform}: recent switcher started in search mode`);
        check(
          document
            .querySelector(".pane-jump-list")
            ?.textContent?.includes("Pane p2") === true,
          "Recent items omit the pane ID",
        );
        checkPaneIdsVisible();
        // IME composition must not turn K into an application shortcut.
        terminal.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "k",
            code: "KeyK",
            ctrlKey: true,
            isComposing: true,
            bubbles: true,
          }),
        );
        await boundary();
        check(!search(), "Composing K entered search mode");
        await key(reverse ? "K" : "k", "KeyK", heldModifiers);
        check(
          !!search(),
          `${platform}, reverse=${reverse}: held-modifier K did not enter search`,
        );
        check(
          !document.querySelector(".command-popover"),
          `${platform}: K opened the command menu`,
        );
        check(
          document.activeElement === search(),
          "Search did not receive focus",
        );
        check(search()?.value === "", "Opening K leaked into the query");
        await key("k", "KeyK", heldModifiers, "keyUp");
        await key("Control", "ControlLeft", 0, "keyUp");
        check(
          !!search() && focused.length === 0,
          "Releasing Ctrl committed the jump",
        );
        check(
          document
            .querySelector(".pane-jump-list")
            ?.textContent?.includes("Pane p2") === true,
          "Search items omit the pane ID",
        );
        checkPaneIdsVisible();
        checkSearchAccessibility();
        const originalId = search()!.getAttribute("aria-activedescendant");
        await key("ArrowUp", "ArrowUp");
        checkSearchAccessibility();
        check(
          search()!.getAttribute("aria-activedescendant") !== originalId,
          "ArrowUp did not move accessible focus",
        );
        await key("ArrowDown", "ArrowDown");
        checkSearchAccessibility();
        check(
          search()!.getAttribute("aria-activedescendant") === originalId,
          "ArrowDown did not restore accessible focus",
        );
        await key("Tab", "Tab");
        checkSearchAccessibility();
        await key("Tab", "Tab", 8);
        checkSearchAccessibility();
        check(
          search()!.getAttribute("aria-activedescendant") === originalId,
          "Reverse navigation did not restore accessible focus",
        );
        await input("Input.insertText", { text: "p2" });
        checkSearchAccessibility();
        check(
          search()!.getAttribute("aria-activedescendant") === originalId,
          "Filtering changed the surviving option ID",
        );
        check(
          document.querySelectorAll(".pane-jump-item").length === 1,
          "Pane ID search did not narrow the results",
        );
        await key("Enter", "Enter");
        check(
          focused.pop() === "w1:p2",
          "Enter did not focus the matching pane",
        );
        check(!search(), "Enter did not close search");
        check(
          document.activeElement === outside,
          "A real jump restored focus to the old pane",
        );
      }
      await focusTerminal();
      await key("k", "KeyK", 1);
      check(!!search(), `${platform}: Alt+K no longer opens search`);
      await key("k", "KeyK", 1, "keyDown", true);
      check(!!search(), "Repeated Alt+K closed search");
      await key("k", "KeyK", 1, "keyUp");
      await key("Escape", "Escape");
      check(!search(), "Escape did not close search");
      check(
        document.activeElement === terminal,
        "Escape did not restore terminal focus",
      );
      // Do not manually focus the terminal between keyboard dismissals.
      await key("k", "KeyK", 1);
      await key("k", "KeyK", 1, "keyUp");
      await key("k", "KeyK", 1);
      check(!search(), "Second Alt+K did not close search");
      check(
        document.activeElement === terminal,
        "Alt+K dismissal lost terminal focus",
      );
      await key("k", "KeyK", 1);
      await input("Input.insertText", {
        text: store.get().selectedPaneId!.split(":").pop()!,
      });
      checkSearchAccessibility();
      check(
        document.querySelectorAll(".pane-jump-item").length === 1,
        "Current-only query did not narrow results",
      );
      await key("Enter", "Enter");
      check(
        !search() && focused.length === 0,
        "Current-only Enter unexpectedly jumped",
      );
      check(
        document.activeElement === terminal,
        "Current-only Enter lost terminal focus",
      );
      await key("k", "KeyK", 1);
      await input("Input.insertText", { text: "no-such-pane" });
      checkSearchAccessibility();
      check(
        document.querySelectorAll(".pane-jump-item").length === 0,
        "Expected empty search results",
      );
      await key("Enter", "Enter");
      check(
        !search() && focused.length === 0,
        "Empty search unexpectedly jumped",
      );
      check(
        document.activeElement === terminal,
        "Empty-result Enter lost terminal focus",
      );
      await key("k", "KeyK", 1);
      const outsideBounds = outside.getBoundingClientRect();
      for (const type of ["mousePressed", "mouseReleased"])
        await input("Input.dispatchMouseEvent", {
          type,
          x: outsideBounds.left + 10,
          y: outsideBounds.top + 10,
          button: "left",
          clickCount: 1,
        });
      check(!search(), "Clicking outside did not close search");
      check(
        document.activeElement === outside,
        "Blur dismissal stole the user's new focus",
      );
      await focusTerminal();
      // Cmd+K / Ctrl+K stays a terminal key; the Alt variant opens the box.
      await key("k", "KeyK", platform === "mac" ? 4 : 2);
      await key("k", "KeyK", platform === "mac" ? 4 : 2, "keyUp");
      check(
        !document.querySelector(".command-popover"),
        `${platform}: the plain command key was taken from the terminal`,
      );
      await key("k", "KeyK", platform === "mac" ? 5 : 3);
      await until(() => document.querySelector(".command-popover"));
      check(
        !search(),
        "Command shortcut outside the switcher opened pane search",
      );
      await key("Escape", "Escape");
      await until(() => !document.querySelector(".command-popover"));
    }
    check(
      !document.querySelector(".terminal-shell .terminal-loading"),
      "Pane switcher fixture terminals did not receive their initial frames",
    );
    // Discovery remains available in visual views while Spaces operations are disabled.
    if (document.querySelector('[aria-label="Show shortcut cheat sheet"]')) {
      selectShortcutPreset("linux");
      flushSync(() => root.render(<App operationalShortcutsEnabled={false} />));
      await key("K", "KeyK", 11);
      await key("K", "KeyK", 11, "keyUp");
      // Wait for the passive focus/key effects before sending Escape.
      await until(() =>
        document.querySelector(".shortcut-cheatsheet input:focus"),
      );
      check(
        !search(),
        "Shortcut discovery opened pane search outside the switcher",
      );
      check(
        !!document.querySelector(".shortcut-cheatsheet input:focus"),
        "Shortcut discovery did not focus its filter",
      );
      await key("Escape", "Escape");
      await until(
        () => !document.querySelector('[aria-label="Shortcut cheat sheet"]'),
      );
    }
  } finally {
    root.unmount();
    world.restore();
    host.remove();
    outside.remove();
  }
}
run()
  .catch((error) =>
    failures.push(
      error instanceof Error ? (error.stack ?? error.message) : String(error),
    ),
  )
  .finally(() =>
    fetch("/result", { method: "POST", body: JSON.stringify(failures) }),
  );
