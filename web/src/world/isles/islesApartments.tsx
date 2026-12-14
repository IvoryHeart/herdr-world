import {
  CapsuleGeometry,
  CircleGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
} from "three";
import { apartmentBlockName } from "../../../../shared/apartmentBlocks";
import type { ApartmentResident } from "../../../../shared/apartments";
import { harnessColour } from "../../../../shared/harnessLabels";
import type {
  ApartmentsControl,
  ApartmentsInPlace,
  ApartmentsSpot,
} from "../places/apartments/useApartmentsInPlace";
import { residentLook } from "../places/apartments/residentLook";
import type { TownLook } from "../spatial/look";
import { TERMINAL_COLOR_HEX } from "../terminalColor";
import { islesBeanHead, islesFigure } from "./islesFigure";
import {
  glass,
  type IslesKit,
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
import "./islesCivicInside.css";

/**
 * Apartments opened in place in the World view (task 6.2): the shared place
 * (places/apartments/useApartmentsInPlace.tsx) drawn as the prototype draws
 * it (docs/design/world-view/prototype.html, the Apartments' `apBuild`,
 * `apFlat`, `apFillFloor` and `apGrowArt`), in its units: the lobby with
 * its resident board, desk, plants and concierge; one block per harness in
 * the order World publishes them, a ground floor of mailboxes and doors
 * and two floors of three flats (today, then yesterday), each flat with its
 * pastel wall, night window, picture, bed and lamp, a resident asleep under
 * a blanket in its colour or the bed made. The second level grows the
 * block's older floors above its roof, a day a floor.
 */

/** Blocks side by side on the first level (Town's TOWN_APARTMENTS_BLOCKS_WIDE). */
export const ISLES_APARTMENTS_WIDE = 4;

const P = 0.5;
const GH = 1.8;
const FH = 1.8;
const BW = 4.3;
const FW = 1.43;
const ZB = 1.0;
const ZF = 2.2;
const LW = 3.4;
const LX = -9.05;
const TOP = GH + 2 * FH;
/** The block's own flat-floors, under the ones the second level grows. */
const LOWER = 2;
/**
 * A lobby floor's top: its newest day on the upper floor, the one before
 * below (owner try 6, item 9: the top floor shows the latest).
 */
const lobbyY = (f: number) => floorY(LOWER - 1 - f);
/** Flats a floor, as the prototype draws them. */
const FLATS = 3;
/** Floors the second level draws at least. */
const UPPER_FLOORS = 4;
const bx = (b: number) => -5.0 + b * 4.5;
const floorY = (f: number) => GH + f * FH + 0.06;

const sandPlain = lit("#e6d6b4");
const sand = lit("#e2cfa8");
const trim = lit("#f3ead6");
const roof = lit("#8f8f94");
const roofD = lit("#6c6e74");
const navy = lit("#243a63");
const gold = lit("#d9b24a");
const wood = lit("#7a5536");
const woodL = lit("#a0714a");
const linen = lit("#f4f0e6");
const made = lit("#e7e1d4");
const frame = lit("#f4efe6");
const night = lit("#1f2f56");
const moon = glass("#fff4c8");
const lamp = glass("#f6e7b0");
const pot = lit("#b2643a");
const leaf = lit("#5a9a52");
const board = lit("#2a1d14");
const desk = lit("#6e4a2e");
const floorM = lit("#b98a5e");
const PASTEL = [
  "#f3dfe6",
  "#e3e8f6",
  "#e6f1e2",
  "#f6ecd6",
  "#ece2f3",
  "#dff0ef",
];
const PICTURES = ["#7fae9d", "#e0a458", "#c07a95", "#7b8db1"];

/** A colour `k` of the way from `hex` to white. */
function tint(hex: string, k: number) {
  const n = Number.parseInt(hex.slice(1), 16);
  const ch = (shift: number) => {
    const v = (n >> shift) & 255;
    return Math.round(v + (255 - v) * k)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${ch(16)}${ch(8)}${ch(0)}`;
}

const blockColour = (harness: string | null) =>
  harness ? harnessColour(harness) : "#9aa0a6";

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

/** A flat at `x` on the floor whose top is `y`: walls, window, picture, bed, lamp. */
function flat(
  k: IslesKit,
  x: number,
  y: number,
  wall: string,
  last: boolean,
  picture: string,
) {
  k.box(FW - 0.02, FH - 0.1, 0.06, lit(wall), x, y + (FH - 0.1) / 2, ZB + 0.03);
  if (!last)
    k.box(
      0.05,
      FH - 0.1,
      ZF - ZB,
      trim,
      x + FW / 2,
      y + (FH - 0.1) / 2,
      (ZB + ZF) / 2,
    );
  k.box(FW - 0.02, 0.04, ZF - ZB, floorM, x, y + 0.02, (ZB + ZF) / 2);
  // A night window with a moon, and a small picture.
  k.box(0.46, 0.54, 0.03, frame, x - 0.36, y + 1.12, ZB + 0.07);
  k.box(0.38, 0.46, 0.02, night, x - 0.36, y + 1.12, ZB + 0.09);
  k.mesh(new CircleGeometry(0.06, 10), moon, x - 0.28, y + 1.24, ZB + 0.105);
  k.box(0.02, 0.46, 0.025, frame, x - 0.36, y + 1.12, ZB + 0.1);
  k.box(0.26, 0.2, 0.02, wood, x + 0.34, y + 1.22, ZB + 0.07);
  k.box(0.2, 0.14, 0.02, lit(picture), x + 0.34, y + 1.22, ZB + 0.085);
  // The bed, the bedside table and its lamp.
  k.box(1.0, 0.16, 0.52, wood, x - 0.07, y + 0.14, 1.62);
  k.box(0.96, 0.1, 0.48, linen, x - 0.07, y + 0.27, 1.62);
  k.box(0.06, 0.44, 0.54, woodL, x - 0.59, y + 0.24, 1.62);
  k.box(0.2, 0.07, 0.34, linen, x - 0.45, y + 0.35, 1.62);
  k.box(0.22, 0.3, 0.26, woodL, x + 0.58, y + 0.15, 1.3);
  k.cyl(0.03, 0.04, 0.14, 6, gold, x + 0.58, y + 0.37, 1.3);
  k.mesh(
    new CylinderGeometry(0.05, 0.08, 0.1, 10),
    lamp,
    x + 0.58,
    y + 0.48,
    1.3,
  );
}

/**
 * A sleeper (owner try 6, item 12): a bean's round head on the pillow, its
 * eyes closed, under a soft rounded blanket, at 0.6.
 */
function sleeper(
  k: IslesKit,
  look: TownLook,
  blanket: string,
  x: number,
  y: number,
) {
  const g = k.grp(x, y, 1.64);
  g.scale.setScalar(0.6);
  // Its face up, the top of its head to the pillow's end (-x).
  const pillow = k.grp(-0.55, 0.21, 0, g);
  pillow.rotation.x = -Math.PI / 2;
  const head = k.grp(0, 0, 0, pillow);
  head.rotation.z = Math.PI / 2;
  head.scale.setScalar(0.66);
  islesBeanHead(k, look, head, { asleep: true });
  const cover = k.mesh(
    new CapsuleGeometry(0.22, 0.78, 6, 16),
    lit(blanket),
    0.14,
    0.14,
    0,
    g,
  );
  cover.rotation.z = Math.PI / 2;
  cover.scale.set(1, 1, 1.25);
}

/** A floor's three flats and who sleeps in them. */
function floor(
  k: IslesKit,
  x: number,
  y: number,
  seed: number,
  residents: readonly ApartmentResident[],
) {
  for (let n = 0; n < FLATS; n++) {
    const fx = x + (n - 1) * FW;
    flat(
      k,
      fx,
      y,
      PASTEL[(seed + n * 3) % PASTEL.length]!,
      n === FLATS - 1,
      PICTURES[(seed + n) % PICTURES.length]!,
    );
    const resident = residents[n];
    if (resident) {
      const look = residentLook(resident);
      const blanket =
        (resident.appearance?.color &&
          TERMINAL_COLOR_HEX[resident.appearance.color]) ||
        look.shirt;
      sleeper(k, look, blanket, fx - 0.07, y + 0.32);
    } else k.box(0.72, 0.05, 0.46, made, fx + 0.02, y + 0.345, 1.62);
  }
}

/** The lobby and every shown block's ground floor and two flat-floors. */
function lobby(k: IslesKit, shared: ApartmentsInPlace, phone: boolean) {
  k.box(LW - 0.3, 3.3, 0.06, sandPlain, LX, 1.9, ZB + 0.03);
  k.box(LW - 0.3, 0.04, ZF - ZB, floorM, LX, 0.22, 1.6);
  // The residents board in its wooden frame, as tall as its rows.
  const [, boardY, boardW, boardH] = lobbyBoard(
    shared.lobby.blocks.length,
    phone,
  );
  k.box(boardW, boardH, 0.06, board, LX, boardY, ZB + 0.08);
  k.box(boardW + 0.12, boardH + 0.12, 0.03, wood, LX, boardY, ZB + 0.05);
  shared.lobby.blocks.forEach((block, b) =>
    k.box(
      0.08,
      0.08,
      0.01,
      lit(blockColour(block.harness)),
      LX - 0.75,
      2.82 - b * 0.2,
      ZB + 0.115,
    ),
  );
  k.box(1.5, 0.62, 0.42, desk, LX, 0.51, 1.75);
  k.box(1.6, 0.05, 0.5, woodL, LX, 0.84, 1.75);
  for (const s of [-1, 1]) {
    k.cyl(0.14, 0.1, 0.26, 10, pot, LX + s * 1.25, 0.33, 1.8);
    k.mesh(new IcosahedronGeometry(0.24, 0), leaf, LX + s * 1.25, 0.65, 1.8);
  }
  k.box(0.2, 0.02, 0.14, linen, LX + 0.4, 0.875, 1.75);
  k.sphere(0.05, gold, LX - 0.5, 0.9, 1.75);
  islesFigure(
    k,
    CONCIERGE,
    "stand",
    { x: LX, y: 0.2, z: 1.3 },
    { scale: 0.72 },
  );
  shared.lobby.blocks.forEach((block, i) => {
    const b = shared.lobby.start + i;
    const x = bx(b);
    const colour = blockColour(block.harness);
    k.box(
      BW - 0.3,
      GH - 0.25,
      0.06,
      lit(tint(colour, 0.72)),
      x,
      0.2 + (GH - 0.25) / 2,
      ZB + 0.03,
    );
    k.box(BW - 0.3, 0.04, ZF - ZB, floorM, x, 0.22, 1.6);
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 4; c++)
        k.box(
          0.15,
          0.12,
          0.03,
          gold,
          x - 1.55 + c * 0.17,
          1.1 - r * 0.15,
          ZB + 0.08,
        );
    for (const s of [-1, 1])
      k.box(0.4, 1.05, 0.05, navy, x + s * 0.21, 0.73, ZB + 0.08);
    k.box(1.0, 0.14, 0.07, lit(colour), x, 1.33, ZB + 0.09);
    k.box(0.42, 0.3, 0.03, frame, x + 1.4, 0.95, ZB + 0.08);
    k.cyl(0.1, 0.08, 0.2, 8, pot, x + 0.75, 0.3, 1.5);
    k.mesh(new IcosahedronGeometry(0.17, 0), leaf, x + 0.75, 0.52, 1.5);
    for (let f = 0; f < 2; f++)
      floor(k, x, lobbyY(f), b * 2 + f, shared.lobby.floors[i]?.[f] ?? []);
  });
}

/** The grown block's older floors, from `base` (the second level's floor). */
function grown(
  k: IslesKit,
  shared: ApartmentsInPlace,
  base: number,
  floors: number,
) {
  const b = shared.older.index;
  const x = bx(b);
  for (let f = 0; f < floors; f++) {
    const y = TOP - base + f * FH;
    // The page's newest day on top, its older ones below.
    const residents = shared.older.floors[floors - 1 - f] ?? [];
    k.box(BW, FH, ZB + 2.2, sand, x, y + FH / 2, (ZB - 2.2) / 2);
    for (const s of [-1, 1])
      k.box(0.16, FH, 4.4, sand, x + s * (BW / 2 - 0.08), y + FH / 2, 0);
    k.box(BW, 0.12, 4.4, trim, x, y, 0);
    floor(k, x, y + 0.06, b * 2 + f + 2, residents);
  }
  // Its roof, lifted onto the newest floor.
  const y = TOP - base + floors * FH;
  k.box(BW + 0.2, 0.22, 4.6, roof, x, y + 0.11, 0);
  k.box(BW + 0.3, 0.12, 0.16, roofD, x, y + 0.28, 2.25);
}

/** Where a shared spot stands, in the prototype's units (x, y, w, h). */
function spotOf(
  shared: ApartmentsInPlace,
  spot: ApartmentsSpot,
  level: 1 | 2,
  phone: boolean,
): [number, number, number, number] {
  const ox = bx(shared.older.index);
  const roofY = TOP + upperFloors(shared) * FH;
  const block = (i: number) => bx(shared.lobby.start + i);
  const shownX = shared.lobby.blocks.length
    ? (block(0) + block(shared.lobby.blocks.length - 1)) / 2
    : bx(0);
  switch (spot.at) {
    case "concierge":
      return [LX, 0.55, 2.6, 0.55];
    case "board":
      return lobbyBoard(shared.lobby.blocks.length, phone);
    case "blocks":
      return [shownX, GH + FH, 7, 0.6];
    case "directory":
      return [ox, roofY + 1.0, 4.4, 0.6];
    case "plate": {
      // As wide as its words, not its block (port-70, X29).
      if (level === 1) return [block(spot.block), TOP + 1.35, 2.6, 0.8];
      // On the second level the other blocks' plates stand in a column
      // beside the grown tower (above it on a phone), so it frames close.
      const grownKey = shared.older.block?.harness ?? null;
      const n = shared.lobby.blocks
        .slice(0, spot.block)
        .filter((one) => one.harness !== grownKey).length;
      return phone
        ? [ox, roofY + 1.75 + n * 0.95, 2.6, 0.8]
        : [ox + BW / 2 + 1.5, roofY - 0.4 - n * 0.95, 2.6, 0.8];
    }
    case "day":
    case "floor":
      if (spot.level === 1)
        return spot.at === "day"
          ? [block(spot.block) + 0.55, lobbyY(spot.floor) + 0.2, 3.0, 0.34]
          : [block(spot.block), lobbyY(spot.floor) + FH / 2, BW, FH];
      return spot.at === "day"
        ? phone
          ? [ox + 0.55, olderY(shared, spot.floor) + 0.2, 3.0, 0.34]
          : [ox - BW / 2 - 1.85, olderY(shared, spot.floor) + FH / 2, 3.3, 0.7]
        : [ox, olderY(shared, spot.floor) + FH / 2 - 0.06, BW, FH];
    case "flat":
      // As tall as the prototype's tags, two fifths of the floor, under
      // its ceiling and over the bed.
      return [
        (spot.level === 1 ? block(spot.block) : ox) + (spot.flat - 1) * FW,
        (spot.level === 1 ? lobbyY(spot.floor) : olderY(shared, spot.floor)) +
          1.36,
        1.34,
        TAG_H,
      ];
  }
}

/**
 * The lobby's residents board: its heading and a row a harness, hung from
 * under the ceiling and never lower than above the concierge's head, so a
 * phone's close camera still shows his face under it. Returns its middle
 * x, y and its w, h.
 */
const BOARD_W = 2.3;
const BOARD_TOP = 3.25;
/**
 * Its lowest foot: above the concierge's head as a phone's close camera
 * sees it, a little lower on a desktop's, which looks from further off.
 */
const BOARD_FOOT = { phone: 1.95, desktop: 1.75 };
/** @internal exported for islesApartments.test.ts. */
export function lobbyBoard(
  rows: number,
  phone: boolean,
): [number, number, number, number] {
  const foot = phone ? BOARD_FOOT.phone : BOARD_FOOT.desktop;
  const h = Math.min(BOARD_TOP - foot, 0.45 + 0.3 * Math.max(1, rows));
  return [LX, BOARD_TOP - h / 2, BOARD_W, h];
}

/** A resident's tag's height, in metres. */
const TAG_H = 0.72;

/** Floors grown above the roof: the directory page's days, as Town's. */
const upperFloors = (shared: ApartmentsInPlace) =>
  Math.max(UPPER_FLOORS, shared.older.block?.floors.length ?? 0);

/**
 * The top of the older block's floor `f`, grown above its roof as Town
 * grows its block: the page's newest day on top, older below (owner try 6,
 * item 9), while the block's own floors keep the lobby's two.
 */
const olderY = (shared: ApartmentsInPlace, f: number) =>
  TOP + (upperFloors(shared) - 1 - f) * FH + 0.06;

/** A resident's tag, in the prototype's two lines: its name, then when. */
function tagged(
  shared: ApartmentsInPlace,
  control: ApartmentsControl,
): ApartmentsControl {
  const { spot } = control;
  if (spot.at === "flat") {
    const resident =
      spot.level === 1
        ? shared.lobby.floors[spot.block]?.[spot.floor]?.[spot.flat]
        : shared.older.floors[spot.floor]?.[spot.flat];
    const text = typeof control.text === "string" ? control.text : "";
    const when = text.slice(text.lastIndexOf(" · ") + 3);
    if (!resident) return control;
    const colour = blockColour(resident.harness);
    return {
      ...control,
      text: undefined,
      look: "apt-tag",
      content: (
        <span
          className="isles-apt-tag"
          data-away={resident.away_agent_id ? "" : undefined}
          style={{ "--c": colour } as React.CSSProperties}
        >
          <b>{resident.name}</b>
          <small>{when}</small>
        </span>
      ),
    };
  }
  if (spot.at === "plate") {
    const block = shared.lobby.blocks[spot.block];
    if (!block) return control;
    return {
      ...control,
      text: undefined,
      look: "apt-plate",
      content: (
        <span
          className="isles-apt-plate"
          style={{ "--c": blockColour(block.harness) } as React.CSSProperties}
        >
          <span>
            ▲ <b>{apartmentBlockName(block.harness)}</b>
          </span>
          <small>{block.count.toLocaleString("en-US")} · older floors</small>
        </span>
      ),
    };
  }
  if (spot.at === "day")
    return {
      ...control,
      // The older floors' days are the prototype's gold side plates.
      look: spot.level === 2 ? "apt-older-day" : "apt-day",
    };
  if (spot.at === "concierge")
    return {
      ...control,
      text: undefined,
      look: "apt-desk",
      content: (
        <span className="isles-apt-desk">
          Concierge <small>Search everyone</small>
        </span>
      ),
    };
  if (spot.at === "board")
    return {
      ...control,
      text: undefined,
      look: "apt-board",
      content: (
        <span className="isles-apt-board">
          <b>Residents</b>
          {shared.lobby.blocks.map((block) => (
            <span key={block.harness ?? ""}>
              <i style={{ background: blockColour(block.harness) }} />
              <span>{apartmentBlockName(block.harness)}</span>
              <em>{block.count.toLocaleString("en-US")}</em>
            </span>
          ))}
        </span>
      ),
    };
  if (spot.at === "directory") return { ...control, look: "library-bar" };
  return control;
}

/**
 * The place as the World view's controller takes it: its building's floor
 * centre at `at`, `building` big, its centre `dz` in front of its plot's.
 */
export function islesApartmentsPlace(
  shared: ApartmentsInPlace,
  at: { x: number; y: number; z: number },
  building: { w: number; h: number; d: number },
  dz: number,
  phone: boolean,
): IslesInPlacePlace {
  const rect = islesPrototypeRect(at, ISLES_GROUND, dz);
  const base = (at.y + building.h - ISLES_GROUND) / P;
  const floors = upperFloors(shared);
  /** Each control's spot, and the x its controls span, a level at a time. */
  const pin = (
    level: 1 | 2,
    controls: readonly ApartmentsControl[],
  ): IslesInPlaceControl[] & { span?: [number, number] } => {
    let lo = Infinity;
    let hi = -Infinity;
    const out: IslesInPlaceControl[] & { span?: [number, number] } =
      controls.map((control) => {
        const { spot, ...rest } = tagged(shared, control);
        const [x, y, w, h] = spotOf(shared, spot, level, phone);
        lo = Math.min(lo, x - w / 2);
        hi = Math.max(hi, x + w / 2);
        return { ...rest, rect: rect(x, y, ZF + 0.1, w, h) };
      });
    out.span = [lo, hi];
    return out;
  };
  const first = pin(1, shared.controls(1));
  const second = pin(2, shared.controls(2));
  // The prototype's "Back to the complex" beside the grown block's
  // Directory, on a desktop (a phone's path keeps its Back).
  const directory = second.find((control) => control.id === "directory");
  // And its "Search everyone" on the Directory's other side: the
  // concierge's search, as the prototype's older floors carry it.
  const search = first.find((control) => control.id === "concierge")?.card;
  if (directory && search && !phone)
    second.push({
      id: "search",
      label: "Search everyone",
      text: "Search everyone",
      look: "library-bar",
      card: search,
      rect: {
        ...directory.rect,
        x: directory.rect.x - 1.5,
        w: 1.8,
      },
    });
  if (directory && !phone)
    second.push({
      id: "complex",
      label: "Back to the complex",
      text: "▾ Back to the complex",
      look: "library-bar",
      down: true,
      rect: {
        ...directory.rect,
        x: directory.rect.x + 1.5,
        w: 1.8,
      },
    });
  /**
   * A level framed at `tx`, wide enough for its controls (a desktop keeps
   * the prototype's centre; a phone centres on them).
   */
  const fit = (
    span: [number, number] | undefined,
    tx: number,
  ): { tx: number; w: number } => {
    if (!span || !Number.isFinite(span[0]))
      return { tx, w: phone ? 5.2 : 0.04 };
    if (phone) return { tx: (span[0] + span[1]) / 2, w: span[1] - span[0] };
    return {
      // Centred on its controls, so the complex spans the window as the
      // prototype's does; islesPlacePose keeps a desktop's 1.45 height
      // margin, and a width needs a quarter spare (the controls stand on the
      // front, nearer).
      tx: (span[0] + span[1]) / 2,
      w: ((span[1] - span[0]) * 1.25) / 1.45,
    };
  };
  // The prototype's lobby framing, unless the shown blocks slid past its
  // four (more harnesses): then on them.
  // A desktop's lobby frames its gold side plates too, at its left
  // (port-70, X29: they stood clipped at the window's edge).
  const side = LX - LW / 2 - 1.2 - 1.0;
  const one = fit(
    first.span && !phone && Number.isFinite(first.span[0])
      ? [Math.min(first.span[0], side), first.span[1]]
      : first.span,
    shared.lobby.start && first.span
      ? (first.span[0] + first.span[1]) / 2
      : -0.8,
  );
  const two = fit(second.span, bx(shared.older.index) - 1.5);
  // The gold side plates and each block's count of sleepers.
  const firstLabels: IslesInPlaceLabel[] = [
    ...(phone
      ? []
      : ["Latest", "Before"].map((day, f) => ({
          id: `side:${f}`,
          look: "apt-side",
          rect: rect(LX - LW / 2 - 1.2, lobbyY(f) + 0.8, ZF, 2.0, 0.6),
          content: (
            <span>
              {day}
              <small>newest first</small>
            </span>
          ),
        }))),
    ...shared.lobby.blocks.map((block, i) => ({
      id: `asleep:${block.harness ?? ""}`,
      look: "apt-asleep",
      rect: rect(bx(shared.lobby.start + i) + 1.4, 0.55, ZF, 1.7, 0.3),
      content: <span>{block.count.toLocaleString("en-US")} asleep</span>,
    })),
  ];
  return {
    key: "apartments",
    name: shared.name,
    // The prototype's search field under the path (InPlaceSearch.tsx).
    search: { placeholder: "Search residents: name, project, day" },
    hasUpper: true,
    steps: shared.steps,
    slot: shared.slot,
    controls: (level) => (level === 2 ? second : first),
    labels: (level) => (level === 2 ? [] : firstLabels),
    drawing: {
      key: "apartments",
      at,
      size: building,
      rise: (TOP - base + floors * FH + 1.6) * P,
      walls: 0xe6d6b4,
      civic: true,
      facts: JSON.stringify([
        shared.lobby.start,
        shared.lobby.blocks.map((block) => block.harness),
        shared.lobby.floors.map((block) =>
          block.map((list) =>
            list
              .slice(0, FLATS)
              .map((r) => [r.id, r.appearance?.color, r.shown_look?.look]),
          ),
        ),
        shared.older.index,
        floors,
        shared.older.floors.map((list) =>
          list
            .slice(0, FLATS)
            .map((r) => [r.id, r.appearance?.color, r.shown_look?.look]),
        ),
      ]),
      inside: [],
      upper: [],
      art: {
        inside: (k) => lobby(k, shared, phone),
        upper: (k) => grown(k, shared, base, floors),
      },
    },
    frame: (level) =>
      level === 2
        ? islesPrototypeFrame(
            rect,
            two.tx,
            (GH + TOP + floors * FH + 1.3) / 2,
            0,
            phone
              ? Math.max(44, (TOP + floors * FH + 1.3 - GH) * 3.6)
              : Math.max(29, (TOP + floors * FH + 1.3 - GH) * 2.4),
            phone,
            two.w,
          )
        : islesPrototypeFrame(
            rect,
            one.tx,
            3.3,
            0,
            phone ? 36 : 26,
            phone,
            one.w,
          ),
  };
}

/** How many flats each level asks the service for: the prototype's three. */
export function islesApartmentsFlatsAsked() {
  return { lobby: () => FLATS, upper: FLATS };
}
