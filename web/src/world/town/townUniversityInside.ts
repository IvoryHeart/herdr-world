/**
 * The University's inside (openspec agent-university D1, D3, D4, D13): its
 * shape for Places that open in place, the Hiring hall's spots and the
 * colleges' floors as world-pixel boxes; townUniversityInsidePaint.ts paints
 * them. Pure: what each spot or floor shows comes from
 * TownUniversityInPlace.tsx, which takes it from the published World object
 * and the saved profiles.
 */

import { PROFILE_LIMITS } from "../../../../shared/agentProfile";
import {
  TOWN_IN_PLACE_DENSITY as D,
  type TownBox,
  type TownInPlaceShape,
} from "./townInPlace";
import { TOWN_TILE as T, type TownPoint } from "./townLayout";
import {
  TOWN_UNIVERSITY_WIDTH,
  TOWN_UNIVERSITY_YARD_ROWS,
  type TownUniversityLot,
} from "./townUniversityLot";

/** The roof's slate rows above the hall that stay as the wall fades. */
const EAVE = 34;
/** The plinth below the hall. */
const PLINTH = 6;
/** A paging arrow at each end of the row. */
const ARROW = 10;
/**
 * A hall agent, a seated student and a walking agent: the close-up character
 * at Town's size, one close-up art pixel to each of the inside's art pixels.
 * The spec-stage hall stands its agents at this size against the hall
 * (about a quarter of its height), so the room, not the agents, frames them.
 */
export const TOWN_UNIVERSITY_WALKER = { w: 14, h: 20 } as const;
const TOWN_UNIVERSITY_AGENT = TOWN_UNIVERSITY_WALKER;
/**
 * A college floor, laid out on the spec-stage design's plan (openspec
 * agent-university screens, docs/design/town-university/prototype.html):
 * PLAN units across the building's width and down a floor, rooms and lift
 * at the same plan positions. Only an installed harness has a floor; the
 * ones that are not installed share one boarded band below the floors,
 * Other harnesses.
 */
export const PLAN = { w: 280, h: 96, boarded: 44 } as const;
const FLOOR = 88;
const NARROW = 40;
/** Library, Laboratory and Lecture hall across the plan, and the lift. */
const PLAN_ROOMS = [
  [6, 90],
  [94, 176],
  [180, 248],
] as const;
export const PLAN_LIFT = [252, 274] as const;
/** Rooms stand between the stone band at the top and the floor's band. */
export const PLAN_ROOM_Y = [6, 88] as const;
/** The Lecture hall's seats: two benches of three (plan x of each centre). */
export const PLAN_SEATS = [192, 209, 226] as const;
export const PLAN_BENCHES = [66, 76] as const;
/** Seats a floor shows; more students are still in its Lecture hall card. */
export const TOWN_UNIVERSITY_SEATS = PLAN_SEATS.length * PLAN_BENCHES.length;
/**
 * The roof and clock tower that rise on top of the floors: the spec-stage
 * crown's slate roof with dormers and its tower with clock and spire, at the
 * spec-stage proportions: PLAN_CROWN plan units down for PLAN.w across.
 */
export const PLAN_CROWN = 210;
const ROOF = 192;
/** Room the camera keeps right of a college's floor for its docked card. */
const DOCK = 8 * T;
/** Spots in the hall's row per page, the + New agent spot included. */
export const TOWN_UNIVERSITY_SPOTS = { wide: 6, phone: 3 } as const;

/**
 * At the profile limit, + New agent and Enrol stay in place and say this
 * when pressed: the limit and what to do.
 */
export const TOWN_UNIVERSITY_FULL = `${PROFILE_LIMITS.profiles} of ${PROFILE_LIMITS.profiles} saved agents. Remove one from its diploma to add another`;

/**
 * The building's box (its house rows, without the tower).
 * @internal Exported for tests.
 */
export function townUniversityBox(lot: TownUniversityLot): TownBox {
  return {
    x0: lot.x * T,
    y0: lot.y * T,
    x1: (lot.x + TOWN_UNIVERSITY_WIDTH) * T,
    y1: lot.yardY * T,
  };
}

/** The gate on the pavement, where a hired agent steps into Town's walk. */
export function townUniversityGate(lot: TownUniversityLot): TownPoint {
  return {
    x: (lot.x + TOWN_UNIVERSITY_WIDTH / 2) * T,
    y: (lot.yardY + TOWN_UNIVERSITY_YARD_ROWS) * T - 4,
  };
}

/**
 * The hall behind the front wall, between the eave and the plinth.
 * @internal Exported for tests.
 */
export function townUniversityHall(box: TownBox): TownBox {
  return {
    x0: box.x0 + 4,
    y0: box.y0 + EAVE,
    x1: box.x1 - 4,
    y1: box.y1 - PLINTH,
  };
}

