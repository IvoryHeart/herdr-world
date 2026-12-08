import { CylinderGeometry, type Object3D, SphereGeometry } from "three";
import "./islesCivicInside.css";
import { harnessColour } from "../../../../shared/harnessLabels";
import type {
  MemoryCatalog,
  MemoryEntry,
  MemorySource,
} from "../../../../shared/memory";
import type { TownInPlaceLevel, TownInPlaceStep } from "../spatial/inPlace";
import type { TownLook } from "../spatial/look";
import {
  entriesBySource,
  type HallCase,
  type HallReader,
  hallCounts,
  hallReads,
  LIBRARY_KINDS,
  type LibraryKind,
  librarySourceName,
} from "../places/library/model";
import { islesFigure } from "./islesFigure";
import {
  gableGeo,
  glass,
  type IslesKit,
  type IslesPaint,
  islesPrototypeFrame,
  islesPrototypeRect,
  lit,
} from "./islesKit";
import type {
  IslesInPlaceControl,
  IslesInPlaceLabel,
  IslesInPlacePlace,
} from "./islesPlaceController";
import { ISLES_GROUND } from "./islesPlaces";

/**
 * The Library opened in place in the World view (world-view design D6, D7):
 * the prototype's reading room and its tower of shelves
 * (docs/design/world-view/prototype.html `lbBuild`, `lbRebuild`, `lbTower`),
 * in the prototype's units, from the catalog the service derived for the
 * chosen host and Town's reading-hall model (places/library/model.ts):
 * its readers, their tables by project and the cases of shelves. Nothing
 * here counts a file a reader's reading list doesn't give.
 *
 * The first level is the reading room: a bookcase per shelf (Yours, then
 * the projects with readers) along the back wall, the readers at long
 * tables by project, each reading a book in its harness's colour, and a
 * row of their cards in front. The second level is the tower: a floor per
 * case, each with its sources' shelves and books.
 */

/** The prototype's units to metres (islesKit.ts). */
const P = 0.5;
const FL = 0.33;
const BACK = -2.9;
const WALL = 3.92;
const TW = 7.6;
const TD = 1.8;
const FH = 2.6;
/** Readers seated before the rest go to "+N more". */
const SEATED = 12;
/** Cases along the back wall: Yours and four projects. */
const CASES = 5;
/** Floors in the tower: Yours, six projects and the subagents'. */
const FLOORS = 8;

const KIND: Record<
  LibraryKind,
  { short: string; colour: string; books: readonly string[] }
> = {
  instructions: {
    short: "Instr",
    colour: "#b8473b",
    books: ["#c0392b", "#a8432f", "#d0574a"],
  },
  rules: {
    short: "Rules",
    colour: "#3d6fb0",
    books: ["#3d6fb0", "#2f5d9a", "#5584c4"],
  },
  memory: {
    short: "Memory",
    colour: "#3f8a4f",
    books: ["#3f8a4f", "#d9a03a", "#7a5bd6", "#2f8f8a", "#c0703a"],
  },
};
const FILL = ["#6b4a3a", "#4a5a4a", "#5b5470", "#7a6448", "#46586b", "#6e4444"];
const FLOOR_COLOURS = [
  "#dfeee6",
  "#e6e1f3",
  "#f6e3d8",
  "#dde9f3",
  "#f3efd6",
  "#eadff0",
];
const M = {
  stone: lit("#e9e1d0"),
  trim: lit("#f4ecd9"),
  plaster: lit("#f1e6cf"),
  shingle: lit("#2f7472"),
  teal: lit("#2b6466"),
  floor: lit("#c9955f"),
  dark: lit("#3a2618"),
  dark2: lit("#4d3322"),
  wood: lit("#8a5a34"),
  table: lit("#a26a3c"),
  brass: lit("#c9a35a"),
  green: lit("#2f6b45"),
  cork: lit("#b98a58"),
  paper: lit("#f7f2e6"),
  win: lit("#8fa9b8"),
};

/** A reader at the tables: who, its look and its book's colour. */
type IslesLibrarySeat = {
  reader: HallReader;
  look: TownLook;
};

