import { expect, mock, test } from "bun:test";
import { act, useLayoutEffect } from "react";
import { terminalKey } from "../../../shared/relations";
import { TERMINAL_COLOR_PALETTE } from "./terminalColor";

if (process.env.HERDR_APPEARANCE_EDITOR_DOM_TEST !== "1") {
  test("appearance editor drafts in an isolated DOM runtime", async () => {
    const child = Bun.spawn([process.execPath, "test", import.meta.path], {
      env: { ...process.env, HERDR_APPEARANCE_EDITOR_DOM_TEST: "1" },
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
  test("typing in the commit that brings a new shared name and status keeps the typed drafts, and a refused rename keeps its draft", async () => {
    const { Window } = await import("happy-dom");
    const browser = new Window({ url: "http://localhost" });
    for (const [key, value] of Object.entries({
      window: browser,
      document: browser.document,
      navigator: browser.navigator,
      HTMLElement: browser.HTMLElement,
      HTMLInputElement: browser.HTMLInputElement,
      Element: browser.Element,
      Node: browser.Node,
      Event: browser.Event,
      IS_REACT_ACT_ENVIRONMENT: true,
    }))
      Object.defineProperty(globalThis, key, {
        value,
        configurable: true,
        writable: true,
      });
    // World's published replica, as the editor reads it: one terminal's
    // shown appearance, changed by a new publication.
    const listeners = new Set<() => void>();
    let state: { appearance?: unknown; connections: unknown[] } = {
      connections: [],
    };
    const publish = (status: string) => {
      state = {
        connections: [],
        appearance: {
          colours: {},
          terminals: {
            [terminalKey({
              connection_id: "alpha",
              terminal_id: "terminal-1",
            })]: {
              colour: null,
              look: null,
              profile_id: null,
              avatar: null,
              status_text: status,
            },
          },
        },
      };
      for (const listener of listeners) listener();
    };
    mock.module("./runtimeStore", () => ({
      worldRuntimeStore: {
        get: () => state,
        subscribe: (listener: () => void) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      },
    }));
    mock.module("./worldCommands", () => ({
      renameTabThroughWorld: async () => "Synthetic native rename refused",
      colourThroughWorld: async () => null,
      statusThroughWorld: async () => null,
      lookThroughWorld: async () => null,
    }));
    const { TerminalAppearanceEditor } = await import(
      "./TerminalAppearanceEditor"
    );
    const { createRoot } = await import("react-dom/client");
    const field = (label: string) =>
      document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
    // Type as a user does: the native value, then an input event.
    const type = (label: string, text: string) => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(field(label), text);
      field(label).dispatchEvent(new Event("input", { bubbles: true }));
    };
    // Keystrokes inside the commit that carries the new shared values: the
    // ordering in which a value synchronized after commit overwrote them.
    function TypeDuringCommit({ when }: { when: boolean }) {
      useLayoutEffect(() => {
        if (!when) return;
        type("Tab name", "Typed name");
        type("Tab status message", "Typed status");
      }, [when]);
      return null;
    }
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    // act completes each render, its effects and the updates they cause.
    const render = (tabName: string, typing: boolean, before?: () => void) =>
      act(() => {
        before?.();
        root.render(
          <>
            <TerminalAppearanceEditor
              connectionId="alpha"
              generation={3}
              tabId="tab-1"
              paneId="pane-1"
              terminalId="terminal-1"
              workspaceIds={["space-1"]}
              tabName={tabName}
              color={{
                palette: TERMINAL_COLOR_PALETTE,
                current: { id: "blue", custom: false },
                onColor: () => {},
              }}
            />
            <TypeDuringCommit when={typing} />
          </>,
        );
      });
    await render("Native name", false);
    expect(field("Tab name").value).toBe("Native name");

    // The new name and status arrive in the commit the user types in.
    await render("Shared native name", true, () => publish("Shared status"));
    expect(field("Tab name").value).toBe("Typed name");
    expect(field("Tab status message").value).toBe("Typed status");

    const save = [...document.querySelectorAll("button")].find(
      (button) => button.textContent === "Save name",
    )!;
    // The refused rename settles inside the awaited act scope.
    await act(async () => save.click());
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
      "Synthetic native rename refused",
    );
    expect(field("Tab name").value).toBe("Typed name");
    await act(() => root.unmount());
  });
}
