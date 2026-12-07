import type { BoardModel } from "./boardModel";
import { shelfKeys, shelfOffsets } from "./boardPinFirst";

/**
 * Where Board's cards sit. A workspace keeps an offset from its host's anchor
 * and a tab an offset from its workspace, so moving a workspace carries its
 * tabs. A pinned tab card takes its workspace's first places, on a shelf
 * above it (boardPinFirst.ts); a pinned workspace card holds an absolute
 * board position. Placement is pure and never depends on zoom: it uses each
 * card's normal size.
 */

export type Point = { x: number; y: number };
export type Size = { w: number; h: number };
export type Rect = { x0: number; y0: number; x1: number; y1: number };

export type BoardLayout = {
  anchors: Map<string, Point>;
  offsets: Map<string, Point>;
  pinned: Map<string, Point>;
};

export const emptyLayout = (): BoardLayout => ({
  anchors: new Map(),
  offsets: new Map(),
  pinned: new Map(),
});

export function cloneLayout(layout: BoardLayout): BoardLayout {
  return {
    anchors: new Map(layout.anchors),
    offsets: new Map(layout.offsets),
    pinned: new Map(layout.pinned),
  };
}

export const DEFAULT_SIZE: Readonly<Record<"workspace" | "tab", Size>> = {
  workspace: { w: 236, h: 84 },
  tab: { w: 210, h: 66 },
};
const GAP = 16;
const RING = { first: 150, step: 80, wide: 1.25, tall: 0.78 };
/** Between two workspaces' clusters of cards. */
const CLUSTER_GAP = 3 * GAP;
/** Between two hosts' zones in the hosts' flow (across their frames and labels). */
const HOST_GAP = 160;
/**
 * Above this many workspace and tab cards, Board lays out only the cards on
 * screen (and no tabs in the overview). Below it every card stays in layout,
 * as a typical board needs for measuring and placing.
 */
export const CULL_ABOVE = 300;
/**
 * A board past Board's culling threshold keeps the roomy grid: two columns
 * of cells sized for each host's busiest workspace, hosts further apart. It
 * pans rather than fits, and its overview mounts only so many cards.
 */
const spreads = (model: BoardModel) =>
  model.workspaces.length + model.tabs.length > CULL_ABOVE;
const SPREAD = { cols: 2, hostGap: 220 };
const hostGapOf = (model: BoardModel) =>
  spreads(model) ? SPREAD.hostGap : HOST_GAP;
/**
 * A spread host's grid cell, sized for its busiest workspace so every
 * workspace's tabs fit around it without reaching the next workspace.
 */
function spreadCell(model: BoardModel, hostKey: string): Point {
  let most = 0;
  for (const key of model.hostByKey.get(hostKey)?.workspaceKeys ?? [])
    most = Math.max(most, model.workspaceByKey.get(key)?.tabKeys.length ?? 0);
  const r = RING.first + RING.step * Math.max(0, Math.ceil((most - 5) / 7));
  const tab = DEFAULT_SIZE.tab;
  return {
    x: Math.max(640, Math.round(2 * (r * RING.wide + tab.w / 2) + 3 * GAP)),
    y: Math.max(480, Math.round(2 * (r * RING.tall + tab.h / 2) + 3 * GAP)),
  };
}
/** Between a runtime and the next runtime of its machine, in one zone. */
const RUNTIME_GAP = 4 * GAP;
/**
 * The screen shape (width over height) Board packs for when its caller does
 * not say: a desktop window, or a phone held upright.
 */
const DESKTOP_ASPECT = 1.6;
const PHONE_ASPECT = 0.5;

/**
 * The room a workspace card takes in Board's overview, where it is drawn
 * larger (board.css `.board-far .board-workspace`) and its tabs are hidden.
 * Packed neighbours keep this much apart so the overview never overlaps.
 */
const OVERVIEW_WORKSPACE: Size = { w: 400 + GAP, h: 230 };
const overviewRect = () => rectAt(OVERVIEW_WORKSPACE, { x: 0, y: 0 });
/** A workspace card's size, or its overview room where that is larger. */
const overviewRoom = (size: Size): Size => ({
  w: Math.max(size.w, OVERVIEW_WORKSPACE.w),
  h: Math.max(size.h, OVERVIEW_WORKSPACE.h),
});

const clusterBoxes = new Map<string, Rect>();
/**
 * A workspace card of size `space` with tab cards of sizes `tabs`, laid out
 * alone: the box its card and the free spots its tabs take around it cover,
 * from its centre (the spots placeNew later gives its tabs).
 */
