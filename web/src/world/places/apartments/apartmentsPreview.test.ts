import { afterEach, expect, test } from "bun:test";
import { loadPreviewScene } from "../../scale/previewSceneSlot";
import { TownScaleRuntime } from "../../scale/sceneRuntime";
import { apartmentsPreviewClient, previewHost } from "./apartmentsPreview";
import type { ApartmentsClient } from "./apartmentsStore";

const real: ApartmentsClient = {
  call: async () => ({ revision: 7, residents: [] }),
  onControl: () => () => undefined,
  onStatus: () => () => undefined,
};

const page = (href: string) => {
  const state = { href };
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      location: state,
      history: {
        state: null,
        replaceState: (_: unknown, __: string, url: URL) => {
          state.href = String(url);
        },
      },
    },
  });
  return state;
};

afterEach(() => {
  Reflect.deleteProperty(globalThis, "window");
});

test("the avatars preview answers with synthetic residents for one load", async () => {
  const location = page(
    "https://world.example.com/?apartments-preview=avatars&view=town",
  );
  const client = apartmentsPreviewClient(real);
  expect(client).not.toBe(real);
  // The switch is removed at once; other parameters stay.
  expect(location.href).toBe("https://world.example.com/?view=town");
  const state = (await client.call("world.apartments.list")) as {
    residents: { name: string }[];
  };
  expect(state.residents.map((resident) => resident.name)).toContain("hopper");
  // A harness World reads no log of: its usage says tokens are not available.
  expect(state.residents.map((resident) => resident.name)).toContain(
    "hamilton",
  );
  // The next load reads the service again.
  expect(apartmentsPreviewClient(real)).toBe(real);
});

test("without the switch, or with an unknown value, the service answers", () => {
  page("https://world.example.com/");
  expect(apartmentsPreviewClient(real)).toBe(real);
  const location = page("https://world.example.com/?apartments-preview=other");
  expect(apartmentsPreviewClient(real)).toBe(real);
  expect(location.href).toBe("https://world.example.com/");
});

test("the blocks preview fills Town's blocks; the empty preview has no one", async () => {
  page("https://world.example.com/?apartments-preview=blocks");
  const blocks = apartmentsPreviewClient(real);
  expect(blocks).not.toBe(real);
  // Four blocks, with today and yesterday asleep and a day of 28.
  expect(blocks.counts?.()).toMatchObject({
    away: 2,
    harnesses: [
      { harness: "claude", today: 28, yesterday: 4 },
      { harness: "codex", today: 2, yesterday: 1 },
      { harness: "pi", today: 1 },
      { harness: "omp", yesterday: 2 },
    ],
  });
  const lobby = (await blocks.call("world.apartments.list", {
    query: { flats: 3 },
  })) as { blocks: { floors: { count: number }[] }[] };
  expect(lobby.blocks[0]!.floors[0]!.count).toBe(28);
  const away = (await blocks.call("world.apartments.list", {
    page: { away: true },
  })) as { residents: unknown[]; found: number };
  expect(away.residents).toHaveLength(2);
  expect(away.found).toBe(2);
  page("https://world.example.com/?apartments-preview=empty");
  const empty = apartmentsPreviewClient(real);
  expect(empty.counts?.()).toMatchObject({ total: 0, harnesses: [] });
});

test("the reading preview publishes the blocks' counts as still reading", () => {
  page("https://world.example.com/?apartments-preview=reading");
  const reading = apartmentsPreviewClient(real);
  expect(reading).not.toBe(real);
  expect(reading.counts?.()).toMatchObject({ reading: true, total: 75 });
  page("https://world.example.com/?apartments-preview=blocks");
  expect(apartmentsPreviewClient(real).counts?.()).not.toHaveProperty(
    "reading",
  );
});

test("the many preview pages 5,500 more residents, one bounded page at a time", async () => {
  page("https://world.example.com/?apartments-preview=many");
  const many = apartmentsPreviewClient(real);
  expect(many).not.toBe(real);
  expect(many.counts?.()).toMatchObject({ total: 5_575 });
  const first = await many.call("world.apartments.list", { page: {} });
  const shown = first as { total: number; residents: { id: string }[] };
  expect(shown.total).toBe(5_575);
  expect(shown.residents).toHaveLength(200);
  // No page comes near the 1 MB a reply may hold (#1740).
  expect(JSON.stringify(first).length).toBeLessThan(256 * 1024);
  const last = (await many.call("world.apartments.list", {
    page: { offset: 5_500 },
  })) as { residents: { id: string }[] };
  expect(last.residents).toHaveLength(75);
  expect(last.residents.at(-1)!.id).toBe("r-many5500");
});

test("on a page showing a synthetic scene, the preview's residents live on the scene's first ready host, where its rooms are", async () => {
  await loadPreviewScene("world-preview");
  const scene = new TownScaleRuntime(() => 5_000, 1, "world-preview");
  const shown = scene.get().find((connection) => connection.state === "ready")!;
  // World's own host is not the one the scene shows.
  const world = [{ ...shown, connectionId: "world-own", label: "Own host" }];
  expect(previewHost(scene, world)).toEqual({
    connection_id: shown.connectionId,
    connection_label: shown.label,
    runtime: shown.runtime ?? "herdr",
  });
  // Without a scene, World's own first ready host.
  expect(previewHost(null, world)?.connection_id).toBe("world-own");
  expect(previewHost(null, [])).toBeNull();
});
