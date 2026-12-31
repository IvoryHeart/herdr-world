import { afterEach, expect, test } from "bun:test";
import { MeshBasicMaterial, PerspectiveCamera, Vector3 } from "three";
import type { ArchipelagoLayout, IslandPlot } from "../spatial/islands";
import { setMakeRoom, shownAt } from "../spatial/play/shownAt";
import {
  previewScene,
  sceneOf,
} from "../testing/isles-scale/islesSceneFixture";
import { placeFigures } from "./islesActors";
import {
  applyIslesPose,
  ISLES_FOV,
  type IslesCameraPose,
  type IslesFrameBand,
  islesCampusPose,
  islesFitInBand,
  islesHousePose,
  islesIslandPose,
  islesLayoutBox,
  islesPoseInBand,
  zoomIslesPose,
} from "./islesCamera";
import {
  type IslesLabelFit,
  type IslesLabelSpot,
  type IslesScreenBox,
  islesLabelSize,
  islesNameSpans,
  islesNameEnd,
  islesRowsBelow,
  islesVisibleLabels,
} from "./islesLabels";
import { islesBeaches } from "./islesPlaces";
import { islesBehind, islesBuildings } from "./islesSight";
import { IslesStageRoom } from "./islesStageRoom";
import { type IslesTarget, islesSeatsAt, islesTargets } from "./islesTargets";
import { createIslesGlow } from "./islesGlow";
import { islesOfficePlace } from "./useIslesOffices";

const WIDTH = 1440;
const HEIGHT = 900;

afterEach(() => setMakeRoom(null));

/**
 * Opens a room of `layout` on its floor, as the World view's stage does:
 * everything is drawn where the room it makes puts it. Returns the camera's
 * pose in front of it.
 */
function openOffice(
  layout: ArchipelagoLayout,
  plot: IslandPlot,
  screen: { w: number; h: number },
  band: IslesFrameBand | null = null,
) {
  const island = layout.islands.find((one) => one.plots.includes(plot))!;
  const place = islesOfficePlace(island, plot, undefined, false, "office");
  const { opening } = place.campus;
  const material = new MeshBasicMaterial();
  const stage = new IslesStageRoom(material, createIslesGlow());
  stage.set([place.campus]);
  stage.move([opening]);
  setMakeRoom(stage.rules(layout, []).now);
  const { x, z, w, d } = place.ground(1, null);
  const at = shownAt({ x: opening.base.x, z: opening.base.z });
  const ground = { x: at.x + x, z: at.z + z, w, d };
  return { pose: islesCampusPose(ground, screen, band) };
}

/** Where the stage's camera projects a target: from where it is drawn. */
const drawnPoint = (target: IslesTarget) => {
  const { x, z } = shownAt({ x: target.x, z: target.z });
  return new Vector3(x, target.y, z);
};

test("every room on a crowded island is named, its 14-tab tower too, from every turn once the houses read", () => {
  // Twenty rooms on this computer's island, the fourteenth a tower of 14
  // tabs: its tall plate stands where the island's name does from some turns.
  const rooms = Array.from({ length: 20 }, (_, n) =>
    n === 13
      ? new Array<string>(14).fill("working")
      : ["working", "idle"].slice(0, 1 + (n % 2)),
  );
  const { scene, office, layout } = sceneOf([{ name: "local", rooms }]);
  const home = layout.islands.find((island) => island.home)!;
  const beaches = islesBeaches(layout, scene.bridges);
  const byKey = new Map(layout.islands.map((island) => [island.key, island]));
  const targets = islesTargets({
    layout,
    scene,
    office,
    beaches,
    figures: placeFigures(scene.agents, byKey, beaches, scene.plots),
    shown: () => true,
  });
  const houses = targets.filter((target) => target.kind === "house");
  // Every room in the snapshot stands as a house with a label to press.
  expect(houses).toHaveLength(office.rooms.length);
  expect(houses).toHaveLength(20);
  expect(home.plots.some((plot) => plot.kind === "tower")).toBe(true);
  const island = targets.find((target) => target.kind === "island")!;
  const camera = new PerspectiveCamera(ISLES_FOV, WIDTH / HEIGHT, 0.5, 4000);
  for (let turn = 0; turn < 8; turn++) {
    // The island framed, then one step in: the rooms' plates read.
    const pose = zoomIslesPose(
      islesIslandPose(home, WIDTH / HEIGHT, (turn * Math.PI) / 4, HEIGHT),
      0.8,
      layout.extent,
    );
    applyIslesPose(camera, pose);
    camera.updateMatrixWorld();
    const spots = new Map<string, IslesLabelSpot>();
    for (const target of targets) {
      const at = new Vector3(target.x, target.y, target.z).project(camera);
      spots.set(target.key, {
        key: target.key,
        x: ((at.x + 1) / 2) * WIDTH,
        y: ((1 - at.y) / 2) * HEIGHT,
        front: at.z > -1 && at.z < 1,
      });
    }
    const shown = islesVisibleLabels(targets, spots, {
      width: WIDTH,
      height: HEIGHT,
      distance: pose.distance,
    });
    const unnamed = houses
      .filter((house) => !shown.has(house.key))
      .map((house) => house.text);
    expect({ turn, unnamed }).toEqual({ turn, unnamed: [] });
    // The island keeps its name, beside the plates where they stand.
    expect({ turn, island: shown.has(island.key) }).toEqual({
      turn,
      island: true,
    });
  }
});

test("an island's name at the screen's edge steps back in and reads whole", () => {
  const island: IslesTarget = {
    key: "island:pi-lab",
    kind: "island",
    island: "pi-lab",
    name: "Pi-Lab",
    text: "PI-LAB",
    x: 0,
    y: 0,
    z: 0,
    radius: 10,
    priority: 1,
  };
  const fits = new Map<string, IslesLabelFit>();
  for (const [x, inside] of [
    [10, (box: { x0: number }) => box.x0 >= 4],
    [WIDTH - 10, (box: { x1: number }) => box.x1 <= WIDTH - 4],
  ] as const) {
    const spots = new Map<string, IslesLabelSpot>([
      [island.key, { key: island.key, x, y: 400, front: true }],
    ]);
    const shown = islesVisibleLabels(
      [island],
      spots,
      { width: WIDTH, height: HEIGHT, distance: 200 },
      null,
      undefined,
      fits,
    );
    expect(shown.has(island.key)).toBe(true);
    // Its name is about 13.5 px a letter wide (islesLabels.ts), centred
    // on its anchor and moved by its fit.
    const width = Math.max(island.text.length * 13.5, 60);
    const left = x + fits.get(island.key)!.dx - width / 2;
    expect(inside({ x0: left, x1: left + width } as never)).toBe(true);
  }
});