function clusterBox(space: Size, tabs: readonly Size[]): Rect {
  const memo = `${space.w}x${space.h}|${tabs.map((t) => `${t.w}x${t.h}`).join()}`;
  const known = clusterBoxes.get(memo);
  if (known) return known;
  const own = rectAt(space, { x: 0, y: 0 });
  const items = tabs.map((size, i) => ({ key: String(i), size }));
  const box = { ...own };
  grow(box, overviewRect());
  for (const [key, spot] of freeSpots({ x: 0, y: 0 }, items, [own]))
    grow(box, rectAt(items[Number(key)]!.size, spot));
  if (clusterBoxes.size > 512) clusterBoxes.clear();
  clusterBoxes.set(memo, box);
  return box;
}

function grow(box: Rect, rect: Rect) {
  box.x0 = Math.min(box.x0, rect.x0);
  box.y0 = Math.min(box.y0, rect.y0);
  box.x1 = Math.max(box.x1, rect.x1);
  box.y1 = Math.max(box.y1, rect.y1);
}

const shifted = (rect: Rect, by: Point): Rect => ({
  x0: rect.x0 + by.x,
  y0: rect.y0 + by.y,
  x1: rect.x1 + by.x,
  y1: rect.y1 + by.y,
});

/**
 * Clusters (boxes around their workspace's centre) packed in order into
 * `cols` columns. The workspace cards of a column share one centre line, and
 * those of a row another; each column and row is as wide or tall as its
 * clusters reach from that line. Returns where each workspace's centre goes
 * from the pack's top-left corner, and the pack's size.
 */
function pack(boxes: readonly Rect[], cols: number) {
  const reach = (count: number) =>
    Array.from({ length: count }, () => ({ before: 0, after: 0 }));
  const across = reach(cols),
    down = reach(Math.ceil(boxes.length / cols));
  boxes.forEach((box, i) => {
    const col = across[i % cols]!,
      row = down[Math.floor(i / cols)]!;
    col.before = Math.max(col.before, -box.x0);
    col.after = Math.max(col.after, box.x1);
    row.before = Math.max(row.before, -box.y0);
    row.after = Math.max(row.after, box.y1);
  });
  const lines = (spans: { before: number; after: number }[]) => {
    const at: number[] = [];
    let end = 0;
    for (const span of spans) {
      at.push(end + span.before);
      end += span.before + span.after + CLUSTER_GAP;
    }
    return { at, size: Math.max(0, end - CLUSTER_GAP) };
  };
  const x = lines(across),
    y = lines(down);
  return {
    centres: boxes.map((_, i) => ({
      x: x.at[i % cols]!,
      y: y.at[Math.floor(i / cols)]!,
    })),
    w: x.size,
    h: y.size,
  };
}

/**
 * The column counts worth trying for `count` workspaces: the fewest columns
 * for each number of rows (more columns with as many rows only widen).
 */
function columnChoices(count: number): number[] {
  const out: number[] = [];
  for (let cols = 1; ; ) {
    out.push(cols);
    const rows = Math.ceil(count / cols);
    if (rows <= 1) return out;
    cols = Math.ceil(count / (rows - 1));
  }
}

/**
 * How many columns each host's workspaces take, so the whole board, its
 * hosts side by side (one above another on a phone), comes closest to the
 * screen's shape: a small board fits one screen, and a large one still
 * spreads out. `sizes[i](cols)` is host i's width and height in `cols`
 * columns; hosts share one row height (a phone: one column width).
 */
function chooseColumns(
  sizes: readonly ((cols: number) => { w: number; h: number })[],
  counts: readonly number[],
  aspect: number,
  phone: boolean,
): number[] {
  const options = sizes.map((size, i) =>
    columnChoices(counts[i]!).map((cols) => ({ cols, ...size(cols) })),
  );
  // Every height (a phone: width) a host can take is a candidate for the
  // shared row; each host takes the fewest columns that stay within it
  // (a phone: the most that stay within it).
  const limits = [
    ...new Set(options.flat().map((each) => (phone ? each.w : each.h))),
  ];
  let best = options.map(() => 1);
  let bestScore = [Infinity, Infinity];
  for (const limit of limits) {
    const picks = options.map((each) => {
      let c = 0;
      if (phone) while (c + 1 < each.length && each[c + 1]!.w <= limit) c++;
      else while (c + 1 < each.length && each[c]!.h > limit) c++;
      return each[c]!;
    });
    let along = Math.max(0, picks.length - 1) * HOST_GAP,
      across = 0;
    for (const size of picks) {
      along += phone ? size.h : size.w;
      across = Math.max(across, phone ? size.w : size.h);
    }
    const w = phone ? across : along,
      h = phone ? along : across;
    const score = [Math.max(w, h * aspect), w + h * aspect];
    if (
      score[0]! < bestScore[0]! - 0.5 ||
      (Math.abs(score[0]! - bestScore[0]!) <= 0.5 &&
        score[1]! < bestScore[1]! - 0.5)
    ) {
      best = picks.map((pick) => pick.cols);
      bestScore = score;
    }
  }
  return best;
}

