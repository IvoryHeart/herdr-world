import { describe, expect, test } from "bun:test";
import { townInPlaceUpper } from "./townInPlaceBox";
import {
  apartmentsDayLabel as townApartmentsDayLabel,
  apartmentsFloorText as townApartmentsFloorText,
  apartmentsQuery as townApartmentsQuery,
  apartmentsTarget as townApartmentsTarget,
} from "../places/apartments/useApartmentsInPlace";
import { townApartmentsSectionCounts } from "./TownApartmentsInPlace";
import {
  TOWN_APARTMENTS_FLOOR,
  TOWN_APARTMENTS_WALKER,
  townApartmentsBlocks,
  townApartmentsFlats,
  townApartmentsLobby,
  townApartmentsShape,
  townApartmentsUpper,
  townApartmentsWalk,
} from "./townApartmentsInside";

/** The building's box as Town lays it out: a roof row over 96 px of wall. */
const BOX = { x0: 0, y0: 0, x1: 128, y1: 112 };
const DOOR = { x: 64, y: 108 };
const shape = townApartmentsShape(BOX, DOOR);
const wall = shape.wall!;

describe("Apartments inside Town", () => {
  test("the wall below the roof holds the block plates, two floors and the lobby", () => {
    expect(shape.wall).toEqual({ x0: 0, y0: 16, x1: 128, y1: 112 });
    // A block's directory plate and six older floors rise above the roof.
    expect(shape.rise).toBe(12 + 6 * TOWN_APARTMENTS_FLOOR);
    const lobby = townApartmentsLobby(wall, DOOR);
    expect(lobby.box).toEqual({ x0: 0, y0: 88, x1: 128, y1: 112 });
    // The concierge's desk and the board sit either side of the door.
    expect(lobby.concierge.x1).toBeLessThan(DOOR.x);
    expect(lobby.board.x0).toBeGreaterThan(DOOR.x);
  });

  test("blocks share the wall; the newest day is the top floor, the one before below it (owner try 6, item 9)", () => {
    const { blocks, flats } = townApartmentsBlocks(wall, 4);
    expect(blocks).toHaveLength(4);
    expect(flats).toBe(1);
    expect(blocks.map((block) => [block.box.x0, block.box.x1])).toEqual([
      [0, 32],
      [32, 64],
      [64, 96],
      [96, 128],
    ]);
    const [newest, before] = blocks[0]!.floors;
    expect(newest!.box).toEqual({ x0: 0, y0: 28, x1: 32, y1: 58 });
    expect(before!.box).toEqual({ x0: 0, y0: 58, x1: 32, y1: 88 });
    expect(blocks[0]!.plate).toEqual({ x0: 0, y0: 16, x1: 32, y1: 28 });
    // One block takes the whole wall: three flats a floor.
    const one = townApartmentsBlocks(wall, 1);
    expect(one.flats).toBe(3);
    expect(one.blocks[0]!.floors[0]!.flats).toHaveLength(3);
    for (const flat of one.blocks[0]!.floors[0]!.flats) {
      expect(flat.x1 - flat.x0).toBeGreaterThanOrEqual(
        TOWN_APARTMENTS_WALKER.w,
      );
      expect(flat.y1).toBe(58);
    }
  });

  test("a floor holds one to three flats by its width", () => {
    expect(townApartmentsFlats(10)).toBe(1);
    expect(townApartmentsFlats(32)).toBe(1);
    expect(townApartmentsFlats(64)).toBe(2);
    expect(townApartmentsFlats(128)).toBe(3);
    expect(townApartmentsFlats(1000)).toBe(3);
  });

  test("a block's older floors stack upward from the roof, the newest on top (owner try 6, item 9)", () => {
    const upper = townInPlaceUpper(shape);
    expect(upper).toEqual({ x0: 0, y0: -192, x1: 128, y1: 0 });
    const inside = townApartmentsUpper(upper!, 6);
    expect(inside.flats).toBe(3);
    expect(inside.floors.map((floor) => floor.box.y1)).toEqual([
      -150, -120, -90, -60, -30, 0,
    ]);
    // The directory runs along the plate at the top.
    expect(inside.directory.y0).toBeGreaterThan(inside.plate.y0);
    expect(inside.directory.y1).toBeLessThan(inside.plate.y1);
    expect(inside.floors[0]!.box.y0).toBe(inside.plate.y1);
  });

  test("floor plates name the day and how many more moved in than are shown", () => {
    const label = (day: string) =>
      townApartmentsDayLabel(day, "2026-11-27", "2026-11-26");
    expect(label("2026-11-27")).toBe("Today");
    expect(label("2026-11-26")).toBe("Yesterday");
    expect(label("2026-11-20")).toBe("Fri 20 Nov");
    expect(townApartmentsFloorText("Today", 28, 3)).toBe(
      "Today · 28 moved in · +25 more",
    );
    expect(townApartmentsFloorText("Yesterday", 2, 2)).toBe(
      "Yesterday · 2 moved in",
    );
  });

  test("a resumed resident walks from its bed along the floor to the door", () => {
    const flat = { x0: 2, y0: 72, x1: 30, y1: 88 };
    const walk = townApartmentsWalk(flat, DOOR);
    expect(walk.from).toEqual({ x: 9, y: 68 });
    expect(walk.turn).toEqual({ x: 57, y: 68 });
    expect(walk.to).toEqual({ x: 57, y: 88 });
  });

  test("the level-2 target names a block, its page and a resident; anything else is none", () => {
    expect(townApartmentsTarget(null)).toBeNull();
    expect(townApartmentsTarget("not json")).toBeNull();
    expect(townApartmentsTarget("{}")).toBeNull();
    expect(townApartmentsTarget('{"h":3}')).toBeNull();
    expect(townApartmentsTarget('{"h":null}')).toEqual({ h: null });
    expect(townApartmentsTarget('{"h":"codex","p":2,"r":"r1"}')).toEqual({
      h: "codex",
      p: 2,
      r: "r1",
    });
    expect(townApartmentsTarget('{"h":"codex","p":-1}')).toEqual({
      h: "codex",
    });
  });

  test("the lobby asks for every block's floors; a block asks for its page or a resident's", () => {
    expect(townApartmentsQuery(null, 1)).toEqual({ flats: 1 });
    // Each level asks for the flats it draws: the service's pick fills them.
    expect(townApartmentsQuery({ h: "claude" }, 3)).toEqual({
      harness: "claude",
      flats: 3,
    });
    expect(townApartmentsQuery({ h: null, p: 1, r: "r9" }, 2)).toEqual({
      harness: null,
      page: 1,
      resident: "r9",
      flats: 2,
    });
  });

  test("a host's section asks only for its connections' residents and shows its own counts", () => {
    expect(townApartmentsQuery(null, 2, ["box", "box-core"])).toEqual({
      flats: 2,
      connections: ["box", "box-core"],
    });
    expect(townApartmentsQuery({ h: "pi" }, 3, ["box"])).toEqual({
      harness: "pi",
      flats: 3,
      connections: ["box"],
    });
    const counts = (total: number) => ({
      total,
      today: 0,
      yesterday: 0,
      away: 0,
      harnesses: [],
    });
    const census = { ...counts(5), hosts: { "ssh:box": counts(1) } };
    // One host: the whole census, as before sections.
    expect(townApartmentsSectionCounts(census, 1, "local")).toBe(census);
    expect(townApartmentsSectionCounts(census, 2, "ssh:box")).toEqual(
      counts(1),
    );
    // A host World has no counts for yet shows none, never another's.
    expect(townApartmentsSectionCounts(census, 2, "ssh:other")).toBeNull();
    expect(townApartmentsSectionCounts(census, 2, null)).toBeNull();
  });
});