test("on a phone, this machine's focused and biggest rooms are named from the first view before any pin, and more once its island is pressed", () => {
  // The real shape: this machine's island with six rooms of one runtime,
  // the fourth (the focused one) of 14 tabs, beside eleven of a second
  // runtime, one a tower of 16; and an unavailable second island. Agents
  // that finished or wait on you raise pins round the focused room, as
  // there; the rest are idle.
  const tabs = [3, 2, 2, 14, 1, 1, 1, 1, 16, 1, 7, 1, 2, 1, 1, 1, 4];
  const rooms = tabs.map((count, r) =>
    Array.from({ length: count }, (_, d) =>
      r === 3 && d % 2 === 0
        ? "done"
        : r === 3 && d % 5 === 1
          ? "blocked"
          : d === 0 && r % 4 === 1
            ? "done"
            : "idle",
    ),
  );
  const { scene, office, layout } = sceneOf([
    { name: "local", rooms },
    { name: "spare laptop", rooms: [["idle"]], runtime: "error" },
  ]);
  // Herdr reports one pane focused, the first of the fourth room's (the
  // fixture marks the first pane of every tab).
  const focusedRoom = office.rooms.find(
    (room) => room.displayLabel === "room 4",
  )!;
  for (const room of office.rooms)
    for (const [d, desk] of room.desks.entries())
      for (const pane of desk.paneDevices)
        if (room !== focusedRoom || d > 0) delete pane.focused;
  const home = layout.islands.find((island) => island.home)!;
  const beaches = islesBeaches(layout, scene.bridges);
  const byKey = new Map(layout.islands.map((island) => [island.key, island]));
  const targets = islesTargets({
    layout,
    scene,
    office,
    beaches,
    figures: placeFigures(scene.agents, byKey, beaches, scene.plots),
    shown: () => true,
  });
  const houses = targets.filter(
    (target) => target.kind === "house" && target.island === home.key,
  );
  expect(houses).toHaveLength(17);
  const biggest = houses.find((house) => house.dots?.length === 14)!;
  const tower = houses.find((house) => house.dots?.length === 16)!;
  const island = targets.find(
    (target) => target.kind === "island" && target.island === home.key,
  )!;
  const W = 390;
  const H = 844;
  // The phone's summary card, its tray and bar, and its camera rail.
  const blocked = [
    { x0: 12, y0: 12, x1: 378, y1: 120 },
    { x0: 0, y0: 664, x1: W, y1: H },
    { x0: 334, y0: 210, x1: 384, y1: 590 },
  ];
  const band = { top: 128, bottom: 656, right: 326 };
  const camera = new PerspectiveCamera(ISLES_FOV, W / H, 0.5, 4000);
  let lastShown = new Set<string>();
  const look = (pose: IslesCameraPose, focused: string | null) => {
    applyIslesPose(camera, pose);
    camera.updateMatrixWorld();
    const spots = new Map<string, IslesLabelSpot>();
    const screen = (x: number, y: number, z: number) => {
      const at = new Vector3(x, y, z).project(camera);
      return {
        x: ((at.x + 1) / 2) * W,
        y: ((1 - at.y) / 2) * H,
        front: at.z > -1 && at.z < 1,
      };
    };
    for (const target of targets) {
      const middle = target.middle
        ? screen(target.middle.x, 0, target.middle.z)
        : null;
      spots.set(target.key, {
        key: target.key,
        ...screen(target.x, target.y, target.z),
        ...(middle ? { middle: { x: middle.x, y: middle.y } } : {}),
      });
    }
    const fits = new Map<string, IslesLabelFit>();
    const view = { width: W, height: H, distance: pose.distance };
    const shown = islesVisibleLabels(
      targets,
      spots,
      view,
      focused,
      undefined,
      fits,
      blocked,
    );
    // No plate stands under the card, the tray or the rail.
    for (const house of houses.filter((one) => shown.has(one.key))) {
      const spot = spots.get(house.key)!;
      const fit = fits.get(house.key)!;
      const x = spot.x + fit.dx;
      const y = spot.y + fit.dy;
      const under = blocked.some(
        (box) => x > box.x0 && x < box.x1 && y > box.y0 && y - 24 < box.y1,
      );
      expect({ house: house.text, under }).toEqual({
        house: house.text,
        under: false,
      });
    }
    lastShown = shown;
    // An island's name never covers another island: no building, place
    // or name of another island stands under it, wherever it moved.
    for (const island of targets.filter(
      (one) => one.kind === "island" && shown.has(one.key),
    )) {
      const spot = spots.get(island.key)!;
      const fit = fits.get(island.key)!;
      const x = spot.x + fit.dx;
      const y = spot.y + fit.dy;
      // As the label is drawn (islesLabels.ts): alone, its name; else its
      // name over its status line and runtimes. Each mark of another
      // island is its building, under its anchor.
      const size = islesLabelSize(island, island.text, false, false, fit.plain);
      const half = size.width / 2;
      const height = size.height;
      const covered = targets
        .filter(
          (other) =>
            other.island !== island.island &&
            (other.kind === "house" || other.kind === "place"),
        )
        .map((other) => ({ other, at: spots.get(other.key)! }))
        .filter(
          ({ at }) =>
            at.front &&
            at.x + 10 > x - half &&
            at.x - 10 < x + half &&
            at.y + 24 > y - height &&
            at.y < y,
        )
        .map(({ other }) => other.text);
      // ...nor its built land (the inner part of its radius, the sea and
      // its bridges left free), as the camera draws it.
      for (const other of layout.islands) {
        if (other.key === island.island) continue;
        const middle = screen(other.x, 0, other.z);
        const rx = Math.abs(
          screen(other.x + other.radius * 0.5, 0, other.z).x - middle.x,
        );
        const ry = Math.abs(
          screen(other.x, 0, other.z + other.radius * 0.5).y - middle.y,
        );
        const nx = Math.max(x - half, Math.min(middle.x, x + half)) - middle.x;
        const ny = Math.max(y - height, Math.min(middle.y, y)) - middle.y;
        if ((nx / rx) ** 2 + (ny / ry) ** 2 < 0.9) covered.push(other.label);
      }
      expect({ island: island.text, covered }).toEqual({
        island: island.text,
        covered: [],
      });
    }
    return houses.filter((house) => shown.has(house.key));
  };
  // Framed with no room left for the names, the second island's name has
  // nowhere beside its island; it never steps onto this one's (look's
  // check), as it did on port review 49.
  look(islesFitInBand(islesLayoutBox(layout.islands), W, H, band), null);
  // The first view, every island framed: the focused room and the
  // biggest are named, whatever pins stand round them.
  const opening = look(
    islesFitInBand(
      islesLayoutBox(layout.islands),
      W,
      H,
      band,
      islesNameSpans(layout.islands),
    ),
    null,
  );
  expect(opening.map((house) => house.text)).toContain(biggest.text);
  expect(opening.map((house) => house.text)).toContain(tower.text);
  // ...and the second island is named too, on its own island.
  const spare = targets.find(
    (target) => target.kind === "island" && target.text === "spare laptop",
  )!;
  expect(lastShown.has(spare.key)).toBe(true);
  for (let turn = 0; turn < 8; turn++) {
    // Its island pressed and framed: both towers first, then as many more
    // as fit; the rest read one zoom in, as on a desktop.
    const pose = islesPoseInBand(
      islesIslandPose(home, W / H, (turn * Math.PI) / 4, H),
      W,
      H,
      band,
    );
    const named = look(pose, island.key);
    expect({
      turn,
      biggest: named.includes(biggest),
      tower: named.includes(tower),
    }).toEqual({
      turn,
      biggest: true,
      tower: true,
    });
    expect(named.length).toBeGreaterThanOrEqual(7);
  }
  // On a desktop the first view names this machine's rooms too.
  const wide = new PerspectiveCamera(ISLES_FOV, WIDTH / HEIGHT, 0.5, 4000);
  const pose = islesFitInBand(
    islesLayoutBox(layout.islands),
    WIDTH,
    HEIGHT,
    null,
  );
  applyIslesPose(wide, pose);
  wide.updateMatrixWorld();
  const spots = new Map<string, IslesLabelSpot>();
  for (const target of targets) {
    const at = new Vector3(target.x, target.y, target.z).project(wide);
    spots.set(target.key, {
      key: target.key,
      x: ((at.x + 1) / 2) * WIDTH,
      y: ((1 - at.y) / 2) * HEIGHT,
      front: at.z > -1 && at.z < 1,
    });
  }
  const shown = islesVisibleLabels(targets, spots, {
    width: WIDTH,
    height: HEIGHT,
    distance: pose.distance,
  });
  const named = houses.filter((house) => shown.has(house.key));
  expect(named).toContain(biggest);
  expect(named).toContain(tower);
  expect(named.length).toBeGreaterThanOrEqual(16);
});