/**
 * Where a host's workspaces go when it is laid out afresh: each workspace's
 * cluster box, its centre's offset from the host's anchor (the pack's top-left
 * corner), what the whole pack covers, and a uniform grid (a cell fits its
 * largest cluster) for a workspace whose packed place is already taken.
 */
type HostPlan = {
  boxes: Map<string, Rect>;
  offsets: Map<string, Point>;
  extent: Rect;
  cell: Point;
  cols: number;
};

/** Every host's plan, its columns chosen across the whole board. */
function hostPlans(
  model: BoardModel,
  aspect: number,
  phone: boolean,
  sizeOf: SizeOf,
): Map<string, HostPlan> {
  if (spreads(model))
    return new Map(
      model.hosts.map((host) => {
        const cell = spreadCell(model, host.key);
        const rows = Math.max(
          1,
          Math.ceil(host.workspaceKeys.length / SPREAD.cols),
        );
        // Every cell is alike, so placeNew fills them in order (fillCells).
        return [
          host.key,
          {
            boxes: new Map(),
            offsets: new Map(),
            extent: {
              x0: 0,
              y0: 0,
              x1: SPREAD.cols * cell.x,
              y1: rows * cell.y,
            },
            cell,
            cols: SPREAD.cols,
          },
        ];
      }),
    );
  const boxes = model.hosts.map((host) =>
    host.workspaceKeys.map((key) =>
      clusterBox(
        sizeOf(key, "workspace"),
        (model.workspaceByKey.get(key)?.tabKeys ?? []).map((tab) =>
          sizeOf(tab, "tab"),
        ),
      ),
    ),
  );
  const cols = chooseColumns(
    boxes.map((each) => (c: number) => pack(each, c)),
    boxes.map((each) => each.length),
    aspect,
    phone,
  );
  return new Map(
    model.hosts.map((host, h) => {
      const own = boxes[h]!;
      const packed = pack(own, cols[h]!);
      let cw = 0,
        ch = 0;
      for (const box of own) {
        cw = Math.max(cw, box.x1 - box.x0);
        ch = Math.max(ch, box.y1 - box.y0);
      }
      return [
        host.key,
        {
          boxes: new Map(host.workspaceKeys.map((key, i) => [key, own[i]!])),
          offsets: new Map(
            host.workspaceKeys.map((key, i) => [key, packed.centres[i]!]),
          ),
          extent: { x0: 0, y0: 0, x1: packed.w, y1: packed.h },
          cell: { x: cw + CLUSTER_GAP, y: ch + CLUSTER_GAP },
          cols: cols[h]!,
        },
      ];
    }),
  );
}

export const rectAt = (size: Size, at: Point): Rect => ({
  x0: at.x - size.w / 2,
  y0: at.y - size.h / 2,
  x1: at.x + size.w / 2,
  y1: at.y + size.h / 2,
});
export const overlaps = (a: Rect, b: Rect, margin = GAP) =>
  a.x0 < b.x1 + margin &&
  a.x1 > b.x0 - margin &&
  a.y0 < b.y1 + margin &&
  a.y1 > b.y0 - margin;

/**
 * Placed rectangles bucketed into a grid, so asking whether a spot is free
 * looks only at nearby cards: a large World has thousands of cards, and
 * checking every one for every candidate spot made placement quadratic.
 */
export class RectIndex {
  private readonly cells = new Map<string, Rect[]>();
  private static readonly SIZE = 320;
  static from(rects: readonly Rect[]) {
    const index = new RectIndex();
    for (const rect of rects) index.add(rect);
    return index;
  }
  private keys(rect: Rect, margin: number) {
    const size = RectIndex.SIZE;
    const out: string[] = [];
    for (
      let cx = Math.floor((rect.x0 - margin) / size);
      cx <= Math.floor((rect.x1 + margin) / size);
      cx++
    )
      for (
        let cy = Math.floor((rect.y0 - margin) / size);
        cy <= Math.floor((rect.y1 + margin) / size);
        cy++
      )
        out.push(`${cx},${cy}`);
    return out;
  }
  add(rect: Rect) {
    for (const key of this.keys(rect, 0)) {
      const list = this.cells.get(key);
      if (list) list.push(rect);
      else this.cells.set(key, [rect]);
    }
  }
  /** Whether a rectangle overlaps any indexed one (with the usual gap). */
  hits(rect: Rect, margin = GAP) {
    for (const key of this.keys(rect, margin))
      for (const other of this.cells.get(key) ?? [])
        if (overlaps(rect, other, margin)) return true;
    return false;
  }
}