/** What the Library shows on its chosen host. */
export type IslesLibraryFacts = {
  host: string;
  catalog: MemoryCatalog | null;
  /** Readers in seat order (hallReaders), with their looks. */
  seats: readonly IslesLibrarySeat[];
  /** The cases (hallCases), Yours first, the subagents' last. */
  cases: readonly HallCase[];
  past: number;
  made: number;
  /** The newest things agents made here, for the bar's card. */
  madeList?: readonly { id: string; title: string; kind: string }[];
  /** Why the shelves are empty, if they are ("Reading…", an error). */
  note: string | null;
};

/** A seeded random, so a host's filler books stand the same every build. */
function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const kindPaint = (kind: LibraryKind, n: number): IslesPaint =>
  lit(KIND[kind].books[n % KIND[kind].books.length]!);

/** A case's books: its sources' files, each with its source's kind. */
function caseBooks(facts: IslesLibraryFacts, one: HallCase) {
  if (!facts.catalog) return [];
  const by = entriesBySource(facts.catalog);
  return one.sources.flatMap((source) =>
    (by.get(source.id) ?? []).map((entry) => ({ entry, source })),
  );
}

/** The back wall's cases: Yours and the projects with readers. */
function wallCases(facts: IslesLibraryFacts) {
  const readers = new Set(facts.seats.map((seat) => seat.reader.projectId));
  return facts.cases
    .filter(
      (one) =>
        one.id === "yours" ||
        (one.id.startsWith("project:") &&
          readers.has(one.id.slice("project:".length))),
    )
    .slice(0, CASES);
}

/** Readers on a case's projects: all of them for Yours. */
function caseReaders(facts: IslesLibraryFacts, one: HallCase) {
  if (one.id === "yours") return facts.seats.length;
  const id = one.id.slice("project:".length);
  return facts.seats.filter((seat) => seat.reader.projectId === id).length;
}

type Slot = {
  seat: IslesLibrarySeat | null;
  project: string | null;
  x: number;
  z: number;
  row: number;
};

/** The seats at the tables, as the prototype lays them out. */
function slots(facts: IslesLibraryFacts) {
  const seated =
    facts.seats.length > SEATED
      ? facts.seats.slice(0, SEATED - 1)
      : facts.seats;
  const more = facts.seats.length - seated.length;
  const list: Omit<Slot, "x" | "z" | "row">[] = [
    ...seated.map((seat) => ({ seat, project: seat.reader.projectId })),
    ...(more ? [{ seat: null, project: null }] : []),
  ];
  const rows = list.length > 6 ? 2 : 1;
  const per = Math.ceil(list.length / rows);
  const out: Slot[] = list.map((one, i) => {
    const row = Math.floor(i / per);
    const column = i % per;
    const k = Math.min(per, list.length - row * per);
    return {
      ...one,
      row,
      x: (column - (k - 1) / 2) * 1.55,
      z: rows === 1 ? -0.75 : row === 0 ? -1.5 : 0.25,
    };
  });
  return { slots: out, more };
}

/** A dark bookcase: real files on the top shelf, muted filler below. */
function bookcase(
  k: IslesKit,
  x: number,
  w: number,
  h: number,
  z: number,
  books: readonly { entry: MemoryEntry; source: MemorySource }[],
  rnd: () => number,
) {
  const g = k.grp(x, 0, z);
  k.box(w, h, 0.06, M.dark, 0, FL + h / 2, -0.2, g);
  for (const s of [-1, 1])
    k.box(0.07, h, 0.44, M.dark2, s * (w / 2 - 0.035), FL + h / 2, 0, g);
  k.box(w, 0.1, 0.46, M.dark2, 0, FL + h - 0.05, 0, g);
  const shelves = Math.round(h / 0.62);
  const sh = (h - 0.1) / shelves;
  for (let i = 0; i < shelves; i++)
    k.box(w - 0.1, 0.05, 0.42, M.dark2, 0, FL + 0.06 + i * sh, 0, g);
  for (let i = 0; i < shelves; i++) {
    let bx = -w / 2 + 0.1;
    const y = FL + 0.085 + i * sh;
    const top = i === shelves - 1;
    let n = 0;
    while (bx < w / 2 - 0.14) {
      const real = top && n < books.length ? books[n]! : null;
      const bw = real ? 0.1 : 0.055 + rnd() * 0.045;
      const bh = Math.min(sh - 0.1, real ? 0.38 : 0.26 + rnd() * 0.13);
      if (bx + bw > w / 2 - 0.09) break;
      if (real) {
        k.box(
          bw,
          bh,
          0.3,
          kindPaint(real.source.kind, n),
          bx + bw / 2,
          y + bh / 2,
          0.02,
          g,
        );
        k.box(
          bw + 0.002,
          0.03,
          0.302,
          lit("#e8d9a8"),
          bx + bw / 2,
          y + bh * 0.78,
          0.02,
          g,
        );
      } else if (rnd() > 0.06) {
        const b = k.box(
          bw,
          bh,
          0.28,
          lit(FILL[Math.floor(rnd() * FILL.length)]!),
          bx + bw / 2,
          y + bh / 2,
          0.02,
          g,
        );
        if (rnd() < 0.12) b.rotation.z = 0.12;
      }
      bx += bw + 0.008;
      n++;
    }
  }
}