test("the focused label moves out from under the view's furniture, and still shows where nothing clears it", () => {
  const house: IslesTarget = {
    key: "house:r1",
    kind: "house",
    island: "local",
    name: "Room one",
    text: "Room one",
    x: 0,
    y: 0,
    z: 0,
    radius: 2,
    priority: 5,
  };
  const card = { x0: 0, y0: 0, x1: WIDTH, y1: 120 };
  const spots = new Map<string, IslesLabelSpot>([
    [house.key, { key: house.key, x: 300, y: 72, front: true }],
  ]);
  const view = { width: WIDTH, height: HEIGHT, distance: 20 };
  const fits = new Map<string, IslesLabelFit>();
  const shown = islesVisibleLabels(
    [house],
    spots,
    view,
    house.key,
    undefined,
    fits,
    [card],
  );
  expect(shown.has(house.key)).toBe(true);
  // Its plate (24 px tall) stands wholly below the card.
  expect(72 + fits.get(house.key)!.dy - 24).toBeGreaterThanOrEqual(card.y1);
  // Under furniture that covers the whole screen it still shows, in place.
  const whole = { x0: 0, y0: 0, x1: WIDTH, y1: HEIGHT };
  const kept = islesVisibleLabels(
    [house],
    spots,
    view,
    house.key,
    undefined,
    fits,
    [whole],
  );
  expect(kept.has(house.key)).toBe(true);
  expect(fits.get(house.key)!.dy).toBe(0);
});

test("on a phone, close islands keep their full names and status lines where they cover no other island's buildings", () => {
  // Port review 50: five close islands, each one's land reaching toward
  // its neighbours' over sea and bridges; their names went compact and
  // lost the state the overview is for.
  const desks = (count: number, status = "working") =>
    Array.from({ length: count }, (_, d) => (d % 4 === 3 ? "idle" : status));
  const { scene, office, layout } = sceneOf([
    {
      name: "studio",
      rooms: [
        desks(3),
        desks(2),
        ["blocked", "working"],
        desks(2),
        desks(1),
        desks(2),
        ["done", "idle"],
        desks(1),
      ],
    },
    {
      name: "buildbox",
      rooms: [desks(3), ["blocked", "blocked"], desks(2), desks(2)],
      runtime: "error",
    },
    { name: "pi-lab", rooms: [desks(1, "idle")], stale: true },
    { name: "atlas", rooms: [desks(2, "idle"), ["done"]] },
    { name: "nas", rooms: [desks(1, "idle")] },
  ]);
  const { targets, shown, fits } = phoneOverview({ scene, office, layout });
  const islands = targets.filter((target) => target.kind === "island");
  expect(islands).toHaveLength(5);
  // Every island named; the full name, dots and status line wherever it
  // fits, compact only where nothing does (here the home island, crowded
  // by its own pins), and a compact one keeps its status words.
  for (const island of islands)
    expect({ island: island.text, shown: shown.has(island.key) }).toEqual({
      island: island.text,
      shown: true,
    });
  const compact = islands.filter((island) => fits.get(island.key)?.plain);
  expect(compact.length).toBeLessThanOrEqual(1);
  for (const island of compact)
    if (island.line?.needs || island.line?.state)
      expect(
        islesLabelSize(island, island.text, false, false, true).height,
      ).toBe(36);
});

/** The phone's first view of a scene, as the app frames and labels it. */
function phoneOverview({
  scene,
  office,
  layout,
}: Pick<ReturnType<typeof sceneOf>, "scene" | "office" | "layout">) {
  const beaches = islesBeaches(layout, scene.bridges);
  const byKey = new Map(layout.islands.map((island) => [island.key, island]));
  const targets = islesTargets({
    layout,
    scene,
    office,
    beaches,
    figures: placeFigures(scene.agents, byKey, beaches, scene.plots),
    shown: () => true,
  });
  const W = 390;
  const H = 844;
  // The phone's summary card, its tray and bar, and its camera rail, as
  // they stand in Zen at 390 by 844 (measured on the preview scene), and
  // the band IslesPhoneSummary.tsx frames in, 8 pixels clear of them.
  const blocked = [
    { x0: 12, y0: 12, x1: 378, y1: 122 },
    { x0: 0, y0: 664, x1: W, y1: H },
    { x0: 325, y0: 238, x1: 381, y1: 546 },
  ];
  const band = { top: 130, bottom: 656, right: 317 };
  const pose = islesFitInBand(
    islesLayoutBox(layout.islands),
    W,
    H,
    band,
    islesNameSpans(layout.islands),
  );
  const camera = new PerspectiveCamera(ISLES_FOV, W / H, 0.5, 4000);
  applyIslesPose(camera, pose);
  camera.updateMatrixWorld();
  const spots = new Map<string, IslesLabelSpot>();
  const screen = (x: number, y: number, z: number) => {
    const at = new Vector3(x, y, z).project(camera);
    return {
      x: ((at.x + 1) / 2) * W,
      y: ((1 - at.y) / 2) * H,
      front: at.z > -1 && at.z < 1,
    };
  };
  for (const target of targets) {
    const middle = target.middle
      ? screen(target.middle.x, 0, target.middle.z)
      : null;
    spots.set(target.key, {
      key: target.key,
      ...screen(target.x, target.y, target.z),
      ...(middle ? { middle: { x: middle.x, y: middle.y } } : {}),
    });
  }
  const fits = new Map<string, IslesLabelFit>();
  const shown = islesVisibleLabels(
    targets,
    spots,
    { width: W, height: H, distance: pose.distance },
    null,
    undefined,
    fits,
    blocked,
  );
  return { targets, shown, fits, spots };
}