/**
 * Free spots on rings around a centre, wider than tall because cards are wide.
 * Angles are visited in a spread order so a few cards end up evenly around;
 * each item takes the first spot that clears every taken rectangle.
 */
export function freeSpots(
  center: Point,
  items: readonly { key: string; size: Size }[],
  taken: readonly Rect[] | RectIndex,
  firstRing = RING.first,
): Map<string, Point> {
  const index = taken instanceof RectIndex ? taken : RectIndex.from(taken);
  // This call's own spots; the caller's index is left as it was.
  const own = new RectIndex();
  const blocked = (rect: Rect) => index.hits(rect) || own.hits(rect);
  const spots = new Map<string, Point>();
  for (const item of items) {
    let spot: Point | null = null;
    for (let ring = 0; ring < 48 && !spot; ring++) {
      const r = firstRing + ring * RING.step;
      const steps = Math.max(
        6,
        Math.floor((2 * Math.PI * Math.max(r, 60)) / 140),
      );
      const seen = new Set<number>();
      for (let i = 0; i < steps && !spot; i++) {
        const k = Math.round(i * steps * 0.618) % steps;
        if (seen.has(k)) continue;
        seen.add(k);
        const angle = -Math.PI / 2 + (k * 2 * Math.PI) / steps;
        const at = {
          x: center.x + Math.cos(angle) * r * RING.wide,
          y: center.y + Math.sin(angle) * r * RING.tall,
        };
        if (!blocked(rectAt(item.size, at))) spot = at;
      }
    }
    // Past every ring: go straight down until clear.
    for (let y = center.y; !spot; y += item.size.h + GAP) {
      const at = { x: center.x, y };
      if (!blocked(rectAt(item.size, at))) spot = at;
    }
    spots.set(item.key, spot);
    own.add(rectAt(item.size, spot));
  }
  return spots;
}

export type SizeOf = (key: string, kind: "workspace" | "tab") => Size;
const defaultSizeOf: SizeOf = (_key, kind) => DEFAULT_SIZE[kind];

/** A workspace's pinned tabs' offsets from its card (boardPinFirst.ts). */
export const shelfOf = (
  space: { key: string; tabKeys: readonly string[] },
  layout: BoardLayout,
  sizeOf: SizeOf = defaultSizeOf,
) =>
  shelfOffsets(
    shelfKeys(space.tabKeys, layout.pinned),
    sizeOf(space.key, "workspace"),
    (key) => sizeOf(key, "tab"),
  );

/**
 * Absolute positions of every card the model admits; `sizeOf` sizes the
 * pinned shelves (normal sizes by default).
 */
export function positions(
  model: BoardModel,
  layout: BoardLayout,
  sizeOf: SizeOf = defaultSizeOf,
) {
  const out = new Map<string, Point>();
  for (const host of model.hosts) {
    const anchor = layout.anchors.get(host.key) ?? { x: 0, y: 0 };
    for (const workspaceKey of host.workspaceKeys) {
      const space = model.workspaceByKey.get(workspaceKey);
      if (!space) continue;
      const offset = layout.offsets.get(workspaceKey) ?? { x: 0, y: 0 };
      const at = layout.pinned.get(workspaceKey) ?? {
        x: anchor.x + offset.x,
        y: anchor.y + offset.y,
      };
      out.set(workspaceKey, at);
      const shelf = shelfOf(space, layout, sizeOf);
      for (const tabKey of space.tabKeys) {
        const tabOffset = shelf.get(tabKey) ??
          layout.offsets.get(tabKey) ?? { x: 0, y: 0 };
        out.set(tabKey, { x: at.x + tabOffset.x, y: at.y + tabOffset.y });
      }
    }
  }
  return out;
}

/** Options every placement takes. */
export type PlaceOptions = {
  phone?: boolean;
  sizeOf?: SizeOf;
  /** The screen's width over its height; Board packs for this shape. */
  aspect?: number;
};
const aspectOf = (options: PlaceOptions) =>
  options.aspect && Number.isFinite(options.aspect) && options.aspect > 0
    ? options.aspect
    : options.phone
      ? PHONE_ASPECT
      : DESKTOP_ASPECT;

