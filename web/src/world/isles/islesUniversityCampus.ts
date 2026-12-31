import { CircleGeometry } from "three";
import type { AgentProfile } from "../../../../shared/agentProfile";
import { harnessColour } from "../../../../shared/harnessLabels";
import type {
  HarnessServer,
  HostHarness,
} from "../../../../shared/hostHarnesses";
import { townLookOf } from "../agentProfiles";
import { type CampusZone, type UniversityPlan } from "../spatial/campus";
import { IslesCampusBuilder, ISLES_CAMPUS_FLOOR } from "./islesCampus";
import { islesFigure } from "./islesFigure";
import { glass, type IslesKit, lit } from "./islesKit";

/**
 * The University's campus as it is drawn (world-view design D7;
 * islesUniversity.tsx says what it holds): the hiring hall at the gate, its
 * agents on pools of light in their harness's colour; behind it a school a
 * harness, a library of its skills, a laboratory of its servers and a
 * lecture hall of its saved agents, its back wall capped in its colour. A
 * signed-out or stale school is grey; a harness not installed is a fenced
 * plot. In metres from the campus's middle.
 */

/** How a school stands: World's college state (colleges.ts). */
export type SchoolState = "ok" | "out" | "stale" | "none";

export type School = {
  kind: string;
  name: string;
  state: SchoolState;
  /** World's row for it. */
  row: HostHarness;
  students: AgentProfile[];
};

/** Students drawn at a lecture hall's benches; the panel lists them all. */
export const SCHOOL_STUDENTS = 4;

/** A school's three rooms, left to right: their middles from its own. */
const ROOM = 2.45;
export const SCHOOL_ROOMS = {
  skills: -ROOM - 0.02,
  mcp: 0,
  agents: ROOM + 0.02,
} as const;

/** A lecture hall's seats, two to a bench, from its school's middle. */
export const schoolSeat = (n: number) => ({
  x: SCHOOL_ROOMS.agents + ((n % 2) - 0.5) * 1.2,
  z: -0.75 + Math.floor(n / 2) * 0.7,
});

const WOOD = 0x6e4a30;
const OAK = 0xc99a68;
const TILE = 0xe6e8e4;
const CARPET = 0xd9c7a6;
const GREY_FLOOR = 0xb9b7b1;
const GREY_CAP = 0x8f8c86;
const FENCE = 0x8b6a46;
const GOLD = 0xd4a142;

/** A server's rack light, by its state. */
const RACK: Record<HarnessServer["state"], string | null> = {
  enabled: "#3fae6a",
  "needs-approval": "#e0a030",
  "needs-sign-in": "#e0a030",
  disabled: "#9ea3a8",
  "not-attachable": null,
};

