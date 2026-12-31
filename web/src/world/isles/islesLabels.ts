/**
 * Which of the World view's DOM labels show (world-view design D2): those
 * in front of the camera and on screen, at the zoom where their kind
 * reads, in priority order, never overlapping one already shown, and at
 * most ISLES_LABEL_CAP. Pure: the view runs it when the camera or the facts
 * change, never every frame.
 */

import type { IslandLayout } from "../spatial/islands";
import { shownAt, shownFloor } from "../spatial/play/shownAt";
import { ISLES_FOV, type IslesNameSpan } from "./islesCamera";
import {
  type IslesShape,
  CALM_PINS,
  type IslesTarget,
  type IslesTargetKind,
} from "./islesTargets";

/**
 * The most labels on screen at once (the scale lane checks it).
 * @internal exported for its test
 */
export const ISLES_LABEL_CAP = 120;

/**
 * An agent without a pin is named only this close, where the houses open
 * and their desks show (the stage's roof lift, at a 900-pixel screen).
 */
const DESK_NAMES_READ_FROM = 33;
/** The room in close-up names its desks from here (islesVisibleLabels). */
const CLOSE_UP_READS_FROM = 20;

/**
 * How many screen pixels a prototype unit (half a metre) must cover before
 * a kind's label reads, as the prototype rules its labels
 * (docs/design/world-view/prototype.html, "labels": its major places from
 * 10, its houses from 9); island names and agents' pins read from anywhere.
 * At the overview each island's name speaks for its places.
 */
const READS_FROM: Record<IslesTargetKind, number> = {
  island: 0,
  agent: 0,
  // Named close up, as the agents at their desks.
  desk: DESK_NAMES_READ_FROM,
  seat: DESK_NAMES_READ_FROM,
  gate: 10,
  reception: 10,
  place: 10,
  house: 9,
  pier: 10,
  truck: 15,
  rider: 15,
  robot: 15,
  stop: 10,
};

/**
 * How close a kind's label still shows, as the prototype rules its labels:
 * an island's name gives way once its houses read big (24), a room's plate
 * once the houses open and their desks are named instead.
 */
const READS_UNTIL: Partial<Record<IslesTargetKind, number>> = {
  island: 24,
  house: DESK_NAMES_READ_FROM,
};

/** How close a target's label reads, in screen pixels per prototype unit. */
const readsFrom = (target: IslesTarget) =>
  target.kind === "agent" && !target.mark
    ? DESK_NAMES_READ_FROM
    : // The POST board and a tagged truck's road tag read from anywhere, as
      // the prototype's do over the whole world, as the agents' pins do.
      // A broken bridge's state too (owner try 4), and one being built's
      // (port-56).
      target.look === "post" ||
        target.look === "broken" ||
        target.look === "building" ||
        target.beacon ||
        (target.kind === "truck" && target.tone)
      ? READS_FROM.agent
      : READS_FROM[target.kind];

/** Whether `target`'s label reads at this camera distance (its kind's range). */
export function islesTargetReads(
  target: IslesTarget,
  view: { height: number; distance: number; roofless?: boolean },
) {
  const pixels = unitPixels(view.height, view.distance);
  // Without its roof a room's name is only its plate, which stands at its
  // back wall, clear of its desks: it reads however close.
  const until =
    view.roofless && target.kind === "house"
      ? Number.POSITIVE_INFINITY
      : (READS_UNTIL[target.kind] ?? Number.POSITIVE_INFINITY);
  // A place without its building's own front is only a floor: it is named
  // from as far as the rooms are.
  const from =
    view.roofless && target.kind === "place" && target.low
      ? Math.min(READS_FROM.house, readsFrom(target))
      : readsFrom(target);
  return pixels >= from && pixels < until;
}

/** Screen pixels per prototype unit at `distance` on a screen `height` tall. */
const unitPixels = (height: number, distance: number) =>
  (0.5 * height) / (2 * distance * Math.tan((ISLES_FOV * Math.PI) / 360));

/** An island's name alone on screen, compact as a room's (isles.css), in CSS pixels. */
function islesIslandNameWidth(text: string) {
  return Math.max(8 + text.length * 6.5, 40);
}

/**
 * An island's status line on screen, as IslesOverlay.tsx draws it: its
 * words at about 6.2 px a letter (11 px, isles.css) in a padded pill; 0
 * for none. `compact`: its status words alone, as a compact name shows.
 */
function islesIslandLineWidth(
  line: NonNullable<IslesTarget["line"]>,
  compact = false,
) {
  const words = line.down
    ? [line.state ?? ""]
    : [
        ...(compact ? [] : [`${line.busy} busy`]),
        ...(line.needs
          ? [`${line.needs} ${line.needs === 1 ? "needs" : "need"} you`]
          : []),
        ...(line.state ? [line.state] : []),
      ];
  if (line.local && !compact) words.push("this machine");
  const text = words.filter(Boolean).join(compact ? "  " : " · ");
  return text ? 16 + text.length * 6.2 : 0;
}