/** The reading room's walls and the cork board. */
function room(k: IslesKit) {
  k.box(9.4, 3.6, 0.2, M.plaster, 0, FL + 1.8, BACK + 0.1);
  k.box(9.4, 0.9, 0.06, M.dark2, 0, FL + 0.45, BACK + 0.23);
  k.box(9.4, 0.2, 0.3, M.trim, 0, WALL - 0.1, BACK + 0.15);
  for (const s of [-1, 1]) {
    k.box(0.3, 3.6, 4.8, M.stone, s * 4.55, FL + 1.8, -0.5);
    k.box(0.4, 0.2, 5.0, M.trim, s * 4.55, WALL + 0.1, -0.5);
  }
  // The prototype's parquet, wall to wall, under its herringbone band.
  // Both stand clear of the building's base floor (islesCivicArt.ts, its
  // top 0.03 m above FL), which stays while the place is open.
  k.parquet(8.8, 1.9 - BACK, 0, FL + 0.045, (1.9 + BACK) / 2);
  k.herringbone(9.4, 0.5, 0, FL + 0.06, 1.45);
  for (const z of [-1.6, 0.2])
    k.box(9.0, 0.16, 0.14, M.dark, 0, WALL - 0.15, z);
  // No roof: the tower of shelves grows where it stood.
  // The cork board, Made by agents, with a card catalogue below it.
  const cb = k.grp(-3.45, 0, BACK + 0.25);
  k.box(2.0, 1.5, 0.08, M.dark, 0, FL + 2.0, 0, cb);
  k.box(1.84, 1.34, 0.04, M.cork, 0, FL + 2.0, 0.05, cb);
  const sheets = [
    ["#f7f2e6", -0.6, 0.3],
    ["#dfe9f5", -0.05, 0.35],
    ["#e7f0dc", 0.55, 0.28],
    ["#f7f2e6", -0.5, -0.3],
    ["#fbe7a6", 0.05, -0.28],
    ["#f3dcd5", 0.6, -0.32],
  ] as const;
  sheets.forEach(([colour, x, y], i) => {
    k.box(0.44, 0.52, 0.01, lit(colour), x, FL + 2.0 + y, 0.08, cb).rotation.z =
      ((i % 3) - 1) * 0.06;
    for (let n = 0; n < 3; n++)
      k.box(
        0.3 - n * 0.06,
        0.025,
        0.005,
        lit("#9aa3ad"),
        x,
        FL + 2.12 + y - n * 0.09,
        0.09,
        cb,
      );
    k.sphere(0.025, lit("#c0392b"), x, FL + 2.24 + y, 0.1, cb);
  });
  k.box(1.9, 0.8, 0.44, M.wood, 0, FL + 0.4, 0.05, cb);
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < 4; c++) {
      k.box(
        0.4,
        0.3,
        0.02,
        M.dark2,
        -0.68 + c * 0.45,
        FL + 0.2 + r * 0.38,
        0.28,
        cb,
      );
      k.box(
        0.08,
        0.03,
        0.02,
        M.brass,
        -0.68 + c * 0.45,
        FL + 0.22 + r * 0.38,
        0.3,
        cb,
      );
    }
}