/**
 * Keep every card that already has a place and give new cards free space:
 * new hosts after the others (beside them on a desktop, below on a phone),
 * new workspaces in the next free cell of their host's grid, whose columns
 * are chosen so the whole board fits the screen's shape, and new tabs in free
 * space around their workspace. Existing cards never move. Entries for cards
 * the model no longer admits are kept; the caller prunes them only on
 * authoritative absence.
 */
export function placeNew(
  model: BoardModel,
  previous: BoardLayout,
  options: PlaceOptions & {
    /** Leave new tabs unplaced (a large board's overview shows none). */
    skipTabs?: boolean;
  } = {},
): BoardLayout {
  const sizeOf = options.sizeOf ?? defaultSizeOf;
  const phone = options.phone ?? false;
  const layout = cloneLayout(previous);
  const unplaced = (key: string) =>
    !layout.offsets.has(key) && !layout.pinned.has(key);
  const plans = model.hosts.some(
    (host) =>
      !layout.anchors.has(host.key) || host.workspaceKeys.some(unplaced),
  )
    ? hostPlans(model, aspectOf(options), phone, sizeOf)
    : new Map<string, HostPlan>();
  // The hosts already on the board end here; new hosts go after them, one
  // after another (measured once: per new host it was quadratic in hosts).
  let cursor = model.hosts.some((host) => !layout.anchors.has(host.key))
    ? hostExtent(model, layout, sizeOf, phone)
    : null;
  // Where the next runtime joining each placed zone goes: past the zone's
  // cards and every newcomer already put there (keyed by zone).
  const besideNext = new Map<string, { along: number; edge: number }>();
  for (const host of model.hosts) {
    if (layout.anchors.has(host.key)) continue;
    const own = plans.get(host.key)!.extent;
    // A runtime joining a zone (its machine) already on the board goes
    // beside its zone mates, across the hosts' flow, so
    // the zone's one frame never spans another zone.
    const zone = model.zones.find((each) =>
      each.hosts.some((member) => member.key === host.key),
    );
    const beside =
      (zone && besideNext.get(zone.key)) ??
      zoneMatesEdge(model, previous, host.key, sizeOf, phone);
    if (beside) {
      const anchor = phone
        ? { x: beside.edge + RUNTIME_GAP - own.x0, y: beside.along }
        : { x: beside.along, y: beside.edge + RUNTIME_GAP - own.y0 };
      layout.anchors.set(host.key, anchor);
      // Reserve its grid, so the zone's next newcomer goes past it.
      if (zone)
        besideNext.set(zone.key, {
          along: beside.along,
          edge: phone ? anchor.x + own.x1 : anchor.y + own.y1,
        });
      continue;
    }
    const start = cursor === null ? 0 : cursor - (phone ? own.y0 : own.x0);
    layout.anchors.set(
      host.key,
      phone ? { x: 0, y: start } : { x: start, y: 0 },
    );
    cursor = start + (phone ? own.y1 : own.x1) + hostGapOf(model);
  }
  if (spreads(model)) {
    // Plans exist only when some host or workspace is new; a board already
    // placed (a saved layout, a refresh, tabs placed after overview) has none
    // and no workspace to fill.
    for (const host of model.hosts) {
      const plan = plans.get(host.key);
      if (plan) fillCells(host, plan, layout);
    }
  } else if (model.workspaces.some((space) => unplaced(space.key))) {
    // Each placed workspace holds its cluster's room (its tabs to come
    // included). A new workspace takes its packed place if that clears every
    // one, else the first cell of its host's grid that does, so cards laid
    // out another way are never overlapped.
    const held = new RectIndex();
    const placed = model.workspaces.filter((space) => !unplaced(space.key));
    const at = placed.length
      ? positions(model, layout, sizeOf)
      : new Map<string, Point>();
    for (const space of placed) {
      const point = at.get(space.key);
      const box = plans.get(space.hostKey)?.boxes.get(space.key);
      if (!point) continue;
      held.add(
        box
          ? shifted(box, point)
          : rectAt(sizeOf(space.key, "workspace"), point),
      );
      for (const key of space.tabKeys)
        if (!unplaced(key)) held.add(rectAt(sizeOf(key, "tab"), at.get(key)!));
    }
    for (const host of model.hosts) {
      const plan = plans.get(host.key);
      const anchor = layout.anchors.get(host.key)!;
      if (!plan) continue;
      // The next free cell is searched from where the last one was found, so
      // a host with many workspaces is placed in one pass, not quadratically.
      let index = 0;
      for (const key of host.workspaceKeys) {
        if (!unplaced(key)) continue;
        const box = plan.boxes.get(key)!;
        const roomAt = (offset: Point) =>
          shifted(box, { x: anchor.x + offset.x, y: anchor.y + offset.y });
        let offset = plan.offsets.get(key)!;
        for (; held.hits(roomAt(offset)); index++) {
          const col = index % plan.cols,
            row = Math.floor(index / plan.cols);
          offset = {
            x: col * plan.cell.x - box.x0,
            y: row * plan.cell.y - box.y0,
          };
        }
        held.add(roomAt(offset));
        layout.offsets.set(key, offset);
      }
    }
  }
  if (options.skipTabs) return layout;
  const at = positions(model, layout, sizeOf);
  const taken = new RectIndex();
  for (const [key, point] of at) {
    const placed = layout.offsets.has(key) || layout.pinned.has(key);
    if (!placed) continue;
    taken.add(
      rectAt(
        sizeOf(key, model.workspaceByKey.has(key) ? "workspace" : "tab"),
        point,
      ),
    );
  }
  for (const space of model.workspaces) {
    const center = at.get(space.key);
    if (!center) continue;
    const fresh = space.tabKeys
      .filter((key) => !layout.offsets.has(key) && !layout.pinned.has(key))
      .map((key) => ({ key, size: sizeOf(key, "tab") }));
    if (!fresh.length) continue;
    const spots = freeSpots(center, fresh, taken);
    for (const { key, size } of fresh) {
      const spot = spots.get(key)!;
      layout.offsets.set(key, { x: spot.x - center.x, y: spot.y - center.y });
      taken.add(rectAt(size, spot));
    }
  }
  return layout;
}

