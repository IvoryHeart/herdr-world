import { CylinderGeometry, SphereGeometry } from "three";
import type { libraryCampus } from "../spatial/civicCampus";
import { LIBRARY_SHELVES, zoneOf } from "../spatial/civicCampus";
import type { TownLook } from "../spatial/look";
import {
  ISLES_CAMPUS_FLOOR,
  IslesCampusBuilder,
  type IslesCampusParts,
} from "./islesCampus";
import { islesFigure } from "./islesFigure";
import { glass, type IslesKit, lit } from "./islesKit";

/**
 * The Library's campus drawn (world-view design D7; its words and controls
 * are islesLibrary.tsx's): a wing per case with a low shelf per source, its
 * books the files World read there; the reading garden with whoever reads
 * now on benches round a pond; and the boards of what agents made.
 */

/** A shelf of a wing: its kind's colour and its books'. */
type IslesLibraryShelf = {
  colour: string;
  books: readonly string[];
  /** World found nothing at its place. */
  missing: boolean;
};

export type IslesLibraryDrawing = {
  wings: readonly {
    key: string;
    colour: string;
    shelves: readonly IslesLibraryShelf[];
  }[];
  /** Who reads now, in seat order; null: more than have a bench. */
  readers: readonly ({ look: TownLook; book: string; bench: string } | null)[];
  /** How many things agents made here. */
  made: number;
};

const dark = lit("#3a2618");
const dark2 = lit("#4d3322");
const wood = lit("#8a5a34");
const cork = lit("#b98a58");
const brass = lit("#c9a35a");
const SHEETS = ["#f7f2e6", "#dfe9f5", "#e7f0dc", "#fbe7a6", "#f3dcd5"];

/** A low shelf `w` metres long, its books standing and seen from above. */
function shelf(
  k: IslesKit,
  w: number,
  { colour, books, missing }: IslesLibraryShelf,
) {
  const long = w / 0.5;
  k.box(long, 0.62, 0.62, wood, 0, 0.31, 0);
  k.box(long + 0.06, 0.07, 0.68, cork, 0, 0.64, 0);
  k.box(long + 0.08, 0.1, 0.05, lit(colour), 0, 0.6, 0.34);
  const room = Math.floor((long - 0.24) / 0.17);
  books.slice(0, room).forEach((book, n) => {
    const h = 0.42 + ((n * 7) % 5) * 0.035;
    k.box(
      0.14,
      h,
      0.42,
      lit(book),
      -long / 2 + 0.2 + n * 0.17,
      0.68 + h / 2,
      0,
    );
  });
  // Nothing at its place: a dashed outline where the books would stand.
  if (missing)
    for (let n = 0; n < 6; n++)
      k.box(
        0.16,
        0.03,
        0.03,
        brass,
        -long / 2 + 0.3 + (n * (long - 0.6)) / 5,
        0.7,
        0.2,
      );
}

/** The garden's pond, its kerb and lilies. */
function pond(k: IslesKit, w: number) {
  k.cyl(0.9, 0.95, 0.24, 24, lit("#efe4cc"), 0, 0.12, 0).scale.x = w;
  k.cyl(0.76, 0.76, 0.05, 24, lit("#7fc0c4"), 0, 0.23, 0).scale.x = w * 1.06;
  for (const [x, z, r] of [
    [-0.8, 0.2, 0.14],
    [0.5, -0.25, 0.18],
    [1, 0.22, 0.12],
  ] as const)
    k.cyl(r, r, 0.03, 9, lit("#5a9a52"), x * w * 0.6, 0.27, z);
}

/** A bench as long as its readers sit on it, a lamp at its end. */
function bench(k: IslesKit, w: number) {
  const long = w / 0.5;
  k.box(long, 0.09, 0.56, wood, 0, 0.36, 0);
  k.box(long, 0.5, 0.08, wood, 0, 0.72, -0.3);
  for (const s of [-1, 1])
    k.box(0.1, 0.34, 0.5, dark2, s * (long / 2 - 0.2), 0.17, 0);
  k.cyl(0.035, 0.05, 1.5, 6, brass, long / 2 + 0.12, 0.75, -0.2);
  k.mesh(
    new CylinderGeometry(0.1, 0.2, 0.16, 10, 1, true),
    lit("#2f6b45"),
    long / 2 + 0.12,
    1.55,
    -0.2,
  );
  k.mesh(
    new SphereGeometry(0.07, 8, 6),
    glass("#f6e7b0"),
    long / 2 + 0.12,
    1.48,
    -0.2,
  );
}

