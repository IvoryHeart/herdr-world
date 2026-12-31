import { describe, expect, test } from "bun:test";
import {
  type BufferGeometry,
  type InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  PerspectiveCamera,
  Vector3,
} from "three";
import {
  type IslandLayout,
  type IslandPlot,
  islesTowerCells,
} from "../spatial/islands";
import { townLookFor } from "../spatial/look";
import { IslesActors } from "./islesActors";
import { islesHouse } from "./islesHouses";
import { islesOfficeDrawing } from "./islesOffice";
import type { IslesAgent, IslesPlotLook } from "./islesModel";
import {
  deskSpot,
  houseSize,
  ISLES_SEAT_FACE,
  islesJoinsLast,
  islesOfficePlan,
} from "./islesPlaces";

/*
 * Owner try 4: the desks turn round, so each agent sits with its back to
 * the street and its screen faces the viewer; the camera looks over its
 * shoulder at it.
 */

const plotOf = (kind: "house" | "tower", desks: number): IslandPlot => ({
  key: `room-${kind}-${desks}`,
  kind,
  floors: 1,
  desks,
  x: 2,
  z: -3,
});
const lookOf = (plot: IslandPlot): IslesPlotLook => ({
  key: plot.key,
  colour: null,
  grey: false,
  windows: Array.from({ length: plot.desks ?? 0 }, () => "working" as const),
  greyDesks: [],
  units: Array.from({ length: plot.desks ?? 0 }, (_, desk) => ({
    desk,
    light: "working" as const,
    grey: false,
    ended: false,
  })),
});

/** An office's floor as it stands open, in metres from its middle. */
const opened = (plot: IslandPlot, look = lookOf(plot)) =>
  islesOfficeDrawing(
    { key: "i", x: 0, z: 0, plots: [plot] } as unknown as IslandLayout,
    plot,
    look,
  ).draw();

/** The parts of a size, in metres (islesHouses.ts at half scale), by their centres. */
const partsSized = (
  parts: readonly BufferGeometry[],
  [w, h, d]: [number, number, number],
) =>
  parts
    .map((part) => {
      part.computeBoundingBox();
      const box = part.boundingBox!;
      return {
        size: box.getSize(new Vector3()),
        at: box.getCenter(new Vector3()),
      };
    })
    .filter(
      ({ size }) =>
        Math.abs(size.x - w) < 0.002 &&
        Math.abs(size.y - h) < 0.002 &&
        Math.abs(size.z - d) < 0.002,
    )
    .map(({ at }) => at);

describe("a room's desks face the street", () => {
  for (const [kind, desks] of [
    ["tower", 7],
    ["tower", 3],
    ["house", 1],
    ["house", 2],
    ["house", 4],
    ["house", 6],
  ] as const)
    test(`in ${kind === "tower" ? "an office" : "a house"} of ${desks}, each agent sits between the street and its desk, its back to the street, its monitor beyond it`, () => {
      const plot = plotOf(kind, desks);
      const parts =
        kind === "tower"
          ? { ...opened(plot), roof: [] }
          : islesHouse(plot, lookOf(plot), false);
      // The monitor (1.2 × 0.62 × 0.06) and the chair's back (0.44 ×
      // 0.5 × 0.08), in the prototype's units at half scale.
      const monitors = partsSized(parts.lit, [0.6, 0.31, 0.03]);
      const backs = partsSized(parts.lit, [0.22, 0.25, 0.04]);
      expect(monitors).toHaveLength(desks);
      expect(backs).toHaveLength(desks);
      const seats = Array.from({ length: desks }, (_, desk) => {
        const { seat } = deskSpot(plot, desk, desks);
        if (kind === "house") return seat;
        const { x, z } = islesOfficePlan(plot).seats[desk]!;
        return { ...seat, x, z };
      });
      // A column's desks, street first: its seats, monitors
      // and chair backs pair row by row.
      const street = (a: { z: number }, b: { z: number }) => b.z - a.z;
      const column = <T extends { x: number; y: number; z: number }>(
        all: readonly T[],
        at: { x: number; y: number },
      ) =>
        all
          .filter(
            (one) =>
              Math.abs(one.x - at.x) < 0.01 && Math.abs(one.y - at.y) < 0.8,
          )
          .sort(street);
      for (const seat of seats) {
        // Its back to the street (+z): it looks into the room.
        expect(seat.face).toBe(ISLES_SEAT_FACE);
        expect(Math.sin(seat.face)).toBe(-1);
        const row = column(seats, seat).indexOf(seat);
        const monitor = column(monitors, seat)[row]!;
        const back = column(backs, seat)[row]!;
        expect(monitor).toBeDefined();
        expect(back).toBeDefined();
        // Street, chair back, agent, monitor: the monitor beyond the agent,
        // the chair's back between the agent and the street.
        expect(monitor.z).toBeLessThan(seat.z - 0.3);
        expect(back.z).toBeGreaterThan(seat.z);
      }
      for (const part of [...parts.lit, ...parts.glow, ...parts.roof])
        part.dispose();
    });
});