/** Each island's name, for a framing that leaves it room (islesFitInBand). */
export function islesNameSpans(
  islands: readonly IslandLayout[],
): IslesNameSpan[] {
  return islands.map((island) => ({
    x: island.x,
    z: island.z,
    half: islesIslandNameWidth(island.label) / 2,
  }));
}

/**
 * A label's size on screen, in CSS pixels (isles.css): an island's name in
 * spaced capitals over its runtimes and status line; a room's plate with a
 * dot a desk; a place's with its icon; a pin, named close up. One with its
 * sign may be wider.
 */
/** @internal exported for its test */
export function islesLabelSize(
  target: IslesTarget,
  text: string,
  signed = false,
  named = false,
  plain = false,
  bare = false,
  numeral = false,
) {
  // A room's number alone (islesBadges.css): its chip, padded.
  if (numeral && target.number !== undefined)
    return { width: 24 + String(target.number).length * 7, height: 24 };
  // A pin named compact in a crowded close-up: its mark and its name
  // clipped as a compact plate's (isles.css, port-57).
  if (target.kind === "agent" && target.mark && named && plain)
    return {
      width: Math.min(PIN_COMPACT, 36 + text.length * 7),
      height: 26,
    };
  if ((target.kind === "desk" || target.kind === "agent") && plain)
    return {
      width: Math.min(DESK_COMPACT, 14 + text.length * 6),
      height: PLATE_HEIGHT,
    };
  // A desk's plate: one 11-pixel monospace line, 18 pixels tall, no wider
  // than a desk at a close-up, its name clipped with Town's ellipsis
  // (isles.css).
  if (target.kind === "desk")
    return {
      width: Math.min(DESK_WIDE, 18 + text.length * 7),
      height: PLATE_HEIGHT,
    };
  // A quest's pennant adds its flag (isles.css).
  const pennant = target.quest ? 15 : 0;
  if (target.kind === "agent")
    return !target.mark
      ? { width: Math.min(150, 18 + text.length * 6.5) + pennant, height: 20 }
      : named
        ? { width: Math.min(150, 36 + text.length * 7) + pennant, height: 26 }
        : { width: 26, height: 26 };
  // Plain: an island's name compact over its status words alone (needs
  // you, its state), without its runtimes' dots, where the full label has
  // no room (isles.css).
  const line = target.line ? islesIslandLineWidth(target.line) : 0;
  if (target.kind === "island" && plain) {
    const words = target.line ? islesIslandLineWidth(target.line, true) : 0;
    return {
      width: Math.max(islesIslandNameWidth(text), words),
      height: words ? 36 : 18,
    };
  }
  if (target.kind === "island")
    return {
      width: Math.max(text.length * 13.5, line, 60),
      height: target.line ? (target.runtimes ? 56 : 42) : 22,
    };
  // A stop where some wait, on a phone's overview (islesBadges.css): the
  // bus's mark and their count, as small as reception's badge (port-61).
  if (target.kind === "stop" && target.count && plain)
    return { width: 26 + String(target.count).length * 7, height: 18 };
  // A bridge's state compact on a phone (islesBadges.css): small words in
  // a slim chip.
  if ((target.look === "broken" || target.look === "building") && plain)
    return { width: 12 + text.length * 5.6, height: 16 };
  // The POST board: its title over its counts, two lines.
  if (target.look === "post")
    return {
      width:
        20 + Math.max(text.length, signed ? (target.sign ?? "").length : 0) * 7,
      height: signed ? 36 : 24,
    };
  const extra =
    (target.dots && !plain ? 6 + target.dots.length * 9 : 0) +
    (target.kind === "place" ? 20 : 0) +
    // Herdr's room number (islesBadges.css), dropped only where even the
    // name alone crowds (bare).
    (target.number === undefined || bare
      ? 0
      : 12 + String(target.number).length * 7);
  return {
    width: Math.min(signed ? 280 : 220, 20 + text.length * 7 + extra),
    height: 24,
  };
}

/**
 * How a shown label fits: moved aside, up or down, with its sign or
 * without; a pin with its agent's name close up.
 */
export type IslesLabelFit = {
  dx: number;
  dy: number;
  signed: boolean;
  named?: boolean;
  /** A room's plate without its desks' dots: its number and name. */
  plain?: boolean;
  /** A room's plate crowded past that: its name alone, no number. */
  bare?: boolean;
  /**
   * A numbered room's plate where even its name alone crowds, on a
   * desktop's overview: its number alone, so Herdr's run of rooms reads
   * through (port-60).
   */
  numeral?: boolean;
};

/**
 * Where a place's or island's label may move to clear another, in CSS
 * pixels: one label up or down, or aside (`dx` in half label widths).
 * Never further: a label that would stand away from its anchor hides.
 */
/** A desk's name plate moved down or up a row, to clear its neighbours', in CSS pixels. */
const DESK_ROW = 22;
/** A desk's name plate's height (isles.css), in CSS pixels. */
const PLATE_HEIGHT = 20;

