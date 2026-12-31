import { CapsuleGeometry, CylinderGeometry, IcosahedronGeometry } from "three";
import {
  APARTMENT_FLATS,
  APARTMENT_ROWS,
  type apartmentsCampus,
  zoneOf,
} from "../spatial/civicCampus";
import type { TownLook } from "../spatial/look";
import {
  ISLES_CAMPUS_FLOOR,
  IslesCampusBuilder,
  type IslesCampusParts,
} from "./islesCampus";
import { islesBeanHead, islesFigure } from "./islesFigure";
import { glass, type IslesKit, lit } from "./islesKit";

/**
 * Apartments' campus drawn (world-view design D7; its words and controls are
 * islesApartments.tsx's): a lane per harness, its two newest days as rows of
 * three flats with low partitions between, a resident asleep in each under a
 * blanket in its colour or the bed made; the lobby with the concierge at the
 * gate; and a room for each older day of the harness opened, at the back.
 */

/** Who sleeps in a flat; null: its bed is made. */
export type IslesSleeper = { look: TownLook; blanket: string } | null;

export type IslesApartmentsDrawing = {
  /** Each lane's colour, and its rows' flats, the newest day first. */
  lanes: readonly {
    colour: string;
    rows: readonly (readonly IslesSleeper[])[];
  }[];
  /** The opened harness's older days, the newest first, in its colour. */
  older: { colour: string; days: readonly (readonly IslesSleeper[])[] } | null;
  /** The residents' board's size in metres. */
  board: { w: number; h: number };
};

const wood = lit("#7a5536");
const woodL = lit("#a0714a");
const linen = lit("#f4f0e6");
const made = lit("#e7e1d4");
const gold = lit("#d9b24a");
const lamp = glass("#f6e7b0");
const pot = lit("#b2643a");
const leaf = lit("#5a9a52");
const RUGS = ["#f3dfe6", "#e3e8f6", "#e6f1e2", "#f6ecd6", "#ece2f3", "#dff0ef"];

/** The concierge, in the prototype's navy captain's coat. */
const CONCIERGE: TownLook = {
  skin: "#c68e62",
  hair: "#2d2420",
  shirt: "#24345a",
  pants: "#1e2a44",
  style: 0,
  outfit: "captain",
  accessory: "none",
};

/** A flat's bed, bedside lamp and rug, and who sleeps there. */
function flat(k: IslesKit, sleeper: IslesSleeper, rug: string) {
  k.box(2.1, 0.02, 1.7, lit(rug), 0, 0.01, 0.1);
  k.box(1.5, 0.22, 0.82, wood, -0.12, 0.19, 0);
  k.box(1.44, 0.14, 0.76, linen, -0.12, 0.36, 0);
  k.box(0.08, 0.66, 0.86, woodL, -0.88, 0.33, 0);
  k.box(0.3, 0.1, 0.52, linen, -0.66, 0.47, 0);
  k.box(0.3, 0.42, 0.34, woodL, 0.9, 0.21, -0.4);
  k.cyl(0.04, 0.05, 0.2, 6, gold, 0.9, 0.52, -0.4);
  k.mesh(new CylinderGeometry(0.07, 0.12, 0.15, 10), lamp, 0.9, 0.68, -0.4);
  if (!sleeper) {
    k.box(1, 0.07, 0.78, made, 0.08, 0.45, 0);
    return;
  }
  // A bean's round head on the pillow, its eyes closed, under a soft
  // rounded blanket: the agents' size everywhere.
  const g = k.grp(-0.02, 0.4, 0);
  g.scale.setScalar(0.84);
  // Its face up, the top of its head to the pillow's end (-x).
  const pillow = k.grp(-0.6, 0.21, 0, g);
  pillow.rotation.x = -Math.PI / 2;
  const head = k.grp(0, 0, 0, pillow);
  head.rotation.z = Math.PI / 2;
  head.scale.setScalar(0.72);
  islesBeanHead(k, sleeper.look, head, { asleep: true });
  const cover = k.mesh(
    new CapsuleGeometry(0.24, 0.72, 6, 16),
    lit(sleeper.blanket),
    0.16,
    0.12,
    0,
    g,
  );
  cover.rotation.z = Math.PI / 2;
  cover.scale.set(1, 1, 1.5);
}