/**
 * A spread host's new workspaces go in its free cells, in order, centred.
 * The next free cell is searched from where the last one was found, so a host
 * with many workspaces is placed in one pass, not quadratically.
 */
function fillCells(
  host: BoardModel["hosts"][number],
  { cell, cols }: HostPlan,
  layout: BoardLayout,
) {
  const used = new Set<string>();
  const cellOf = (offset: Point) =>
    `${Math.floor(offset.x / cell.x)},${Math.floor(offset.y / cell.y)}`;
  for (const key of host.workspaceKeys) {
    const offset = layout.offsets.get(key);
    if (offset) used.add(cellOf(offset));
  }
  let index = 0;
  for (const key of host.workspaceKeys) {
    if (layout.offsets.has(key) || layout.pinned.has(key)) continue;
    for (; ; index++) {
      const offset = {
        x: ((index % cols) + 0.5) * cell.x,
        y: (Math.floor(index / cols) + 0.5) * cell.y,
      };
      if (used.has(cellOf(offset))) continue;
      used.add(cellOf(offset));
      layout.offsets.set(key, offset);
      index++;
      break;
    }
  }
}

/**
 * Where a new runtime goes beside its zone's runtimes already on the board:
 * past their cards across the hosts' flow (below on desktop, to the right on
 * a phone). `along` is their anchor's place along the flow, `edge` where
 * their cards end across it. Null when none of its zone is placed yet.
 */
function zoneMatesEdge(
  model: BoardModel,
  previous: BoardLayout,
  hostKey: string,
  sizeOf: SizeOf,
  phone: boolean,
): { along: number; edge: number } | null {
  const zone = model.zones.find((each) =>
    each.hosts.some((host) => host.key === hostKey),
  );
  const mates = (zone?.hosts ?? []).filter(
    (host) => host.key !== hostKey && previous.anchors.has(host.key),
  );
  if (!mates.length) return null;
  const at = positions(model, previous, sizeOf);
  const first = previous.anchors.get(mates[0]!.key)!;
  let edge = phone ? first.x : first.y;
  for (const host of mates)
    for (const key of host.workspaceKeys) {
      const space = model.workspaceByKey.get(key);
      for (const cardKey of [key, ...(space?.tabKeys ?? [])]) {
        const point = at.get(cardKey);
        if (!point) continue;
        const size =
          cardKey === key
            ? overviewRoom(sizeOf(key, "workspace"))
            : sizeOf(cardKey, "tab");
        edge = Math.max(
          edge,
          phone ? point.x + size.w / 2 : point.y + size.h / 2,
        );
      }
    }
  return { along: phone ? first.y : first.x, edge };
}

