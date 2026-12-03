/**
 * The University's inside (openspec agent-university D1, D3, D4, D13): its
 * shape for Places that open in place, the Hiring hall's spots and the
 * colleges' floors as world-pixel boxes, and their pictures. Pure: what each
 * spot or floor shows comes from TownUniversityInPlace.tsx, which takes it
 * from the published World object and the saved profiles.
 */

import { PROFILE_LIMITS } from "../../../../shared/agentProfile";
import {
  COLLEGE_HARNESSES,
  type CollegeHarness,
} from "../../../../shared/harnessColleges";
import { townCloseupFrame } from "./townCloseup";
import {
  TOWN_IN_PLACE_DENSITY as D,
  type TownBox,
  type TownInPlaceShape,
} from "./townInPlace";
import { TOWN_TILE as T, type TownPoint } from "./townLayout";
import type { TownLook } from "./townSprites";
import {
  TOWN_UNIVERSITY_WIDTH,
  TOWN_UNIVERSITY_YARD_ROWS,
  type TownUniversityLot,
} from "./townUniversityLot";

/** The roof's slate rows above the hall that stay as the wall fades. */
const EAVE = 34;
/** The plinth below the hall. */
const PLINTH = 6;
/** The lift shaft at the hall's and every floor's right end. */
const LIFT = 20;
/** A paging arrow at each end of the row. */
const ARROW = 10;
/** A hall agent: twice Town's size, as a close-up. */
const TOWN_UNIVERSITY_AGENT = { w: 28, h: 40 } as const;
/** A walking agent: Town's size. */
export const TOWN_UNIVERSITY_WALKER = { w: 14, h: 20 } as const;
/** A college floor; a not-installed floor is a narrow boarded one. */
const FLOOR = 40;
const NARROW = 18;
/** The plaque along a floor's front edge. */
const PLAQUE = 9;
/** The roof and clock tower that rise on top of the floors. */
const ROOF = 26;
/** Spots in the hall's row per page, the + New agent spot included. */
export const TOWN_UNIVERSITY_SPOTS = { wide: 6, phone: 3 } as const;

/** At the profile limit, + New agent and Enrol are disabled with this. */
export const TOWN_UNIVERSITY_FULL = `${PROFILE_LIMITS.profiles} saved agents is the limit; remove one first`;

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
 * How tall the colleges stand: the floors under their roof.
 * @internal Exported for tests.
 */
export function townUniversityRise(missing: ReadonlySet<CollegeHarness>) {
  return (
    ROOF +
    COLLEGE_HARNESSES.reduce(
      (sum, h) => sum + (missing.has(h) ? NARROW : FLOOR),
      0,
    )
  );
}

/** The University's shape for Places that open in place. */
export function townUniversityShape(
  lot: TownUniversityLot,
  missing: ReadonlySet<CollegeHarness>,
): TownInPlaceShape {
  const box = townUniversityBox(lot);
  return {
    box,
    wall: townUniversityHall(box),
    keep: null,
    rise: townUniversityRise(missing),
    artPixel: 1 / D,
    door: townUniversityGate(lot),
  };
}

export type TownUniversityHallBox = {
  hall: TownBox;
  /** The lift at the right end: Up to the colleges. */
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
  const lift = { x0: hall.x1 - LIFT, y0: hall.y0, x1: hall.x1, y1: hall.y1 };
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
  harness: CollegeHarness;
  box: TownBox;
  /** Along its front edge. */
  plaque: TownBox;
  /** Library, Laboratory, Lecture hall, left to right; none when narrow. */
  rooms: [TownBox, TownBox, TownBox] | null;
};

export type TownUniversityFloorsBox = {
  /** Bottom up: the first college above the hall first. */
  floors: TownUniversityFloorBox[];
  lift: TownBox;
  roof: TownBox;
};