/**
 * The colleges' tower: one floor per harness installed on the host, bottom
 * up in the order World publishes them, and whether a Not installed band
 * sits below the floors (some harness World lists is not installed there).
 */
export type TownUniversityTower = {
  floors: readonly string[];
  others: boolean;
};

/**
 * How tall the colleges stand: the installed harnesses' floors and, when
 * any harness is not installed, the Not installed band, under their roof.
 * @internal Exported for tests.
 */
export function townUniversityRise(tower: TownUniversityTower) {
  return ROOF + tower.floors.length * FLOOR + (tower.others ? NARROW : 0);
}

/**
 * The University's shape for Places that open in place. Opened on a
 * college, the second level frames that college's floor with room on its
 * right for its docked card (a sheet on a phone, so no room there).
 */
export function townUniversityShape(
  lot: TownUniversityLot,
  tower: TownUniversityTower,
  phone = false,
): TownInPlaceShape {
  const box = townUniversityBox(lot);
  const rise = townUniversityRise(tower);
  const upper = { x0: box.x0, y0: box.y0 - rise, x1: box.x1, y1: box.y0 };
  return {
    box,
    wall: townUniversityHall(box),
    keep: null,
    rise,
    artPixel: 1 / D,
    door: townUniversityGate(lot),
    focus(target) {
      const floor = townUniversityFloors(upper, tower).floors.find(
        (each) => each.harness === target,
      );
      if (!floor) return null;
      return phone ? floor.box : { ...floor.box, x1: floor.box.x1 + DOCK };
    },
  };
}

/** One art pixel's grid: a plan edge lands on a whole art pixel. */
export const snap = (value: number) => Math.round(value * D) / D;

/** Where plan units fall in a box: plan x0..x1 and y0..y1 across it. */
export type Plan = { x(at: number): number; y(at: number): number };

export function plan(
  box: TownBox,
  [px0, px1]: readonly [number, number],
  [py0, py1]: readonly [number, number],
): Plan {
  const sx = (box.x1 - box.x0) / (px1 - px0);
  const sy = (box.y1 - box.y0) / (py1 - py0);
  return {
    x: (at) => snap(box.x0 + (at - px0) * sx),
    y: (at) => snap(box.y0 + (at - py0) * sy),
  };
}

export type TownUniversityHallBox = {
  hall: TownBox;
  /** The lift at the right end: Set up agents. */
  lift: TownBox;
  /** One per spot left to right: the agent (or + New agent) and its cell. */
  spots: { agent: TownBox; cell: TownBox }[];
  previous: TownBox;
  next: TownBox;
  /** The hall's doors on its front edge. */
  doors: TownPoint;
};

/** The hall's row of `count` spots, its arrows and its lift. */
export function townUniversityHallBoxes(
  hall: TownBox,
  count: number,
): TownUniversityHallBox {
  // The hall is the plan's floor without its stone: x 6..274, y 6..88;
  // the lift stands behind the partition at the plan's right end.
  const at = plan(hall, [6, 274], PLAN_ROOM_Y);
  const lift = {
    x0: at.x(PLAN_LIFT[0] - 4),
    y0: hall.y0,
    x1: hall.x1,
    y1: hall.y1,
  };
  const x0 = hall.x0 + ARROW + 2;
  const x1 = lift.x0 - ARROW - 2;
  const each = (x1 - x0) / Math.max(1, count);
  const top = hall.y0 + 12;
  const spots = Array.from({ length: count }, (_, i) => {
    const cx = x0 + each * (i + 0.5);
    return {
      agent: {
        x0: cx - TOWN_UNIVERSITY_AGENT.w / 2,
        y0: hall.y1 - 4 - TOWN_UNIVERSITY_AGENT.h,
        x1: cx + TOWN_UNIVERSITY_AGENT.w / 2,
        y1: hall.y1 - 4,
      },
      cell: {
        x0: x0 + each * i,
        y0: top,
        x1: x0 + each * (i + 1),
        y1: hall.y1,
      },
    };
  });
  const arrowY = hall.y1 - 4 - TOWN_UNIVERSITY_AGENT.h / 2;
  const arrow = (left: number) => ({
    x0: left,
    y0: arrowY - 8,
    x1: left + ARROW,
    y1: arrowY + 8,
  });
  return {
    hall,
    lift,
    spots,
    previous: arrow(hall.x0 + 1),
    next: arrow(lift.x0 - ARROW - 1),
    doors: { x: (hall.x0 + hall.x1) / 2, y: hall.y1 },
  };
}

/** One page of the hall's row: which items show, and the arrows. */
export function townUniversityPage<T>(
  items: readonly T[],
  page: number,
  per: number,
) {
  const pages = Math.max(1, Math.ceil(items.length / per));
  const at = Math.min(Math.max(0, page), pages - 1);
  return {
    page: at,
    pages,
    shown: items.slice(at * per, at * per + per),
    previous: at > 0,
    next: at < pages - 1,
  };
}