/** A desk's compact name plate at most, in CSS pixels (isles.css). */
const DESK_COMPACT = 72;
/** A pin named compact (isles.css): its mark and a compact plate's name. */
const PIN_COMPACT = 94;
/** A pin's mark alone, as wide as it is tall. */
const PIN_MARK = 26;
/** A desk plate's widest, about a desk's width at a close-up (isles.css). */
const DESK_WIDE = 96;

/** Narrower than this, in CSS pixels, the view is a phone's. */
const NARROW = 600;

const PLACE_NUDGES: readonly [number, number][] = [
  [0, -26],
  [0, 26],
  [-1, 0],
  [1, 0],
];

/**
 * The ways a label may stand, tried in order: a pin named, then compact;
 * another with its sign, then without,
 * then (a place, always named at island distance, an island, named from
 * anywhere, or a bridge's state) nudged one label up, down or aside; a room's plate with its
 * dots, then its name alone, as it stands or one label up or down.
 */
function fitsOf(
  target: IslesTarget,
  near: boolean,
  narrow = false,
  room = false,
): IslesLabelFit[] {
  // A desk's name plate (its own, or its agent's sitting there): where its
  // neighbours' plates stand, one row down or up, then compact (its name
  // clipped, isles.css) as it stands or a row down or up: never unnamed.
  if (target.kind === "desk" || (target.kind === "agent" && !target.mark))
    return [false, true].flatMap((plain) =>
      [0, DESK_ROW, -DESK_ROW].map((dy) => ({
        dx: 0,
        dy,
        signed: false,
        ...(target.kind === "agent" ? { named: true } : {}),
        ...(plain ? { plain } : {}),
      })),
    );
  // A pin names its agent once the houses read (`near`), compact (its mark
  // alone) from afar and where names crowd, as the prototype's pins.
  // A pin in the room close up, placed after its desks' plates (port-57):
  // named where it stands, leaning right (its mark still over the agent's
  // head, its name beside it), or a row down or up; then its name clipped
  // the same ways; then its mark alone.
  if (target.kind === "agent" && target.mark && room)
    return [
      ...[false, true].flatMap((plain) => {
        const { width, height } = islesLabelSize(
          target,
          target.text,
          false,
          true,
          plain,
        );
        const lean = width / 2 - PIN_MARK / 2;
        // A row down or up by its own height: a pin stands taller than a
        // plate, so a plate's row would leave it over its neighbours'.
        const row = Math.max(DESK_ROW, height + DESK_ROW - PLATE_HEIGHT);
        return [
          [0, 0],
          [lean, 0],
          [0, row],
          [0, -row],
        ].map(([dx, dy]) => ({
          dx: dx!,
          dy: dy!,
          signed: false,
          named: true,
          ...(plain ? { plain } : {}),
        }));
      }),
      { dx: 0, dy: 0, signed: false },
    ];
  if (target.kind === "agent")
    return target.mark && !near
      ? [{ dx: 0, dy: 0, signed: false }]
      : target.mark
        ? [
            { dx: 0, dy: 0, signed: false, named: true },
            { dx: 0, dy: 0, signed: false },
          ]
        : [{ dx: 0, dy: 0, signed: false, named: true }];
  // A pressed island's plates from afar (rankOf): names alone, crowded.
  // Its number first; its name alone where even that crowds, and on a
  // phone, where the names crowd from afar, until it is near.
  if (target.kind === "house" && !near)
    return [
      ...(narrow ? [true] : [false, true]).flatMap((bare) =>
        [[0, 0], ...PLACE_NUDGES.slice(0, 2)].map(([dx, dy]) => ({
          dx: dx!,
          dy: dy!,
          signed: false,
          plain: true,
          ...(bare && target.number !== undefined ? { bare } : {}),
        })),
      ),
      // Its number alone, last, where even its name crowds (port-60).
      ...(narrow || target.number === undefined
        ? []
        : [[0, 0], ...PLACE_NUDGES.slice(0, 2)].map(([dx, dy]) => ({
            dx: dx!,
            dy: dy!,
            signed: false,
            plain: true,
            numeral: true,
          }))),
    ];
  // On a phone a bridge's state is compact, so it crowds no island's name
  // (port-58), where it stands or nudged as a place's name.
  // A stop where some wait, on a phone's overview: its count badge alone,
  // where it stands or nudged (port-61).
  if (narrow && !near && target.kind === "stop" && target.count) {
    const half =
      islesLabelSize(target, target.text, false, false, true).width / 2 + 4;
    return [[0, 0] as const, ...PLACE_NUDGES].map(([dx, dy]) => ({
      dx: dx * half,
      dy,
      signed: false,
      plain: true,
    }));
  }
  if (narrow && (target.look === "broken" || target.look === "building")) {
    const half =
      islesLabelSize(target, target.text, false, false, true).width / 2 + 4;
    return [[0, 0] as const, ...PLACE_NUDGES].map(([dx, dy]) => ({
      dx: dx * half,
      dy,
      signed: false,
      plain: true,
    }));
  }
  const fits: IslesLabelFit[] = [];
  if (target.sign) fits.push({ dx: 0, dy: 0, signed: true });
  fits.push({ dx: 0, dy: 0, signed: false });
  // A bridge's state, as a place's name: beside a pin on its bridge
  // rather than unread (port-56).
  if (
    target.kind === "place" ||
    target.kind === "island" ||
    target.look === "broken" ||
    target.look === "building"
  ) {
    const half = islesLabelSize(target, target.text).width / 2 + 4;
    for (const [dx, dy] of PLACE_NUDGES)
      fits.push({ dx: dx * half, dy, signed: false });
  }
  // A big room's plate (a dot a desk) is the widest on its island: where
  // it would cover another, its name stands alone, then one label up or
  // down, so a crowded island still names every room it can.
  if (target.kind === "house" && target.dots?.length)
    for (const bare of [false, true])
      for (const [dx, dy] of [[0, 0], ...PLACE_NUDGES.slice(0, 2)] as const)
        fits.push({
          dx,
          dy,
          signed: false,
          plain: true,
          ...(bare && target.number !== undefined ? { bare } : {}),
        });
  // On a desktop, last, a numbered room's number alone, where even its
  // name crowds, so Herdr's run of rooms reads through (port-60).
  if (target.kind === "house" && !narrow && target.number !== undefined)
    for (const [dx, dy] of [[0, 0], ...PLACE_NUDGES.slice(0, 2)] as const)
      fits.push({ dx, dy, signed: false, plain: true, numeral: true });
  // An island's name with no room for its status line beside its island
  // stands alone over it, as narrow as it can be.
  if (target.kind === "island" && target.line) {
    const half = islesIslandNameWidth(target.text) / 2 + 4;
    for (const [dx, dy] of [[0, 0], ...PLACE_NUDGES] as const)
      fits.push({ dx: dx * half, dy, signed: false, plain: true });
  }
  return fits;
}