const agent = (over: Partial<IslesAgent>): IslesAgent =>
  ({
    key: "a",
    island: "i",
    plot: "p",
    desk: 0,
    seat: 0,
    place: { kind: "desk", cue: null },
    status: "working",
    mark: null,
    grey: false,
    actionable: true,
    viewOnly: null,
    look: townLookFor("a"),
    ...over,
  }) as unknown as IslesAgent;

describe("an agent at its turned desk", () => {
  test("its lit screen stands between it and its monitor, facing it and the street", () => {
    const actors = new IslesActors(new MeshStandardMaterial());
    const plot = plotOf("house", 3);
    const { seat, window } = deskSpot(plot, 1, 3);
    actors.setLights([{ seat, window, light: "working", grey: false }]);
    const lights = actors.group.children.find(
      (child) =>
        (child as InstancedMesh).isInstancedMesh &&
        (child as InstancedMesh).count === 2,
    ) as InstancedMesh;
    const m = new Matrix4();
    lights.getMatrixAt(1, m);
    const screen = new Vector3().setFromMatrixPosition(m);
    // On its monitor's face: within its rim, just on the agent's side.
    const house = islesHouse(plot, lookOf(plot), false);
    const monitor = house.lit
      .map((part) => {
        part.computeBoundingBox();
        return part.boundingBox!;
      })
      .find(
        (box) =>
          Math.abs(box.max.x - box.min.x - 0.6) < 0.002 &&
          Math.abs(box.max.y - box.min.y - 0.31) < 0.002 &&
          box.containsPoint(
            new Vector3(
              seat.x,
              box.getCenter(new Vector3()).y,
              box.getCenter(new Vector3()).z,
            ),
          ) &&
          Math.abs(box.min.y - seat.y) < 0.8,
      )!;
    expect(monitor).toBeDefined();
    const scale = new Vector3().setFromMatrixScale(m);
    expect(screen.x).toBeCloseTo(seat.x, 5);
    expect(screen.y - scale.y / 2).toBeGreaterThanOrEqual(monitor.min.y);
    expect(screen.y + scale.y / 2).toBeLessThanOrEqual(monitor.max.y);
    expect(Math.abs(scale.x)).toBeLessThanOrEqual(
      monitor.max.x - monitor.min.x,
    );
    // In front of the monitor, between it and the agent (away from the street).
    expect(screen.z).toBeGreaterThan(monitor.max.z);
    expect(screen.z).toBeLessThan(seat.z);
    expect(screen.z - monitor.max.z).toBeLessThan(0.03);
    // Its status (the face's top 42 of 64 rows, islesScreens.ts) stands over
    // the seated agent's head: a bean's head, its middle 0.515 m over its
    // seat, 0.107 m to its top (islesBean.ts), so the agent never hides it
    // (port-54).
    actors.setFigures([
      { agent: agent({}), spot: seat, seated: true, enclosed: false },
    ]);
    const head = new Vector3();
    const heads = actors.group.getObjectByName(
      "isles-figure-head",
    ) as InstancedMesh;
    heads.getMatrixAt(0, m);
    head.setFromMatrixPosition(m);
    expect(head.y).toBeGreaterThan(seat.y + 0.4);
    const band = screen.y + scale.y / 2 - (42 / 64) * scale.y;
    expect(band).toBeGreaterThan(head.y + 0.107);
    for (const part of [...house.lit, ...house.glow, ...house.roof])
      part.dispose();
    actors.dispose();
  });

  test("behind a house's roof, it becomes a close-up once the roof lifts close up", () => {
    const actors = new IslesActors(new MeshStandardMaterial());
    actors.setFigures([
      {
        agent: agent({}),
        spot: { x: 0, y: 0, z: 0, face: ISLES_SEAT_FACE },
        seated: true,
        enclosed: true,
      },
    ]);
    const camera = new PerspectiveCamera(40, 1, 0.1, 100);
    camera.position.set(0, 2, 2);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    actors.openHouses(false);
    actors.frame(camera, 900, 40);
    expect(actors.closeupCount).toBe(0);
    actors.openHouses(true);
    actors.frame(camera, 900, 40);
    expect(actors.closeupCount).toBe(1);
    actors.dispose();
  });
});