type TownUniversityFloorBox = {
  harness: string;
  box: TownBox;
  /** Its band: the stone band along the floor's front edge, left of the lift. */
  plaque: TownBox;
  /** Library, Laboratory, Lecture hall, left to right. */
  rooms: [TownBox, TownBox, TownBox];
};

export type TownUniversityFloorsBox = {
  /** Bottom up: the first installed college above the band first. */
  floors: TownUniversityFloorBox[];
  /**
   * Other harnesses: one boarded band right above the hall, below the
   * floors, for every harness that is not installed; none when all are.
   */
  others: { box: TownBox; plaque: TownBox } | null;
  lift: TownBox;
  roof: TownBox;
};

/** The colleges' floors in the second level's box, bottom up. */
export function townUniversityFloors(
  upper: TownBox,
  tower: TownUniversityTower,
): TownUniversityFloorsBox {
  const floors: TownUniversityFloorBox[] = [];
  let y1 = upper.y1;
  const { x0, x1 } = upper;
  const across = plan(upper, [0, PLAN.w], [0, 1]);
  const lift = {
    x0: across.x(PLAN_LIFT[0]),
    y0: upper.y0 + ROOF,
    x1: across.x(PLAN_LIFT[1]),
    y1: upper.y1,
  };
  let others: TownUniversityFloorsBox["others"] = null;
  if (tower.others) {
    const y0 = y1 - NARROW;
    const box = { x0, y0, x1, y1 };
    others = { box, plaque: { x0: across.x(6), y0, x1: lift.x0, y1 } };
    y1 = y0;
  }
  for (const harness of tower.floors) {
    const y0 = y1 - FLOOR;
    const box = { x0, y0, x1, y1 };
    const at = plan(box, [0, PLAN.w], [0, PLAN.h]);
    const plaque = { x0: at.x(6), y0: at.y(PLAN_ROOM_Y[1]), x1: lift.x0, y1 };
    const rooms = PLAN_ROOMS.map(([left, right]) => ({
      x0: at.x(left),
      y0: at.y(PLAN_ROOM_Y[0]),
      x1: at.x(right),
      y1: at.y(PLAN_ROOM_Y[1]),
    })) as [TownBox, TownBox, TownBox];
    floors.push({ harness, box, plaque, rooms });
    y1 = y0;
  }
  return {
    floors,
    others,
    lift,
    roof: { x0: upper.x0, y0: upper.y0, x1: upper.x1, y1: upper.y0 + ROOF },
  };
}

/**
 * The Lecture hall's seats in a floor's box, back bench first, left to
 * right: where each student sits as its close-up (Town's size), the box
 * its name tag and Diploma control stand over.
 */
export function townUniversitySeats(floor: TownBox): TownBox[] {
  const at = plan(floor, [0, PLAN.w], [0, PLAN.h]);
  return PLAN_BENCHES.flatMap((bench) =>
    PLAN_SEATS.map((centre) => {
      const x = at.x(centre) - TOWN_UNIVERSITY_WALKER.w / 2;
      const bottom = at.y(bench + 3);
      return {
        x0: x,
        y0: bottom - TOWN_UNIVERSITY_WALKER.h,
        x1: x + TOWN_UNIVERSITY_WALKER.w,
        y1: bottom,
      };
    }),
  );
}

/**
 * Where a floor's Enrol stands: always at the lectern beside the benches, on
 * every floor, wide or phone, however many students there are. Seats hold
 * students only; students beyond the seats are all in the Lecture hall's card.
 */
export function townUniversityEnrolBox(floor: TownBox): TownBox {
  return townUniversityLectern(floor);
}

function townUniversityLectern(floor: TownBox): TownBox {
  // The lectern's floor right of the benches, from the back bench's heads
  // to the front bench's feet.
  const at = plan(floor, [0, PLAN.w], [0, PLAN.h]);
  const seat = townUniversitySeats(floor);
  return {
    x0: seat[PLAN_SEATS.length - 1]!.x1,
    y0: seat[0]!.y0,
    x1: at.x(PLAN_ROOMS[2][1]),
    y1: at.y(PLAN_BENCHES[1] + 3),
  };
}

export function townUniversityWalk(
  from: TownBox,
  doors: TownPoint,
  gate: TownPoint,
): { from: TownPoint; turn: TownPoint; to: TownPoint } {
  const start = {
    x: (from.x0 + from.x1) / 2 - TOWN_UNIVERSITY_WALKER.w / 2,
    y: from.y1 - TOWN_UNIVERSITY_WALKER.h,
  };
  const x = doors.x - TOWN_UNIVERSITY_WALKER.w / 2;
  return {
    from: start,
    turn: { x, y: start.y },
    to: { x, y: gate.y - TOWN_UNIVERSITY_WALKER.h },
  };
}