test("the preview's phone overview names every island, full where it fits and compact otherwise, never over another island's buildings", () => {
  // Port reviews 51 and 52, in Zen at 390 by 844: four of five went
  // compact though free sea stood below them; then atlas, crowded by its
  // agents' pins and the rail, went unnamed, and Buildbox's walked label
  // took pi-lab's place below its island.
  const { targets, shown, fits, spots } = phoneOverview(previewScene());
  const islands = targets.filter((target) => target.kind === "island");
  expect(islands).toHaveLength(5);
  for (const island of islands)
    expect({ island: island.text, shown: shown.has(island.key) }).toEqual({
      island: island.text,
      shown: true,
    });
  const byText = new Map(islands.map((island) => [island.text, island]));
  // Pi-lab's full label fits in place, so no walked label takes it.
  expect(fits.get(byText.get("pi-lab")!.key)?.plain).toBeFalsy();
  for (const island of islands) {
    const fit = fits.get(island.key)!;
    // A compact name keeps its status words.
    if (fit.plain && (island.line?.needs || island.line?.state))
      expect(
        islesLabelSize(island, island.text, false, false, true).height,
      ).toBe(36);
    // No building of another island stands under it (islesLabels.ts).
    const spot = spots.get(island.key)!;
    const size = islesLabelSize(island, island.text, false, false, fit.plain);
    const x = spot.x + fit.dx;
    const y = spot.y + fit.dy;
    const covered = targets
      .filter(
        (other) =>
          other.island !== island.island &&
          (other.kind === "house" || other.kind === "place"),
      )
      .filter((other) => {
        const at = spots.get(other.key)!;
        return (
          at.front &&
          at.x + 10 > x - size.width / 2 &&
          at.x - 10 < x + size.width / 2 &&
          at.y + 24 > y - size.height &&
          at.y < y
        );
      })
      .map((other) => other.text);
    expect({ island: island.text, covered }).toEqual({
      island: island.text,
      covered: [],
    });
  }
});

test("the preview's phone overview reads each bridge's state: Pi lab's broken, Buildbox's being built, compact, each island in the form it has without them (port-56, port-58)", () => {
  const preview = previewScene();
  const { targets, shown, fits, spots } = phoneOverview(preview);
  // Without the bridges' states, each island's name in its own form.
  const without = phoneOverview({
    ...preview,
    scene: {
      ...preview.scene,
      bridges: preview.scene.bridges.map((bridge) => ({
        ...bridge,
        span: "whole" as const,
      })),
    },
  });
  const forms = (result: ReturnType<typeof phoneOverview>) =>
    result.targets
      .filter((target) => target.kind === "island")
      .map((island) => [
        island.text,
        result.shown.has(island.key),
        Boolean(result.fits.get(island.key)?.plain),
      ]);
  expect(forms({ targets, shown, fits, spots })).toEqual(forms(without));
  const gaps = targets.filter((target) => target.key.startsWith("gap:"));
  expect(gaps.map((gap) => [gap.text, shown.has(gap.key)]).sort()).toEqual([
    ["reading", true],
    ["unavailable", true],
  ]);
  // Compact on a phone (islesBadges.css).
  for (const gap of gaps) expect(fits.get(gap.key)?.plain).toBe(true);
  // Each stands by its own bridge, nearer it than any other's.
  for (const gap of gaps) {
    const spot = spots.get(gap.key)!;
    const fit = fits.get(gap.key)!;
    const at = { x: spot.x + fit.dx, y: spot.y + fit.dy };
    const nearest = gaps
      .map((other) => {
        const there = spots.get(other.key)!;
        return {
          key: other.key,
          d: Math.hypot(there.x - at.x, there.y - at.y),
        };
      })
      .sort((a, b) => a.d - b.d)[0]!;
    expect(nearest.key).toBe(gap.key);
  }
});

test("a tower's close-up names every desk with Town's name, an agent away from it too, one with a check over it too: full where it fits, compact otherwise", () => {
  // A tower of 14 tabs as Town's room shows them: agents at work, needing
  // you (at reception), done (held at their desks), idle (resting in the
  // lounge), plain shells and a tab of two panes, each with a long name.
  const desks = [
    "working",
    "idle",
    "blocked",
    "done",
    "idle",
    "shell",
    "working+shell",
    "idle",
    "working",
    "idle",
    "shell",
    "done",
    "working",
    "idle",
  ];
  const machines = [{ name: "local", rooms: [["working"], desks] }];
  // The done agents held at their desks by the reception filter, each with
  // its check over it, as Town keeps them.
  const held = new Set(
    sceneOf(machines)
      .office.roster.filter(({ agent }) => agent.semanticStatus === "done")
      .map(({ agent }) => agent.key),
  );
  expect(held.size).toBe(2);
  const { scene, office, layout } = sceneOf(machines, { held });
  const seat = () => ({ enabled: true, reason: null });
  expect(
    scene.agents.filter(
      (agent) => held.has(agent.key) && agent.place.kind === "desk",
    ),
  ).toHaveLength(2);
  const home = layout.islands.find((island) => island.home)!;
  const beaches = islesBeaches(layout, scene.bridges);
  const byKey = new Map(layout.islands.map((island) => [island.key, island]));
  const room = office.rooms.find((one) => one.desks.length === 14)!;
  const plot = home.plots.find((one) => one.key === room.key)!;
  expect(plot.kind).toBe("tower");
  const targets = islesTargets({
    layout,
    scene,
    office,
    beaches,
    figures: placeFigures(scene.agents, byKey, beaches, scene.plots),
    shown: () => true,
    seat,
  }).map((target) =>
    // Long names, as a real room's tabs and agents carry.
    target.kind === "desk" || target.kind === "agent"
      ? { ...target, text: `${target.text}-world-3d-builder` }
      : target,
  );
  // Each desk's name plate: its own, or its agent's while it sits there.
  const plateOf = (index: number) => {
    const desk = room.desks[index]!;
    const sitting = scene.agents.find(
      (agent) =>
        agent.plot === room.key &&
        agent.desk === index &&
        agent.place.kind === "desk",
    );
    return sitting ? `agent:${sitting.key}` : `desk:${desk.key}`;
  };
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    const camera = new PerspectiveCamera(ISLES_FOV, width / height, 0.5, 4000);
    const { pose } = openOffice(layout, plot, { w: width, h: height });
    applyIslesPose(camera, pose);
    camera.updateMatrixWorld();
    const spots = new Map<string, IslesLabelSpot>();
    for (const target of targets) {
      const at = drawnPoint(target).project(camera);
      spots.set(target.key, {
        key: target.key,
        x: ((at.x + 1) / 2) * width,
        y: ((1 - at.y) / 2) * height,
        front: at.z > -1 && at.z < 1,
      });
    }
    const fits = new Map<string, IslesLabelFit>();
    const shown = islesVisibleLabels(
      targets,
      spots,
      { width, height, distance: pose.distance, at: { x: pose.x, z: pose.z } },
      null,
      undefined,
      fits,
    );
    const unnamed = room.desks
      .map((desk, index) => ({ desk: desk.displayLabel, key: plateOf(index) }))
      .filter((one) => !shown.has(one.key))
      .map((one) => one.desk);
    expect({ width, unnamed }).toEqual({ width, unnamed: [] });
    // On the wide screen the room's + stands before its door, moving no
    // desk's plate, and a plate is no wider than a desk, a long name
    // clipped (port-54).
    if (width === 1440) {
      // Every name reads in full plates (clipped to its desk at most).
      expect(
        room.desks
          .map((_, index) => plateOf(index))
          .filter((key) => fits.get(key)?.plain),
      ).toEqual([]);
      expect(shown.has(`seat:${room.key}`)).toBe(true);
      // The same close-up without the room's +: no plate moves for it.
      const bare = new Map<string, IslesLabelFit>();
      islesVisibleLabels(
        targets.filter((target) => target.kind !== "seat"),
        spots,
        {
          width,
          height,
          distance: pose.distance,
          at: { x: pose.x, z: pose.z },
        },
        null,
        undefined,
        bare,
      );
      const plates = room.desks.map((_, index) => plateOf(index));
      expect(plates.map((key) => fits.get(key))).toEqual(
        plates.map((key) => bare.get(key)),
      );
      for (const target of targets)
        if (target.kind === "desk")
          expect(islesLabelSize(target, target.text).width).toBeLessThanOrEqual(
            96,
          );
    }
  }
});

