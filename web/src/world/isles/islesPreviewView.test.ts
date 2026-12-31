import { islesLayoutBox } from "./islesCamera";
import { expect, test } from "bun:test";
import { ISLES_HARBOUR_ANGLE, layoutIslands } from "../spatial/islands";
import {
  islesPreviewInside,
  islesPreviewPose,
  islesPreviewView,
} from "./islesPreviewView";

const layout = layoutIslands([
  {
    key: "studio",
    label: "studio",
    local: true,
    rooms: [{ key: "room-api", desks: 2 }],
  },
  { key: "buildbox", label: "buildbox", local: false, rooms: [] },
]);
const roomKey = (name: string) => (name === "api" ? "room-api" : undefined);

test("only the preview scene reads a framing", () => {
  expect(islesPreviewView("?scene=world-preview&view=overview")).toEqual({
    kind: "overview",
  });
  expect(islesPreviewView("?scene=world-preview&view=house:api")).toEqual({
    kind: "house",
    room: "api",
  });
  expect(islesPreviewView("?scene=world-preview&view=Buildbox")).toEqual({
    kind: "island",
    label: "Buildbox",
  });
  expect(islesPreviewView("?scene=world-preview")).toBeNull();
  expect(islesPreviewView("?scene=town-scale&view=overview")).toBeNull();
  expect(islesPreviewView("?view=overview")).toBeNull();
});

test("each framing takes the prototype's turn and pitch at its subject", () => {
  const overview = islesPreviewPose(
    { kind: "overview" },
    layout,
    1.6,
    roomKey,
  )!;
  // The prototype's start: the archipelago's box, at its turn and pitch.
  const box = islesLayoutBox(layout.islands);
  expect([
    overview.x,
    overview.z,
    overview.azimuth,
    overview.elevation,
  ]).toEqual([(box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2, 0.2, 0.98]);
  const buildbox = layout.islands.find((one) => one.key === "buildbox")!;
  const island = islesPreviewPose(
    { kind: "island", label: "Buildbox" },
    layout,
    1.6,
    roomKey,
  )!;
  // The prototype's `view=<island>`: the island's drawn coast in the
  // middle, at the island pitch, from its starting turn (0.62 rad).
  const coast = islesLayoutBox([buildbox]);
  expect(island.x).toBeCloseTo((coast.x0 + coast.x1) / 2, 9);
  expect(island.z).toBeCloseTo((coast.z0 + coast.z1) / 2, 9);
  expect([island.azimuth, island.elevation]).toEqual([0.62, 0.98]);
  expect(island.distance).toBeLessThan(overview.distance);
  // A landscape screen keeps the prototype's 76 px tool bar free.
  const tall = islesPreviewPose(
    { kind: "island", label: "Buildbox" },
    layout,
    1.6,
    roomKey,
    900,
  )!;
  expect(tall.distance / island.distance).toBeCloseTo(900 / (900 - 76), 6);
  const home = islesPreviewPose({ kind: "home" }, layout, 1.6, roomKey)!;
  const studioCoast = islesLayoutBox([layout.islands.find((one) => one.home)!]);
  expect(home.x).toBeCloseTo((studioCoast.x0 + studioCoast.x1) / 2, 9);
  expect(home.z).toBeCloseTo((studioCoast.z0 + studioCoast.z1) / 2, 9);
  const house = islesPreviewPose(
    { kind: "house", room: "api" },
    layout,
    1.6,
    roomKey,
  )!;
  const studio = layout.islands.find((one) => one.home)!;
  const plot = studio.plots.find((one) => one.key === "room-api")!;
  // The prototype's close-up of a house (`focusOnHouse`), at half scale:
  // just in front of it, from above.
  expect([house.x, house.z, house.elevation]).toEqual([
    studio.x + plot.x,
    studio.z + plot.z + 0.2,
    0.98,
  ]);
  // The prototype's `view=api` stands 19 of its units away, 9.5 at half
  // scale; the branch's close-up is within a metre of it.
  expect(Math.abs(house.distance - 9.5)).toBeLessThan(1);
  // The prototype's `view=close`: the room's street, at 30 of its units.
  expect(islesPreviewView("?scene=world-preview&view=close:api")).toEqual({
    kind: "house",
    room: "api",
    close: true,
  });
  const street = islesPreviewPose(
    { kind: "house", room: "api", close: true },
    layout,
    1.6,
    roomKey,
  )!;
  expect([street.distance, street.azimuth, street.elevation]).toEqual([
    15, 0.3, 0.98,
  ]);
  // A name nothing here carries frames nothing.
  expect(
    islesPreviewPose(
      { kind: "island", label: "nowhere" },
      layout,
      1.6,
      roomKey,
    ),
  ).toBeNull();
  expect(
    islesPreviewPose({ kind: "house", room: "web" }, layout, 1.6, roomKey),
  ).toBeNull();
});

test("a closed place is framed as the prototype's, and the deep link opens one", () => {
  expect(islesPreviewView("?scene=world-preview&view=place:post")).toEqual({
    kind: "place",
    place: "post-office",
  });
  const studio = layout.islands.find((one) => one.home)!;
  const library = studio.plots.find((one) => one.key === "library")!;
  expect(
    islesPreviewPose({ kind: "place", place: "library" }, layout, 1.6, roomKey),
  ).toEqual({
    x: studio.x + library.x,
    y: 0.85,
    z: studio.z + library.z,
    distance: 10,
    azimuth: 0,
    elevation: 0.42,
  });
  expect(
    islesPreviewPose({ kind: "place", place: "nowhere" }, layout, 1.6, roomKey),
  ).toBeNull();
  expect(
    islesPreviewInside("?scene=world-preview&inside=apartments&level=2"),
  ).toEqual({ place: "apartments", level: 2 });
  expect(islesPreviewInside("?scene=world-preview&inside=post")).toEqual({
    place: "post-office",
    level: 1,
  });
  // Only the preview scene reads it.
  expect(islesPreviewInside("?inside=apartments")).toBeNull();
});

test("the closed Shipyard is seen from off its pier heads: the piers come toward the camera, the island beyond the quay", () => {
  const pose = islesPreviewPose(
    { kind: "place", place: "shipyard" },
    layout,
    1.6,
    roomKey,
  )!;
  expect(pose.elevation).toBe(0.98);
  // The camera's side of its target, on the ground.
  const toward = { x: Math.sin(pose.azimuth), z: Math.cos(pose.azimuth) };
  const quay = {
    x: Math.cos(ISLES_HARBOUR_ANGLE),
    z: Math.sin(ISLES_HARBOUR_ANGLE),
  };
  // The piers leave the quay on its +90° side (islesHarbour.ts).
  const piers = { x: -quay.z, z: quay.x };
  const dot = (a: typeof quay, b: typeof quay) => a.x * b.x + a.z * b.z;
  // Mostly from the pier heads' side, turned a little off it.
  expect(dot(toward, piers)).toBeGreaterThan(0.9);
  expect(dot(toward, piers)).toBeLessThan(1);
  // The home island lies across the quay from the camera's right: on the left.
  const home = layout.islands.find((island) => island.home)!;
  const right = { x: Math.cos(pose.azimuth), z: -Math.sin(pose.azimuth) };
  expect(dot({ x: home.x - pose.x, z: home.z - pose.z }, right)).toBeLessThan(
    0,
  );
});