describe("a tab's panes read as one desk (port-55)", () => {
  test("its next pane on the same row joins the one before it; a new tab or row does not; in an office nothing joins, a tab one desk already (port-66)", () => {
    const house = { kind: "house" as const };
    const office = { kind: "tower" as const };
    expect(
      [0, 1, 2, 3].map((i) => islesJoinsLast(house, [0, 0, 1, 1], i)),
    ).toEqual([false, true, false, true]);
    // A house gives a tab of two or three a row of its own (port-58): its
    // third pane joins too, and a tab after a lone desk starts a new row,
    // so billing's agent and its two shells are one desk.
    expect([0, 1, 2].map((i) => islesJoinsLast(house, [0, 0, 0], i))).toEqual([
      false,
      true,
      true,
    ]);
    expect(
      [0, 1, 2, 3, 4].map((i) => islesJoinsLast(house, [0, 1, 1, 1, 2], i)),
    ).toEqual([false, false, true, true, false]);
    expect([0, 1, 2].map((i) => islesJoinsLast(house, [0, 1, 1], i))).toEqual([
      false,
      false,
      true,
    ]);
    // An office's tab is one desk, its panes its monitors (port-66, X16).
    expect(
      [0, 1, 2, 3, 4].map((i) => islesJoinsLast(office, [0, 0, 0, 0, 0], i)),
    ).toEqual([false, false, false, false, false]);
    expect(islesJoinsLast(house, [0], 0)).toBe(false);
  });

  test("a house's tab of three sits in one row of its own, side by side inside its walls (port-58)", () => {
    const tabs = [0, 1, 1, 1, 2];
    const plot = { ...plotOf("house", tabs.length), rows: 3 };
    const seats = tabs.map((_, desk) => deskSpot(plot, desk, tabs).seat);
    const [auth, a, b, c, rate] = seats as [
      (typeof seats)[0],
      (typeof seats)[0],
      (typeof seats)[0],
      (typeof seats)[0],
      (typeof seats)[0],
    ];
    // Billing's three: one row, evenly along it, between auth's and rate-limit's.
    expect(new Set([a.z, b.z, c.z]).size).toBe(1);
    expect(b.x - a.x).toBeCloseTo(c.x - b.x, 5);
    expect(auth.z).toBeGreaterThan(a.z);
    expect(rate.z).toBeLessThan(a.z);
    const { w } = houseSize(plot);
    for (const seat of seats)
      expect(Math.abs(seat.x - plot.x) + 0.34).toBeLessThan(w / 2);
  });

  test("in an open office a tab's two panes are one wider desk top with two whole monitors side by side; two tabs' are two desks (port-66, X16)", () => {
    const parts = (tabs: number[]) => {
      const plot = {
        ...plotOf("tower", tabs.length),
        cells: islesTowerCells(tabs, []).cells,
      };
      const built = opened(plot, {
        ...lookOf(plot),
        units: tabs.map((desk) => ({
          desk,
          light: "working" as const,
          grey: false,
          ended: false,
        })),
      });
      const boxes = built.lit.map((part) => {
        part.computeBoundingBox();
        return part.boundingBox!.getSize(new Vector3());
      });
      // A desk top is 0.04 m thick and 0.33 m deep; a monitor 0.31 m
      // tall and 0.03 m deep (islesHouses.ts, at half scale).
      const near = (a: number, b: number) => Math.abs(a - b) < 0.002;
      return {
        tops: boxes.filter((b) => near(b.y, 0.04) && near(b.z, 0.33)),
        monitors: boxes.filter((b) => near(b.y, 0.31) && near(b.z, 0.03)),
      };
    };
    const shared = parts([0, 0, 1, 2, 3, 4, 5]);
    const apart = parts([0, 1, 2, 3, 4, 5, 6]);
    // Six desks for six tabs, seven for seven; a monitor a pane each.
    expect(shared.tops).toHaveLength(6);
    expect(apart.tops).toHaveLength(7);
    expect(shared.monitors).toHaveLength(7);
    expect(apart.monitors).toHaveLength(7);
    // Tab 0's desk is wide enough for both its monitors, and neither is
    // smaller than a lone tab's.
    const whole = Math.max(...apart.monitors.map((m) => m.x));
    expect(Math.min(...shared.monitors.map((m) => m.x))).toBeCloseTo(whole, 5);
    expect(Math.max(...shared.tops.map((t) => t.x))).toBeGreaterThanOrEqual(
      2 * whole,
    );
  });

  for (const kind of ["house"] as const)
    test(`in a ${kind}, the desk tops of one tab's two panes are joined across the gap; two tabs' are not`, () => {
      const plot = plotOf(kind, 3);
      const look = (tabs: number[]) => ({
        ...lookOf(plot),
        units: tabs.map((desk) => ({
          desk,
          light: "working" as const,
          grey: false,
          ended: false,
        })),
      });
      const seats = [0, 1].map((desk) => deskSpot(plot, desk, 3).seat);
      const middle = (seats[0]!.x + seats[1]!.x) / 2;
      const joins = (tabs: number[]) => {
        const parts = islesHouse(plot, look(tabs), false);
        // A desk top is 0.04 m thick and 0.33 m deep; the join stands
        // between the two desks, the desks' tops at its ends.
        return parts.lit.some((part) => {
          part.computeBoundingBox();
          const box = part.boundingBox!;
          const size = box.getSize(new Vector3());
          const at = box.getCenter(new Vector3());
          return (
            Math.abs(size.y - 0.04) < 0.002 &&
            Math.abs(size.z - 0.33) < 0.002 &&
            Math.abs(at.x - middle) < 0.01 &&
            box.min.x > Math.min(seats[0]!.x, seats[1]!.x) &&
            box.max.x < Math.max(seats[0]!.x, seats[1]!.x)
          );
        });
      };
      expect(joins([0, 0, 1])).toBe(true);
      expect(joins([0, 1, 2])).toBe(false);
    });
});