export type IslesLabelSpot = {
  key: string;
  /** Its anchor on screen, in CSS pixels from the stage's top left. */
  x: number;
  y: number;
  /** In front of the camera. */
  front: boolean;
  /** An island's: its middle on screen, where its land is drawn round. */
  middle?: { x: number; y: number };
};

/** A box on the screen, in the overlay's pixels. */
export type IslesScreenBox = { x0: number; y0: number; x1: number; y1: number };
/** An island's land on screen: an ellipse about its middle. */
type IslesLand = {
  island: IslesTarget["island"];
  x: number;
  y: number;
  rx: number;
  ry: number;
};

/**
 * The labels to show, by key. `focused` (the target the keyboard is on)
 * always shows and is placed first; agents without a pin never show. `fits`
 * receives how each shown label stands. `blocked` is the screen the view's
 * own furniture holds (its summary card, map and controls): no label is
 * placed under it, as none is under another label.
 */
export function islesVisibleLabels(
  targets: readonly IslesTarget[],
  spots: ReadonlyMap<string, IslesLabelSpot>,
  view: {
    width: number;
    height: number;
    distance: number;
    /** Where the camera looks, on the sea, in world metres. */
    at?: { x: number; z: number };
    /** Every roof is off, and the names painted on them with it. */
    roofless?: boolean;
  },
  focused: string | null = null,
  cap = ISLES_LABEL_CAP,
  fits?: Map<string, IslesLabelFit>,
  blocked: readonly IslesScreenBox[] = [],
  /**
   * What the pointer is over, the stage's or a label's hover (never
   * anything on a touch screen, which names a building once tapped); absent,
   * nothing waits for a hover.
   */
  pointer?: { hovered: string | null },
): Set<string> {
  const shown = new Set<string>();
  const taken: IslesScreenBox[] = [...blocked];
  const pixels = unitPixels(view.height, view.distance);
  const near = pixels >= READS_FROM.house;
  // A phone's width: its rooms' far plates name them alone.
  const narrow = view.width < NARROW;
  // An island pressed (or reached by the keyboard) names its rooms from
  // any distance, so a phone's framing of it reads which house is which;
  // with no island pressed, this machine's island does, so the first view
  // names its rooms too, as many as fit, and keeps them while the bin's
  // tray or another place is open (port-58).
  const pressed = targets.find(
    (target) => target.key === focused && target.kind === "island",
  );
  const chosen = new Set(
    pressed
      ? [pressed.island]
      : targets
          .filter((target) => target.kind === "island" && target.line?.local)
          .map((target) => target.island),
  );
  const named = (target: IslesTarget) =>
    target.kind === "house" &&
    chosen.has(target.island) &&
    pixels < (READS_UNTIL.house ?? Number.POSITIVE_INFINITY);
  const first = pressed !== undefined;
  // The room in close-up (pressed or found) names its desks, its + and the
  // agents at them a little further off, as far as a phone's close-up
  // stands back for its free band (port-54).
  // The room looked at (port-54, P1): the one pressed or found, or one of
  // its desks or agents, else the house the camera looks at. Only its desks
  // are named, so no other room's plates stand over its facade or over
  // another place's sign.
  const lookedAt =
    targets.find((target) => target.key === focused && target.plot)?.plot ??
    (view.at ? houseAt(targets, view.at) : undefined);
  // ...and a room the camera stands close up to, flown there or kept there
  // after a close (owner try 5), is in close-up as one pressed is.
  const room =
    targets.find((target) => target.key === focused && target.kind === "house")
      ?.plot ?? (pixels >= CLOSE_UP_READS_FROM ? lookedAt : undefined);
  const plate = (target: IslesTarget) =>
    target.kind === "desk" ||
    target.kind === "seat" ||
    (target.kind === "agent" && !target.mark);
  const closeUp = (target: IslesTarget) =>
    room !== undefined &&
    target.plot === room &&
    (target.kind === "desk" ||
      target.kind === "seat" ||
      (target.kind === "agent" && !target.mark)) &&
    pixels >= CLOSE_UP_READS_FROM;
  // The room's pins, close up: after its desks' plates, so a wide pin never
  // takes a neighbour's plate (port-57); they step aside or go compact.
  const roomPin = (target: IslesTarget) =>
    room !== undefined &&
    target.plot === room &&
    target.kind === "agent" &&
    Boolean(target.mark) &&
    pixels >= CLOSE_UP_READS_FROM;
  // On each named island its focused room (where Herdr's one focused pane
  // is) and its biggest lead: their plates go before every other label,
  // so no pin, name or smaller room's plate ever takes their place.
  const lead = new Set<string>();
  for (const island of chosen) {
    const plates = targets.filter(
      (target) => target.kind === "house" && target.island === island,
    );
    const focus = plates.filter((plate) => plate.focus);
    if (focus.length === 1) lead.add(focus[0]!.key);
    const biggest = plates.reduce<IslesTarget | undefined>(
      (best, plate) => ((plate.desks ?? 0) > (best?.desks ?? 0) ? plate : best),
      undefined,
    );
    if (biggest) lead.add(biggest.key);
  }
  // A room or place open close up: no stop outside it names itself among
  // its chips (port-61); the bin's chip is the drop target there. One
  // chosen but seen from afar leaves them named.
  // So is a room the camera was brought to (its + shown: pressed,
  // selected or by a link, islesSeatsAt) while it looks at it (port-62).
  const open =
    pixels >= CLOSE_UP_READS_FROM &&
    targets.some((target) =>
      target.key === focused
        ? target.kind === "house" || target.kind === "place"
        : target.kind === "seat" &&
          Number.isFinite(target.priority) &&
          target.plot !== undefined &&
          target.plot === lookedAt,
    );
  // On the island view, from the first view in, with no room or place
  // open, only a building is named, and only while it or someone in it is
  // hovered, so no name stands over the town's animations (owner try 5,
  // item 12; the first view too, port-65).
  // What still speaks: the islands' names, the pins of agents that need
  // you, a stop to drop on, the POST board and a bridge's state, and what
  // the keyboard or a search chose. A touch screen, which cannot hover,
  // names the building tapped (port-67, X20); inside an office every
  // plate stays on.
  const over = pointer?.hovered
    ? targets.find((target) => target.key === pointer.hovered)
    : undefined;
  // Zoomed in to street level near a room is still the island view: only
  // a room pressed, brought to or opened is inside its office (port-67).
  const islandView =
    pointer !== undefined &&
    !open &&
    !targets.some(
      (target) => target.key === focused && target.kind === "house",
    );
  const building = (target: IslesTarget) =>
    target.kind === "house" ||
    target.kind === "place" ||
    target.kind === "reception";
  // The building hovered, or the one someone hovered stands in: named
  // from any distance; and a resting agent's calm pin while it is hovered.
  const calm = (target: IslesTarget) =>
    target.kind === "agent" &&
    target.mark !== undefined &&
    CALM_PINS.has(target.mark);
  const hovering = (target: IslesTarget) =>
    islandView &&
    (building(target) || calm(target)) &&
    over !== undefined &&
    (over.key === target.key ||
      (target.kind === "house" &&
        over.plot !== undefined &&
        over.plot === target.plot));
  const hushed = (target: IslesTarget) =>
    islandView &&
    target.key !== focused &&
    target.kind !== "island" &&
    !target.beacon &&
    !target.look &&
    !(view.roofless && building(target)) &&
    // A pin that needs you speaks; a resting one (the lounge's "z") only
    // on hover, as the buildings' names (owner try 6, item 11).
    !(target.kind === "agent" && target.mark && !calm(target)) &&
    !(target.kind === "truck" && target.tone) &&
    !hovering(target);
  // The room's plates close up in reading order (port-64): floor by floor
  // as they stand on screen (a plate and an agent at one desk a few pixels
  // apart), each floor left to right, so a crowded floor's plates take
  // turns between their row and the next and every one is named.
  const reading = new Map<string, number>();
  {
    const plates = targets
      .filter((target) => closeUp(target) && spots.get(target.key)?.front)
      .map((target) => spots.get(target.key)!)
      .sort((a, b) => a.y - b.y);
    let floor = 0;
    plates.forEach((one, n) => {
      if (n > 0 && one.y - plates[n - 1]!.y > PLATE_HEIGHT / 2) floor++;
      reading.set(one.key, floor);
    });
    plates
      .sort((a, b) => reading.get(a.key)! - reading.get(b.key)! || a.x - b.x)
      .forEach((one, n) => reading.set(one.key, n));
  }
  const candidates = targets
    .filter(
      (target) =>
        target.key === focused ||
        (Number.isFinite(target.priority) &&
          !(open && target.kind === "stop") &&
          !hushed(target) &&
          (!plate(target) || target.plot === lookedAt) &&
          (islesTargetReads(target, view) ||
            named(target) ||
            closeUp(target) ||
            hovering(target))),
    )
    .map((target, order) => ({
      target,
      order,
      rank: target.beacon
        ? // A stop where someone waits, or a plate is carried to: before
          // every other label, whatever stands at its gate (port-59).
          BEACON_FIRST
        : named(target) && !near && lead.has(target.key)
          ? -3 - (target.focus ? 1 : 0)
          : // The room in close-up names its desks before any other
            // building's label stands over its facade (port-54).
            closeUp(target)
            ? CLOSE_UP_PLATES + (reading.get(target.key) ?? 0) / 10_000
            : roomPin(target)
              ? // After its plates, before another place's name (2).
                CLOSE_UP_PLATES + 0.25
              : rankOf(target, near, named(target), first),
    }))
    .sort(
      (a, b) =>
        Number(b.target.key === focused) - Number(a.target.key === focused) ||
        a.rank - b.rank ||
        a.order - b.order,
    );
  // What marks each island on screen: its buildings (its rooms' houses
  // and its places). An island's name never stands over another's,
  // wherever it is placed; its own name is kept clear as every label is.
  const marks = targets.flatMap((target) => {
    const spot = spots.get(target.key);
    return spot?.front && (target.kind === "house" || target.kind === "place")
      ? [{ island: target.island, x: spot.x, y: spot.y }]
      : [];
  });
  // Each island's built land on screen: round its middle, the inner part
  // of its radius at the view's scale (a world unit is two of the
  // prototype's), so its beach, the sea and the bridges between close
  // islands stay free; a little flatter top to bottom for the pitch.
  // An island's land on screen, as much of its radius as `share`.
  const landOf = (target: IslesTarget, share: number) => {
    const middle = spots.get(target.key)?.middle;
    if (target.kind !== "island" || !middle || !target.radius) return null;
    const r = target.radius * share * 2 * pixels;
    return { island: target.island, ...middle, rx: r, ry: r * 0.88 };
  };
  const lands = targets.flatMap((target) => {
    const land = landOf(target, LAND_CORE);
    return land ? [land] : [];
  });
  const touches = (land: IslesLand, box: IslesScreenBox) => {
    // The box's point nearest the land's middle, inside its ellipse.
    const dx = Math.max(box.x0, Math.min(land.x, box.x1)) - land.x;
    const dy = Math.max(box.y0, Math.min(land.y, box.y1)) - land.y;
    return (dx / land.rx) ** 2 + (dy / land.ry) ** 2 < 1;
  };
  // Its anchored box's steps down and up, nearest first, down first, as
  // long as the box still stands within its own height of its own land.
  const walkOf = (land: IslesLand, box: IslesScreenBox, plain: boolean) => {
    const fits: IslesLabelFit[] = [];
    for (let step = WALK; step <= view.height / 2; step += WALK) {
      // Within its own height of the land: on the sea just off its beach.
      const reach = box.y1 - box.y0;
      const near = [step, -step].filter((dy) =>
        touches(land, {
          ...box,
          y0: box.y0 + dy - reach,
          y1: box.y1 + dy + reach,
        }),
      );
      if (!near.length) break;
      for (const dy of near) fits.push({ dx: 0, dy, signed: false, plain });
    }
    return fits;
  };
  // A mark is the building under its anchor, which stands over its roof.
  const coversAnother = (target: IslesTarget, box: IslesScreenBox) =>
    marks.some(
      (mark) =>
        mark.island !== target.island &&
        mark.x + MARK.half > box.x0 &&
        mark.x - MARK.half < box.x1 &&
        mark.y + MARK.below > box.y0 &&
        mark.y < box.y1,
    ) ||
    lands.some((land) => land.island !== target.island && touches(land, box));
  const overlaps = (box: IslesScreenBox, other: IslesScreenBox) =>
    box.x0 < other.x1 &&
    other.x0 < box.x1 &&
    box.y0 < other.y1 &&
    other.y0 < box.y1;
  // Tries to place a target's label; `compact`, for an island's name: its
  // full label (false) or its compact one (true), else any.
  // Where each label stands, so an island's compact name can give its
  // place back while its full label is tried.
  const placed = new Map<string, { box: IslesScreenBox; fit: IslesLabelFit }>();
  // Tries to place a target's label; `walk`: an island's name may also
  // step off its beach onto the sea (walkOf).
  const attempt = (
    target: IslesTarget,
    compact?: boolean,
    walk: boolean | "insist" = true,
  ) => {
    const spot = spots.get(target.key);
    if (!spot?.front) return false;
    const boxOf = (fit: IslesLabelFit) => {
      const text = fit.signed ? `${target.text} · ${target.sign}` : target.text;
      const { width, height } = islesLabelSize(
        target,
        text,
        fit.signed,
        fit.named,
        fit.plain,
        fit.bare,
        fit.numeral,
      );
      // Labels stand above their anchor, centred on it.
      const x = spot.x + fit.dx;
      return {
        x0: x - width / 2,
        y0: spot.y + fit.dy - height,
        x1: x + width / 2,
        y1: spot.y + fit.dy,
      };
    };
    const place = (given: IslesLabelFit, forced = false) => {
      let fit = given;
      // An island's name hanging over the screen's edge steps back in, so
      // it reads whole; one whose island stands off screen stays hidden.
      if (target.kind === "island" && spot.x >= 0 && spot.x <= view.width) {
        const over = boxOf(fit);
        const push =
          over.x0 < EDGE
            ? EDGE - over.x0
            : over.x1 > view.width - EDGE
              ? view.width - EDGE - over.x1
              : 0;
        if (push && Math.abs(push) <= view.width / 3)
          fit = { ...fit, dx: fit.dx + push };
      }
      const box = boxOf(fit);
      if (
        box.x1 < 0 ||
        box.y1 < 0 ||
        box.x0 > view.width ||
        box.y0 > view.height
      )
        return false;
      if (!forced && taken.some((other) => overlaps(box, other))) return false;
      if (target.kind === "island" && coversAnother(target, box)) return false;
      taken.push(box);
      shown.add(target.key);
      fits?.set(target.key, fit);
      placed.set(target.key, { box, fit });
      return true;
    };
    // Last, an island still unnamed: its compact name on its own island,
    // over whatever label stands there, never over another's buildings.
    if (walk === "insist")
      return fitsOf(target, near, narrow)
        .filter((fit) => fit.plain)
        .some((fit) => place(fit, true));
    if (
      fitsOf(target, near, narrow, roomPin(target))
        .filter((fit) => compact === undefined || !!fit.plain === compact)
        .some((fit) => place(fit))
    )
      return true;
    // An island's name under the view's furniture (the stats card, the
    // minimap) or a room's plate stands just beside it instead, on the
    // side nearer, so the island is still named, as the prototype's
    // always are; so does the focused label, which always shows.
    const focus = target.key === focused;
    if (target.kind !== "island" && !focus && !lead.has(target.key))
      return false;
    const plain = compact === true;
    const box = boxOf({ dx: 0, dy: 0, signed: false, plain });
    const aside = taken
      .filter((other) => overlaps(box, other))
      .flatMap((under) => [
        { dx: under.x1 + ASIDE - box.x0, dy: 0, signed: false, plain },
        { dx: under.x0 - ASIDE - box.x1, dy: 0, signed: false, plain },
        { dx: 0, dy: under.y1 + ASIDE - box.y0, signed: false, plain },
        { dx: 0, dy: under.y0 - ASIDE - box.y1, signed: false, plain },
      ])
      .filter((fit) => Math.abs(fit.dx) + Math.abs(fit.dy) <= view.width / 3)
      .sort(
        (a, b) =>
          Math.abs(a.dx) + Math.abs(a.dy) - (Math.abs(b.dx) + Math.abs(b.dy)),
      );
    if (aside.some((fit) => place(fit))) return true;
    // Else an island's name walks up or down from its anchor, onto the sea
    // below its beach or its far side, while it still touches its own land.
    const own = target.kind === "island" ? landOf(target, 1) : null;
    if (walk && own && walkOf(own, box, plain).some((fit) => place(fit)))
      return true;
    return focus && place({ dx: 0, dy: 0, signed: false }, true);
  };
  // Every island is named, full where it fits and compact otherwise, never
  // over another island's buildings; one island's fuller label never costs
  // another its name or its place: each tries its full label in place
  // first, then those left their compact name in place, then walked; only
  // once all are named does a compact one try its walked full label in
  // the room no other island's name needs; and last, an island still
  // unnamed insists on its compact name on its own island.
  const hasName = (one: IslesTarget) => shown.has(one.key);
  const settle = (run: IslesTarget[]) => {
    for (const one of run) if (!hasName(one)) attempt(one, true, false);
    for (const one of run) if (!hasName(one)) attempt(one, true);
    for (const one of run) {
      const was = placed.get(one.key);
      if (!was?.fit.plain) continue;
      taken.splice(taken.indexOf(was.box), 1);
      shown.delete(one.key);
      if (attempt(one, false)) continue;
      taken.push(was.box);
      shown.add(one.key);
      fits?.set(one.key, was.fit);
      placed.set(one.key, was);
    }
    for (const one of run) if (!hasName(one)) attempt(one, true, "insist");
  };
  const waiting: IslesTarget[] = [];
  candidates.forEach(({ target }, index) => {
    if (shown.size >= cap) return;
    if (target.kind !== "island" || !target.line) attempt(target);
    else if (!attempt(target, false, false)) waiting.push(target);
    if (candidates[index + 1]?.target.kind === "island") return;
    settle(waiting.splice(0));
  });
  return shown;
}

