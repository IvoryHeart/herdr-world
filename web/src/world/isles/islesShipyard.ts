import type {
  ShipyardInPlace,
  ShipyardPierArt,
  ShipyardSpot,
  ShipyardStation,
} from "../places/shipyard/useShipyardInPlace";
import {
  type IslesHarbour,
  type IslesPier,
  ISLES_PIER_LENGTH,
  ISLES_PIER_PLANKS,
  ISLES_PIER_SHIPS,
} from "./islesHarbour";
import { ISLES_BEACH } from "./islesPlaces";
import type { IslesInPlaceDrawing, IslesPiece } from "./islesInPlaceMeshes";
import type {
  IslesInPlaceControl,
  IslesInPlaceLabel,
  IslesInPlacePlace,
  IslesRect,
} from "./islesPlaceController";

/**
 * The harbour opened in place in the World view (task 6.2): the shared
 * Shipyard place (places/shipyard/useShipyardInPlace.tsx) on the harbour
 * the stage already draws (islesHarbour.ts). It has no building. Its first
 * level is the harbour office's notice wall on the beach at the quay's
 * root, a board per drawn project in two rows (and the "+N" board), the
 * harbour master's hut beside it and "Another repository…"; the camera
 * looks out to sea over it. Walking a pier settles the camera beside that
 * pier, on its ships' side, and its stations grow out of the deck: the
 * project's board and the Worlds board on posts, main's checks above them,
 * the signal mast with a lamp per workflow, the crates on the quay.
 */

type Point = { x: number; z: number };
type Local = { x: number; y: number; w: number; h: number };

/** What a walked pier shows: the harbour's ships and planks, four lamps. */
export const ISLES_SHIPYARD_HOLD = {
  ships: ISLES_PIER_SHIPS,
  planks: ISLES_PIER_PLANKS,
  lamps: 4,
};

const DECK_Y = 0.55;
/** The beach the notice wall stands on (islesPlaces.ts's ISLES_BEACH). */
const BASE = ISLES_BEACH;
const BOARD = { w: 0.9, h: 0.38, gap: 0.08 };
const PER_ROW = 4;
/** A phone's boards: one wide column. */
const PHONE_BOARD = { w: 2.2, h: 0.36, gap: 0.08 };
const PANEL = 0x1d2440;
const POST = 0x6b4f3a;
const HUT = 0xd9c8a3;
const ROOF = 0x9a4f3a;
const TONES: Record<string, number> = {
  pass: 0x5fd17a,
  fail: 0xff4a3d,
  pending: 0xffc24a,
  unknown: 0x9aa3ad,
};

/** A piece turned by `turn` about its own centre. */
const turnOf = (turn: number) => (piece: IslesPiece) => ({ ...piece, turn });

/** The camera azimuth that sees `dir` (a horizontal direction) head on from its side. */
const facing = (dir: Point) => Math.atan2(dir.x, dir.z);

/** A pier's own frame: along it from its root, across toward its berths. */
function pierFrame(pier: IslesPier) {
  const dir = { x: Math.cos(pier.angle), z: Math.sin(pier.angle) };
  const across = { x: -dir.z, z: dir.x };
  const at = (along: number, side = 0): Point => ({
    x: pier.root.x + dir.x * along + across.x * side,
    z: pier.root.z + dir.z * along + across.z * side,
  });
  return { dir, across, at, turn: facing(across) };
}

/**
 * Where each station stands on a walked pier: along it, across it, how
 * high. As the prototype's pier (`hbBuild2`), they are spread from root to
 * head, so each one's words stand clear of the next: the slipway by the
 * root, the pull requests' crates, the project's board, the Worlds'
 * cabins, main's checks by the signal mast, the lighthouse at the head.
 */
const STATIONS: Record<
  ShipyardStation,
  { along: number; side: number; y: number; w: number; h: number }
> = {
  slipway: { along: 0.55, side: -0.62, y: 0.46, w: 1.0, h: 0.24 },
  crates: { along: 1.25, side: 0, y: 0.62, w: 0.42, h: 0.34 },
  board: { along: 1.95, side: -0.05, y: 0.75, w: 0.62, h: 0.4 },
  worlds: { along: 2.7, side: 0.15, y: 0.6, w: 0.62, h: 0.24 },
  // Above the deck by the signal mast, level with the lighthouse's lamp,
  // so the boats under it stay in view.
  checks: { along: 3.5, side: -0.1, y: 1.75, w: 1.1, h: 0.5 },
  mast: {
    along: ISLES_PIER_LENGTH - 0.35,
    side: -0.05,
    y: 0.62,
    w: 0.22,
    h: 1.13,
  },
  lighthouse: { along: ISLES_PIER_LENGTH, side: 0, y: 0.62, w: 0.45, h: 1.33 },
};