/** A reading lamp on a table at `x`. */
function lamp(k: IslesKit, x: number, parent: Object3D) {
  k.cyl(0.06, 0.08, 0.03, 10, M.brass, x, FL + 0.57, -0.12, parent);
  k.cyl(0.012, 0.012, 0.26, 5, M.brass, x, FL + 0.7, -0.12, parent);
  k.mesh(
    new CylinderGeometry(0.06, 0.11, 0.1, 12, 1, true),
    M.green,
    x,
    FL + 0.84,
    -0.08,
    parent,
  ).rotation.x = -0.35;
  // Its bulb glows at night, as the prototype's lamps light the room.
  k.mesh(
    new SphereGeometry(0.035, 8, 6),
    glass("#f6e7b0"),
    x,
    FL + 0.8,
    -0.06,
    parent,
  );
}

/** The reading room's furniture and readers for `facts`. */
function readingRoom(k: IslesKit, facts: IslesLibraryFacts) {
  room(k);
  const rnd = seeded(hash(facts.host));
  const cases = wallCases(facts);
  const x0 = -2.3;
  const x1 = 4.35;
  const cw = (x1 - x0) / Math.max(1, cases.length);
  cases.forEach((one, i) =>
    bookcase(
      k,
      x0 + cw * (i + 0.5),
      cw - 0.08,
      2.55,
      BACK + 0.48,
      caseBooks(facts, one),
      rnd,
    ),
  );
  const { slots: seats } = slots(facts);
  for (const row of [0, 1]) {
    const inRow = seats.filter((slot) => slot.row === row);
    let i = 0;
    while (i < inRow.length) {
      let j = i;
      while (
        j + 1 < inRow.length &&
        inRow[j + 1]!.project === inRow[i]!.project
      )
        j++;
      const xa = inRow[i]!.x - 0.7;
      const xb = inRow[j]!.x + 0.7;
      const length = xb - xa;
      const tg = k.grp((xa + xb) / 2, 0, inRow[i]!.z + 0.55);
      k.box(length, 0.07, 0.62, M.table, 0, FL + 0.52, 0, tg);
      k.box(length - 0.1, 0.05, 0.56, M.wood, 0, FL + 0.47, 0, tg);
      for (const sx of [-1, 1])
        for (const sz of [-1, 1])
          k.box(
            0.07,
            0.47,
            0.07,
            M.dark2,
            sx * (length / 2 - 0.1),
            FL + 0.24,
            sz * 0.22,
            tg,
          );
      if (inRow[i]!.project)
        for (let n = i; n <= j; n++)
          lamp(k, inRow[n]!.x - (xa + xb) / 2 + 0.5, tg);
      i = j + 1;
    }
  }
  for (const slot of seats) {
    const ch = k.grp(slot.x, 0, slot.z);
    k.box(0.46, 0.05, 0.44, M.wood, 0, FL + 0.3, 0, ch);
    k.box(0.46, 0.62, 0.06, M.wood, 0, FL + 0.62, -0.25, ch);
    for (const sx of [-1, 1])
      k.box(0.05, 0.3, 0.05, M.dark2, sx * 0.19, FL + 0.15, 0.17, ch);
    if (!slot.seat) {
      for (let n = 0; n < 3; n++)
        k.box(
          0.3,
          0.06,
          0.22,
          lit(FILL[n]!),
          0,
          FL + 0.57 + n * 0.065,
          0.55,
          ch,
        );
      continue;
    }
    islesFigure(
      k,
      slot.seat.look,
      "read",
      { x: 0, y: FL, z: 0.02, parent: ch },
      {
        scale: 0.72,
        book: harnessColour(slot.seat.reader.agent.harness ?? ""),
      },
    );
  }
}

/** The tower's floors: Yours, the projects and the subagents'. */
function floors(facts: IslesLibraryFacts) {
  return facts.cases.slice(0, FLOORS);
}

const floorColour = (one: HallCase, i: number) =>
  one.id === "yours"
    ? "#f4e6cf"
    : one.id === "agents"
      ? "#e8eedc"
      : FLOOR_COLOURS[(i - 1) % FLOOR_COLOURS.length]!;

