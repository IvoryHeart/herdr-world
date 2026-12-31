import { expect, test } from "bun:test";
import {
  worldInspectorWindowId,
  worldTerminalTakesFocus,
} from "./worldTerminalPresentation";

test("an Inspector's terminal takes the keyboard only in the active window, once admitted, and never while it stands in for a Chat still opening (port-65)", () => {
  const window = {
    connectionId: "local",
    runtimeGeneration: 1,
    workspaceId: "w1",
    tabId: "t1",
    nodeId: "agent:1",
  };
  const id = worldInspectorWindowId(window);
  expect(worldTerminalTakesFocus(window, id)).toBe(true);
  expect(worldTerminalTakesFocus(window, "another")).toBe(false);
  expect(worldTerminalTakesFocus({ ...window, focusPending: true }, id)).toBe(
    false,
  );
  // Opened for Chat, it shows Terminal until the conversation reads:
  // Escape closes the window rather than reaching the agent.
  expect(
    worldTerminalTakesFocus({ ...window, awaitChatSession: true }, id),
  ).toBe(false);
  // Terminal chosen (the wait cancelled) takes the keyboard again.
  expect(
    worldTerminalTakesFocus({ ...window, awaitChatSession: false }, id),
  ).toBe(true);
});