/** A phone's close-up of a 14-tab tower on this machine's island, set back for its free band. */
function phoneTowerCloseUp(desks: readonly string[]) {
  const machines = [{ name: "local", rooms: [["working"], [...desks]] }];
  // Its done agents held at their desks by the reception filter, each with
  // its check over it, as Town keeps them.
  const held = new Set(
    sceneOf(machines)
      .office.roster.filter(({ agent }) => agent.semanticStatus === "done")
      .map(({ agent }) => agent.key),
  );
  const { scene, office, layout } = sceneOf(machines, { held });
  const home = layout.islands.find((island) => island.home)!;
  const room = office.rooms.find((one) => one.desks.length === 14)!;
  const plot = home.plots.find((one) => one.key === room.key)!;
  const beaches = islesBeaches(layout, scene.bridges);
  const byKey = new Map(layout.islands.map((island) => [island.key, island]));
  const targets = islesTargets({
    layout,
    scene,
    office,
    beaches,
    figures: placeFigures(scene.agents, byKey, beaches, scene.plots),
    shown: () => true,
  });
  const [width, height] = [390, 844];
  const { pose } = openOffice(
    layout,
    plot,
    { w: width, h: height },
    { top: 150, bottom: 640, right: 320 },
  );
  const camera = new PerspectiveCamera(ISLES_FOV, width / height, 0.5, 4000);
  applyIslesPose(camera, pose);
  camera.updateMatrixWorld();
  const spots = new Map<string, IslesLabelSpot>();
  for (const target of targets) {
    const at = drawnPoint(target).project(camera);
    spots.set(target.key, {
      key: target.key,
      x: ((at.x + 1) / 2) * width,
      y: ((1 - at.y) / 2) * height,
      front: at.z > -1 && at.z < 1,
    });
  }
  // What stands behind the room found is out of sight, as the layer hides
  // it (useIslesAim.ts `behindOpen`).
  const buildings = islesBuildings(layout);
  for (const target of targets)
    if (
      target.plot !== room.key &&
      islesBehind(buildings, pose, room.key, target)
    )
      spots.set(target.key, { ...spots.get(target.key)!, front: false });
  return { targets, spots, room, width, height, pose, scene };
}

test("a phone's close-up of a tower, set back for its free band, names every desk of the room it shows, and only then (port-54)", () => {
  const { targets, spots, room, width, height, pose } = phoneTowerCloseUp(
    new Array<string>(14).fill("shell"),
  );
  const plates = targets
    .filter((target) => target.kind === "desk" && target.plot === room.key)
    .map((target) => target.key);
  expect(plates).toHaveLength(14);
  const named = (focused: string | null) => {
    const shown = islesVisibleLabels(
      targets,
      spots,
      { width, height, distance: pose.distance },
      focused,
    );
    return plates.filter((key) => shown.has(key)).length;
  };
  expect(named(`house:${room.key}`)).toBe(14);
  // Not pressed or found: at this distance no desk is named.
  expect(named(null)).toBe(0);
});

test("a phone's close-up of a crowded tower names every desk and every agent, its done pins after the plates, leaning or compact (port-57)", () => {
  // TownControls' shape on 8807, its names synthetic: plates, agents at
  // work and done pins (wide, named), four desks a floor (port-64).
  const floors = [
    ["working:Ivory", "working:Designer", "done:Lead agent"],
    ["working:Oracle", "working:Reviewer", "working:Designer"],
    ["working:claude", "shell:Tab 26", "done:reviewer-3"],
    ["shell:Search notes here", "shell:Temrinal", "done:film"],
    ["working:world-3d-builder", "done:world-3d-judge"],
  ].flat();
  const { targets, spots, room, width, height, pose, scene } =
    phoneTowerCloseUp(floors.map((desk) => desk.split(":")[0]!));
  // Each desk and agent named as the floors give it.
  const nameOf = new Map(
    room.desks.map((desk, index) => [desk.key, floors[index]!.split(":")[1]!]),
  );
  const agentDesk = new Map(
    scene.agents.map((agent) => [agent.key, room.desks[agent.desk]?.key]),
  );
  const named = targets.map((target) =>
    target.plot !== room.key
      ? target
      : target.kind === "desk"
        ? { ...target, text: nameOf.get(target.item!)! }
        : target.kind === "agent"
          ? {
              ...target,
              text: nameOf.get(agentDesk.get(target.key.slice(6))!)!,
            }
          : target,
  );
  const fits = new Map<string, IslesLabelFit>();
  const shown = islesVisibleLabels(
    named,
    spots,
    { width, height, distance: pose.distance },
    `house:${room.key}`,
    undefined,
    fits,
  );
  const ours = named.filter(
    (target) =>
      target.plot === room.key &&
      (target.kind === "desk" || target.kind === "agent"),
  );
  // A plate on each desk where no agent sits, and every agent: 14.
  expect(ours).toHaveLength(14);
  expect(
    ours.filter((target) => !shown.has(target.key)).map((t) => t.text),
  ).toEqual([]);
  // Every done pin keeps its agent's name.
  const pins = ours.filter((target) => target.mark);
  expect(pins).toHaveLength(4);
  expect(
    pins.filter((pin) => !fits.get(pin.key)?.named).map((p) => p.text),
  ).toEqual([]);
});

test("close up, only the room looked at names its desks: no other room's plates stand over its facade or a place's sign (port-54, P1)", () => {
  const rooms = Array.from({ length: 8 }, () => ["shell", "shell", "shell"]);
  const { scene, office, layout } = sceneOf([{ name: "local", rooms }]);
  const home = layout.islands.find((island) => island.home)!;
  const beaches = islesBeaches(layout, scene.bridges);
  const byKey = new Map(layout.islands.map((island) => [island.key, island]));
  const targets = islesTargets({
    layout,
    scene,
    office,
    beaches,
    figures: placeFigures(scene.agents, byKey, beaches, scene.plots),
    shown: () => true,
  });
  for (const plot of home.plots.filter((one) => one.kind === "house")) {
    const pose = islesHousePose(home.x + plot.x, home.z + plot.z, 0, 0, 1.6);
    const camera = new PerspectiveCamera(ISLES_FOV, WIDTH / HEIGHT, 0.5, 4000);
    applyIslesPose(camera, pose);
    camera.updateMatrixWorld();
    const spots = new Map<string, IslesLabelSpot>();
    for (const target of targets) {
      const at = new Vector3(target.x, target.y, target.z).project(camera);
      spots.set(target.key, {
        key: target.key,
        x: ((at.x + 1) / 2) * WIDTH,
        y: ((1 - at.y) / 2) * HEIGHT,
        front: at.z > -1 && at.z < 1,
      });
    }
    const shown = islesVisibleLabels(targets, spots, {
      width: WIDTH,
      height: HEIGHT,
      distance: pose.distance,
      at: { x: pose.x, z: pose.z },
    });
    const plates = targets.filter(
      (target) => target.kind === "desk" && shown.has(target.key),
    );
    expect(plates.length).toBeGreaterThan(0);
    expect(new Set(plates.map((target) => target.plot))).toEqual(
      new Set([plot.key]),
    );
  }
});