/** Where the hosts on the board end along the flow, past a gap; null if none. */
function hostExtent(
  model: BoardModel,
  layout: BoardLayout,
  sizeOf: SizeOf,
  phone: boolean,
) {
  let extent = -Infinity;
  let placedAny = false;
  const at = positions(model, layout, sizeOf);
  for (const host of model.hosts) {
    if (!layout.anchors.has(host.key)) continue;
    placedAny = true;
    for (const key of host.workspaceKeys) {
      const space = model.workspaceByKey.get(key);
      for (const cardKey of [key, ...(space?.tabKeys ?? [])]) {
        const point = at.get(cardKey);
        if (!point) continue;
        const size =
          cardKey === key
            ? overviewRoom(sizeOf(key, "workspace"))
            : sizeOf(cardKey, "tab");
        extent = Math.max(
          extent,
          phone ? point.y + size.h / 2 : point.x + size.w / 2,
        );
      }
    }
  }
  return placedAny && extent > -Infinity ? extent + hostGapOf(model) : null;
}

/**
 * Tidy one workspace's tabs (when `workspaceKey` is given) or the whole board.
 * Pinned cards keep their places (shelves included) and are avoided. Returns a new layout; the
 * caller keeps the previous one for Undo.
 */
export function tidy(
  model: BoardModel,
  previous: BoardLayout,
  options: PlaceOptions & { workspaceKey?: string } = {},
): BoardLayout {
  const sizeOf = options.sizeOf ?? defaultSizeOf;
  if (!options.workspaceKey)
    return tidyBoard(
      model,
      previous,
      sizeOf,
      options.phone ?? false,
      aspectOf(options),
    );
  const space = model.workspaceByKey.get(options.workspaceKey);
  if (!space) return previous;
  const layout = cloneLayout(previous);
  for (const key of space.tabKeys)
    if (!layout.pinned.has(key)) layout.offsets.delete(key);
  const at = positions(model, layout, sizeOf);
  const center = at.get(space.key)!;
  const own = new Set(space.tabKeys.filter((key) => !layout.pinned.has(key)));
  const taken: Rect[] = [];
  for (const [key, point] of at) {
    if (own.has(key)) continue;
    taken.push(
      rectAt(
        sizeOf(key, model.workspaceByKey.has(key) ? "workspace" : "tab"),
        point,
      ),
    );
  }
  const items = [...own].map((key) => ({ key, size: sizeOf(key, "tab") }));
  const spots = freeSpots(center, items, taken);
  for (const { key } of items) {
    const spot = spots.get(key)!;
    layout.offsets.set(key, { x: spot.x - center.x, y: spot.y - center.y });
  }
  return layout;
}

/**
 * The whole board, rebuilt from measured sizes: each workspace's tabs are
 * laid out around it, the clusters are packed into columns and rows by their
 * real bounds (as many columns per host as fits the whole board to the
 * screen's shape), and each host starts past the previous host's real extent, so
 * no two cards overlap. Pinned workspace cards keep their places
 * and are avoided; pinned tab cards sit on their workspace's shelf.
 */
