import { expect, test } from "bun:test";
import {
  WORLD_OPEN_VIEWS,
  type WorldOpenTarget,
} from "../../../shared/worldOpen";
import { publishedWorldObject as readWorldObject } from "./testing/publishedNames";
import { townScaleConnections } from "./town/townScaleScene";
import { worldIntentViews } from "./worldInspectorSelection";
import {
  openWorldTarget,
  worldOpenReady,
  type WorldOpenDeps,
} from "./worldOpen";
import { WORLD_VIEWS, type WorldView } from "./worldViewRouting";

const scene = townScaleConnections();
const world = readWorldObject(scene, scene[0]!.connectionId);
const agent = world.leaves.find(
  (leaf) => leaf.kind === "agent" && worldIntentViews(leaf).includes("files"),
)!;
const room = world.spaces[0]!;

function page(view: WorldView = "town", library = true) {
  const calls: string[] = [];
  const deps: WorldOpenDeps = {
    view,
    world,
    setView: (next) => calls.push(`view ${next}`),
    openFound: async (node, opens) => {
      calls.push(`found ${node.id}${opens ? ` ${opens}` : ""}`);
      return true;
    },
    openQuestion: (askId) => calls.push(`question ${askId}`),
    openLibrary: (request) => {
      calls.push(`library ${JSON.stringify(request)}`);
      return library;
    },
    notify: (kind, message) => calls.push(`${kind}: ${message}`),
  };
  return { calls, deps };
}

const agentTarget = (
  show?: "chat" | "terminal" | "files",
): WorldOpenTarget => ({
  kind: "agent",
  connection_id: agent.connectionId,
  generation: agent.generation,
  workspace_id: agent.workspaceId,
  pane_id: agent.nativeId,
  label: "Agent",
  ...(show ? { show } : {}),
});

test("open names exactly World's views", () => {
  expect<string[]>([...WORLD_OPEN_VIEWS].sort()).toEqual(
    [...WORLD_VIEWS].sort(),
  );
});

test("an agent opens where choosing it in search does, on the window view asked", async () => {
  const { calls, deps } = page();
  expect(await openWorldTarget(agentTarget(), deps)).toBe(true);
  expect(await openWorldTarget(agentTarget("files"), deps)).toBe(true);
  expect(calls).toEqual([`found ${agent.id}`, `found ${agent.id} files`]);
});

test("a window view the agent lacks, or Spaces, says what it opened instead", async () => {
  const shell = world.leaves.find(
    (leaf) => !worldIntentViews(leaf).includes("history"),
  )!;
  const { calls, deps } = page();
  await openWorldTarget(
    {
      kind: "agent",
      connection_id: shell.connectionId,
      generation: shell.generation,
      workspace_id: shell.workspaceId,
      pane_id: shell.nativeId,
      label: "Shell",
      show: "chat",
    },
    deps,
  );
  expect(calls).toEqual(["info: Shell has no Chat here", `found ${shell.id}`]);
  const spaces = page("spaces");
  await openWorldTarget(agentTarget("files"), spaces.deps);
  expect(spaces.calls).toEqual([
    "info: Spaces shows Agent's terminal",
    `found ${agent.id}`,
  ]);
});

test("a target from an older runtime generation is refused", async () => {
  const { calls, deps } = page();
  const stale = { ...agentTarget(), generation: agent.generation + 1 };
  expect(await openWorldTarget(stale, deps)).toBe(false);
  expect(calls).toEqual(["error: Can't open Agent"]);
});

test("a room, view, question and Library entry each open in their own form", async () => {
  const { calls, deps } = page();
  await openWorldTarget(
    {
      kind: "room",
      connection_id: room.connectionId,
      generation: room.generation,
      workspace_id: room.nativeId,
      label: "Room",
    },
    deps,
  );
  await openWorldTarget({ kind: "view", view: "board", label: "Board" }, deps);
  await openWorldTarget(
    { kind: "question", ask_id: "ask-1", label: "Q" },
    deps,
  );
  await openWorldTarget(
    {
      kind: "library",
      connection_id: "alpha",
      wing: "memory",
      entry_id: "mem-1",
      label: "plan.md",
    },
    deps,
  );
  await openWorldTarget(
    {
      kind: "library",
      connection_id: "alpha",
      wing: "artefacts",
      entry_id: "made-1",
      label: "Map",
    },
    deps,
  );
  expect(calls).toEqual([
    `found ${room.id}`,
    "view board",
    "question ask-1",
    'library {"connectionId":"alpha","wing":"memory","entryId":"mem-1"}',
    'library {"connectionId":"alpha","wing":"artefacts","artefactId":"made-1"}',
  ]);
  const spaces = page("spaces", false);
  await openWorldTarget(
    { kind: "question", ask_id: "ask-1", label: "Q" },
    spaces.deps,
  );
  await openWorldTarget(
    {
      kind: "library",
      connection_id: "alpha",
      wing: "memory",
      entry_id: "mem-1",
      label: "plan.md",
    },
    spaces.deps,
  );
  expect(spaces.calls).toEqual([
    "error: Can't open Q",
    'library {"connectionId":"alpha","wing":"memory","entryId":"mem-1"}',
    "error: Can't open plan.md",
  ]);
});

test("a target waits until World has heard from its host", () => {
  expect(worldOpenReady(agentTarget(), world)).toBe(true);
  expect(worldOpenReady(agentTarget(), { leaves: [], spaces: [] })).toBe(false);
  expect(
    worldOpenReady(
      { kind: "view", view: "town", label: "Town" },
      { leaves: [], spaces: [] },
    ),
  ).toBe(true);
});