test("a desktop's overview numbers each room it names as Herdr numbers it; a phone's names them alone until near (owner try 4, step 10)", () => {
  // As big as a real World: 17 rooms here, a second machine beside it, so
  // the overview reads its plates from afar.
  const rooms = Array.from({ length: 17 }, (_, n) =>
    Array.from({ length: (n % 3) + 1 }, () => "shell"),
  );
  const { scene, office, layout } = sceneOf([
    { name: "local", rooms },
    { name: "spare", rooms: [["shell"], ["shell"]] },
  ]);
  const beaches = islesBeaches(layout, scene.bridges);
  const byKey = new Map(layout.islands.map((island) => [island.key, island]));
  const targets = islesTargets({
    layout,
    scene,
    office,
    beaches,
    figures: placeFigures(scene.agents, byKey, beaches, scene.plots),
    shown: () => true,
  });
  const houses = targets.filter((target) => target.kind === "house");
  // Each plate carries its room's number, as Herdr numbers its workspace.
  expect(houses.map((house) => house.number)).toEqual(
    houses.map(
      (house) => office.rooms.find((room) => room.key === house.plot)!.order,
    ),
  );
  const look = (width: number, height: number, back = 1) => {
    const framed = islesFitInBand(
      islesLayoutBox(layout.islands),
      width,
      height,
      null,
    );
    const pose = { ...framed, distance: framed.distance * back };
    const camera = new PerspectiveCamera(ISLES_FOV, width / height, 0.5, 4000);
    applyIslesPose(camera, pose);
    camera.updateMatrixWorld();
    const spots = new Map<string, IslesLabelSpot>();
    for (const target of targets) {
      const at = new Vector3(target.x, target.y, target.z).project(camera);
      spots.set(target.key, {
        key: target.key,
        x: ((at.x + 1) / 2) * width,
        y: ((1 - at.y) / 2) * height,
        front: at.z > -1 && at.z < 1,
      });
    }
    const fits = new Map<string, IslesLabelFit>();
    const shown = islesVisibleLabels(
      targets,
      spots,
      { width, height, distance: pose.distance },
      null,
      undefined,
      fits,
    );
    const named = houses.filter((house) => shown.has(house.key));
    // From afar: names without their desks' dots.
    for (const house of named) expect(fits.get(house.key)!.plain).toBe(true);
    return named.map((house) => !fits.get(house.key)!.bare);
  };
  // Further out, as a real World's islands frame: the plates read from afar.
  const desktop = look(WIDTH, HEIGHT, 2);
  expect(desktop.length).toBeGreaterThan(5);
  // Nearly every one numbered; only where even that crowds a name alone.
  expect(desktop.filter(Boolean).length).toBeGreaterThanOrEqual(
    desktop.length - 1,
  );
  const phone = look(390, 844);
  expect(phone.length).toBeGreaterThan(0);
  expect(phone.some(Boolean)).toBe(false);
});

test("this machine's rooms stay named from afar while the bin's tray or a place is open, not only with nothing pressed (port-58)", () => {
  const rooms = Array.from({ length: 17 }, () => ["shell"]);
  const { scene, office, layout } = sceneOf([{ name: "local", rooms }]);
  const beaches = islesBeaches(layout, scene.bridges);
  const byKey = new Map(layout.islands.map((island) => [island.key, island]));
  const targets = islesTargets({
    layout,
    scene,
    office,
    beaches,
    figures: placeFigures(scene.agents, byKey, beaches, scene.plots),
    shown: () => true,
  });
  const [width, height] = [1440, 900];
  const framed = islesFitInBand(
    islesLayoutBox(layout.islands),
    width,
    height,
    null,
  );
  const pose = { ...framed, distance: framed.distance * 2 };
  const camera = new PerspectiveCamera(ISLES_FOV, width / height, 0.5, 4000);
  applyIslesPose(camera, pose);
  camera.updateMatrixWorld();
  const spots = new Map<string, IslesLabelSpot>();
  for (const target of targets) {
    const at = new Vector3(target.x, target.y, target.z).project(camera);
    spots.set(target.key, {
      key: target.key,
      x: ((at.x + 1) / 2) * width,
      y: ((1 - at.y) / 2) * height,
      front: at.z > -1 && at.z < 1,
    });
  }
  const houses = (focused: string | null) => {
    const shown = islesVisibleLabels(
      targets,
      spots,
      { width, height, distance: pose.distance },
      focused,
    );
    return targets
      .filter((target) => target.kind === "house" && shown.has(target.key))
      .map((target) => target.key);
  };
  const first = houses(null);
  expect(first.length).toBeGreaterThan(0);
  // The Bus depot pressed (the bin's tray open): the same rooms named, but
  // for one its own label, placed first, may stand over.
  const depot = targets.find(
    (target) => target.kind === "place" && /depot/i.test(target.name),
  )!;
  const open = houses(depot.key);
  expect(open.every((key) => first.includes(key))).toBe(true);
  expect(open.length).toBeGreaterThanOrEqual(first.length - 1);
});

