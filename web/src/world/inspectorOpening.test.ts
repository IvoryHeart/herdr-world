import { afterEach, expect, spyOn, test } from "bun:test";
import { injectClock } from "../clock";
import { __storeTesting, store } from "../store";
import { createInspectorOpening } from "./inspectorOpening";
import { observedInspectorConversation } from "./coreInspector";
import { publishedWorldObject } from "./testing/publishedNames";
import { conversationForWorldNode } from "./worldInspectorSelection";
import type { WorldRuntimeConnection } from "./runtimeStore";
import type { WorldInspectorConversation } from "./worldTerminalPresentation";

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup();
});

function fixture() {
  const original = store.get();
  cleanups.push(() => __storeTesting.replaceState(original));
  const connection: WorldRuntimeConnection = {
    connectionId: "fixture",
    label: "Fixture",
    source: "test",
    isDefault: true,
    state: "ready",
    generation: 7,
    snapshotGeneration: 7,
    stale: false,
    actionable: true,
    snapshot: {
      workspaces: [
        {
          workspace_id: "w",
          number: 1,
          label: "Example",
          focused: true,
          pane_count: 2,
          tab_count: 2,
          agent_status: "idle",
        },
      ],
      tabs: ["a", "b"].map((id, number) => ({
        tab_id: id,
        workspace_id: "w",
        number,
        label: id,
        focused: id === "a",
        pane_count: 1,
        agent_status: "idle",
      })),
      panes: ["a", "b"].map((id) => ({
        pane_id: id,
        workspace_id: "w",
        tab_id: id,
        terminal_id: `terminal-${id}`,
        focused: id === "a",
        agent: "codex",
        agent_status: "idle",
        revision: 1,
      })),
      agents: [],
    },
  };
  const world = publishedWorldObject([connection], "fixture");
  const conversations = world.leaves.map((node) => ({
    ...conversationForWorldNode(node, "terminal", world)!,
    focusPending: true,
  }));
  const inspectorConversationsRef = {
    current: conversations as WorldInspectorConversation[],
  };
  const intentRequestRef = { current: 1 };
  const focusRequestsRef = { current: new Map<string, number>() };
  let now = 10;
  const frames: FrameRequestCallback[] = [];
  cleanups.push(
    injectClock({
      monotonic: () => now,
      requestAnimationFrame: (callback) => frames.push(callback),
    }),
  );
  __storeTesting.replaceState({
    ...original,
    activeConnectionId: "fixture",
    status: "connected",
    serverRuntimeGeneration: 7,
    connections: [
      {
        id: "fixture",
        label: "Fixture",
        source: "test",
        is_default: true,
        state: "ready",
        generation: 7,
      },
    ],
    tabs: [],
    workspaces: [],
    lastTopologyObservationStartedAt: 0,
  });
  const started = Promise.withResolvers<void>();
  const native = Promise.withResolvers<boolean>();
  const focus = spyOn(store, "focusQualifiedTarget").mockImplementation(() => {
    started.resolve();
    return native.promise;
  });
  cleanups.push(() => focus.mockRestore());
  const opening = () =>
    createInspectorOpening({
      intentRequestRef,
      inspectorConversationsRef,
      focusRequestsRef,
      onInspectorConversationsChange: (next) => {
        inspectorConversationsRef.current = next;
      },
      setIntentError: () => {},
      setIntentOpening: () => {},
      bindSelectionIntentAbort: () => () => {},
      aggregateWorld: world,
      conversationFor: (node) =>
        conversationForWorldNode(node, "terminal", world),
      setSelection: () => {},
      raiseInspector: () => {},
      revealInspector: () => {},
      focusInspectorTerminal: () => {},
    });
  const paint = () => {
    for (const callback of frames.splice(0)) callback(now);
    for (const callback of frames.splice(0)) callback(now);
  };
  const activate = (
    conversation: WorldInspectorConversation,
    signal?: AbortSignal,
  ) =>
    opening()
      .focusPresentedInspector(
        conversation,
        world.nodeById.get(conversation.nodeId)!,
        intentRequestRef.current,
        signal,
      )
      .then(
        () => null,
        (cause: unknown) => cause,
      );
  return {
    world,
    conversations,
    inspectorConversationsRef,
    intentRequestRef,
    focusRequestsRef,
    focus,
    started,
    native,
    paint,
    activate,
    paintOldest: () => {
      frames.shift()!(now);
      frames.pop()!(now);
    },
    advance: () => {
      now += 10;
    },
  };
}

for (const phase of ["before paint", "during native focus"] as const) {
  for (const exit of ["superseded", "aborted"] as const) {
    test(`${exit} ${phase} settles the original window and permits retirement`, async () => {
      const f = fixture();
      const abort = new AbortController();
      const activation = f.activate(f.conversations[0]!, abort.signal);
      if (phase === "during native focus") {
        f.paint();
        await f.started.promise;
      }
      if (exit === "superseded") f.intentRequestRef.current += 1;
      else abort.abort();
      f.advance();
      f.paint();
      f.native.resolve(true);
      expect(await activation).toBeInstanceOf(Error);
      const settled = f.inspectorConversationsRef.current[0]!;
      expect(settled.focusPending).toBe(false);
      expect(settled.focusedListAdmissionAt).toBe(20);
      expect(f.inspectorConversationsRef.current[1]).toBe(f.conversations[1]);
      expect(f.focus).toHaveBeenCalledTimes(phase === "before paint" ? 0 : 1);
      const state = store.get();
      expect(
        observedInspectorConversation(
          f.world,
          { ...state, lastTopologyObservationStartedAt: 20 },
          settled,
        ),
      ).toHaveLength(1);
      expect(
        observedInspectorConversation(
          f.world,
          { ...state, lastTopologyObservationStartedAt: 21 },
          settled,
        ),
      ).toEqual([]);
    });
  }

  test(`a same-window retry ${phase} keeps its own pending focus`, async () => {
    const f = fixture();
    const original = f.activate(f.conversations[0]!);
    if (phase === "during native focus") {
      f.paint();
      await f.started.promise;
    }
    f.intentRequestRef.current += 1;
    // The controller recreates its helper on render; ownership must survive it.
    const retry = f.activate(f.conversations[0]!);
    f.native.resolve(true);
    if (phase === "before paint") {
      // Release only the original request's frames before the retry's frames.
      // Its current() fails before any native focus can start.
      f.paintOldest();
    }
    expect(await original).toBeInstanceOf(Error);
    expect(f.inspectorConversationsRef.current[0]!.focusPending).toBe(true);
    f.paint();
    expect(await retry).toBeNull();
    expect(f.inspectorConversationsRef.current[0]!.focusPending).toBe(false);
  });
}
