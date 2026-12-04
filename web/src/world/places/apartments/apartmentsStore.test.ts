import { describe, expect, test } from "bun:test";
import type { BridgeControlMsg, ConnectionStatus } from "../../../api";
import { apartmentBlocks } from "../../../../../shared/apartmentBlocks";
import {
  fixtureApartmentsClient,
  fixtureBlockResidents,
  fixtureResidents,
} from "../../testing/apartmentsFixture";
import {
  type ApartmentsClient,
  parseApartmentBlocks,
  parseApartmentState,
  WorldApartmentsStore,
} from "./apartmentsStore";

const NOW = 1_800_000_000_000;

function client(replies: unknown[]) {
  const controls = new Set<(control: BridgeControlMsg) => void>();
  const statuses = new Set<(status: ConnectionStatus) => void>();
  const calls: string[] = [];
  const fake: ApartmentsClient = {
    async call(method) {
      calls.push(method);
      return replies.shift();
    },
    onControl(callback) {
      controls.add(callback);
      return () => controls.delete(callback);
    },
    onStatus(callback) {
      statuses.add(callback);
      return () => statuses.delete(callback);
    },
  };
  return {
    fake,
    calls,
    control: (type: string) =>
      controls.forEach((callback) =>
        callback({ type } as unknown as BridgeControlMsg),
      ),
    status: (status: ConnectionStatus) =>
      statuses.forEach((callback) => callback(status)),
    listening: () => controls.size + statuses.size,
  };
}