test("a one-island World's bin stop with an agent waiting is named at the overview, desktop and phone, whatever else stands at its gate (port-59)", async () => {
  const { islesBusRoute, islesStopSign } = await import("./islesBus");
  const { islesStopTargets } = await import("./islesTargets");
  // As the judge's 8821: 17 rooms on one island, agents asking at its
  // reception by the gate where the stop stands.
  const rooms = Array.from({ length: 17 }, (_, n) =>
    n % 4 === 0 ? ["blocked"] : ["working", "shell"],
  );
  const { scene, office, layout } = sceneOf([{ name: "local", rooms }]);
  const beaches = islesBeaches(layout, scene.bridges);
  const byKey = new Map(layout.islands.map((island) => [island.key, island]));
  // Its stop by the gate (its streets' stops are owner try 6, item 13).
  const stops = [
    ...islesBusRoute(layout, scene.bridges, beaches).stops.values(),
  ].filter((stop) => stop.gate);
  expect(stops).toHaveLength(1);
  const targets = [
    ...islesTargets({
      layout,
      scene,
      office,
      beaches,
      figures: placeFigures(scene.agents, byKey, beaches, scene.plots),
      shown: () => true,
      // Each room's + (IslesLayer.tsx), shown on those brought to.
      seat: () => ({ enabled: true, reason: null }),
    }),
    ...islesStopTargets(
      stops.map((stop) => ({ key: stop.key, at: islesStopSign(stop) })),
      new Map([[stops[0]!.key, 1]]),
    ),
  ];
  const stop = targets.find((target) => target.kind === "stop")!;
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    const framed = islesFitInBand(
      islesLayoutBox(layout.islands),
      width,
      height,
      null,
    );
    const camera = new PerspectiveCamera(ISLES_FOV, width / height, 0.5, 4000);
    applyIslesPose(camera, framed);
    camera.updateMatrixWorld();
    const spots = new Map<string, IslesLabelSpot>();
    for (const target of targets) {
      const at = new Vector3(target.x, target.y, target.z).project(camera);
      spots.set(target.key, {
        key: target.key,
        x: ((at.x + 1) / 2) * width,
        y: ((1 - at.y) / 2) * height,
        front: at.z > -1 && at.z < 1,
      });
    }
    const view = { width, height, distance: framed.distance };
    const fits = new Map<string, IslesLabelFit>();
    const shown = islesVisibleLabels(
      targets,
      spots,
      view,
      null,
      undefined,
      fits,
    );
    expect([width, shown.has(stop.key)]).toEqual([width, true]);
    // On a phone, its count badge, as small as reception's (port-61); on a
    // desktop, its name and count.
    const fit = fits.get(stop.key)!;
    const { width: wide } = islesLabelSize(
      stop,
      stop.text,
      fit.signed,
      fit.named,
      fit.plain,
    );
    expect([width, !!fit.plain, wide < 50]).toEqual(
      width < 600 ? [width, true, true] : [width, false, false],
    );
    // With a room open close up, the stop outside it names itself nowhere
    // among its chips (port-61); the room chosen but seen from afar, it
    // still does.
    const house = targets.find((target) => target.kind === "house")!;
    expect(
      islesVisibleLabels(targets, spots, view, house.key).has(stop.key),
    ).toBe(true);
    expect(
      islesVisibleLabels(
        targets,
        spots,
        { ...view, distance: 4 },
        house.key,
      ).has(stop.key),
    ).toBe(false);
    // A room brought to by a link (the preview's view=house:…), nothing
    // pressed: open close up while the camera looks at it (port-62), and
    // the stop named again once it looks elsewhere.
    const brought = islesSeatsAt(targets, new Set([house.plot!]));
    const close = { ...view, distance: 4 };
    expect(
      islesVisibleLabels(brought, spots, {
        ...close,
        at: { x: house.x, z: house.z },
      }).has(stop.key),
    ).toBe(false);
    expect(
      islesVisibleLabels(brought, spots, {
        ...close,
        at: { x: stop.x, z: stop.z },
      }).has(stop.key),
    ).toBe(true);
  }
});

test("a desktop overview's numbered room crowded past its name still shows its number, so Herdr's run reads through (port-60)", () => {
  const rooms = Array.from({ length: 17 }, () => ["idle"]);
  const { scene, office, layout } = sceneOf([{ name: "local", rooms }]);
  const beaches = islesBeaches(layout, scene.bridges);
  const byKey = new Map(layout.islands.map((island) => [island.key, island]));
  const targets = islesTargets({
    layout,
    scene,
    office,
    beaches,
    figures: placeFigures(scene.agents, byKey, beaches, scene.plots),
    shown: () => true,
  });
  const [width, height] = [1440, 900];
  const framed = islesFitInBand(
    islesLayoutBox(layout.islands),
    width,
    height,
    null,
  );
  // The overview, then from twice as far, where the plates read their
  // names alone (rankOf's far plates).
  for (const back of [1, 2]) {
    const pose = { ...framed, distance: framed.distance * back };
    const camera = new PerspectiveCamera(ISLES_FOV, width / height, 0.5, 4000);
    applyIslesPose(camera, pose);
    camera.updateMatrixWorld();
    const spots = new Map<string, IslesLabelSpot>();
    for (const target of targets) {
      const at = new Vector3(target.x, target.y, target.z).project(camera);
      spots.set(target.key, {
        key: target.key,
        x: ((at.x + 1) / 2) * width,
        y: ((1 - at.y) / 2) * height,
        front: at.z > -1 && at.z < 1,
      });
    }
    const view = { width, height, distance: pose.distance };
    const five = targets.find(
      (target) => target.kind === "house" && target.number === 5,
    )!;
    const fitsOf = (blocked: IslesScreenBox[]) => {
      const fits = new Map<string, IslesLabelFit>();
      const shown = islesVisibleLabels(
        targets,
        spots,
        view,
        null,
        undefined,
        fits,
        blocked,
      );
      return { shown, fit: fits.get(five.key) };
    };
    // With room: its number and name.
    const open = fitsOf([]);
    expect(open.shown.has(five.key)).toBe(true);
    expect(open.fit?.numeral).toBeUndefined();
    // Hemmed in left and right (as by a tower's pins and a bigger room's
    // plate), up and down its rows: its number alone, where it stands.
    const spot = spots.get(five.key)!;
    const hemmed = fitsOf([
      { x0: spot.x - 200, x1: spot.x - 20, y0: spot.y - 80, y1: spot.y + 40 },
      { x0: spot.x + 20, x1: spot.x + 200, y0: spot.y - 80, y1: spot.y + 40 },
    ]);
    expect(hemmed.shown.has(five.key)).toBe(true);
    expect(hemmed.fit).toMatchObject({ numeral: true, dx: 0, dy: 0 });
  }
});

test("on the island view a resting agent's calm pin (the lounge's \"z\") speaks only while it is hovered, as a building's name; one that needs you always speaks (owner try 6, item 11)", () => {
  const width = 1280;
  const height = 800;
  const distance =
    (0.5 * height) / (2 * 12 * Math.tan((ISLES_FOV * Math.PI) / 360));
  const one = (
    key: string,
    x: number,
    extra: Partial<IslesTarget> = {},
  ): IslesTarget => ({
    island: "home",
    radius: 2,
    y: 0,
    z: 0,
    key,
    kind: "agent",
    name: key,
    text: key,
    x,
    priority: 2,
    ...extra,
  });
  const targets = [
    one("agent:resting", 10, { mark: "idle" }),
    one("agent:stale", 20, { mark: "stale" }),
    one("agent:asks", 30, { mark: "ask" }),
  ];
  const spots = new Map(
    targets.map((target, n) => [
      target.key,
      { key: target.key, x: 200 + n * 200, y: 300, front: true },
    ]),
  );
  const shown = (hovered: string | null, focused: string | null = null) =>
    [
      ...islesVisibleLabels(
        targets,
        spots,
        { width, height, distance },
        focused,
        undefined,
        undefined,
        [],
        { hovered },
      ),
    ].sort();
  expect(shown(null)).toEqual(["agent:asks"]);
  expect(shown("agent:resting")).toEqual(["agent:asks", "agent:resting"]);
  expect(shown("agent:stale")).toEqual(["agent:asks", "agent:stale"]);
  // Chosen by the keyboard or a search, it is named.
  expect(shown(null, "agent:resting")).toContain("agent:resting");
});