/**
 * A label's place in the queue. Once the houses read, every room's plate
 * goes before its island's name, which moves aside or up instead, so no
 * room loses its name to the island's (a tall tower's plate stands where
 * the name does from some turns); the agents' pins still go first.
 */
function rankOf(
  target: IslesTarget,
  near: boolean,
  named = false,
  pressed = false,
) {
  // Plates named from afar: the biggest rooms first, so the plates that
  // fit name the rooms with the most desks; a pressed island's before every
  // pin, as that is what was asked for, the first view's after the pins
  // that need you and the places' names but before the calm pins (idle,
  // offline), which only show who is where (islesTargets.ts).
  if (named && !near) {
    const size = Math.min(target.desks ?? 0, 999) / 1000;
    return pressed ? -1 - size : FIRST_VIEW_PLATES - size;
  }
  if (!near || target.kind !== "island") return target.priority;
  return HOUSE_PLATES + 0.25;
}
/** How near the camera's aim a house must stand to be the room looked at, in metres. */
const LOOKED_AT = 6;

/** The room whose house stands nearest where the camera looks, if near enough. */
function houseAt(
  targets: readonly IslesTarget[],
  at: { x: number; z: number },
) {
  let best: { plot: string; distance: number } | undefined;
  for (const target of targets) {
    if (target.kind !== "house" || !target.plot) continue;
    const spot = shownAt(target);
    const distance = Math.hypot(spot.x - at.x, spot.z - at.z);
    if (distance < LOOKED_AT && (!best || distance < best.distance))
      best = { plot: target.plot, distance };
  }
  return best?.plot;
}