export function islesDrawApartments(
  plan: ReturnType<typeof apartmentsCampus>,
  { lanes, older, board }: IslesApartmentsDrawing,
): IslesCampusParts {
  const build = new IslesCampusBuilder();
  const y = ISLES_CAMPUS_FLOOR;
  build.garden(plan.w, plan.d);
  build.hedge(plan.w, plan.d);
  // A day's row: a low partition between two flats, a bed in each.
  const row = (
    at: (n: number) => { x: number; z: number },
    who: readonly IslesSleeper[],
    seed: number,
  ) => {
    for (let n = 0; n < APARTMENT_FLATS; n++) {
      const { x, z } = at(n);
      if (n)
        build.box(
          0.06,
          0.34,
          plan.size.d - 0.75,
          0xf3ead6,
          x - plan.size.w / 2,
          y,
          z - 0.2,
        );
      build.kit(x, y, z + 0.15, (k) =>
        flat(k, who[n] ?? null, RUGS[(seed + n * 3) % RUGS.length]!),
      );
    }
  };
  const days = older?.days ?? [];
  // Only what stands has a walk: a day, or a harness, with residents.
  const standing = { older: days.length, lane: lanes.length, lobby: 1 };
  build.walks({
    d: plan.d,
    zones: plan.zones.filter(({ key }) => {
      const [kind, n = "0"] = key.split(":");
      return Number(n) < standing[kind as keyof typeof standing];
    }),
  });
  lanes.forEach(({ colour, rows }, i) => {
    build.room(zoneOf(plan, `lane:${i}`), 0xb98a5e, colour);
    for (let r = 0; r < APARTMENT_ROWS; r++)
      row((n) => plan.flat(i, r, n), rows[r] ?? [], i * 2 + r);
  });
  // The older days' rooms, or the lawn they open on.
  const { hall } = plan;
  if (older)
    days.forEach((who, day) => {
      build.room(zoneOf(plan, `older:${day}`), 0xa97c54, older.colour);
      row((n) => plan.older(day, n), who, day);
    });
  if (!days.length) {
    build.box(hall.w, 0.06, hall.d, 0x9cc27a, hall.x, 0, hall.z);
    for (let n = 0; n < 8; n++)
      build.tree(
        hall.x + ((((n * 5) % 8) + 0.5) / 8 - 0.5) * (hall.w - 1),
        hall.z + ((n + 0.5) / 8 - 0.5) * (hall.d - 1),
        n,
      );
  }
  // The lobby: the residents' board and the concierge at their desk.
  const lobby = zoneOf(plan, "lobby");
  build.room(lobby, 0xd9c7a4, 0xd9b24a);
  const side = lobby.w / 4;
  build.kit(lobby.x - side, y, lobby.z - 0.35, (k) => {
    const [w, h] = [board.w / 0.5, board.h / 0.5];
    k.box(w + 0.16, h + 0.1, 0.12, wood, 0, h / 2, 0);
  });
  build.kit(lobby.x + side, y, lobby.z - 0.35, (k) => {
    islesFigure(k, CONCIERGE, "stand", { x: 0, y: 0, z: -0.5 }, {});
    k.box(2, 0.78, 0.6, wood, 0, 0.39, 0.4);
    k.box(2.14, 0.08, 0.72, woodL, 0, 0.82, 0.4);
    k.sphere(0.07, gold, -0.7, 0.92, 0.4);
    for (const s of [-1, 1]) {
      k.cyl(0.2, 0.15, 0.36, 10, pot, s * 1.45, 0.18, 0);
      k.mesh(new IcosahedronGeometry(0.34, 0), leaf, s * 1.45, 0.62, 0);
    }
  });
  return build.parts;
}