test("on the island view only a hovered building is named, or the one someone hovered stands in; attention pins, a stop to drop on and the island's name still speak; inside a room names are as before, and a touch screen names a room once tapped (owner try 5, item 12; port-67, X20)", () => {
  const width = 1280;
  const height = 800;
  // Twelve screen pixels to a prototype unit: the houses read, no room
  // close up yet.
  const distance =
    (0.5 * height) / (2 * 12 * Math.tan((ISLES_FOV * Math.PI) / 360));
  const base = { island: "home", radius: 2, y: 0, z: 0 };
  const one = (
    key: string,
    kind: IslesTarget["kind"],
    x: number,
    extra: Partial<IslesTarget> = {},
  ): IslesTarget => ({
    ...base,
    key,
    kind,
    name: key,
    text: key,
    x,
    priority: 2,
    ...extra,
  });
  const targets = [
    one("island:home", "island", 0, { priority: 0 }),
    one("house:a", "house", 10, { plot: "a" }),
    one("house:b", "house", 20, { plot: "b" }),
    one("place:hall", "place", 30),
    one("agent:asks", "agent", 40, { plot: "b", mark: "ask" }),
    one("agent:works", "agent", 50, { plot: "a" }),
    one("stop:home#1", "stop", 60, { beacon: true }),
    one("stop:home#2", "stop", 70),
    one("pier:p", "pier", 80),
  ];
  const spots = new Map(
    targets.map((target, n) => [
      target.key,
      { key: target.key, x: 60 + n * 130, y: 300 + (n % 2) * 60, front: true },
    ]),
  );
  const view = { width, height, distance };
  const shown = (hovered: string | null, focused: string | null = null) =>
    [
      ...islesVisibleLabels(
        targets,
        spots,
        view,
        focused,
        undefined,
        undefined,
        [],
        { hovered },
      ),
    ].sort();
  const speaking = ["agent:asks", "island:home", "stop:home#1"];
  expect(shown(null)).toEqual(speaking);
  // A building hovered, or a place: it alone is named too.
  expect(shown("house:a")).toEqual([...speaking, "house:a"].sort());
  expect(shown("place:hall")).toEqual([...speaking, "place:hall"].sort());
  // Someone at a desk hovered names the room they are in.
  expect(shown("agent:asks")).toEqual([...speaking, "house:b"].sort());
  // What the keyboard or a search chose is named.
  expect(shown(null, "pier:p")).toContain("pier:p");
  // A room pressed is no longer the island view: names are as before.
  expect(shown(null, "house:a")).toEqual(
    expect.arrayContaining(["house:a", "house:b", "place:hall", "pier:p"]),
  );
  // From afar too, as the first view stands (port-65): no room's plate
  // until it is hovered, though its island is chosen.
  const far = { width, height, distance: distance * 4 };
  const afar = (hovered: string | null) =>
    islesVisibleLabels(targets, spots, far, null, undefined, undefined, [], {
      hovered,
    });
  expect(afar(null).has("house:a")).toBe(false);
  expect(afar(null).has("house:b")).toBe(false);
  expect(afar(null).has("island:home")).toBe(true);
  expect(afar("house:a").has("house:a")).toBe(true);
  // Zoomed in to street level by room a, nothing pressed: still the
  // island view, so neither room nor the hall is named until hovered
  // (port-67, X20).
  const street = { width, height, distance: distance / 2, at: { x: 10, z: 0 } };
  const atStreet = (hovered: string | null) =>
    islesVisibleLabels(targets, spots, street, null, undefined, undefined, [], {
      hovered,
    });
  for (const key of ["house:a", "house:b", "place:hall", "agent:works"])
    expect({ key, shown: atStreet(null).has(key) }).toEqual({
      key,
      shown: false,
    });
  expect(atStreet("house:b").has("house:b")).toBe(true);
  // A touch screen, which never hovers, names no room on the island view
  // (port-67, X20), but names the one tapped, as a press does.
  expect(shown(null)).toEqual(speaking);
  expect(shown(null, "house:b")).toEqual(expect.arrayContaining(["house:b"]));
});

test("with every roof off each building is named with nothing hovered, from as far as the rooms read and however near", () => {
  const height = 800;
  const at = (pixels: number) =>
    (0.5 * height) / (2 * pixels * Math.tan((ISLES_FOV * Math.PI) / 360));
  const one = (key: string, kind: IslesTarget["kind"], x: number) => ({
    key,
    kind,
    island: "home",
    name: key,
    text: key,
    x,
    y: 0,
    z: 0,
    radius: 2,
    priority: 2,
    plot: key,
    low: { y: 0, z: -1 },
  });
  const targets: IslesTarget[] = [
    one("house:a", "house", 0),
    one("place:hall", "place", 20),
  ];
  const spots = new Map(
    targets.map(({ key }, n) => [
      key,
      { key, x: 300 + n * 300, y: 300, front: true },
    ]),
  );
  const named = (pixels: number, roofless: boolean) => [
    ...islesVisibleLabels(
      targets,
      spots,
      { width: 1280, height, distance: at(pixels), roofless },
      null,
      undefined,
      undefined,
      [],
      { hovered: null },
    ),
  ];
  for (const pixels of [9.5, 20, 60]) {
    expect(named(pixels, true).sort()).toEqual(["house:a", "place:hall"]);
    expect(named(pixels, false)).toEqual([]);
  }
  expect(named(5, true)).toEqual([]);
});

test("from straight above a name stands under its chair, and stops short of the next row's screens in a shut office of smaller, closer desks", () => {
  // Forty pixels a metre, south down the screen.
  const project = (_x: number, _y: number, z: number) => ({ y: z * 40 });
  const seat = (key: string, z: number, size?: number) =>
    ({
      key,
      kind: "desk",
      plot: "room",
      x: 4,
      z,
      shape: {
        at: { x: 4, z },
        ...(size ? { size, floor: 0 } : {}),
        x0: 3.4,
        x1: 4.6,
        y0: 0,
        y1: 1.1,
        z0: z - 0.6,
        z1: z + 0.25,
      },
    }) as unknown as IslesTarget;
  const end = (targets: IslesTarget[], at = project) =>
    islesNameEnd(targets[0]!, islesRowsBelow(targets).get("a"), at);
  // The last row, and one with room to spare: whole under the chair.
  expect(end([seat("a", 6)])).toBeCloseTo(6.65 * 40 + 22, 6);
  expect(end([seat("a", 6), seat("b", 9)])).toBeCloseTo(6.65 * 40 + 22, 6);
  // Beside it is no next row.
  expect(islesRowsBelow([seat("a", 6), seat("b", 6)]).size).toBe(0);
  // Closer rows: down to the next one's desk, as large as it is drawn.
  const shut = [seat("a", 6, 0.6), seat("b", 7.2, 0.6)];
  expect(end(shut)).toBeCloseTo((7.2 - 0.36) * 40, 6);
  // So close, as in a real office, that the next desk reaches past the chair.
  expect(end([seat("a", 6, 0.96), seat("b", 6.77, 0.96)])).toBeCloseTo(
    (6.77 - 0.576) * 40,
    6,
  );
  // Turned half round, the next row is up the screen.
  const turned = (_x: number, _y: number, z: number) => ({ y: -z * 40 });
  expect(end(shut, turned)).toBeCloseTo(-6.39 * 40 + 22, 6);
  // Open, its desks are whole.
  setMakeRoom(
    Object.assign((spot: { x: number; z: number }) => spot, {
      floor: () => ({ x0: 0, x1: 9, z0: 0, z1: 9 }),
    }),
  );
  try {
    expect(end([shut[0]!])).toBeCloseTo(6.65 * 40 + 22, 6);
  } finally {
    setMakeRoom(null);
  }
});
