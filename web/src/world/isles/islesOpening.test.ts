import { expect, test } from "bun:test";
import { layoutIslands } from "../spatial/islands";
import { ISLES_FOV } from "./islesCamera";
import { islesOpeningPose } from "./islesOpening";

const island = (key: string, rooms: number, local = key === "home") => ({
  key,
  label: key,
  local,
  rooms: Array.from({ length: rooms }, (_, n) => ({
    key: `${key}-${n}`,
    desks: 2,
  })),
});
const height = 900;
const perMetre = (distance: number) =>
  height / (2 * distance * Math.tan((ISLES_FOV * Math.PI) / 360));

test("one island opens over its rooms, near enough to read their roofs, roofs still on", () => {
  for (const rooms of [1, 3, 9, 40]) {
    const layout = layoutIslands([island("home", rooms)]);
    const pose = islesOpeningPose(layout, 1440, height, null)!;
    expect(perMetre(pose.distance)).toBeGreaterThanOrEqual(26.9);
    // The roofs lift at 33 pixels to half a metre (islesLabels.ts).
    expect(perMetre(pose.distance)).toBeLessThan(66);
  }
});

test("it looks at the rooms, not the island's middle", () => {
  const layout = layoutIslands([island("home", 1)]);
  const [home] = layout.islands;
  const plot = home!.plots.find(({ kind }) => kind !== "civic")!;
  const pose = islesOpeningPose(layout, 1440, height, null)!;
  expect(Math.abs(pose.x - (home!.x + plot.x))).toBeLessThan(2);
  expect(Math.abs(pose.z - (home!.z + plot.z))).toBeLessThan(3);
});

test("several islands, or one with no room yet, are framed whole", () => {
  expect(
    islesOpeningPose(
      layoutIslands([island("home", 2), island("north", 2)]),
      1440,
      height,
      null,
    ),
  ).toBeNull();
  expect(
    islesOpeningPose(layoutIslands([island("home", 0)]), 1440, height, null),
  ).toBeNull();
});