/** A source's shelf on a tower floor: across `bw`, centred on `x`. */
function shelfX(count: number, j: number) {
  const bw = Math.min(1.6, (TW - 0.6) / Math.max(1, count) - 0.22);
  const x = -TW / 2 + 0.3 + ((TW - 0.6) * (j + 0.5)) / Math.max(1, count);
  return { x, bw };
}

/** The second level: the tower, a floor per case, from the top of the walls. */
function tower(k: IslesKit, facts: IslesLibraryFacts) {
  const zc = BACK + TD / 2;
  const list = floors(facts);
  const by = facts.catalog ? entriesBySource(facts.catalog) : new Map();
  list.forEach((one, i) => {
    const fg = k.grp(0, i * FH, 0);
    k.box(TW, 0.14, TD + 0.2, M.wood, 0, 0.07, zc, fg);
    k.box(TW, 0.05, TD, M.floor, 0, 0.16, zc, fg);
    k.box(TW, FH, 0.1, lit(floorColour(one, i)), 0, FH / 2, BACK + 0.05, fg);
    k.box(TW, 0.5, 0.04, M.dark2, 0, 0.4, BACK + 0.12, fg);
    for (const s of [-1, 1])
      k.box(0.3, FH, TD + 0.2, M.stone, s * (TW / 2 + 0.15), FH / 2, zc, fg);
    k.box(TW + 0.6, 0.1, 0.2, M.trim, 0, 0.02, BACK + TD + 0.1, fg);
    const sources = one.sources.slice(0, 6);
    sources.forEach((source, j) => {
      const { x, bw } = shelfX(sources.length, j);
      const cg = k.grp(x, 0, BACK + 0.42, fg);
      const ch = 1.0;
      k.box(bw, ch, 0.05, M.dark, 0, 0.16 + ch / 2, -0.2, cg);
      for (const sx of [-1, 1])
        k.box(
          0.06,
          ch,
          0.42,
          M.dark2,
          sx * (bw / 2 - 0.03),
          0.16 + ch / 2,
          0,
          cg,
        );
      k.box(
        bw + 0.04,
        0.12,
        0.44,
        lit(KIND[source.kind].colour),
        0,
        0.16 + ch + 0.06,
        0,
        cg,
      );
      k.box(bw, 0.06, 0.42, M.dark2, 0, 0.19, 0, cg);
      if (source.state === "missing")
        for (let d = 0; d < 6; d++)
          k.box(
            0.08,
            0.02,
            0.01,
            lit("#f0cd7a"),
            -bw / 2 + 0.15 + (d * (bw - 0.3)) / 5,
            0.5,
            0.2,
            cg,
          );
      let bx = -bw / 2 + 0.12;
      (by.get(source.id) ?? []).forEach((entry: MemoryEntry, m: number) => {
        if (bx + 0.11 > bw / 2 - 0.06) return;
        const bh = 0.5 + (hash(entry.path) % 5) * 0.05;
        k.box(
          0.11,
          bh,
          0.3,
          kindPaint(source.kind, m),
          bx + 0.055,
          0.22 + bh / 2,
          0,
          cg,
        );
        bx += 0.13;
      });
    });
    if (sources.length < 4) {
      const wx = TW / 2 - 0.7;
      k.box(0.6, 0.7, 0.04, M.win, wx, 1.05, BACK + 0.13, fg);
      k.cyl(0.12, 0.09, 0.22, 10, lit("#b2643a"), wx, 0.27, BACK + 0.5, fg);
      k.sphere(0.22, lit("#5a9a52"), wx, 0.55, BACK + 0.5, fg);
    }
  });
  const H = list.length * FH;
  if (list.length) {
    k.box(TW + 0.8, 0.2, TD + 0.4, M.trim, 0, H + 0.1, zc);
    k.mesh(gableGeo(TW + 0.6, TD + 0.7, 1.0), M.teal, 0, H + 0.2, zc);
  }
}

/** The second level's height in metres: its floors and their cap. */
const riseOf = (facts: IslesLibraryFacts) =>
  (Math.max(1, floors(facts).length) * FH + 1.2) * P;

