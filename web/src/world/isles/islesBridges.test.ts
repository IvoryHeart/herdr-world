import { expect, test } from "bun:test";
import { Color, MeshBasicMaterial } from "three";
import { createIslesHalos } from "./islesHalos";
import { IslesBridgeMeshes } from "./islesBridges";
import type { IslesBridge, IslesLamp } from "./islesModel";
import { ISLES_PALETTE } from "./islesPalette";

/*
 * A bridge's lights (islesBridges.ts), as the prototype's: lamp posts along
 * both rails every couple of metres, each lit as its lane's runtime is, a
 * ready lane in the teal of its dot in the island's label.
 */

const bridge = (lamps: IslesLamp[]): IslesBridge => ({
  island: "far",
  from: "home",
  lanes: lamps.map((lamp, index) => ({
    connectionId: `c${index}`,
    kind: index ? "herdr-core" : "herdr",
    state: lamp === "lit" ? "ready" : "connecting",
    lamp,
  })) as IslesBridge["lanes"],
  notInstalled: [],
  disagree: lamps.some((lamp) => lamp !== "lit"),
  gate: "open",
  gateText: "open",
  installable: [],
});

/** The lamps' heads: count of each colour, by hex. */
function heads(lamps: IslesLamp[], length: number) {
  const meshes = new IslesBridgeMeshes(
    new MeshBasicMaterial(),
    new MeshBasicMaterial(),
    createIslesHalos(),
  );
  meshes.set([
    {
      bridge: bridge(lamps),
      start: { x: 0, z: 0 },
      end: { x: length, z: 0 },
      causeway: false,
    },
  ]);
  const colour = meshes.lamps.geometry.getAttribute("color");
  const position = meshes.lamps.geometry.getAttribute("position");
  // A box head is 36 vertices; the gate's two lamps are boxes too.
  const counts = new Map<string, number>();
  const sides = new Set<number>();
  for (let v = 0; v < colour.count; v += 36) {
    const hex = new Color(
      colour.getX(v),
      colour.getY(v),
      colour.getZ(v),
    ).getHex();
    const key = hex.toString(16);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    if (hex === ISLES_PALETTE.laneLit || hex === ISLES_PALETTE.lampDim)
      sides.add(Math.sign(position.getZ(v)));
  }
  meshes.dispose();
  return { counts, sides };
}

test("a ready bridge has teal lamp posts along both rails, about one every 2.25 m", () => {
  const { counts, sides } = heads(["lit"], 20);
  const teal = counts.get(ISLES_PALETTE.laneLit.toString(16)) ?? 0;
  // Both rails, end to end: (20 - 3) / 2.25 ≈ 8 gaps, 9 posts a rail.
  expect(teal).toBe(18);
  expect([...sides].sort()).toEqual([-1, 1]);
});

test("each rail's lamps follow its outer lane: a runtime on its way is dim", () => {
  const { counts } = heads(["lit", "dim"], 20);
  expect(counts.get(ISLES_PALETTE.laneLit.toString(16))).toBe(9);
  expect(counts.get(ISLES_PALETTE.lampDim.toString(16))).toBe(9);
});

test("a lit lane's lamps cast the prototype's teal pools of light; a dim lane's none", () => {
  const halos = (lamps: IslesLamp[]) => {
    const meshes = new IslesBridgeMeshes(
      new MeshBasicMaterial(),
      new MeshBasicMaterial(),
      createIslesHalos(),
    );
    meshes.set([
      {
        bridge: bridge(lamps),
        start: { x: 0, z: 0 },
        end: { x: 20, z: 0 },
        causeway: false,
      },
    ]);
    const geometry = meshes.halos.geometry;
    const count = geometry.getAttribute("position")?.count ?? 0;
    const colour = geometry.getAttribute("color");
    const teal = new Color(ISLES_PALETTE.laneLit);
    for (let i = 0; i < count; i++)
      expect(colour.getX(i)).toBeCloseTo(teal.r, 5);
    // On the lamps, under their mesh so they come and go with it.
    expect(meshes.halos.parent).toBe(meshes.lamps);
    meshes.dispose();
    return count;
  };
  expect(halos(["lit"])).toBe(18);
  expect(halos(["lit", "dim"])).toBe(9);
  expect(halos(["dim"])).toBe(0);
});
