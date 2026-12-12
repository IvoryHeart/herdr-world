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
  parseApartmentPage,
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
    control: (type: string, revision?: number) =>
      controls.forEach((callback) =>
        callback({ type, revision } as unknown as BridgeControlMsg),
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

describe("Apartments in the browser", () => {
  test("replies are checked field by field; unsafe links lose their URL", () => {
    expect(parseApartmentPage(null)).toBeNull();
    expect(parseApartmentPage({ revision: "1", residents: [] })).toBeNull();
    const [resident] = fixtureResidents(NOW);
    const parsed = parseApartmentPage({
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
    const parsed = parseApartmentPage({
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

  test("reads nothing on connect or on a notice; a notice moves the revision (#1740)", () => {
    const io = client([]);
    const store = new WorldApartmentsStore(io.fake);
    store.start();
    io.status("connected");
    expect(store.get()).toEqual({ revision: 0, epoch: 1 });
    io.control("world_apartments_changed", 4);
    expect(store.get()).toEqual({ revision: 4, epoch: 1 });
    // An older notice never moves it back; one without a revision moves on.
    io.control("world_apartments_changed", 2);
    expect(store.get().revision).toBe(4);
    io.control("world_apartments_changed");
    expect(store.get().revision).toBe(5);
    io.control("something_else", 9);
    expect(store.get().revision).toBe(5);
    expect(io.calls).toEqual([]);
    store.stop();
  });

  test("a reconnect starts a new epoch, as a restarted service restarts its revisions", () => {
    const io = client([]);
    const store = new WorldApartmentsStore(io.fake);
    store.start();
    io.status("connected");
    io.control("world_apartments_changed", 7);
    io.status("disconnected");
    io.status("connected");
    expect(store.get()).toEqual({ revision: 0, epoch: 2 });
    expect(io.calls).toEqual([]);
    store.stop();
  });

  test("a page is one list call with its query; an eviction moves the revision", async () => {
    const store = new WorldApartmentsStore(fixtureApartmentsClient(NOW));
    const page = await store.page({ text: "" });
    expect(page.total).toBe(fixtureResidents(NOW).length);
    expect(page.residents.length).toBe(page.total);
    const id = page.residents[0]!.id;
    expect(await store.evict([id])).toBeNull();
    expect(store.get().revision).toBe(2);
    const after = await store.page({ ids: [id] });
    expect(after).toMatchObject({ revision: 2, found: 0, residents: [] });
    await expect(
      new WorldApartmentsStore(client(["rows"]).fake).page({}),
    ).rejects.toThrow("World sent unreadable Apartments residents.");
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
              residents: [parseApartmentPage(state(1))!.residents[0]!],
            },
          ],
        },
        { harness: null, count: 0, floors: [] },
      ],
      directory: { page: 0, pages: [], earlier: 0 },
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
    // The away agents are their own page, never part of the floors (#1740).
    expect(lobby).not.toHaveProperty("away");
    const away = await store.page({ away: true });
    expect(away.residents.map((item) => item.id)).toEqual([
      "r-away1",
      "r-away2",
    ]);
    expect(away.found).toBe(2);
    const broken = client(["floors"]);
    await expect(
      new WorldApartmentsStore(broken.fake).blocks({ flats: 1 }),
    ).rejects.toThrow("World sent unreadable Apartments floors.");
  });
});