/** A reader's chips: its counts by kind, or "–" where its harness has no shelf. */
function Chips({ counts }: { counts: Record<LibraryKind, number | null> }) {
  return (
    <span className="isles-library-chips">
      {LIBRARY_KINDS.map((kind) => (
        <span key={kind} className="isles-library-chip" data-kind={kind}>
          {KIND[kind].short} {counts[kind] ?? "–"}
        </span>
      ))}
    </span>
  );
}

/** A reader's card: what it reads, by kind, as its reading list gives it. */
function ReaderCard({
  catalog,
  reader,
}: {
  catalog: MemoryCatalog;
  reader: HallReader;
}) {
  return (
    <div className="isles-library-card">
      <p className="isles-library-card-sub">
        {reader.harness} · {reader.project}
      </p>
      {LIBRARY_KINDS.map((kind) => {
        const items = hallReads(catalog, reader, kind);
        if (!items.length) return null;
        return (
          <section key={kind}>
            <h4 data-kind={kind}>{KIND[kind].short}</h4>
            <ul>
              {items.map((item) => (
                <li key={item.entry.id} data-counted={item.counted}>
                  {item.entry.path}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * The Library opened in place, standing at `at` (its floor's centre, in
 * world metres, the building's own centre `dz` in front of the plot's).
 */
export function islesLibraryPlace(
  facts: IslesLibraryFacts,
  at: { x: number; y: number; z: number },
  building: { w: number; h: number; d: number },
  dz: number,
  phone: boolean,
  slot?: IslesInPlacePlace["slot"],
): IslesInPlacePlace {
  const rect = islesPrototypeRect(at, ISLES_GROUND, dz);
  const rise = riseOf(facts);
  const { catalog } = facts;
  const wall = wallCases(facts);
  const x0 = -2.3;
  const cw = (4.35 - x0) / Math.max(1, wall.length);
  const { slots: seats, more } = slots(facts);
  const readerCard = (seat: IslesLibrarySeat) =>
    catalog
      ? {
          title: seat.reader.name,
          body: <ReaderCard catalog={catalog} reader={seat.reader} />,
        }
      : undefined;

  // The first level's words: the board, the shelves' signs and the tables' plates.
  const firstLabels: IslesInPlaceLabel[] = [
    {
      id: "made",
      look: "library-sign",
      rect: rect(-3.45, FL + 2.95, BACK + 0.4, 2.0, 0.4),
      content: (
        <span>
          <b>Made by agents</b>
          <small>{plural(facts.made, "thing")} made</small>
        </span>
      ),
    },
    ...wall.map((one, i) => ({
      id: `case:${one.id}`,
      look: "library-sign",
      rect: rect(x0 + cw * (i + 0.5), FL + 2.95, BACK + 0.6, cw - 0.1, 0.42),
      content: (
        <span>
          <b>{one.title}</b>
          <small>
            {plural(caseBooks(facts, one).length, "file")} · read by{" "}
            {caseReaders(facts, one)}
          </small>
        </span>
      ),
    })),
    ...(facts.note
      ? [
          {
            id: "note",
            look: "library-note",
            rect: rect(0, FL + 1.2, 0, 4, 0.5),
            content: <span>{facts.note}</span>,
          },
        ]
      : []),
  ];
  // A plate on each table: its project.
  for (const row of [0, 1]) {
    const inRow = seats.filter((one) => one.row === row && one.seat);
    let i = 0;
    while (i < inRow.length) {
      let j = i;
      while (
        j + 1 < inRow.length &&
        inRow[j + 1]!.project === inRow[i]!.project
      )
        j++;
      const first = inRow[i]!;
      firstLabels.push({
        id: `table:${row}:${first.project}`,
        look: "library-plate",
        rect: rect(
          (first.x + inRow[j]!.x) / 2,
          FL + 0.45,
          first.z + 0.9,
          1.4,
          0.24,
        ),
        content: <span>{first.seat!.reader.project}</span>,
      });
      i = j + 1;
    }
  }
  const moreSlot = seats.find((one) => !one.seat);
  if (moreSlot)
    firstLabels.push({
      id: "more",
      look: "library-plate",
      rect: rect(moreSlot.x, FL + 1.1, moreSlot.z + 0.5, 1.2, 0.24),
      content: <span>+{more} more</span>,
    });

  // The prototype's Library bar over the front: a wooden board named
  // Library holding its buttons, All shelves first; on a phone in two rows,
  // its name and All shelves over the other two.
  const BAR = WALL + 1.0;
  const barAt = (desk: [number, number], hand: [number, number]) =>
    phone ? { x: hand[0], y: BAR + hand[1] } : { x: desk[0], y: BAR };
  // On a desktop the prototype's search field stands in the bar after its
  // name (a label holding the shared field); a phone's is under the path.
  const bar = {
    back: barAt([1.1, 0], [0, 0.35]),
    search: barAt([-0.8, 0], [0, 0]),
    shelves: barAt([1.95, 0], [1.4, 0.7]),
    past: barAt([3.3, 0], [-1.8, 0]),
    made: barAt([4.85, 0], [1.8, 0]),
  };
  if (!phone)
    firstLabels.unshift({
      id: "search",
      look: "library-search",
      rect: rect(bar.search.x, bar.search.y, BACK, 4.1, 0.5),
      content: null,
      search: true,
    });
  firstLabels.unshift({
    id: "bar",
    look: "library-bar-back",
    rect: rect(
      bar.back.x,
      bar.back.y,
      BACK,
      phone ? 8.6 : 10.6,
      phone ? 1.5 : 0.72,
    ),
    content: <span data-rows={phone ? "2" : undefined}>Library</span>,
  });

  // The first level's controls: the bar, each reader and each reader's card.
  const columns = phone ? 3 : 6;
  const cardW = phone ? 2.4 : 1.9;
  const madeList = facts.madeList ?? [];
  const firstControls: IslesInPlaceControl[] = [
    {
      id: "shelves",
      label: "All shelves",
      look: "library-bar",
      text: "▲ All shelves",
      up: { target: null },
      rect: rect(bar.shelves.x, bar.shelves.y, BACK, phone ? 3.2 : 1.25, 0.5),
    },
    {
      id: "made-list",
      label: `Made by agents: ${facts.made}`,
      look: "library-bar-sec",
      text: `Made by agents · ${facts.made.toLocaleString()}`,
      rect: rect(bar.made.x, bar.made.y, BACK, phone ? 3.8 : 1.55, 0.5),
      card: {
        title: "Made by agents",
        body: madeList.length ? (
          <ul className="isles-library-made">
            {madeList.map((one) => (
              <li key={one.id}>
                <b>{one.title}</b>
                <small>{one.kind}</small>
              </li>
            ))}
          </ul>
        ) : (
          <p className="isles-library-card-sub">
            Nothing agents made here yet.
          </p>
        ),
      },
    },
    {
      id: "past",
      label: `Past readers: ${facts.past}`,
      look: "library-bar-sec",
      text: `Past readers · ${facts.past.toLocaleString()}`,
      rect: rect(bar.past.x, bar.past.y, BACK, phone ? 3.6 : 1.3, 0.5),
      card: {
        title: "Past readers",
        body: (
          <p className="isles-library-card-sub">
            {plural(facts.past, "agent")} read here before and moved out.
          </p>
        ),
      },
    },
    ...seats.flatMap((one): IslesInPlaceControl[] => {
      const seat = one.seat;
      if (!seat) return [];
      return [
        {
          id: `reader:${seat.reader.id}`,
          label: `${seat.reader.name}, ${seat.reader.harness}, ${seat.reader.project}`,
          text: seat.reader.name,
          rect: rect(one.x, FL + 0.75, one.z + 0.3, 0.7, 1.1),
          card: readerCard(seat),
        },
      ];
    }),
    ...facts.seats.slice(0, columns * 2).map((seat, n): IslesInPlaceControl => {
      const row = Math.floor(n / columns);
      const inRow = Math.min(columns, facts.seats.length - row * columns);
      const column = n % columns;
      const counts = catalog
        ? hallCounts(catalog, seat.reader)
        : { instructions: null, rules: null, memory: null };
      return {
        id: `card:${seat.reader.id}`,
        label: `${seat.reader.name}'s reading list`,
        look: "library-card",
        rect: rect(
          (column - (inRow - 1) / 2) * (cardW + 0.2),
          0,
          4.3 + row * 1.5,
          cardW,
          0.9,
        ),
        card: readerCard(seat),
        content: (
          <span
            className="isles-library-reader"
            style={
              {
                "--c": harnessColour(seat.reader.agent.harness ?? ""),
              } as React.CSSProperties
            }
          >
            <b>{seat.reader.name}</b>
            <small>
              {seat.reader.harness} · {seat.reader.project}
            </small>
            <Chips counts={counts} />
          </span>
        ),
      };
    }),
  ];

  // The second level: each floor's note beside the tower, each shelf's chip.
  const list = floors(facts);
  const secondLabels: IslesInPlaceLabel[] = list.flatMap((one, i) => {
    const y = WALL + i * FH;
    const sources = one.sources.slice(0, 6);
    const files = caseBooks(facts, one).length;
    return [
      {
        id: `floor:${one.id}`,
        look: "library-floor",
        rect: rect(-TW / 2 - 2.0, y + FH / 2, BACK + TD, 3.0, 0.8),
        content: (
          <span>
            <b>{one.title}</b>
            <small>
              {plural(files, "file")} · {one.sub}
            </small>
          </span>
        ),
      },
      ...sources.map((source, j) => {
        const { x, bw } = shelfX(sources.length, j);
        const count = catalog
          ? (entriesBySource(catalog).get(source.id)?.length ?? 0)
          : 0;
        return {
          id: `shelf:${one.id}:${source.id}`,
          look: "library-shelf",
          // The prototype's plaque: kind and count over the file's name.
          rect: rect(x, y + 1.55, BACK + 0.7, bw, 0.56),
          content: (
            <span data-kind={source.kind}>
              <b>
                {KIND[source.kind].short.toUpperCase()} {count}
              </b>
              <small>{librarySourceName(source)}</small>
            </span>
          ),
        };
      }),
    ];
  });
  // The field beside the shelves' bar too, as the prototype's second bar.
  if (!phone)
    secondLabels.unshift({
      id: "search",
      look: "library-search",
      rect: rect(-3.4, WALL + list.length * FH + 3.2, BACK + TD, 4.2, 0.5),
      content: null,
      search: true,
    });
  const secondControls: IslesInPlaceControl[] = [
    {
      id: "reading-room",
      label: "Reading room",
      look: "library-bar",
      text: "▼ Reading room",
      down: true,
      rect: rect(0, WALL + list.length * FH + 3.2, BACK + TD, 2.4, 0.5),
    },
  ];

  const steps = (level: TownInPlaceLevel): readonly TownInPlaceStep[] =>
    level === 2
      ? [
          { label: "Reading room", level: 1, target: null },
          { label: "All shelves", level: 2, target: null },
        ]
      : [{ label: "Reading room", level: 1, target: null }];
  return {
    key: "library",
    name: "Library",
    // The prototype's search field, in its bar on a desktop and under the
    // path on a phone (InPlaceSearch.tsx).
    search: {
      placeholder: "Search memory and what agents made",
      inPlace: !phone,
    },
    hasUpper: true,
    steps,
    slot,
    controls: (level) => (level === 2 ? secondControls : firstControls),
    labels: (level) => (level === 2 ? secondLabels : firstLabels),
    drawing: {
      key: "library",
      at,
      size: building,
      rise,
      walls: 0xf1e6cf,
      civic: true,
      facts: JSON.stringify([
        facts.host,
        facts.seats.map((seat) => [
          seat.reader.id,
          seat.reader.projectId,
          seat.look,
        ]),
        facts.cases.map((one) => [one.id, one.sources.map((s) => s.id)]),
        catalog?.entries.length ?? 0,
      ]),
      inside: [],
      upper: [],
      art: {
        inside: (k) => readingRoom(k, facts),
        upper: (k) => tower(k, facts),
      },
    },
    frame: (level) => {
      if (level === 2) {
        const H = list.length * FH;
        return islesPrototypeFrame(
          rect,
          phone ? -1.6 : 0,
          WALL + H / 2 + 1.2,
          -0.6,
          (H + WALL + 4) * 2,
          phone,
        );
      }
      // Farther than the prototype's 19: World's reading room is larger.
      return islesPrototypeFrame(
        rect,
        0,
        1.5,
        phone ? 3.2 : 1.2,
        phone ? 40 : 22.5,
        phone,
      );
    },
  };
}