/** The plates of the room in close-up: after the agents' pins (0), before the places' names (2). */
const CLOSE_UP_PLATES = 1.5;
/** A bin stop's beacon: placed first of all (islesTargets.ts `beacon`). */
const BEACON_FIRST = -10;
/** The rooms' plates' priority (islesTargets.ts). */
const HOUSE_PLATES = 5;
/** This machine's plates in the first view: after the places (2), before the calm pins (2.5). */
const FIRST_VIEW_PLATES = 2.4;

/** How much of an island's radius its buildings stand in: its built land. */
const LAND_CORE = 0.5;
/** A building under its label's anchor, as far as an island's name must clear it, in pixels. */
const MARK = { half: 10, below: 24 };
/** A name plate's height, in CSS pixels. */
const NAME_HEIGHT = 22;
/** An island's name's step up or down from its anchor, in pixels. */
const WALK = 6;
/** The gap between furniture and an island's name moved beside it, in pixels. */
const ASIDE = 8;
/** The least gap between an island's name and the screen's edge, in pixels. */
const EDGE = 4;

/** The desk of the next row, towards the street, behind each one's chair in its room. */
export function islesRowsBelow(targets: readonly IslesTarget[]) {
  const rooms = new Map<
    string,
    { key: string; z: number; back: IslesShape }[]
  >();
  for (const { key, kind, lean, plot, shape } of targets) {
    if (!plot || !shape?.at || (kind !== "desk" && !lean)) continue;
    const room = rooms.get(plot) ?? [];
    room.push({ key, z: shape.at.z, back: shape });
    rooms.set(plot, room);
  }
  const below = new Map<string, IslesShape>();
  for (const room of rooms.values()) {
    room.sort((a, b) => a.z - b.z);
    for (const { key, z } of room) {
      // One row's chairs stand in one line.
      const next = room.find((other) => other.z > z + 0.2);
      if (next) below.set(key, next.back);
    }
  }
  return below;
}

/**
 * Seen from straight above, how far down the screen a desk's or its agent's
 * name ends: whole under the chair, as over the head it would hide the agent
 * and its screen, but never on the screens of the row `below`. In a shut
 * office of many rows desks are smaller and stand closer.
 */
export function islesNameEnd(
  target: Pick<IslesTarget, "kind" | "x" | "z" | "shape">,
  below: IslesShape | undefined,
  project: (x: number, y: number, z: number) => { y: number },
) {
  const open = shownFloor(target);
  const size = (shape?: IslesShape) => (open ? 1 : (shape?.size ?? 1));
  const chair = (target.kind === "desk" ? 0.65 : 0.3) * size(target.shape);
  const end = project(target.x, 0, target.z + chair).y + NAME_HEIGHT;
  if (!below?.at) return end;
  const back = below.at.z - (below.at.z - below.z0) * size(below);
  // As its foot or its top stands higher on the screen.
  const row = Math.min(
    project(target.x, 0, back).y,
    project(target.x, below.y1, back).y,
  );
  // Turned about, the next row is up the screen, out of the name's way.
  return row > project(target.x, 0, target.z).y ? Math.min(end, row) : end;
}