/** A phone's stations: the boards in one column, every hit 44 px wide. */
const PHONE_STATIONS: typeof STATIONS = {
  ...STATIONS,
  slipway: { along: 0.75, side: -0.62, y: 0.46, w: 1.0, h: 0.24 },
  worlds: { along: 1.4, side: 0.15, y: 0.6, w: 0.62, h: 0.24 },
  crates: { along: -0.35, side: 0, y: 0.62, w: 0.42, h: 0.34 },
  board: { along: 1, side: -0.05, y: 1.9, w: 2.1, h: 0.4 },
  checks: { along: 1, side: -0.1, y: 2.4, w: 2.3, h: 0.85 },
  mast: { along: 1.85, side: -0.05, y: 0.62, w: 0.4, h: 1.13 },
};

/** A desktop pier's board, beside its lighthouse (metres). */
const PIER_CARD = { w: 2.1, h: 0.62 };
/**
 * The camera's pitch over the harbour (radians): the prototype's harbour
 * (`level1.view`, el 0.95) looks down on its piers running side by side; a
 * walked pier is seen lower, from its boats' side, root to lighthouse, its
 * boats whole in front with their tags (0.62: lower than its `level2.view`
 * 0.78, whose larger boats stand taller under its deck).
 */
const HARBOUR_PITCH = 0.95;
const PIER_PITCH = 0.62;

/** A phone's notes, stacked under the boards: where each line stands. */
const PHONE_NOTES = {
  slipway: { along: 1, y: 1.52 },
  worlds: { along: 1, y: 1.44 },
  crates: { along: 1, y: 0.98 },
} as const;

/**
 * The place as the World view's controller takes it: `harbour` as the
 * stage draws it, the walked pier `grown` (its repository) when one is.
 */