/** The colleges' floors in the second level's box, bottom up. */
export function townUniversityFloors(
  upper: TownBox,
  missing: ReadonlySet<CollegeHarness>,
): TownUniversityFloorsBox {
  const floors: TownUniversityFloorBox[] = [];
  let y1 = upper.y1;
  const x0 = upper.x0 + 4;
  const x1 = upper.x1 - 4;
  const lift = { x0: x1 - LIFT, y0: upper.y0 + ROOF, x1, y1: upper.y1 };
  for (const harness of COLLEGE_HARNESSES) {
    const narrow = missing.has(harness);
    const y0 = y1 - (narrow ? NARROW : FLOOR);
    const plaque = { x0, y0: y1 - PLAQUE, x1: lift.x0, y1 };
    let rooms: TownUniversityFloorBox["rooms"] = null;
    if (!narrow) {
      const w = (lift.x0 - x0) / 3;
      const room = (i: number) => ({
        x0: x0 + w * i + 1,
        y0: y0 + 3,
        x1: x0 + w * (i + 1) - 1,
        y1: plaque.y0 - 1,
      });
      rooms = [room(0), room(1), room(2)];
    }
    floors.push({ harness, box: { x0, y0, x1, y1 }, plaque, rooms });
    y1 = y0;
  }
  return {
    floors,
    lift,
    roof: { x0: upper.x0, y0: upper.y0, x1: upper.x1, y1: upper.y0 + ROOF },
  };
}

/** A hired agent's way out: from its spot (or the lift) to the gate. */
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

/** Each harness's light in the hall, under its agents. */
const HARNESS_LIGHT: Record<string, string> = {
  claude: "#e9a16b",
  codex: "#8fb6ff",
  kimi: "#b5a3ff",
  grok: "#d0d4dc",
  pi: "#8fe0b0",
  omp: "#f2d27a",
  muse: "#f29ac2",
  agy: "#7fd8e6",
};

const painter =
  (context: CanvasRenderingContext2D) =>
  (color: string, x: number, y: number, w: number, h: number) => {
    context.fillStyle = color;
    context.fillRect(x, y, w, h);
  };

/** A hall agent to draw: its look and harness, or the + New agent spot. */
export type TownUniversityHallAgent =
  | { look: TownLook; harness: string }
  | "new"
  | null;

/**
 * The Hiring hall: a plain floor with the lift at its right end, each agent
 * standing as its close-up on a light in its harness's colour, a dashed +
 * New agent spot ending the row. Nothing else competes with them.
 */
