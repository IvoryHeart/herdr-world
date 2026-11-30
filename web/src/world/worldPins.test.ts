import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { connectionStorageKey } from "../connectionStorage";
import {
  worldRuntimeStore,
  type WorldRuntimeConnection,
  type WorldRuntimeState,
} from "./runtimeStore";
import {
  LEGACY_ROOM_PINS_KEY,
  LEGACY_TAB_PINS_KEY,
  legacyPins,
  pinnedRoomIds,
  pinnedTabIds,
  uploadConnectionPins,
  uploadLegacyPins,
} from "./worldPins";

// Synthetic connection, rooms and tabs only.
const connection = {
  connectionId: "host-a",
  generation: 1,
  actionable: true,
  stale: false,
  snapshot: {
    workspaces: [{ workspace_id: "w1" }, { workspace_id: "w2" }],
    tabs: [
      { workspace_id: "w1", tab_id: "t1" },
      { workspace_id: "w1", tab_id: "t2" },
    ],
    panes: [],
  },
} as unknown as WorldRuntimeConnection;

const state = (pins: WorldRuntimeState["pins"]) =>
  ({
    status: "ready",
    connections: [connection],
    pins,
  }) as unknown as WorldRuntimeState;

const restores: Array<{ mockRestore(): void }> = [];
afterEach(() => {
  for (const each of restores.splice(0)) each.mockRestore();
});

describe("World's pins as views read them", () => {
  test("a connection's pinned tabs and rooms, the same set for the same pins", () => {
    const now = state({
      tabs: { "host-a:t2": { rank: 0 } },
      rooms: ["host-a:w2", "host-b:w1"],
    });
    expect([...pinnedTabIds(now, "host-a")]).toEqual(["t2"]);
    expect(pinnedTabIds(now, "host-a")).toBe(pinnedTabIds(now, "host-a"));
    expect([...pinnedRoomIds(now, "host-a")]).toEqual(["w2"]);
    expect(pinnedRoomIds(now, "host-a")).toBe(pinnedRoomIds(now, "host-a"));
    expect(pinnedTabIds(state(undefined), "host-a").size).toBe(0);
  });
});

describe("pins this browser kept before World held them", () => {
  const storage = (entries: Record<string, string>) => {
    const items = new Map(Object.entries(entries));
    return {
      items,
      getItem: (key: string) => items.get(key) ?? null,
      removeItem: (key: string) => void items.delete(key),
      setItem: (key: string, value: string) => void items.set(key, value),
    };
  };
  const tabsKey = connectionStorageKey("host-a", LEGACY_TAB_PINS_KEY);
  const roomsKey = connectionStorageKey("host-a", LEGACY_ROOM_PINS_KEY);

  test("only pins of tabs and rooms World has and does not show pinned", () => {
    const saved = storage({
      [tabsKey]: JSON.stringify(["t1", "t2", "gone", 4]),
      [roomsKey]: JSON.stringify(["workspace:w1", "workspace:gone"]),
    });
    expect(
      legacyPins(
        connection,
        { tabs: { "host-a:t2": { rank: null } }, rooms: [] },
        { tabs: saved.getItem(tabsKey), rooms: saved.getItem(roomsKey) },
      ),
    ).toEqual({ tabs: ["t1"], rooms: ["w1"] });
    expect(
      legacyPins(
        connection,
        { tabs: {}, rooms: [] },
        { tabs: "not json", rooms: null },
      ),
    ).toEqual({ tabs: [], rooms: [] });
  });

  test("are pinned through World, then the browser keys retire; a refusal keeps them", async () => {
    restores.push(
      spyOn(worldRuntimeStore, "get").mockImplementation(() =>
        state({ tabs: {}, rooms: [] }),
      ),
    );
    const saved = storage({
      [tabsKey]: JSON.stringify(["t1"]),
      [roomsKey]: JSON.stringify(["workspace:w2"]),
    });
    const sent: unknown[] = [];
    await uploadConnectionPins(
      connection,
      async (target, pinned) => {
        sent.push({ target, pinned });
        return null;
      },
      saved,
    );
    expect(sent).toEqual([
      {
        target: { kind: "tab", connectionId: "host-a", tabId: "t1" },
        pinned: true,
      },
      {
        target: { kind: "room", connectionId: "host-a", roomId: "w2" },
        pinned: true,
      },
    ]);
    expect(saved.items.size).toBe(0);

    const refused = storage({ [tabsKey]: JSON.stringify(["t1"]) });
    await uploadConnectionPins(
      connection,
      async () => "The host reconnected; look again and retry.",
      refused,
    );
    expect(refused.items.has(tabsKey)).toBe(true);
  });

  test("a saved pin the bounded publication left out stays until World shows its tab or publishes everything", async () => {
    restores.push(
      spyOn(worldRuntimeStore, "get").mockImplementation(() =>
        state({ tabs: {}, rooms: [] }),
      ),
    );
    // t9 and room w9 are on the host but World published only part of it.
    const bounded = {
      ...connection,
      snapshot: {
        ...connection.snapshot,
        coverage: { workspaces: 3, tabs: 3, panes: 0 },
      },
    } as unknown as WorldRuntimeConnection;
    const saved = storage({
      [tabsKey]: JSON.stringify(["t1", "t9"]),
      [roomsKey]: JSON.stringify(["workspace:w9"]),
    });
    const sent: unknown[] = [];
    const pin = async (target: unknown) => {
      sent.push(target);
      return null;
    };
    await uploadConnectionPins(bounded, pin, saved);
    expect(sent).toEqual([
      { kind: "tab", connectionId: "host-a", tabId: "t1" },
    ]);
    expect(saved.items.get(tabsKey)).toBe('["t9"]');
    expect(saved.items.get(roomsKey)).toBe('["workspace:w9"]');

    // Everything published and t9/w9 absent: they are gone, the keys retire.
    const complete = {
      ...connection,
      snapshot: {
        ...connection.snapshot,
        coverage: { workspaces: 2, tabs: 2, panes: 0 },
      },
    } as unknown as WorldRuntimeConnection;
    await uploadConnectionPins(complete, pin, saved);
    expect(sent).toHaveLength(1);
    expect(saved.items.size).toBe(0);
  });

  test("each live connection is uploaded once per page load", () => {
    let listener = () => undefined as void;
    let now = {
      ...state({ tabs: {}, rooms: [] }),
      status: "loading",
    } as WorldRuntimeState;
    restores.push(
      spyOn(worldRuntimeStore, "get").mockImplementation(() => now),
    );
    restores.push(
      spyOn(worldRuntimeStore, "subscribe").mockImplementation((next) => {
        listener = next;
        return () => true;
      }),
    );
    const sent: unknown[] = [];
    uploadLegacyPins(
      async (target) => {
        sent.push(target);
        return null;
      },
      storage({ [tabsKey]: JSON.stringify(["t1"]) }),
    );
    // Not before World has published.
    expect(sent).toEqual([]);
    now = state({ tabs: {}, rooms: [] });
    listener();
    listener();
    expect(sent).toEqual([
      { kind: "tab", connectionId: "host-a", tabId: "t1" },
    ]);
  });
});
