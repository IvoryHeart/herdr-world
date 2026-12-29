import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { ConnectionClient } from "../../api";
import { __storeTesting, store } from "../../store";
import type { Pane, PaneLayout } from "../../types";
import { ResourceConnectionClientContext } from "../../useConnectionClient";
import { AgentChat } from "../../components/AgentChat";
import { InspectorPaneMap } from "../../components/InspectorPaneMap";
import { observeCondition } from "./browserEvents";

/** Same controls at real desktop/phone viewports; every read is synthetic. */
export async function runInspectorChatAcceptance(
  check: (ok: boolean, message: string) => void,
  /**
   * Publish this tab through the fixture's World and show it: a store refresh
   * at any moment then projects the same panes and layout, never older ones.
   */
  publishTab: (tab: {
    panes: readonly Pane[];
    layout: PaneLayout | null;
  }) => Promise<void>,
) {
  const pane: Pane = {
    pane_id: "first",
    workspace_id: "w",
    tab_id: "t",
    terminal_id: "terminal-first",
    focused: true,
    agent: "codex",
    agent_name: "First",
    agent_status: "idle",
    revision: 1,
  };
  const panes = [
    pane,
    {
      ...pane,
      pane_id: "second",
      terminal_id: "terminal-second",
      agent_name: "Second",
      focused: false,
    },
  ];
  const at = "2026-11-01T12:00:00Z";
  const entries = Array.from({ length: 30 }, (_, index) => ({
    id: `message-${index}`,
    role: index % 2 ? "assistant" : "user",
    kind: "message",
    text: `Message ${index + 1}. ${"Synthetic conversation content. ".repeat(8)}`,
    sent_at: at,
  }));
  entries.splice(2, 0, {
    id: "tool",
    role: "tool",
    kind: "tool_result",
    text: "",
    sent_at: at,
  });
  const toolText = `Complete tool output ${"payload ".repeat(1200)}`;
  const records = entries.map((entry) =>
    entry.id === "tool"
      ? { ...entry, tool_name: "Read", text_bytes: toolText.length }
      : entry,
  );
  let layout: PaneLayout | null = null;
  let unavailableChat = false;
  const requests: { method: string; params: Record<string, unknown> }[] = [];
  const summary = {
    status: "ok",
    agent: "codex",
    pane_id: pane.pane_id,
    path: "/synthetic/session.jsonl",
    session: { value: "synthetic-session" },
    updated_at: at,
    file: { size: 9000 },
    stats: {
      turns: 15,
      records: 31,
      token_usage: {
        total_tokens: 1234,
        input_tokens: 1000,
        output_tokens: 234,
      },
    },
    text: "Synthetic raw transcript",
  };
  const client: ConnectionClient = {
    connectionId: "fixture",
    generation: 1,
    serverRuntimeGeneration: 7,
    isCurrent: () => true,
    acceptsServerGeneration: (generation) => generation === 7,
    async call(method, params = {}) {
      requests.push({ method, params });
      if (method === "pane.layout") return { layout };
      if (method === "agent_session.get") return summary;
      if (method === "agent_history.entry")
        return { text: toolText, text_bytes: toolText.length };
      if (method === "agent_history.get")
        return {
          history_version: 2,
          mode: "snapshot",
          cursor: { epoch: "fixture-chat", revision: 1 },
          window_limit: 200,
          status: "ok",
          agent: "codex",
          pane_id: pane.pane_id,
          workspace_id: "w",
          tab_id: "t",
          updated_at: at,
          path: summary.path,
          entries: records,
        };
      if (method === "agent_conversation.latest" && unavailableChat)
        return {
          status: "unavailable",
          unavailable: {
            reason: "unsupported_harness",
            detail: "Synthetic unreadable Chat",
          },
        };
      if (method === "agent_conversation.latest")
        return {
          conversation_version: 1,
          pane_id: pane.pane_id,
          agent: "codex",
          agent_status: "idle",
          session_binding: "reported",
          session_fingerprint: "a".repeat(64),
          session_label: "Synthetic session",
          status: "ok",
          unavailable: null,
          latest: records[records.length - 1],
        };
      if (method === "agent_conversation.steps") return { steps: [] };
      if (method === "agent_commands.get") return { commands: [] };
      return { ok: true };
    },
  };
  const state = store.get();
  await publishTab({ panes, layout: null });
  const host = document.createElement("div");
  host.style.cssText =
    "position:fixed;inset:0;display:flex;flex-direction:column;background:var(--panel)";
  document.body.append(host);
  const root = createRoot(host);
  let selectRuntime: (core: boolean) => void = () => {};
  function Fixture() {
    const [selected, select] = useState("first");
    const [core, setCore] = useState(false);
    selectRuntime = setCore;
    return (
      <ResourceConnectionClientContext.Provider value={client}>
        <header>
          <InspectorPaneMap
            connectionId="fixture"
            workspaceId="w"
            tabId="t"
            tabPanes={
              core
                ? panes.map((p, index) => ({
                    ...p,
                    runtime: "herdr-core",
                    agent: undefined,
                    agent_name: undefined,
                    label: index ? "Terminal Beta" : "Terminal Alpha",
                    name: index ? "Terminal Beta" : "Terminal Alpha",
                  }))
                : panes
            }
            selectedPaneId={selected}
            onSelect={select}
          />
          <span id="selected-pane">{selected}</span>
        </header>
        <AgentChat pane={pane} active onClose={() => {}} />
      </ResourceConnectionClientContext.Provider>
    );
  }
  const button = (label: string) =>
    host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
  // Session, transcript, export and refresh sit under Chat's ⋯ (#1847).
  const menuItem = async (label: string) => {
    const item = () =>
      document.querySelector<HTMLButtonElement>(
        `.agent-chat-tools-menu[data-state="open"] button[aria-label="${label}"]`,
      );
    if (!item()) {
      button("More conversation tools").click();
      await observeCondition(
        () => !!item(),
        `Conversation tools hold ${label}`,
      );
    }
    return item()!;
  };
  // Choosing an item closes the menu; the next choice opens it afresh.
  const pick = async (label: string) => {
    (await menuItem(label)).click();
    await observeCondition(
      () =>
        !document.querySelector('.agent-chat-tools-menu[data-state="open"]'),
      `Conversation tools close after ${label}`,
    );
  };
  try {
    flushSync(() => root.render(<Fixture />));
    await observeCondition(
      () =>
        !!host.querySelector('.conversation-minimap [role="slider"]') &&
        !!host.querySelector(".agent-chat-composer textarea"),
      "Chat rail and composer loaded",
    );
    const composer = host.querySelector(".agent-chat-composer textarea");
    const rail = host.querySelector<HTMLElement>(
      '.conversation-minimap [role="slider"]',
    )!;
    await observeCondition(
      () =>
        rail.getAttribute("aria-orientation") ===
        (innerWidth <= 600 ? "horizontal" : "vertical"),
      "Rail adapts to viewport",
    );
    check(
      rail.getBoundingClientRect().height > 0 &&
        rail.getBoundingClientRect().width > 0,
      "Conversation rail is invisible",
    );
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
    rail.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Home", bubbles: true }),
    );
    await observeCondition(() => {
      const first = host
        .querySelector('[data-sequence="1"]')
        ?.getBoundingClientRect();
      const list = host
        .querySelector(".agent-history-chat")
        ?.getBoundingClientRect();
      return (
        !!first &&
        !!list &&
        first.top >= list.top - 2 &&
        first.top < list.bottom
      );
    }, "Rail jumps to first message");
    const visibleAtCenter = (element: Element) => {
      const rect = element.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        x >= 0 &&
        x < innerWidth &&
        y >= 0 &&
        y < innerHeight &&
        element.contains(document.elementFromPoint(x, y))
      );
    };
    for (const label of ["Timeline", "More conversation tools"]) {
      const control = button(label);
      const timelineRow = button("Timeline").getBoundingClientRect();
      const rect = control.getBoundingClientRect();
      check(visibleAtCenter(control), `${label} is hidden or covered`);
      check(
        Math.abs(
          rect.top + rect.height / 2 - timelineRow.top - timelineRow.height / 2,
        ) < 1,
        `${label} is not on the Timeline row`,
      );
    }
    check(
      !button("Session stats") &&
        !button("Refresh conversation") &&
        !button("Export raw session"),
      "The rarer conversation tools wait under ⋯",
    );
    button("Timeline").click();
    await observeCondition(
      () => !!host.querySelector('[aria-label="Conversation timeline"]'),
      "Timeline opens inside Chat",
    );
    const timeline = host.querySelector(
      '[aria-label="Conversation timeline"]',
    )!;
    check(visibleAtCenter(timeline), "Timeline panel is hidden or covered");
    check(
      visibleAtCenter(timeline.querySelector('input[type="search"]')!) &&
        visibleAtCenter(timeline.querySelector(".agent-history-card-open")!),
      `Timeline search/entries are clipped (panel height ${timeline.clientHeight})`,
    );
    check(
      visibleAtCenter(host.querySelector(".agent-chat-composer textarea")!),
      "Timeline hides the Chat composer",
    );
    check(
      host.querySelector(".agent-chat-composer textarea") === composer,
      "Timeline replaced Chat's composer",
    );
    check(
      host.querySelectorAll(".agent-chat-composer textarea").length === 1 &&
        !host.querySelector(".agent-chat.is-details"),
      "Timeline introduced a duplicate conversation/composer",
    );
    const toolLoad = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Load output for entry 3"]',
    );
    check(!!toolLoad, "Timeline lost full tool-output loading");
    toolLoad?.click();
    await observeCondition(
      () =>
        !!host.querySelector(".agent-chat-session-panel pre")?.textContent &&
        host.textContent?.includes("Complete tool output") === true,
      "Full tool payload loaded",
    );
    host
      .querySelector<HTMLButtonElement>(
        ".agent-chat-session-panel .agent-history-card.is-tool .agent-history-card-open",
      )!
      .click();
    await observeCondition(
      () => !!document.querySelector(".agent-message-modal"),
      "Full tool output opens",
    );
    check(
      (document.querySelector(".agent-message-modal")?.textContent?.length ??
        0) > 9000,
      "Full tool output was truncated to its card preview",
    );
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await pick("Session stats");
    await observeCondition(
      () =>
        !!host.querySelector(
          ".agent-chat-session-panel .agent-history-overview",
        ) &&
        host
          .querySelector('[aria-label="Session statistics"]')
          ?.textContent?.includes("Session file") === true,
      "Session statistics loaded",
    );
    const stats = host.querySelector('[aria-label="Session statistics"]')!
      .textContent!;
    check(
      visibleAtCenter(host.querySelector('[aria-label="Session statistics"]')!),
      "Session statistics panel is hidden or covered",
    );
    check(
      visibleAtCenter(
        host.querySelector(
          ".agent-chat-session-panel .agent-history-overview",
        )!,
      ),
      `Session overview is clipped (panel height ${host.querySelector(".agent-chat-session-panel")!.clientHeight})`,
    );
    check(
      visibleAtCenter(host.querySelector(".agent-chat-composer textarea")!),
      "Session statistics hides the Chat composer",
    );
    check(
      ["Tokens", "Records", "31", "/synthetic/session.jsonl"].every((value) =>
        stats.includes(value),
      ),
      "Chat lost session tokens/file/records",
    );
    // Floating desktop windows can be shorter than the phone viewport.
    host.style.maxHeight = "480px";
    check(
      visibleAtCenter(
        host.querySelector(
          ".agent-chat-session-panel .agent-history-overview",
        )!,
      ) && visibleAtCenter(composer!),
      "A short Chat window clips Session or the composer",
    );
    button("Timeline").click();
    await observeCondition(
      () => !!host.querySelector('[aria-label="Conversation timeline"]'),
      "Short Chat window opens Timeline",
    );
    check(
      visibleAtCenter(
        host.querySelector('.agent-chat-session-panel input[type="search"]')!,
      ) &&
        visibleAtCenter(
          host.querySelector(
            ".agent-chat-session-panel .agent-history-card-open",
          )!,
        ) &&
        visibleAtCenter(composer!),
      "A short Chat window clips Timeline or the composer",
    );
    await pick("Session stats");
    await observeCondition(
      () =>
        !!host.querySelector(
          ".agent-chat-session-panel .agent-history-overview",
        ),
      "Session returns after Timeline",
    );
    host.style.maxHeight = "";
    check(
      !(await menuItem("Export raw session")).disabled,
      "Raw export is unavailable for a readable session",
    );
    const anchorClick = HTMLAnchorElement.prototype.click;
    let download = "";
    HTMLAnchorElement.prototype.click = function () {
      download = this.href;
    };
    try {
      await pick("Export raw session");
    } finally {
      HTMLAnchorElement.prototype.click = anchorClick;
    }
    check(
      download.includes("expected_session=synthetic-session") &&
        download.includes("pane_id=first") &&
        download.includes("connection_generation=7"),
      `Raw export lost its captured session/runtime: ${download}`,
    );
    await pick("Open transcript");
    await observeCondition(
      () =>
        requests.some(
          (request) =>
            request.params.include_text === true &&
            request.params.include_trajectory === true,
        ),
      "Transcript preview retains raw and trajectory reads",
    );
    document
      .querySelector<HTMLButtonElement>(
        '[aria-label="Close Session Inspector"]',
      )
      ?.click();
    await pick("Session stats");
    for (const core of [false, true]) {
      flushSync(() => selectRuntime(core));
      const picker = host.querySelector<HTMLButtonElement>(
        ".inspector-pane-map-glyph",
      )!;
      check(
        !!picker && picker.title.includes("Switch pane"),
        `${core ? "core" : "TUI"} tab lost its discoverable selector without layout`,
      );
      picker.click();
      const target = core ? "first" : "second";
      await observeCondition(
        () => !!document.querySelector(`[data-map-pane-id="${target}"]`),
        "Pane choices visible",
      );
      if (core)
        check(
          document
            .querySelector(`[data-map-pane-id="${target}"]`)
            ?.textContent?.includes("Terminal Alpha") === true,
          "Core terminal selector lost its published label",
        );
      document
        .querySelector<HTMLButtonElement>(`[data-map-pane-id="${target}"]`)!
        .click();
      await observeCondition(
        () => host.querySelector("#selected-pane")?.textContent === target,
        "Sibling selected",
      );
      check(
        !!host.querySelector(".agent-chat"),
        "Pane selection replaced the Inspector",
      );
    }
    flushSync(() => selectRuntime(false));
    const rect = (x: number, y: number, width: number, height: number) => ({
      x,
      y,
      width,
      height,
    });
    layout = {
      workspace_id: "w",
      tab_id: "t",
      zoomed: false,
      focused_pane_id: "first",
      area: rect(0, 0, 80, 40),
      splits: [
        {
          id: "vertical",
          direction: "down",
          ratio: 0.5,
          rect: rect(0, 0, 80, 40),
        },
      ],
      panes: [
        { pane_id: "first", focused: true, rect: rect(0, 0, 80, 20) },
        { pane_id: "second", focused: false, rect: rect(0, 20, 80, 20) },
      ],
    };
    await publishTab({ panes, layout });
    await observeCondition(
      () => host.querySelectorAll(".inspector-pane-map-glyph i").length === 2,
      "Two-pane vertical split glyph rendered",
    );
    const cells = host.querySelectorAll<HTMLElement>(
      ".inspector-pane-map-glyph i",
    );
    check(
      cells[0]?.style.height === "50%" && cells[1]?.style.top === "50%",
      "Vertical TUI split lost its observed geometry",
    );
    // Raw inspection must remain usable even when Chat itself is unavailable.
    unavailableChat = true;
    flushSync(() => root.render(<Fixture key="unavailable-chat" />));
    await observeCondition(
      () => !!host.querySelector(".agent-chat-unavailable"),
      "Unavailable Chat is explicit",
    );
    button("Timeline").click();
    await observeCondition(
      () =>
        !!host.querySelector(
          ".agent-chat-session-panel .agent-history-card.is-tool",
        ),
      "Unavailable Chat retains timeline",
    );
    host
      .querySelector<HTMLButtonElement>(
        ".agent-chat-session-panel .agent-history-tool-load",
      )
      ?.click();
    await observeCondition(
      () =>
        host
          .querySelector(
            ".agent-chat-session-panel .agent-history-card.is-tool",
          )
          ?.textContent?.includes("Complete tool output") === true,
      "Unavailable Chat loads tool output",
    );
    host
      .querySelector<HTMLButtonElement>(
        ".agent-chat-session-panel .agent-history-card.is-tool .agent-history-card-open",
      )!
      .click();
    await observeCondition(
      () =>
        (document.querySelector(".agent-message-modal")?.textContent?.length ??
          0) > 9000,
      "Unavailable Chat opens complete tool output",
    );
  } finally {
    flushSync(() => root.unmount());
    host.remove();
    __storeTesting.replaceState(state);
  }
}