/** A board of what agents made: a sheet a thing, six a board. */
function board(k: IslesKit, sheets: number, first: number) {
  k.box(2.6, 1.7, 0.1, dark, 0, 1.15, 0).rotation.x = -0.25;
  const face = k.grp(0, 1.15, 0.02);
  face.rotation.x = -0.25;
  k.box(2.42, 1.52, 0.06, cork, 0, 0, 0.05, face);
  for (const s of [-1, 1]) k.box(0.1, 1.1, 0.1, dark2, s * 1.05, 0.5, -0.1);
  for (let n = 0; n < sheets; n++) {
    const x = -0.76 + (n % 3) * 0.76;
    const y = n < 3 ? 0.36 : -0.36;
    const turn = ((n % 3) - 1) * 0.05;
    k.box(
      0.56,
      0.6,
      0.02,
      lit(SHEETS[(first + n) % SHEETS.length]!),
      x,
      y,
      0.1,
      face,
    ).rotation.z = turn;
    k.sphere(0.035, lit("#c0392b"), x, y + 0.24, 0.13, face);
  }
}

/** The benches: one for each run of neighbours who read for one project. */
export function islesLibraryBenches(
  seats: ReturnType<typeof libraryCampus>["seats"],
  projects: readonly (string | null)[],
) {
  const benches: { bench: string; x: number; z: number; w: number }[] = [];
  let from = 0;
  for (let n = 1; n <= seats.length; n++) {
    const same =
      n < seats.length &&
      seats[n]!.row === seats[from]!.row &&
      projects[n] === projects[from];
    if (same) continue;
    const [a, b] = [seats[from]!, seats[n - 1]!];
    const project = projects[from];
    if (project)
      benches.push({
        bench: project,
        x: (a.x + b.x) / 2,
        z: a.z,
        w: b.x - a.x + 1.1,
      });
    from = n;
  }
  return benches;
}

export function islesDrawLibrary(
  plan: ReturnType<typeof libraryCampus>,
  { wings, readers, made }: IslesLibraryDrawing,
): IslesCampusParts {
  const build = new IslesCampusBuilder();
  const y = ISLES_CAMPUS_FLOOR;
  build.garden(plan.w, plan.d);
  build.hedge(plan.w, plan.d);
  build.walks(plan);
  for (const wing of wings) {
    const at = zoneOf(plan, wing.key);
    build.room(at, 0xcf9a62, wing.colour);
    wing.shelves.slice(0, LIBRARY_SHELVES).forEach((one, n) => {
      const spot = plan.shelf(n);
      build.kit(at.x + spot.x, y, at.z + spot.z, (k) => shelf(k, spot.w, one));
    });
  }
  // The garden: lawn, pond, benches and a tree at each back corner.
  const garden = zoneOf(plan, "garden");
  const back = garden.z - garden.d / 2;
  build.box(garden.w, 0.08, garden.d, 0x9cc27a, garden.x, 0, garden.z);
  build.kit(garden.x, 0.08, back + 0.85, (k) =>
    pond(k, Math.min(2.4, garden.w / 3.4)),
  );
  for (const side of [-1, 1])
    build.tree(garden.x + side * (garden.w / 2 - 0.6), back + 0.7, side + 2);
  for (const { x, z, w } of islesLibraryBenches(
    plan.seats,
    readers.map((reader) => reader?.bench ?? null),
  ))
    build.kit(x, 0.08, z, (k) => bench(k, w));
  plan.seats.forEach((at, n) => {
    const reader = readers[n];
    build.kit(at.x, 0.08, at.z, (k) => {
      if (reader)
        islesFigure(
          k,
          reader.look,
          "read",
          { x: 0, y: 0, z: 0.02 },
          { book: reader.book },
        );
      // More read than have a bench: a pile of their books.
      else
        for (let i = 0; i < 4; i++)
          k.box(0.6, 0.12, 0.44, lit(SHEETS[i]!), 0, 0.06 + i * 0.13, 0);
    });
  });
  // What agents made: their sheets on boards.
  const room = zoneOf(plan, "made");
  build.room(room, 0xd9c7a4, 0xa58fc0);
  const boards = Math.max(1, Math.min(6, Math.ceil(made / 6)));
  const rows = plan.w > 10 ? Math.ceil(boards / 3) : 1;
  const across = Math.ceil(boards / rows);
  for (let n = 0; n < Math.min(boards, across * rows); n++) {
    const row = Math.floor(n / across);
    build.kit(
      room.x +
        ((n % across) - (across - 1) / 2) * Math.min(1.42, room.w / across),
      y,
      room.z - room.d / 2 + 0.8 + row * 1.5,
      (k) => board(k, Math.min(6, Math.max(0, made - n * 6)), n),
    );
  }
  return build.parts;
}