export function islesShipyardPlace(
  shared: ShipyardInPlace,
  harbour: IslesHarbour,
  grown: string | null,
  art: ShipyardPierArt | null,
  drawn: number,
  phone = false,
): IslesInPlacePlace {
  // A phone's walked pier keeps its words in one column at its middle,
  // main's checks over the project's board over the notes, and gives every
  // station a 44 px cell.
  const stations = phone ? PHONE_STATIONS : STATIONS;
  // As the prototype's harbour: the camera stands inland and looks out to
  // sea along the quay, its piers running off to the right side by side.
  // The notice wall stands on the beach left of the quay's root, facing
  // the camera.
  const out = { x: -Math.cos(harbour.angle), z: -Math.sin(harbour.angle) };
  const turn = facing(out);
  const right = { x: Math.cos(turn), z: -Math.sin(turn) };
  const centre = {
    x: harbour.root.x + out.x * 0.3 - right.x * 1.6,
    z: harbour.root.z + out.z * 0.3 - right.z * 1.6,
  };
  // The wall's own frame: x along it, y up from the beach, z out to sea.
  const world = (local: { x: number; z: number }): Point => ({
    x: centre.x + right.x * local.x + out.x * local.z,
    z: centre.z + right.z * local.x + out.z * local.z,
  });
  const local = (point: Point) => {
    const dx = point.x - centre.x;
    const dz = point.z - centre.z;
    return { x: dx * right.x + dz * right.z, z: dx * out.x + dz * out.z };
  };
  const wallRect = (at: Local): IslesRect => {
    const point = world({ x: at.x, z: 0.08 });
    return {
      x: point.x,
      y: BASE + at.y,
      z: point.z,
      w: at.w,
      h: at.h,
      turn,
    };
  };

  // The first level: rows of boards, the hut left, the sign right; a
  // phone's boards in one wide column over the hut and the sign.
  const sizes = phone ? PHONE_BOARD : BOARD;
  const per = phone ? 1 : PER_ROW;
  // A phone's wall holds every pier's board; a desktop's, only the "+N"
  // board, its piers' boards standing beside their lighthouses.
  const boards = (phone ? drawn : 0) + (harbour.more ? 1 : 0);
  const perRow = Math.min(per, Math.max(1, boards));
  const rows = Math.ceil(boards / per);
  const rowW = perRow * sizes.w + (perRow - 1) * sizes.gap;
  const top = phone ? 1.05 + (rows - 1) * (sizes.h + sizes.gap) : 1.45;
  const board = (index: number): Local => {
    const row = Math.floor(index / per);
    const column = index % per;
    return {
      x: -rowW / 2 + column * (sizes.w + sizes.gap) + sizes.w / 2,
      y: top - row * (sizes.h + sizes.gap),
      w: sizes.w,
      h: sizes.h,
    };
  };
  const hut = phone
    ? { x: -0.65, y: 0.4, w: 0.8, h: 0.78 }
    : { x: -rowW / 2 - 0.65, y: 0.4, w: 0.8, h: 0.78 };
  const another = phone
    ? { x: 0.65, y: 0.4, w: 0.9, h: 0.26 }
    : { x: rowW / 2 + 0.6, y: 0.75, w: 0.8, h: 0.26 };
  const intro = phone
    ? { x: 0, y: top + sizes.h / 2 + 0.06, w: rowW, h: 0.04 }
    : { x: 0, y: 1.2, w: 2.4, h: 0.04 };

  const pier = grown
    ? harbour.piers.find((entry) => entry.repo === grown)
    : undefined;
  const frame = pier ? pierFrame(pier) : null;
  const station = (name: ShipyardStation): IslesRect | null => {
    if (!frame) return null;
    const at = stations[name];
    const point = frame.at(at.along, at.side);
    return {
      x: point.x,
      y: at.y + at.h / 2,
      z: point.z,
      w: at.w,
      h: at.h,
      turn: frame.turn,
    };
  };
  const berth = (index: number): IslesRect | null => {
    if (!frame || !pier) return null;
    const point = frame.at(ISLES_PIER_LENGTH - 0.45 - index * 0.6, 0.6);
    return {
      x: point.x,
      y: 0.3,
      z: point.z,
      w: 0.52,
      h: 0.4,
      turn: frame.turn,
    };
  };

  const place = (spot: ShipyardSpot): IslesRect | null => {
    switch (spot.at) {
      case "lane": {
        // A desktop's board stands beside its pier's lighthouse, out over
        // the water, as the prototype's cards do; a phone's on the wall.
        const out = phone ? undefined : harbour.piers[spot.index];
        if (out) {
          const head = local(out.head);
          const side = Math.sign(head.x - local(out.root).x) || 1;
          const point = world({
            x: head.x + side * (PIER_CARD.w / 2 + 0.35),
            z: head.z,
          });
          return {
            x: point.x,
            y: BASE + PIER_CARD.h / 2 + 0.2,
            z: point.z,
            w: PIER_CARD.w,
            h: PIER_CARD.h,
            turn,
          };
        }
        const at = board(spot.index);
        return wallRect({ ...at, y: at.y });
      }
      case "more":
        return wallRect(board(boards - 1));
      case "hut":
        return wallRect(hut);
      case "another":
        return wallRect(another);
      case "intro":
        return wallRect(intro);
      case "lamp": {
        const top = station("lighthouse");
        return top
          ? { ...top, y: top.y + top.h / 2 + 0.06, w: 0.2, h: 0.1 }
          : null;
      }
      case "station":
        return station(spot.name);
      case "ship":
        return berth(spot.index);
      case "note": {
        if (spot.name === "head") return station("lighthouse");
        if (phone && frame) {
          const note = PHONE_NOTES[spot.name];
          const point = frame.at(note.along, -0.05);
          // As wide as the boards: a plate starts at its left edge, or
          // (below-right) ends at its right.
          return {
            x: point.x,
            y: note.y,
            z: point.z,
            w: PHONE_STATIONS.board.w,
            h: 0.02,
            turn: frame.turn,
          };
        }
        const at = station(spot.name);
        if (!at) return null;
        // The slipway's words stand over its hull; the others hang below.
        return spot.name === "slipway"
          ? { ...at, y: at.y - at.h / 2 - 0.04, h: 0.02 }
          : { ...at, y: at.y - at.h / 2 - 0.02, h: 0.02 };
      }
    }
  };
  const pin = <T extends { spot: ShipyardSpot }>(entries: readonly T[]) =>
    entries.flatMap(({ spot, ...entry }) => {
      const rect = place(spot);
      return rect ? [{ ...entry, rect }] : [];
    });

  // The first level's pieces, in the wall's frame.
  const box = (
    at: { x: number; z: number },
    y: number,
    size: { w: number; h: number; d: number },
    color: number | string,
  ): IslesPiece => ({ x: at.x, y, z: at.z, ...size, color });
  const inside: IslesPiece[] = [];
  for (let index = 0; index < boards; index++) {
    const at = board(index);
    inside.push(
      box(
        { x: at.x, z: 0 },
        at.y - at.h / 2,
        { w: at.w, h: at.h, d: 0.05 },
        PANEL,
      ),
    );
  }
  const bottom = top - (rows - 1) * (sizes.h + sizes.gap) - sizes.h / 2;
  const postH = top + sizes.h / 2 + 0.07;
  if (boards > 0) {
    for (const x of [-rowW / 2 - 0.05, rowW / 2 + 0.05])
      inside.push(
        box({ x, z: -0.04 }, 0, { w: 0.08, h: postH, d: 0.08 }, POST),
      );
    inside.push(
      box(
        { x: 0, z: -0.05 },
        bottom - 0.08,
        { w: rowW + 0.2, h: 0.06, d: 0.06 },
        POST,
      ),
    );
  }
  inside.push(
    box({ x: hut.x, z: -0.2 }, 0, { w: 0.7, h: 0.6, d: 0.6 }, HUT),
    box({ x: hut.x, z: -0.2 }, 0.6, { w: 0.8, h: 0.16, d: 0.7 }, ROOF),
    box(
      { x: another.x, z: -0.02 },
      0,
      { w: 0.06, h: another.y, d: 0.06 },
      POST,
    ),
    box(
      { x: another.x, z: 0 },
      another.y - another.h / 2,
      { w: another.w, h: another.h, d: 0.04 },
      PANEL,
    ),
  );

  // The walked pier's stations, grown from the deck: placed in the wall's
  // frame (the drawing's), each piece turned to run along the pier.
  const upper: IslesPiece[] = [];
  if (frame && art) {
    const along = turnOf(frame.turn - turn);
    const at = (onPier: number, side: number) => local(frame.at(onPier, side));
    const put = (
      foot: { x: number; z: number },
      y: number,
      size: { w: number; h: number; d: number },
      color: number | string,
    ) => upper.push({ ...along(box(foot, y - BASE, size, color)) });
    // The project's board and main's checks are their plates, on posts.
    for (const name of ["board", "checks"] as const) {
      const station = stations[name];
      for (const end of [-1, 1]) {
        const foot = at(
          station.along + end * (station.w / 2 - 0.04),
          station.side - 0.04,
        );
        put(foot, DECK_Y, { w: 0.05, h: station.y - DECK_Y, d: 0.05 }, POST);
      }
    }
    const mast = stations.mast;
    const foot = at(mast.along, mast.side - 0.08);
    put(foot, DECK_Y, { w: 0.05, h: mast.y + mast.h - DECK_Y, d: 0.05 }, POST);
    art.lamps.forEach((tone, index) =>
      put(
        foot,
        mast.y + mast.h - 0.12 - index * 0.14,
        { w: 0.1, h: 0.1, d: 0.1 },
        TONES[tone] ?? TONES.unknown!,
      ),
    );
    const crates = stations.crates;
    for (let n = 0; n < Math.min(art.crates, 6); n++)
      put(
        at(crates.along + ((n % 3) - 1) * 0.13, crates.side),
        crates.y - 0.07 + Math.floor(n / 3) * 0.12,
        { w: 0.12, h: 0.11, d: 0.14 },
        0xd9c8a3,
      );
    // A cabin per World running a release: lit while fresh.
    const worlds = stations.worlds;
    for (let n = 0; n < Math.min(art.worlds.fresh + art.worlds.stale, 4); n++)
      put(
        at(worlds.along + (n - 1.5) * 0.15, worlds.side),
        DECK_Y + 0.08,
        { w: 0.1, h: 0.1, d: 0.1 },
        n < art.worlds.fresh ? 0x5fd17a : 0x9aa3ad,
      );
  }

  const drawing: IslesInPlaceDrawing = {
    key: "shipyard",
    at: { x: centre.x, y: BASE, z: centre.z },
    size: { w: rowW, h: 0, d: 1 },
    turn,
    bare: true,
    // A walked pier stands alone, as the prototype's does.
    ...(pier ? { pier: pier.repo } : {}),
    // The stations grow as tall as the lighthouse's lamp.
    rise: frame && art ? 2 : 0,
    walls: PANEL,
    facts: JSON.stringify([inside, upper]),
    inside,
    upper,
  };
  const first = pin(shared.controls(1)) as IslesInPlaceControl[];
  const second = pin(shared.controls(2)) as IslesInPlaceControl[];
  // The prototype's "Back to the harbour" on the beach at the walked pier's
  // root, on a desktop (a phone's path keeps its Back).
  if (frame && !phone) {
    const point = frame.at(0.7, 1.1);
    second.push({
      id: "harbour",
      label: "Back to the harbour",
      text: "▾ Back to the harbour",
      look: "library-bar",
      down: true,
      rect: {
        x: point.x,
        y: 0.3,
        z: point.z,
        w: 1.6,
        h: 0.3,
        turn: frame.turn,
      },
    });
  }
  const firstLabels = pin(shared.labels(1)) as IslesInPlaceLabel[];
  const secondLabels = pin(shared.labels(2)) as IslesInPlaceLabel[];
  const wallFrame = () => {
    const left = Math.min(hut.x - 0.4, -rowW / 2);
    const right = Math.max(another.x + another.w / 2, rowW / 2);
    // Up to the intro over the boards.
    const high = top + sizes.h / 2 + (phone ? 0.5 : 0.45);
    if (phone) {
      const point = world({ x: (left + right) / 2, z: 0 });
      return {
        x: point.x,
        y: BASE + high / 2,
        z: point.z,
        w: right - left,
        h: high,
        turn,
      };
    }
    // A desktop looks down over the wall, the quay and every pier with its
    // ships and board, as the prototype's harbour does.
    const heads = harbour.piers.map((one) => local(one.head));
    const far = Math.min(local(harbour.end).z, ...heads.map((h) => h.z)) - 0.6;
    const near = 0.5;
    // Each pier's board stands beyond its head, on the side it runs to.
    const cards = harbour.piers.map((one) => {
      const head = local(one.head);
      const side = Math.sign(head.x - local(one.root).x) || 1;
      return head.x + side * (PIER_CARD.w + 0.35);
    });
    const leftmost = Math.min(left, ...cards);
    const rightmost = Math.max(right, ...cards);
    const point = world({
      x: (leftmost + rightmost) / 2,
      z: (far + near) / 2,
    });
    return {
      x: point.x,
      // Aimed over the quay: room above for the lighthouses and boards.
      y: BASE + 0.35,
      z: point.z,
      // Its piers, ships and boards fill the frame, as the prototype's
      // harbour does: no more margin than the place's framing gives.
      w: rightmost - leftmost,
      h: (near - far) * Math.sin(HARBOUR_PITCH) + 0.3,
      turn,
      pitch: HARBOUR_PITCH,
    };
  };
  return {
    key: "shipyard",
    name: shared.name,
    // The prototype's search field under the path (InPlaceSearch.tsx).
    search: { placeholder: "Search repositories, releases, pull requests" },
    hasUpper: true,
    steps: shared.steps,
    controls: (level) => (level === 2 ? second : first),
    labels: (level) => (level === 2 ? secondLabels : firstLabels),
    drawing,
    frame: (level) => {
      if (level !== 2 || !frame) return wallFrame();
      // A desktop's walked pier: from the crates at its root to its
      // lighthouse, as the prototype flies along it.
      const point = frame.at(
        ISLES_PIER_LENGTH / 2 - (phone ? 0.1 : 0),
        phone ? 0 : 0.25,
      );
      return {
        x: point.x,
        y: phone ? 1.1 : 0.75,
        z: point.z,
        // A desktop's pier fills the frame, root to head, as the
        // prototype's walked pier does; its neighbours fall outside it.
        w: ISLES_PIER_LENGTH + (phone ? 0.9 : -0.15),
        h: phone ? 3.4 : 1.8,
        turn: frame.turn,
        ...(phone ? {} : { pitch: PIER_PITCH }),
      };
    },
  };
}