/** A colour halfway to the floor's, for a pool of light. */
function pool(colour: string) {
  const hex = (c: string) =>
    [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16));
  const [a, b] = [hex(colour), hex("#f3e6c8")];
  return `#${a
    .map((v, i) =>
      Math.round((v + b[i]!) / 2)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** A low shelf of books, `w` metres long, its first book at the left. */
function shelf(k: IslesKit, w: number, books: readonly string[]) {
  const long = w * 2;
  k.box(long, 0.95, 0.5, lit("#5a3a24"), 0, 0.475, 0);
  const step = (long - 0.3) / 6;
  books.forEach((colour, n) =>
    k.box(0.3, 0.34, 0.36, lit(colour), -long / 2 + 0.3 + n * step, 1.1, 0.02),
  );
}

/** A standing server, its lights in its state. */
function rack(k: IslesKit, state: HarnessServer["state"]) {
  k.box(0.72, 1.5, 0.6, lit("#4a525c"), 0, 0.75, 0);
  const light = RACK[state];
  const paint = light ? glass(light) : lit("#3a3f45");
  k.box(0.5, 0.06, 0.3, paint, 0, 1.53, 0.05);
  for (let n = 0; n < 3; n++)
    k.box(0.1, 0.08, 0.04, paint, -0.18 + n * 0.18, 1.15, 0.31);
}

function school(build: IslesCampusBuilder, zone: CampusZone, one: School) {
  const { x, z, w, d } = zone;
  const y = ISLES_CAMPUS_FLOOR;
  if (one.state === "none") {
    // A plot marked out and nothing built: a rail fence and a bare bed.
    build.box(w, 0.04, d, 0xc9b48a, x, 0, z);
    for (const side of [-1, 1]) {
      for (const rail of [0.2, 0.42]) {
        build.box(w, 0.06, 0.05, FENCE, x, rail, z + (side * d) / 2);
        build.box(0.05, 0.06, d, FENCE, x + (side * w) / 2, rail, z);
      }
    }
    for (let n = 0; n <= 6; n++)
      for (const side of [-1, 1]) {
        const at = { x: x - w / 2 + (n / 6) * w, z: z + (side * d) / 2 };
        build.standing(at.x, at.z, () =>
          build.box(0.1, 0.55, 0.1, FENCE, at.x, 0, at.z),
        );
      }
    return;
  }
  const open = one.state === "ok";
  const colour = harnessColour(one.kind);
  build.room(zone, open ? OAK : GREY_FLOOR, open ? colour : GREY_CAP);
  // The laboratory's tiles and the lecture hall's carpet on the boards.
  if (open)
    for (const [room, floor] of [
      [SCHOOL_ROOMS.mcp, TILE],
      [SCHOOL_ROOMS.agents, CARPET],
    ] as const)
      build.box(ROOM - 0.12, 0.012, d - 0.14, floor, x + room, y, z);
  for (const side of [-1, 1])
    build.box(
      0.07,
      0.3,
      d - 0.9,
      open ? 0xe7dcc2 : 0xa9a7a1,
      x + (side * ROOM) / 2,
      y,
      z - 0.42,
    );
  if (!open) return;
  const back = z - d / 2;
  // Library: a book a skill, up to three shelves of six.
  const books = [colour, "#3d5a80", "#6a8a5a", "#8a5a7a"];
  const skills = Math.min(one.row.skills.length, 18);
  for (let n = 0; n < Math.max(1, Math.ceil(skills / 6)); n++)
    build.kit(x + SCHOOL_ROOMS.skills, y, back + 0.75 + n * 0.85, (k) =>
      shelf(
        k,
        1.95,
        Array.from(
          { length: Math.min(6, Math.max(0, skills - n * 6)) },
          (_, i) => books[(n * 6 + i) % books.length]!,
        ),
      ),
    );
  // Laboratory: a rack a server, and a bench of flasks.
  one.row.servers
    .slice(0, 4)
    .forEach((server, n) =>
      build.kit(x + SCHOOL_ROOMS.mcp + (n - 1.5) * 0.54, y, back + 0.72, (k) =>
        rack(k, server.state),
      ),
    );
  build.kit(x + SCHOOL_ROOMS.mcp, y, z + 0.55, (k) => {
    k.box(3.4, 0.1, 0.9, lit("#2d3640"), 0, 0.8, 0);
    for (const leg of [-1.5, 1.5])
      k.box(0.08, 0.76, 0.7, lit("#2d3640"), leg, 0.38, 0);
    ["#8fd0ff", "#ffb0c0", "#c3f0a0"].forEach((paint, n) =>
      k.cyl(0.08, 0.13, 0.32, 8, lit(paint), -0.9 + n * 0.55, 1.01, 0),
    );
  });
  // Lecture hall: a blackboard, and its students at their benches.
  build.kit(x + SCHOOL_ROOMS.agents, y, back + 0.1, (k) => {
    k.box(3.6, 1.2, 0.08, lit("#26352c"), 0, 0.95, 0);
    k.box(3.76, 0.08, 0.14, lit("#7a5135"), 0, 1.58, 0);
  });
  one.students.slice(0, SCHOOL_STUDENTS).forEach((profile, n) => {
    const seat = schoolSeat(n);
    build.kit(x + seat.x, y, z + seat.z, (k) =>
      islesFigure(k, townLookOf(profile.look), "stand", { x: 0, y: 0, z: 0 }),
    );
  });
}

function hall(
  build: IslesCampusBuilder,
  zone: CampusZone,
  profiles: readonly AgentProfile[],
  places: UniversityPlan["places"],
) {
  const y = ISLES_CAMPUS_FLOOR;
  build.room(zone, 0xb98a5c, 0x4a5878, 2);
  build.box(zone.w - 0.5, 0.012, zone.d - 0.5, 0xe9d9b8, zone.x, y, zone.z);
  for (const side of [-1, 1]) {
    // Stone gateposts, their lamps lit at night.
    const at = { x: side * 1.1, z: zone.z + zone.d / 2 };
    build.kit(at.x, 0, at.z, (k) => {
      k.box(0.44, 1.7, 0.44, lit("#efe3c8"), 0, 0.85, 0);
      k.box(0.56, 0.14, 0.56, lit("#dccdab"), 0, 1.75, 0);
      k.sphere(0.2, glass("#ffd27a"), 0, 2.0, 0);
    });
  }
  profiles.forEach((profile, n) => {
    const at = places[n]!;
    build.kit(at.x, y, at.z, (k) => {
      const disc = k.mesh(
        new CircleGeometry(0.95, 24),
        lit(pool(harnessColour(profile.harness))),
        0,
        0.04,
        0,
      );
      disc.rotation.x = -Math.PI / 2;
      islesFigure(k, townLookOf(profile.look), "stand", { x: 0, y: 0, z: 0 });
    });
  });
  // The New agent spot: a gold ring of dashes and a cross.
  const spot = places[profiles.length];
  if (!spot) return;
  build.kit(spot.x, y, spot.z, (k) => {
    for (let n = 0; n < 14; n++) {
      const a = (n / 14) * Math.PI * 2;
      k.box(
        0.24,
        0.03,
        0.08,
        lit(GOLD),
        Math.cos(a) * 0.75,
        0.04,
        Math.sin(a) * 0.75,
      ).rotation.y = -a;
    }
    k.box(0.6, 0.06, 0.12, lit(GOLD), 0, 0.05, 0);
    k.box(0.12, 0.06, 0.6, lit(GOLD), 0, 0.05, 0);
  });
}

/** The gardens between the schools: beds, a bench, and trees at the corners. */
function gardens(build: IslesCampusBuilder, zones: readonly CampusZone[]) {
  const schools = zones.filter((zone) => zone.key !== "hall");
  schools.forEach((zone, n) => {
    const next = schools[n + 1];
    if (!next || next.z !== zone.z) return;
    const x = (zone.x + next.x) / 2;
    build.tree(x, zone.z - zone.d / 2 + 0.4, n);
    build.kit(x, 0, zone.z + 0.3, (k) => {
      k.box(0.5, 0.1, 1.6, lit(WOOD), 0, 0.42, 0);
      for (const end of [-0.6, 0.6])
        k.box(0.4, 0.4, 0.12, lit(0x7d6a55), 0, 0.2, end);
    });
  });
}

/** Draws the campus: its ground and paths, the schools and the hall. */
export function drawUniversity(
  plan: UniversityPlan,
  schools: readonly School[],
  profiles: readonly AgentProfile[],
) {
  const build = new IslesCampusBuilder();
  build.garden(plan.w, plan.d);
  build.hedge(plan.w, plan.d);
  const at = plan.zones.find((zone) => zone.key === "hall")!;
  build.path(0, at.z + at.d / 2, 0, plan.d / 2, 2);
  // A walk before each row of schools, joined to the hall down the middle.
  const rows = [
    ...new Set(plan.zones.filter((zone) => zone !== at).map((zone) => zone.z)),
  ].sort((a, b) => a - b);
  for (const z of rows) {
    const row = plan.zones.filter((zone) => zone.z === z);
    const walk = z + row[0]!.d / 2 + 0.75;
    const left = Math.min(...row.map((zone) => zone.x - zone.w / 2));
    const right = Math.max(...row.map((zone) => zone.x + zone.w / 2));
    build.path(left, walk, right, walk, 0.9);
    for (const zone of row)
      build.path(zone.x, walk - 0.45, zone.x, z + zone.d / 2, 1.3);
  }
  if (
    rows.length > 1 &&
    !plan.zones.some((zone) => zone !== at && Math.abs(zone.x) < 1)
  )
    build.path(
      0,
      rows[0]! + plan.zones[0]!.d / 2 + 0.75,
      0,
      at.z - at.d / 2,
      1.3,
    );
  for (const zone of plan.zones) {
    const one = schools.find((each) => each.kind === zone.key);
    if (one) school(build, zone, one);
  }
  gardens(build, plan.zones);
  hall(build, at, profiles, plan.places);
  return build.parts;
}