function tidyBoard(
  model: BoardModel,
  previous: BoardLayout,
  sizeOf: SizeOf,
  phone: boolean,
  aspect: number,
): BoardLayout {
  const layout = emptyLayout();
  for (const [key, point] of previous.pinned) layout.pinned.set(key, point);
  // Pinned workspace cards stay, with their shelves; pinned tab cards of a
  // workspace that moves go with it.
  const pinnedRects = [...layout.pinned].flatMap(([key, point]) => {
    const space = model.workspaceByKey.get(key);
    if (!space)
      return model.tabByKey.has(key) ? [] : [rectAt(sizeOf(key, "tab"), point)];
    return [
      rectAt(sizeOf(key, "workspace"), point),
      ...[...shelfOf(space, layout, sizeOf)].map(([tabKey, offset]) =>
        rectAt(sizeOf(tabKey, "tab"), {
          x: point.x + offset.x,
          y: point.y + offset.y,
        }),
      ),
    ];
  });
  // Each host's workspaces' clusters, each around its own origin.
  const hostClusters = model.hosts.map((host) =>
    host.workspaceKeys.flatMap((key) => {
      const space = model.workspaceByKey.get(key);
      if (!space || layout.pinned.has(key)) return [];
      const own = rectAt(sizeOf(key, "workspace"), { x: 0, y: 0 });
      const shelf = [...shelfOf(space, layout, sizeOf)].map(([tabKey, at]) =>
        rectAt(sizeOf(tabKey, "tab"), at),
      );
      const items = space.tabKeys
        .filter((tabKey) => !layout.pinned.has(tabKey))
        .map((tabKey) => ({ key: tabKey, size: sizeOf(tabKey, "tab") }));
      const spots = freeSpots({ x: 0, y: 0 }, items, [own, ...shelf]);
      const box = { ...own };
      grow(box, overviewRect());
      for (const r of shelf) grow(box, r);
      for (const item of items)
        grow(box, rectAt(item.size, spots.get(item.key)!));
      return [{ key, spots, box }];
    }),
  );
  const hostBoxes = hostClusters.map((clusters) =>
    clusters.map((cluster) => cluster.box),
  );
  const columns = spreads(model)
    ? hostBoxes.map((boxes) => Math.min(SPREAD.cols, Math.max(1, boxes.length)))
    : chooseColumns(
        hostBoxes.map((boxes) => (cols: number) => pack(boxes, cols)),
        hostBoxes.map((boxes) => boxes.length),
        aspect,
        phone,
      );
  let cursor = 0;
  model.hosts.forEach((host, h) => {
    const clusters = hostClusters[h]!;
    const packed = pack(hostBoxes[h]!, columns[h]!);
    layout.anchors.set(
      host.key,
      phone ? { x: 0, y: cursor } : { x: cursor, y: 0 },
    );
    clusters.forEach((cluster, i) => {
      layout.offsets.set(cluster.key, packed.centres[i]!);
      for (const [tabKey, spot] of cluster.spots)
        layout.offsets.set(tabKey, spot);
    });
    cursor += (phone ? packed.h : packed.w) + hostGapOf(model);
  });
  // Clusters that landed on a pinned card move clear of it, as one piece.
  if (pinnedRects.length) {
    const at = positions(model, layout, sizeOf);
    for (const space of model.workspaces) {
      if (layout.pinned.has(space.key)) continue;
      const keys = [space.key, ...space.tabKeys];
      const hits = () =>
        keys.some((key) => {
          const point = at.get(key);
          if (!point) return false;
          const r = rectAt(
            sizeOf(key, key === space.key ? "workspace" : "tab"),
            point,
          );
          return pinnedRects.some((p) => overlaps(r, p));
        });
      for (let step = 0; step < 40 && hits(); step++) {
        const offset = layout.offsets.get(space.key)!;
        layout.offsets.set(space.key, { x: offset.x, y: offset.y + RING.step });
        for (const key of keys) {
          const point = at.get(key);
          if (point) at.set(key, { x: point.x, y: point.y + RING.step });
        }
      }
    }
  }
  return layout;
}

/**
 * Move each item to the nearest spot that clears every rectangle and the items
 * placed before it; an item already clear stays exactly where it is.
 */
export function clearSpots(
  items: readonly { key: string; size: Size; at: Point }[],
  taken: Rect[],
): Map<string, Point> {
  const occupied = taken.slice();
  const out = new Map<string, Point>();
  for (const item of items) {
    const spot = freeSpots(item.at, [item], occupied, 0).get(item.key)!;
    out.set(item.key, spot);
    occupied.push(rectAt(item.size, spot));
  }
  return out;
}

/**
 * Give a workspace's pinned cards its first places: after its pins change,
 * an unpinned tab card on its shelf moves to the nearest free spot, and a
 * just-unpinned card (no offset) takes free space around its workspace.
 */
export function makeShelfRoom(
  model: BoardModel,
  previous: BoardLayout,
  workspaceKey: string,
  options: PlaceOptions = {},
): BoardLayout {
  const sizeOf = options.sizeOf ?? defaultSizeOf;
  const space = model.workspaceByKey.get(workspaceKey);
  if (!space) return previous;
  let layout = placeNew(model, previous, options);
  const at = positions(model, layout, sizeOf);
  const shelf = [...shelfOf(space, layout, sizeOf).keys()].map((key) =>
    rectAt(sizeOf(key, "tab"), at.get(key)!),
  );
  if (!shelf.length) return layout;
  const items: { key: string; size: Size; at: Point }[] = [];
  const taken: Rect[] = [];
  for (const [key, point] of at) {
    const tab = model.tabByKey.has(key);
    const size = sizeOf(key, tab ? "tab" : "workspace");
    const rect = rectAt(size, point);
    if (
      tab &&
      !layout.pinned.has(key) &&
      shelf.some((other) => overlaps(rect, other))
    )
      items.push({ key, size, at: point });
    else taken.push(rect);
  }
  if (!items.length) return layout;
  layout = cloneLayout(layout);
  const spots = clearSpots(items, taken);
  for (const { key } of items) {
    const owner = at.get(model.tabByKey.get(key)!.workspaceKey);
    const spot = spots.get(key)!;
    if (owner)
      layout.offsets.set(key, { x: spot.x - owner.x, y: spot.y - owner.y });
  }
  return layout;
}