const state = (revision: number, count = 1) => ({
  revision,
  residents: fixtureResidents(NOW).slice(0, count),
});
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("Apartments in the browser", () => {
  test("replies are checked field by field; unsafe links lose their URL", () => {
    expect(parseApartmentState(null)).toBeNull();
    expect(parseApartmentState({ revision: "1", residents: [] })).toBeNull();
    const [resident] = fixtureResidents(NOW);
    const parsed = parseApartmentState({
      ...state(3),
      residents: [
        {
          ...resident,
          links: [
            { kind: "pr", number: 1, url: "javascript:alert(1)" },
            { kind: "pr", number: -2 },
          ],
        },
        { ...resident, id: "" },
      ],
    });
    expect(parsed?.residents).toHaveLength(1);
    expect(parsed?.residents[0]!.links).toEqual([{ kind: "pr", number: 1 }]);
  });

  test("a resident's usage agent IDs are kept; bad or missing ones read as none", () => {
    const [resident] = fixtureResidents(NOW);
    const parsed = parseApartmentState({
      ...state(3),
      residents: [
        { ...resident, usage_agent_ids: ["agent_a", 7, "", "agent_b"] },
        { ...resident, id: "r-old", usage_agent_ids: undefined },
        { ...resident, id: "r-bad", usage_agent_ids: "agent_a" },
      ],
    });
    expect(parsed?.residents.map((item) => item.usage_agent_ids)).toEqual([
      ["agent_a", "agent_b"],
      [],
      [],
    ]);
  });

  test("refreshes on the service's change message and ignores an older revision", async () => {
    const io = client([state(2, 1), state(3, 2), state(1, 5)]);
    const store = new WorldApartmentsStore(io.fake);
    store.start();
    await tick();
    expect(store.get()).toMatchObject({ revision: 2, verified: true });
    io.control("world_apartments_changed");
    await tick();
    expect(store.get().residents).toHaveLength(2);
    io.control("world_apartments_changed");
    await tick();
    expect(store.get().residents).toHaveLength(2);
    io.control("something_else");
    expect(io.calls).toHaveLength(3);
  });

  test("a reconnect re-reads, even when the service restarted its revisions", async () => {
    const io = client([state(5, 1), state(1, 3)]);
    const store = new WorldApartmentsStore(io.fake);
    store.start();
    await tick();
    io.status("disconnected");
    expect(store.get().verified).toBe(false);
    io.status("connected");
    await tick();
    expect(store.get()).toMatchObject({ revision: 1, verified: true });
    expect(store.get().residents).toHaveLength(3);
  });

  test("a preview client's counts keep one object while they are unchanged", () => {
    // Town's in-place Apartments describes itself from these counts on every
    // render; a new object each read would redescribe it without end.
    const store = new WorldApartmentsStore(fixtureApartmentsClient(NOW));
    const first = store.previewCounts();
    expect(first?.total).toBeGreaterThan(0);
    expect(store.previewCounts()).toBe(first);
    expect(
      new WorldApartmentsStore(client([]).fake).previewCounts(),
    ).toBeNull();
  });

  test("an already connected client makes one initial list read", async () => {
    const io = client([state(2)]);
    const status = io.fake.onStatus;
    io.fake.onStatus = (callback) => {
      callback("connected");
      return status(callback);
    };
    const store = new WorldApartmentsStore(io.fake);
    const loaded = Promise.withResolvers<void>();
    store.subscribe(() => {
      if (store.get().verified) loaded.resolve();
    });
    store.start();
    await loaded.promise;
    expect(io.calls).toEqual(["world.apartments.list"]);
    store.stop();
  });

  test("the last viewer to leave ends the subscription", () => {
    const io = client([state(1), state(1)]);
    const store = new WorldApartmentsStore(io.fake);
    store.start();
    store.start();
    store.stop();
    expect(io.listening()).toBe(2);
    store.stop();
    expect(io.listening()).toBe(0);
  });

  test("a floors reply is checked field by field (town-apartments-blocks D8)", () => {
    expect(parseApartmentBlocks(null)).toBeNull();
    expect(
      parseApartmentBlocks({ revision: 1, today: "today", blocks: [] }),
    ).toBeNull();
    const reply = apartmentBlocks(
      fixtureBlockResidents(NOW),
      { harness: "claude", resident: "r-block30", flats: 3 },
      NOW,
      4,
    );
    // A service reply reads back as it was sent.
    expect(parseApartmentBlocks(JSON.parse(JSON.stringify(reply)))).toEqual(
      reply,
    );
    const [resident] = fixtureResidents(NOW);
    const parsed = parseApartmentBlocks({
      revision: 2,
      today: "2026-11-27",
      yesterday: "2026-11-26",
      blocks: [
        {
          harness: "codex",
          count: 2,
          floors: [
            { day: "2026-11-27", count: 2, residents: [resident, { id: 7 }] },
            { day: "someday", count: 1, residents: [] },
          ],
        },
        { harness: 4, count: 1, floors: [] },
        { harness: null, count: -3, floors: "none" },
      ],
      directory: { page: 0, pages: [{ from: "x", to: "2026-11-27" }] },
      away: "none",
    });
    expect(parsed).toEqual({
      revision: 2,
      today: "2026-11-27",
      yesterday: "2026-11-26",
      blocks: [
        {
          harness: "codex",
          count: 2,
          floors: [
            {
              day: "2026-11-27",
              count: 2,
              residents: [parseApartmentState(state(1))!.residents[0]!],
            },
          ],
        },
        { harness: null, count: 0, floors: [] },
      ],
      directory: { page: 0, pages: [], earlier: 0 },
      away: [],
    });
  });

  test("the store asks World for a query's floors on the list call", async () => {
    const store = new WorldApartmentsStore(
      fixtureApartmentsClient(NOW, [], [], {
        residents: fixtureBlockResidents(NOW),
      }),
    );
    const lobby = await store.blocks({ flats: 1 });
    expect(lobby.blocks.map((block) => block.harness)).toEqual([
      "claude",
      "codex",
      "pi",
      "omp",
    ]);
    expect(lobby.blocks[0]!.floors[0]!.count).toBe(28);
    expect(lobby.blocks[0]!.floors[0]!.residents).toHaveLength(1);
    expect(lobby.away.map((item) => item.id)).toEqual(["r-away1", "r-away2"]);
    const broken = client(["floors"]);
    await expect(
      new WorldApartmentsStore(broken.fake).blocks({ flats: 1 }),
    ).rejects.toThrow("World sent unreadable Apartments floors.");
  });
});
