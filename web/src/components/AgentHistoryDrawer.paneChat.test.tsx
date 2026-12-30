import { expect, mock, test } from "bun:test";
import * as React from "react";
import type { Pane } from "../types";
import type { WorldAgentStatus } from "../../../shared/agentStatus";
import { clock } from "../clock";
import { installAdvanceableClock } from "../testing/advanceableClock";

if (process.env.ROAMGATE_PANE_CHAT_DOM_TEST !== "1") {
  test("pane chat in an isolated DOM runtime", async () => {
    const child = Bun.spawn([process.execPath, "test", import.meta.path], {
      env: { ...process.env, ROAMGATE_PANE_CHAT_DOM_TEST: "1" },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    if (code !== 0) throw new Error(`${stdout}\n${stderr}`);
    expect(code).toBe(0);
  }, 15_000);
} else {
  test("a pane's chat has one slim row and says what the agent does", async () => {
    const { Window } = await import("happy-dom");
    const browser = new Window({ url: "http://localhost/" });
    const fixtureClock = installAdvanceableClock();
    for (const [key, value] of Object.entries({
      window: browser,
      document: browser.document,
      navigator: browser.navigator,
      HTMLElement: browser.HTMLElement,
      Element: browser.Element,
      Node: browser.Node,
      DOMParser: browser.DOMParser,
      NodeFilter: browser.NodeFilter,
      ResizeObserver: browser.ResizeObserver,
      Event: browser.Event,
      matchMedia: () => ({ matches: false }),
      HTMLTextAreaElement: browser.HTMLTextAreaElement,
      KeyboardEvent: browser.KeyboardEvent,
      requestAnimationFrame: (callback: FrameRequestCallback) =>
        clock.setTimeout(() => callback(clock.monotonic()), 0),
      cancelAnimationFrame: (id: number) => clock.clearTimeout(id),
      IS_REACT_ACT_ENVIRONMENT: true,
    }))
      Object.defineProperty(globalThis, key, {
        value,
        configurable: true,
        writable: true,
      });
    const terminalCalls: string[] = [];
    const client = {
      isCurrent: () => true,
      call: async (method: string) => {
        if (!method.startsWith("agent_")) terminalCalls.push(method);
        return !method.startsWith("agent_")
          ? Promise.reject(new Error("pane closed"))
          : method === "agent_session.get"
            ? { status: "ok", stats: {}, session: { value: "s1" } }
            : {
                status: "ok",
                agent: "claude",
                pane_id: "pane-one",
                workspace_id: "workspace",
                tab_id: "tab",
                path: "/sessions/s1.jsonl",
                updated_at: "2026-01-01T00:00:00Z",
                history_version: 2,
                mode: "snapshot",
                cursor: { epoch: "e", revision: 1 },
                window_limit: 200,
                entries: [
                  {
                    id: "m1",
                    role: "user",
                    kind: "message",
                    text: "Run the tests",
                    sent_at: "2026-01-01T00:00:00Z",
                  },
                ],
              };
      },
    };
    mock.module("../useConnectionClient", () => ({
      useConnectionClient: () => client,
      useConnectionReady: () => true,
      connectionClientScopeKey: () => "test",
    }));
    const { initializeLayoutPreferences } = await import(
      "../layoutPreferences"
    );
    initializeLayoutPreferences();
    const { AgentHistoryDrawer } = await import("./AgentHistoryDrawer");
    const { usePlayKeys } = await import("../world/spatial/play/usePlayKeys");
    const { createRoot } = await import("react-dom/client");
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const pane: Pane = {
      pane_id: "pane-one",
      terminal_id: "term-one",
      workspace_id: "workspace",
      tab_id: "tab",
      agent: "claude",
      agent_status: "working",
      status: "working",
      focused: true,
      revision: 1,
    };
    const onKeys = mock<(text: string) => void>(() => {});
    const onShowTerminal = mock(() => {});
    const render = (status: WorldAgentStatus) =>
      React.act(async () => {
        root.render(
          <AgentHistoryDrawer
            pane={{ ...pane, agent_status: status, status }}
            open
            embedded
            paneChat={{ onKeys, onShowTerminal }}
            onOpenChange={() => {}}
          />,
        );
      });
    const button = (label: string) =>
      container.querySelector<HTMLButtonElement>(
        `button[aria-label="${label}"]`,
      );
    const click = (element: HTMLElement) =>
      React.act(async () => element.click());
    try {
      await render("working");
      expect(container.textContent).toContain("Run the tests");
      expect(container.querySelector(".is-pane-chat")).not.toBeNull();
      // The History drawer's own controls stay in the History drawer.
      expect(button("Session details")).toBeNull();
      expect(button("Chat view")).toBeNull();
      expect(container.querySelector('input[type="search"]')).toBeNull();
      expect(container.querySelector(".agent-history-composer")).not.toBeNull();
      expect(container.querySelector(".agent-chat-activity")).not.toBeNull();
      await click(button("Stop")!);
      expect(onKeys.mock.calls).toEqual([["\x1b"]]);
      await click(button("Search the conversation")!);
      expect(container.querySelector('input[type="search"]')).not.toBeNull();

      await render("blocked");
      expect(button("Stop")).toBeNull();
      expect(container.querySelector(".agent-chat-activity")).toBeNull();
      expect(container.textContent).toContain("claude is waiting for you");
      const toTerminal = Array.from(
        container.querySelectorAll<HTMLButtonElement>(
          ".agent-chat-prompt button",
        ),
      ).find((each) => each.textContent?.trim() === "Terminal")!;
      await click(toTerminal);
      await click(button("Show the terminal")!);
      expect(onShowTerminal).toHaveBeenCalledTimes(2);

      await render("idle");
      expect(container.querySelector(".agent-chat-prompt")).toBeNull();
      expect(container.querySelector(".agent-chat-activity")).toBeNull();

      // Two blocked agents side by side: their questions show as buttons,
      // and a key typed with nothing focused answers the active pane only.
      const prompt = {
        lines: ["Run the tests?"],
        options: [
          { key: "1", label: "Yes", input: "1", cursor: true },
          { key: "2", label: "No", input: "2" },
        ],
      };
      const activeKeys = mock<(text: string) => void>(() => {});
      const otherKeys = mock<(text: string) => void>(() => {});
      await React.act(async () => {
        root.render(
          <>
            <AgentHistoryDrawer
              pane={{ ...pane, agent_status: "blocked", status: "blocked" }}
              open
              embedded
              paneChat={{
                prompt,
                active: true,
                onKeys: activeKeys,
                onShowTerminal,
              }}
              onOpenChange={() => {}}
            />
            <AgentHistoryDrawer
              pane={{
                ...pane,
                pane_id: "pane-two",
                terminal_id: "term-two",
                agent_status: "blocked",
                status: "blocked",
              }}
              open
              embedded
              paneChat={{
                prompt,
                active: false,
                onKeys: otherKeys,
                onShowTerminal,
              }}
              onOpenChange={() => {}}
            />
          </>,
        );
      });
      // A choice only: the message box steps aside.
      expect(
        container.querySelectorAll(".agent-history-composer"),
      ).toHaveLength(0);
      (document.activeElement as HTMLElement | null)?.blur();
      await React.act(async () => {
        document.body.dispatchEvent(
          new window.KeyboardEvent("keydown", { key: "2", bubbles: true }),
        );
      });
      expect(activeKeys.mock.calls).toEqual([["2"]]);
      expect(otherKeys.mock.calls).toEqual([]);
      const yes = Array.from(
        container.querySelectorAll<HTMLButtonElement>(
          ".agent-chat-prompt-actions button",
        ),
      ).find((each) => each.textContent?.includes("Yes"))!;
      expect(yes.getAttribute("aria-current")).toBe("true");
      await click(yes);
      expect(activeKeys.mock.calls).toEqual([["2"], ["1"]]);

      // The World view's map listens on the same page, and first: while the
      // question waits its keys are the question's, then the map's again.
      const map = document.createElement("div");
      document.body.append(map);
      const mapRoot = createRoot(map);
      const flown: string[] = [];
      const WorldMap = () => {
        usePlayKeys({
          off: false,
          mode: "map",
          map: ".isles-overlay",
          onKey: (key) => {
            // Enter opens what is selected: with nothing, it is the page's.
            if (key.kind !== "shortcut" || key.id === "play.chat") return false;
            flown.push(key.id);
            return true;
          },
        });
        return null;
      };
      await React.act(async () => root.render(null));
      await React.act(async () => mapRoot.render(<WorldMap />));
      const typed = async (...keys: [string, string][]) => {
        for (const [code, key] of keys) {
          (document.activeElement as HTMLElement | null)?.blur();
          expect(document.activeElement).toBe(document.body);
          await React.act(async () => {
            document.body.dispatchEvent(
              new window.KeyboardEvent("keydown", {
                code,
                key,
                bubbles: true,
                cancelable: true,
              }),
            );
          });
        }
      };
      const mapKeys: [string, string][] = [
        ["Digit2", "2"],
        ["KeyL", "l"],
        ["KeyN", "n"],
        ["Minus", "-"],
      ];
      /** What 1 and those keys mean to the map. */
      const mapFinds = [
        "play.number1",
        "play.number2",
        "stage.lens",
        "town.next",
        "stage.zoomOut",
      ];
      const asking = (typing: boolean) =>
        React.act(async () => {
          root.render(
            <AgentHistoryDrawer
              pane={{ ...pane, agent_status: "blocked", status: "blocked" }}
              open
              embedded
              paneChat={{
                prompt: typing
                  ? {
                      lines: ["Your answer?"],
                      options: [
                        {
                          key: "1",
                          label: "Type something.",
                          input: "",
                          freeText: true,
                          cursor: true,
                        },
                      ],
                    }
                  : prompt,
                active: true,
                onKeys: activeKeys,
                onShowTerminal,
              }}
              onOpenChange={() => {}}
            />,
          );
        });
      await asking(false);
      activeKeys.mockClear();
      await typed(...mapKeys);
      expect(activeKeys.mock.calls).toEqual([["2"], ["\x1b[C"]]);
      expect(flown).toEqual([]);
      // Its terminal parked out of sight, as when another view shows: the
      // chat stays mounted and active, but no key reaches a question nobody
      // sees, and the map has its keys. Shown again, it takes them again.
      const rule = /\.world-terminal-parking \{[^}]*\}/.exec(
        await Bun.file(
          new URL("../world/world-stage.css", import.meta.url),
        ).text(),
      )![0];
      const style = document.createElement("style");
      style.textContent = rule;
      const parking = document.createElement("div");
      parking.className = "world-terminal-parking";
      document.body.append(style, parking);
      parking.append(container);
      activeKeys.mockClear();
      expect(container.querySelector(".agent-chat-prompt")).not.toBeNull();
      // Enter, which the map leaves alone, would confirm the choice.
      await typed(["Enter", "Enter"], ["Digit1", "1"], ...mapKeys);
      expect(activeKeys.mock.calls).toEqual([]);
      expect(flown.splice(0)).toEqual(mapFinds);
      document.body.append(container);
      await typed(["Enter", "Enter"], ["Digit1", "1"], ...mapKeys);
      expect(activeKeys.mock.calls).toEqual([["\r"], ["1"], ["2"], ["\x1b[C"]]);
      expect(flown).toEqual([]);
      parking.remove();
      style.remove();
      // A question that wants words takes a letter to its message box.
      await asking(true);
      await typed(["KeyN", "n"]);
      expect(document.activeElement).toBe(container.querySelector("textarea"));
      expect(flown).toEqual([]);
      await render("idle");
      await typed(["Digit1", "1"], ...mapKeys);
      expect(flown).toEqual(mapFinds);
      await React.act(async () => mapRoot.unmount());
      map.remove();

      // An active pane's free-text question must focus its own box, even
      // when another pane's composer appears first in the document.
      await React.act(async () => {
        root.render(
          <>
            <AgentHistoryDrawer
              pane={{
                ...pane,
                pane_id: "pane-two",
                terminal_id: "term-two",
                agent_status: "idle",
                status: "idle",
              }}
              open
              embedded
              paneChat={{ active: false, onKeys: otherKeys, onShowTerminal }}
              onOpenChange={() => {}}
            />
            <AgentHistoryDrawer
              pane={{ ...pane, agent_status: "blocked", status: "blocked" }}
              open
              embedded
              paneChat={{
                active: true,
                onKeys,
                onShowTerminal,
                prompt: {
                  lines: ["Your answer?"],
                  options: [
                    {
                      key: "1",
                      label: "Type something.",
                      input: "",
                      freeText: true,
                      cursor: true,
                      checked: true,
                    },
                  ],
                },
              }}
              onOpenChange={() => {}}
            />
          </>,
        );
      });
      await React.act(async () => {
        fixtureClock.advance(0);
      });
      const boxes = container.querySelectorAll("textarea");
      expect(boxes).toHaveLength(2);
      expect(document.activeElement).toBe(boxes[1]);

      // A message the pane refused stays in the chat, marked, and is still
      // there after the pane went to its terminal and back.
      await render("idle");
      const box = container.querySelector("textarea")!;
      await React.act(async () => {
        Object.getOwnPropertyDescriptor(
          browser.HTMLTextAreaElement.prototype,
          "value",
        )!.set!.call(box, "Also check the docs");
        box.dispatchEvent(new window.Event("input", { bubbles: true }));
      });
      await React.act(async () => {
        box.dispatchEvent(
          new window.KeyboardEvent("keydown", {
            key: "Enter",
            bubbles: true,
            cancelable: true,
          }),
        );
        fixtureClock.advance(0);
      });
      expect(container.textContent).toContain("Not delivered");
      await React.act(async () => root.render(null));
      expect(container.textContent).not.toContain("Not delivered");
      await render("idle");
      expect(container.textContent).toContain("Also check the docs");
      expect(container.textContent).toContain("Not delivered");
      expect(button("Send this message again")).not.toBeNull();
      await render("working");
      const callsBeforeRetry = terminalCalls.length;
      await click(button("Send this message again")!);
      expect(container.querySelector('[role="dialog"]')).not.toBeNull();
      expect(container.textContent).toContain("still working");
      expect(terminalCalls).toHaveLength(callsBeforeRetry);
      // An agent state change revokes the pending confirmation.
      await render("idle");
      expect(container.querySelector('[role="dialog"]')).toBeNull();
      await render("working");
      await click(button("Send this message again")!);
      const confirm = Array.from(
        container.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
      ).find((each) => each.textContent === "Send anyway")!;
      await click(confirm);
      expect(terminalCalls.length).toBeGreaterThan(callsBeforeRetry);
      await click(button("Discard this message")!);
      expect(container.textContent).not.toContain("Not delivered");
    } finally {
      await React.act(async () => root.unmount());
      fixtureClock.restore();
      await browser.happyDOM.close();
    }
  });
}
