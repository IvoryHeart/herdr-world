import { expect, test } from "bun:test";
import type { WorldOpenTarget } from "../../../../shared/worldOpen";
import { publishedWorldObject as readWorldObject } from "../testing/publishedNames";
import { townScaleConnections } from "../town/townScaleScene";
import { openWorldTarget, type WorldOpenDeps } from "../worldOpen";
import { codeOpenOf, takeCodeOpen } from "./codeOpenRequest";
import { absoluteFilePath, openFileInCode } from "./openInCode";

const scene = townScaleConnections();
const world = readWorldObject(scene, scene[0]!.connectionId);

test("a file World shows relative to its checkout gets its absolute path", () => {
  expect(absoluteFilePath("/srv/example/api", "src/a.ts")).toBe(
    "/srv/example/api/src/a.ts",
  );
  expect(absoluteFilePath("/srv/example/api/", "./src/a.ts")).toBe(
    "/srv/example/api/src/a.ts",
  );
  expect(absoluteFilePath("/srv/example/api", "/srv/other/b.ts")).toBe(
    "/srv/other/b.ts",
  );
});

test("Open in Code names the file on the view's own connection and generation", () => {
  const sent: WorldOpenTarget[] = [];
  const events = new EventTarget();
  const previous = (globalThis as { window?: unknown }).window;
  Object.defineProperty(globalThis, "window", {
    value: events,
    configurable: true,
  });
  events.addEventListener("herdr-world-open-request", (event) =>
    sent.push((event as CustomEvent<WorldOpenTarget>).detail),
  );
  try {
    const client = { connectionId: "north", serverRuntimeGeneration: 4 };
    expect(
      openFileInCode(client, {
        path: "/srv/example/api/src/a.ts",
        line: 12,
        workspaceId: "w1",
      }),
    ).toBe(true);
    expect(openFileInCode(client, { path: "/srv/example/api/b.ts" })).toBe(
      true,
    );
    // No published generation, or a path World won't send: nothing asked.
    expect(
      openFileInCode(
        { connectionId: "north", serverRuntimeGeneration: null },
        { path: "/srv/example/api/a.ts" },
      ),
    ).toBe(false);
    expect(openFileInCode(client, { path: "src/a.ts" })).toBe(false);
    expect(sent).toEqual([
      {
        kind: "file",
        connection_id: "north",
        generation: 4,
        workspace_id: "w1",
        path: "/srv/example/api/src/a.ts",
        line: 12,
        label: "a.ts:12",
      },
      {
        kind: "file",
        connection_id: "north",
        generation: 4,
        path: "/srv/example/api/b.ts",
        label: "b.ts",
      },
    ]);
  } finally {
    Object.defineProperty(globalThis, "window", {
      value: previous,
      configurable: true,
    });
  }
});

test("a room or agent asks Code for its project by its published identity", () => {
  const room = world.spaces[0]!;
  expect(codeOpenOf(room)).toEqual({
    connectionId: room.connectionId,
    generation: room.generation,
    label: room.label,
    workspaceId: room.nativeId,
  });
  const agent = world.leaves.find((leaf) => leaf.kind === "agent")!;
  expect(codeOpenOf(agent)).toEqual({
    connectionId: agent.connectionId,
    generation: agent.generation,
    label: agent.name,
    workspaceId: agent.workspaceId,
    paneId: agent.nativeId,
  });
});

test("a file target brings Code to the front with the file waiting for it", async () => {
  const calls: string[] = [];
  const deps = {
    view: "town",
    world,
    setView: (next: string) => calls.push(`view ${next}`),
    closeSettings: () => {},
    notify: (kind: string, message: string) =>
      calls.push(`${kind}: ${message}`),
  } as unknown as WorldOpenDeps;
  takeCodeOpen();
  expect(
    await openWorldTarget(
      {
        kind: "file",
        connection_id: "north",
        generation: 4,
        path: "/srv/example/api/src/a.ts",
        line: 3,
        label: "a.ts:3",
      },
      deps,
    ),
  ).toBe(true);
  expect(calls).toEqual(["view code"]);
  expect(takeCodeOpen()).toEqual({
    connectionId: "north",
    generation: 4,
    path: "/srv/example/api/src/a.ts",
    line: 3,
    label: "a.ts:3",
  });
  expect(takeCodeOpen()).toBeNull();
});
