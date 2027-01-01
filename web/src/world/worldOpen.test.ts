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
  placeWorldDocument,
  worldOpenReady,
  type WorldDocumentTarget,
  type WorldOpenDeps,
} from "./worldOpen";
import { WORLD_VIEWS, type WorldView } from "./worldViewRouting";

const scene = townScaleConnections();
const world = readWorldObject(scene, scene[0]!.connectionId);
const agent = world.leaves.find(
  (leaf) =>
    leaf.kind === "agent" &&
    worldIntentViews(leaf).includes("files") &&
    worldIntentViews(leaf).includes("history"),
)!;
const room = world.spaces[0]!;

function page(view: WorldView = "town", library = true) {
  const calls: string[] = [];
  const closed: string[] = [];
  const deps: WorldOpenDeps = {
    view,
    world,
    setView: (next) => calls.push(`view ${next}`),
    openFound: async (node, opens) => {
      calls.push(`found ${node.id}${opens ? ` ${opens}` : ""}`);
      return true;
    },
    openQuestion: (askId) => calls.push(`question ${askId}`),
    openSettings: (id) => calls.push(`settings ${id}`),
    closeSettings: () => closed.push("settings closed"),
    openLibrary: (request) => {
      calls.push(`library ${JSON.stringify(request)}`);
      return library;
    },
    libraryReady: () => true,
    onLibraryChange: () => () => {},
    openDocument: (target) => calls.push(`doc ${JSON.stringify(target)}`),
    notify: (kind, message) => calls.push(`${kind}: ${message}`),
  };
  return { calls, closed, deps };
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

test("opening a view or element closes Settings, so it shows in front", async () => {
  const view = page("town");
  await openWorldTarget(
    { kind: "view", view: "board", label: "Board" },
    view.deps,
  );
  expect(view.calls).toEqual(["view board"]);
  expect(view.closed).toEqual(["settings closed"]);
  const element = page("town");
  expect(await openWorldTarget(agentTarget(), element.deps)).toBe(true);
  expect(element.calls).toEqual([`found ${agent.id} history`]);
  expect(element.closed).toEqual(["settings closed"]);
  const settings = page("town");
  await openWorldTarget(
    { kind: "settings", place: "observatory", label: "for the observatory" },
    settings.deps,
  );
  expect(settings.closed).toEqual([]);
});

test("a place's settings open in Settings, on every view", async () => {
  const target = {
    kind: "settings",
    place: "observatory",
    label: "for the observatory",
  } as const;
  for (const view of WORLD_VIEWS) {
    const { calls, deps } = page(view);
    expect(worldOpenReady(target, deps)).toBe(true);
    expect(await openWorldTarget(target, deps)).toBe(true);
    expect(calls).toEqual(["settings integrations.agents"]);
  }
});

test("an agent opens where choosing it in search does, on the window view asked", async () => {
  const { calls, deps } = page();
  expect(await openWorldTarget(agentTarget(), deps)).toBe(true);
  expect(await openWorldTarget(agentTarget("files"), deps)).toBe(true);
  expect(await openWorldTarget(agentTarget("terminal"), deps)).toBe(true);
  expect(calls).toEqual([
    `found ${agent.id} history`,
    `found ${agent.id} files`,
    `found ${agent.id} terminal`,
  ]);
});

test("a plain open shows an agent's Chat, or its terminal without Chat", async () => {
  const shell = world.leaves.find(
    (leaf) => !worldIntentViews(leaf).includes("history"),
  )!;
  const { calls, deps } = page("board");
  await openWorldTarget(
    {
      kind: "agent",
      connection_id: shell.connectionId,
      generation: shell.generation,
      workspace_id: shell.workspaceId,
      pane_id: shell.nativeId,
      label: "Shell",
    },
    deps,
  );
  await openWorldTarget(agentTarget(), deps);
  expect(calls).toEqual([`found ${shell.id}`, `found ${agent.id} history`]);
  // Spaces has no Chat: it shows the terminal, as choosing it in search does.
  const spaces = page("spaces");
  await openWorldTarget(agentTarget(), spaces.deps);
  expect(spaces.calls).toEqual([`found ${agent.id}`]);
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
  const ready = (
    target: WorldOpenTarget,
    seen: WorldOpenDeps["world"] = world,
  ) => worldOpenReady(target, { world: seen, libraryReady: () => true });
  const empty = { leaves: [], spaces: [] };
  expect(ready(agentTarget())).toBe(true);
  expect(ready(agentTarget(), empty)).toBe(false);
  expect(ready({ kind: "view", view: "town", label: "Town" }, empty)).toBe(
    true,
  );
});

test("a Library entry waits until the Library knows its host", () => {
  const asked: unknown[] = [];
  const target: WorldOpenTarget = {
    kind: "library",
    connection_id: "alpha",
    wing: "artefacts",
    entry_id: "made-1",
    label: "Map",
  };
  const ready = (known: boolean) =>
    worldOpenReady(target, {
      world,
      libraryReady: (request) => {
        asked.push(request);
        return known;
      },
    });
  expect(ready(false)).toBe(false);
  expect(ready(true)).toBe(true);
  expect(asked).toEqual([
    { connectionId: "alpha", wing: "artefacts", artefactId: "made-1" },
    { connectionId: "alpha", wing: "artefacts", artefactId: "made-1" },
  ]);
});

const docTarget = (
  path: string,
  extra: Partial<WorldDocumentTarget> = {},
): WorldDocumentTarget => ({
  kind: "doc",
  connection_id: room.connectionId,
  generation: room.generation,
  workspace_id: room.nativeId,
  path,
  label: path.split("/").pop()!,
  ...extra,
});
const roomFolder = String((room.workspace as { cwd?: unknown }).cwd);

test("a document in a room's folder opens in its window, over Town from Spaces", async () => {
  const target = docTarget(`${roomFolder}/notes/plan.md`);
  const placed = { ...target, folder: roomFolder };
  const town = page("town");
  expect(await openWorldTarget(target, town.deps)).toBe(true);
  expect(town.calls).toEqual([`doc ${JSON.stringify(placed)}`]);
  expect(town.closed).toEqual(["settings closed"]);
  const spaces = page("spaces");
  expect(await openWorldTarget(target, spaces.deps)).toBe(true);
  expect(spaces.calls).toEqual(["view town", `doc ${JSON.stringify(placed)}`]);
  expect(worldOpenReady(target, town.deps)).toBe(true);
  expect(
    worldOpenReady(target, {
      world: { leaves: [], spaces: [] },
      libraryReady: () => true,
    }),
  ).toBe(false);
});

test("a hand-made document link outside World's folders is refused in the page", async () => {
  for (const path of [
    "/etc/passwd",
    `${roomFolder}-other/secret.md`,
    `${roomFolder}/../../etc/passwd`,
  ]) {
    const { calls, deps } = page();
    expect(await openWorldTarget(docTarget(path), deps)).toBe(false);
    expect(calls).toEqual([`error: Can't open ${path.split("/").pop()}`]);
  }
});

test("a document link follows its host's current generation and room", () => {
  const target = docTarget(`${roomFolder}/./a/../plan.md`, {
    generation: room.generation + 7,
    workspace_id: "gone-room",
  });
  const placed = placeWorldDocument(target, world);
  expect(placed).toEqual({
    ...target,
    generation: room.generation,
    workspace_id: room.nativeId,
    path: `${roomFolder}/plan.md`,
    folder: roomFolder,
  });
  expect(
    placeWorldDocument(docTarget(`${roomFolder}/plan.md`), {
      spaces: world.spaces.map((space) => ({ ...space, stale: true })),
      leaves: world.leaves.map((leaf) => ({ ...leaf, stale: true })),
    }),
  ).toBe("Its host is offline or no longer in World.");
});