export function paintTownUniversityHall(
  context: CanvasRenderingContext2D,
  hall: TownUniversityHallBox,
  agents: readonly TownUniversityHallAgent[],
) {
  const paint = painter(context);
  const h = hall.hall;
  paint("#efe6d2", h.x0, h.y0, h.x1 - h.x0, h.y1 - h.y0);
  paint("#d9ccb0", h.x0, h.y0, h.x1 - h.x0, 2);
  // The floor: light boards in front.
  const floorY = h.y1 - 14;
  paint("#c9ad80", h.x0, floorY, h.x1 - h.x0, 14);
  for (let x = h.x0; x < h.x1; x += 12) paint("#b89a6c", x, floorY, 0.5, 14);
  paint("#a88a5c", h.x0, floorY, h.x1 - h.x0, 0.75);
  // The lift: a brass cage with its doors.
  const l = hall.lift;
  paint("#3a3226", l.x0, l.y0, l.x1 - l.x0, l.y1 - l.y0);
  paint("#c9a25a", l.x0 + 2, l.y0 + 10, l.x1 - l.x0 - 4, l.y1 - l.y0 - 12);
  paint("#7d6338", (l.x0 + l.x1) / 2 - 0.25, l.y0 + 10, 0.5, l.y1 - l.y0 - 12);
  for (let y = l.y0 + 12; y < l.y1 - 2; y += 3)
    paint("#a3833f", l.x0 + 3, y, l.x1 - l.x0 - 6, 0.5);
  paint("#ffd166", (l.x0 + l.x1) / 2 - 1.5, l.y0 + 4, 3, 3);
  agents.forEach((agent, index) => {
    const spot = hall.spots[index];
    if (!spot || !agent) return;
    const a = spot.agent;
    const cx = (a.x0 + a.x1) / 2;
    if (agent === "new") {
      context.strokeStyle = "#8a7a5c";
      context.lineWidth = 0.75;
      context.setLineDash([2, 1.5]);
      context.strokeRect(a.x0 + 2, a.y0 + 6, a.x1 - a.x0 - 4, a.y1 - a.y0 - 8);
      context.setLineDash([]);
      paint("#8a7a5c", cx - 4, a.y0 + 20, 8, 1.5);
      paint("#8a7a5c", cx - 0.75, a.y0 + 16.25, 1.5, 9);
      return;
    }
    const light = HARNESS_LIGHT[agent.harness] ?? "#e8dcc0";
    context.fillStyle = light;
    context.globalAlpha = 0.55;
    context.beginPath();
    context.ellipse(cx, a.y1 - 1, 14, 3.5, 0, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
    const frame = townCloseupFrame(agent.look, "down", 0, "stand", false);
    context.drawImage(frame, a.x0, a.y0, a.x1 - a.x0, a.y1 - a.y0);
  });
  // Paging arrows' painted plates (their controls are DOM).
  for (const arrow of [hall.previous, hall.next])
    paint("rgba(58,50,38,0.12)", arrow.x0, arrow.y0, arrow.x1 - arrow.x0, 16);
}

/** How a college's floor stands, from its readiness (D4). */
export type TownUniversityFloorState = "open" | "locked" | "missing" | "stale";

/** Whether a room in a floor is greyed (a planned or not-built capability). */
export type TownUniversityFloorPaint = {
  harness: CollegeHarness;
  state: TownUniversityFloorState;
  /** Library, Laboratory, Lecture hall: greyed when false. */
  rooms: [boolean, boolean, boolean];
  /** Books on the Library's shelves and benches in the Laboratory. */
  skills: number;
  servers: number;
  /** Seats taken in the Lecture hall: the harness's profiles. */
  students: number;
};

/**
 * The colleges: one floor per harness, bottom up, under a roof with the
 * clock tower; the lift runs up their right end.
 */
export function paintTownUniversityFloors(
  context: CanvasRenderingContext2D,
  geometry: TownUniversityFloorsBox,
  floors: readonly TownUniversityFloorPaint[],
) {
  const paint = painter(context);
  const r = geometry.roof;
  // The roof and the clock tower, risen on top of the floors.
  paint("#4a5574", r.x0 + 2, r.y1 - 10, r.x1 - r.x0 - 4, 10);
  paint("#323a52", r.x0 + 2, r.y1 - 1.5, r.x1 - r.x0 - 4, 1.5);
  const mid = (r.x0 + r.x1) / 2;
  paint("#cdbb96", mid - 16, r.y0 + 2, 32, r.y1 - r.y0 - 10);
  paint("#efe3c8", mid - 15, r.y0 + 3, 30, r.y1 - r.y0 - 11);
  context.fillStyle = "#fbf6e8";
  context.beginPath();
  context.arc(mid, r.y0 + 9, 5, 0, Math.PI * 2);
  context.fill();
  paint("#2a2e36", mid - 0.25, r.y0 + 5.5, 0.5, 3.5);
  paint("#2a2e36", mid, r.y0 + 8.75, 2.5, 0.5);
  // The lift shaft.
  const l = geometry.lift;
  paint("#3a3226", l.x0, l.y0, l.x1 - l.x0, l.y1 - l.y0);
  paint("#c9a25a", l.x0 + 2, l.y0 + 1, l.x1 - l.x0 - 4, l.y1 - l.y0 - 1);
  for (let y = l.y0 + 2; y < l.y1; y += 3)
    paint("#a3833f", l.x0 + 3, y, l.x1 - l.x0 - 6, 0.5);
  geometry.floors.forEach((floor, index) => {
    const facts = floors[index];
    const b = floor.box;
    const state = facts?.state ?? "stale";
    if (state === "missing") {
      // A narrow boarded floor.
      paint("#6e5a3a", b.x0, b.y0, l.x0 - b.x0, b.y1 - b.y0);
      for (let x = b.x0 + 2; x < l.x0 - 6; x += 14) {
        paint("#9c7f52", x, b.y0 + 2, 12, 3);
        paint("#9c7f52", x + 3, b.y0 + 7, 12, 3);
      }
      paint("#4a3b26", b.x0, b.y1 - 1, l.x0 - b.x0, 1);
      return;
    }
    paint("#b4553f", b.x0, b.y0, l.x0 - b.x0, b.y1 - b.y0);
    paint("#7f3426", b.x0, b.y1 - 1, l.x0 - b.x0, 1);
    const p = floor.plaque;
    paint("#2f6b5c", p.x0 + 2, p.y0 + 1, p.x1 - p.x0 - 4, p.y1 - p.y0 - 2);
    paint("#e8c75a", p.x0 + 2, p.y0 + 1, p.x1 - p.x0 - 4, 0.5);
    floor.rooms?.forEach((room, at) => {
      const live = (facts?.rooms[at] ?? false) && state === "open";
      paint(
        live ? "#f4ead2" : "#a49a88",
        room.x0,
        room.y0,
        room.x1 - room.x0,
        room.y1 - room.y0,
      );
      const ink = live ? "#5b3a24" : "#6e665a";
      if (at === 0) {
        // Library: shelves of books, one per skill (up to what fits).
        for (let shelf = 0; shelf < 3; shelf += 1) {
          const y = room.y0 + 4 + shelf * 8;
          paint(ink, room.x0 + 2, y + 6, room.x1 - room.x0 - 4, 0.75);
          const books = Math.max(
            0,
            Math.min(12, (facts?.skills ?? 0) - shelf * 12),
          );
          for (let i = 0; i < books; i += 1)
            paint(
              ["#2f6b5c", "#b4553f", "#4a5574", "#c9a25a"][i % 4]!,
              room.x0 + 3 + i * 2.5,
              y + 1.5,
              1.75,
              4.5,
            );
        }
      } else if (at === 1) {
        // Laboratory: a bench with a flask per server.
        paint(ink, room.x0 + 2, room.y1 - 9, room.x1 - room.x0 - 4, 2);
        paint(ink, room.x0 + 4, room.y1 - 7, 1, 7);
        paint(ink, room.x1 - 5, room.y1 - 7, 1, 7);
        const flasks = Math.min(10, facts?.servers ?? 0);
        for (let i = 0; i < flasks; i += 1) {
          const x = room.x0 + 5 + i * 7;
          paint("#8fe0b0", x, room.y1 - 14, 3, 5);
          paint("#cfe8ff", x + 1, room.y1 - 17, 1, 3);
        }
      } else {
        // Lecture hall: a blackboard and rows of seats.
        paint("#2c3a34", room.x0 + 4, room.y0 + 2, room.x1 - room.x0 - 8, 11);
        paint("#8a6420", room.x0 + 4, room.y0 + 13, room.x1 - room.x0 - 8, 1);
        const seats = 8;
        for (let i = 0; i < seats; i += 1) {
          const x = room.x0 + 4 + i * ((room.x1 - room.x0 - 8) / seats);
          const taken = i < (facts?.students ?? 0);
          paint(
            taken ? (HARNESS_LIGHT[floor.harness] ?? ink) : ink,
            x,
            room.y1 - 6,
            4,
            4,
          );
        }
      }
      if (state === "locked" && at === 1) {
        // Locked doors across the middle room.
        paint(
          "#5a2a22",
          room.x0 + 6,
          room.y0,
          room.x1 - room.x0 - 12,
          room.y1 - room.y0,
        );
        paint(
          "#e8c75a",
          (room.x0 + room.x1) / 2 - 1.5,
          (room.y0 + room.y1) / 2,
          3,
          3,
        );
      }
    });
    if (state !== "open") {
      context.fillStyle =
        state === "stale" ? "rgba(90,96,110,0.35)" : "rgba(40,30,24,0.3)";
      context.fillRect(b.x0, b.y0, l.x0 - b.x0, b.y1 - b.y0 - PLAQUE);
    }
  });
}
