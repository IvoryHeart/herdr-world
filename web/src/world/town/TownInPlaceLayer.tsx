import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import { clock } from "../../clock";
import { closeTopLayer, useLayer } from "../../layerStack";
import { useMediaQuery } from "../deskMediaQuery";
import { PlaceClose } from "../PlaceClose";
import { townBrowserFrames } from "./townBrowserClock";
import type { TownCamera } from "./townCamera";
import { townArtSharp } from "./townCloseup";
import {
  TOWN_IN_PLACE_DENSITY as D,
  townDimPath,
  townDimRects,
  townInPlaceBuilding,
  townInPlaceCardLift,
  townInPlaceDimsUpper,
  townInPlaceFrame,
  townInPlacePath,
  townInPlaceUpper,
  TownInPlaceMotion,
  TownInPlaceState,
  type TownBox,
  type TownInPlaceEntry,
  type TownInPlaceLevel,
  type TownInPlaceShape,
  type TownInPlaceStep,
} from "./townInPlace";
import { TOWN_TILE as T, type TownLayout } from "./townLayout";
import type { TownPlaceKey, TownPlaceOpener } from "./townPlaces";
import { takeTownPlaceRequest, townPlaceRequests } from "./townPlaceRequest";
import type { TownRendererHandle } from "./townRendererHandle";
import { TownInPlaceScroll } from "./TownInPlaceScroll";
import { useTownPlaceInPlace } from "./useTownPlace";
import "./townInPlace.css";

/**
 * Places that open in place, shown (townInPlace.ts holds the state, motion
 * and geometry). A place describes itself once (TownInPlacePlace) and calls
 * `useTownInPlace`; this file does the rest for every place: the camera's
 * crisp settle, the fading wall, the growing second level, the dimmed rest of
 * Town, the location path, the controls, the one card frame and stepping out.
 *
 * The open level, camera and card are this browser's presentation, never a
 * World fact: they are kept here and nowhere else.
 */

/**
 * A pre-rendered inside layer, painted at TOWN_IN_PLACE_DENSITY art pixels
 * per Town pixel and painted again only when `facts` changes; or a vector
 * layer (SVG in world pixels) the browser draws crisp at screen resolution,
 * for marks that are not pixel art, such as a chart's points and grid.
 */
export type TownInPlaceLayer = {
  id: string;
  /** 1: shown as the wall fades; 2: grows with the second level. */
  level: TownInPlaceLevel;
  /** Where it lies, in world pixels. */
  box: TownBox;
  /** Everything its picture depends on: a change paints it again. */
  facts: string;
  /** Paint in world pixels: one art pixel is 1 / TOWN_IN_PLACE_DENSITY. */
  paint?(context: CanvasRenderingContext2D): void;
  /** A vector layer instead: its content in world pixels from `box`'s corner. */
  vector?: ReactNode;
};

/** A focusable control pinned over its object, for the open level only. */
export type TownInPlaceControl = {
  id: string;
  /** Its accessible name. */
  label: string;
  /** Its object, in world pixels. */
  box: TownBox;
  /**
   * Where it takes presses, in world pixels, when that is more than its
   * object: a phone's 44 px cell around an object drawn smaller. A place
   * gives neighbouring controls cells that do not overlap. Its tag and
   * content stay over `box`.
   */
  hit?: TownBox;
  /** A visible tag, if the object has one. */
  text?: ReactNode;
  /** What the control shows over its object, filling its box (a list row). */
  content?: ReactNode;
  /** A place's own look for it (`data-look`), for its stylesheet. */
  look?: string;
  /** Pressing it opens this card beside its object (a sheet on a phone). */
  card?: { title: string; body: ReactNode };
  /**
   * Where its card opens beside, when not its own box: a board near the
   * place's right edge opens its card over itself, on the screen.
   */
  cardAt?: TownBox;
  /** Pressing it goes up to the second level, opened on `target`. */
  up?: { target: string | null };
  /** Pressing it goes back down to the first level. */
  down?: true;
  /** Pressing it does this. */
  run?: () => void;
  /** A toggle's state, for its accessible name's pressed state. */
  pressed?: boolean;
  /**
   * False: pressed by pointer only, out of the tab order, for objects too
   * many to tab through whose facts a card lists in full (a chart's points).
   */
  tab?: false;
  /**
   * A second way to the same thing for the pointer (a crate whose list row
   * is the control): out of the tab order and hidden from assistive tech.
   */
  pointerOnly?: boolean;
  /**
   * No button of its own: only its card, pinned to `box`, opened by the
   * place (showCard), such as a found item with no object on screen.
   */
  pinned?: true;
};

/**
 * Text or a board over the open level's art, not a control: a bay's name and
 * count, a filter board. Its content keeps its own focusable parts, which
 * come before the level's controls in tab order.
 */
export type TownInPlaceLabel = {
  id: string;
  /** Where it lies, in world pixels. */
  box: TownBox;
  content: ReactNode;
  /** A place's own look for it (`data-look`), for its stylesheet. */
  look?: string;
};

/** What a place that opens in place supplies; everything else is shared. */
export type TownInPlacePlace = {
  key: TownPlaceKey;
  /** Its name in the location path. */
  name: string;
  shape: TownInPlaceShape;
  layers: readonly TownInPlaceLayer[];
  /** The open level's controls, in tab order. */
  controls(
    level: TownInPlaceLevel,
    target: string | null,
  ): readonly TownInPlaceControl[];
  /** The open level's text and boards over its art. */
  labels?(
    level: TownInPlaceLevel,
    target: string | null,
  ): readonly TownInPlaceLabel[];
  /** The location path after the place's name. */
  steps(
    level: TownInPlaceLevel,
    target: string | null,
  ): readonly TownInPlaceStep[];
  /** A control in the location path: a per-host building's section strip. */
  slot?: ReactNode;
  /**
   * What moves inside the place for a moment, in world pixels, such as an
   * agent walking from its seat to the door before Town's own walk takes it
   * on (agentStarts.ts `door`).
   */
  overlay?: ReactNode;
  /**
   * A hall: the open place on screen, over the dimmed Town, in place of
   * the location path (the Library's reading hall). It brings its own
   * header; the shared Close stands at its top right. It stays open until
   * closed, never folding on a zoom, and no press around it closes it
   * (#1665).
   */
  hall?: ReactNode;
};

const reducedMotion = () =>
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

/** One Town's places that open in place, and the one that is open. */
export class TownInPlaceController {
  readonly state = new TownInPlaceState<TownInPlacePlace>(
    (place) => place.shape.rise > 0,
  );
  readonly motion = new TownInPlaceMotion(reducedMotion);
  /** The world part, inside Town's overlay. */
  stage: HTMLElement | null = null;
  /** The location path and the phone's sheet. */
  chrome: HTMLElement | null = null;
  private readonly places = new Map<TownPlaceKey, TownInPlacePlace>();
  /** Screen pixels a phone's sheet covers at the bottom. */
  /** @internal */ below = 0;
  /**
   * Screen pixels kept clear above, right of and below the open building
   * (`reserve`), and on a phone the room its Close needs above or beside it.
   */
  private keep = { top: 0, right: 0, bottom: 0 };
  private room: { top: number; right: number } | null = null;
  /** The open level the camera last settled on. */
  private aimed = "";
  private frame: (() => void) | null = null;
  private crisp = false;
  /** The open desktop card, kept inside the window (`fitCard`). */
  private cardFrame: HTMLElement | null = null;
  private cardLift = 0;
  private cardSize: ResizeObserver | null = null;
  private cardFrameRequest: number | null = null;
  /** What puts the open building's Close on it, loaded when a place opens. */
  declare private closeOn: Promise<typeof import("./townInPlaceCloseOn")>;

  constructor(
    /** @internal */ readonly renderer: RefObject<TownRendererHandle | null>,
  ) {}

  /** Take requests from other views while Town shows; returns the undo. */
  attach() {
    const stop = townPlaceRequests(this.take);
    this.take();
    return () => {
      stop();
      this.frame?.();
      this.frame = null;
      this.card(null);
    };
  }

  /** A place's latest description; null when it is not in this Town. */
  place(key: TownPlaceKey) {
    return this.places.get(key) ?? null;
  }

  /** A place's latest description; the place on screen shows it at once. */
  define(place: TownInPlacePlace) {
    const before = this.places.get(place.key);
    this.places.set(place.key, place);
    if (before !== place && this.state.shown?.key === place.key)
      this.state.refresh();
    // An open place that moved is framed again where it now stands.
    if (this.state.open?.place.key === place.key) this.settle();
    this.take();
  }

  /** The place left Town: it closes if open. */
  forget(key: TownPlaceKey) {
    this.places.delete(key);
    if (this.state.open?.place.key === key) this.stepTo(0);
  }

  private readonly take = () => {
    const taken = takeTownPlaceRequest((key) => this.places.has(key));
    if (!taken) return;
    const { key, entry } = taken;
    this.enter(key, entry);
  };

  enter(key: TownPlaceKey, entry: TownInPlaceEntry) {
    const place = this.places.get(key);
    if (!place) return false;
    this.state.enter(place, entry);
    this.moved();
    return true;
  }

  stepTo(level: 0 | TownInPlaceLevel, target?: string | null) {
    this.state.stepTo(level, target);
    this.moved();
  }

  showCard(id: string | null) {
    this.state.showCard(id);
  }

  /** Show another host's section of the open building. */
  showHost(host: string) {
    this.state.showHost(host);
  }

  /** A phone's sheet now covers `below` screen pixels: frame above it. */
  cover(below: number) {
    if (below === this.below) return;
    this.below = below;
    this.moved();
  }

  /**
   * What the camera keeps clear around the open building (#1802): Town's
   * zoom controls, a phone's floating controls and its Close. @internal
   */
  reserve(
    keep: { top: number; right: number; bottom: number },
    room: { top: number; right: number } | null = null,
  ) {
    const key = (value: object) => JSON.stringify(value);
    if (key([keep, room]) === key([this.keep, this.room])) return;
    this.keep = keep;
    this.room = room;
    this.moved();
  }

  /**
   * On a phone, the Close's room is above the building when its top is
   * framed, else beside it (a focused floor of a tower: #1802).
   */
  private kept(frame: TownBox, building: TownBox, sheetOver = false) {
    const { room, keep } = this;
    // A place the sheet covers keeps its zoom; the sheet covers its foot.
    const bottom = sheetOver ? keep.bottom : Math.max(this.below, keep.bottom);
    const cover = sheetOver && this.below > 0 ? { cover: this.below } : {};
    if (!room) return { ...keep, bottom, ...cover };
    return building.y0 >= frame.y0 - 0.5
      ? { ...keep, top: keep.top + room.top, bottom, ...cover }
      : { ...keep, right: keep.right + room.right, bottom, ...cover };
  }

  /** After the open level changed: aim the motion and settle the camera. */
  private moved() {
    this.motion.to(this.state.open?.level ?? 0, clock.monotonic());
    this.settle();
    this.step();
  }

  /**
   * The open place's latest description, the part its level grew on and
   * the level. @internal
   */
  shape() {
    const open = this.state.open;
    if (!open) return null;
    const { shape } = this.place(open.place.key) ?? open.place;
    const part =
      open.level === 2 && (shape.part || shape.focus) ? this.state.grown : null;
    return { shape, part, level: open.level };
  }

  /**
   * What the camera is aimed at: the open level and the box it frames. A
   * place whose geometry moves while open (the harbour's lanes arriving one
   * read at a time) frames its open level again where it now stands.
   */
  private aim() {
    const open = this.state.open;
    const aimed = this.shape();
    if (!open || !aimed) return "";
    const { x0, y0, x1, y1 } = townInPlaceFrame(
      aimed.shape,
      open.level,
      aimed.part,
    );
    return `${open.place.key}:${open.level}:${aimed.part ?? ""}:${x0},${y0},${x1},${y1}:${aimed.shape.artPixel}:${this.below}:${JSON.stringify([this.keep, this.room])}`;
  }

  /**
   * Settle the camera on the open level once there is a renderer: a place
   * requested before Town's renderer started settles on its first frame.
   */
  private settle() {
    const aim = this.aim();
    const renderer = this.renderer.current;
    if (aim === this.aimed || !renderer) return;
    this.aimed = aim;
    const { camera } = renderer;
    const open = this.state.open;
    const aimed = this.shape();
    if (open && aimed) {
      const { shape } = aimed;
      const frame = townInPlaceFrame(shape, open.level, aimed.part);
      camera.settleOn(
        frame,
        shape.artPixel,
        devicePixelRatio || 1,
        this.kept(
          frame,
          townInPlaceBuilding(shape, open.level, aimed.part),
          shape.sheetOver,
        ),
      );
    } else camera.settleBack();
    renderer.invalidate("place");
  }

  /** Advance the motion to now and show it; on until it rests. */
  private readonly step = () => {
    this.frame?.();
    this.frame = null;
    const moving = this.motion.step(clock.monotonic());
    this.write();
    if (moving) this.frame = townBrowserFrames.next(this.step);
    else if (!this.state.open) this.state.closed();
  };

  /** The motion and sampling, on the world part (and nothing else). */
  write() {
    const stage = this.stage;
    if (!stage) return;
    stage.style.setProperty("--open", String(this.motion.open));
    stage.style.setProperty("--rise", String(this.motion.rise));
    stage.toggleAttribute("data-crisp", this.crisp && !this.motion.moving);
  }

  /** The open desktop card's frame, or null when none is open. */
  readonly card = (frame: HTMLElement | null) => {
    if (frame === this.cardFrame) return;
    this.cardSize?.disconnect();
    this.cardSize = null;
    if (this.cardFrameRequest !== null)
      clock.cancelAnimationFrame(this.cardFrameRequest);
    this.cardFrameRequest = null;
    // A frame starts where its object is: no lift carried from before.
    if (this.cardFrame) this.cardFrame.style.translate = "";
    this.cardFrame = frame;
    this.cardLift = 0;
    if (!frame) return;
    frame.style.translate = "";
    if (typeof ResizeObserver === "function") {
      this.cardSize = new ResizeObserver(() => this.fitCardSoon());
      this.cardSize.observe(frame);
    }
    this.fitCardSoon();
  };

  /**
   * Fit the card on the next frame, once: by then Town's zoom readers have
   * their zoom (`--iz`, written after React's commit) and the camera's last
   * move is applied, so it measures the card as painted.
   */
  private fitCardSoon() {
    if (this.cardFrameRequest !== null || !this.cardFrame) return;
    this.cardFrameRequest = clock.requestAnimationFrame(() => {
      this.cardFrameRequest = null;
      this.fitCard();
    });
  }

  /**
   * Keep the whole open card inside the window, so a question it asks (a
   * Remove's Keep / Remove) is never below the visible area: it rises when
   * its bottom would pass the window's, never above the location path.
   * Runs a frame after it opens, changes size or Town draws (`fitCardSoon`).
   */
  private fitCard() {
    const frame = this.cardFrame;
    if (!frame?.offsetHeight) return;
    // Town's area on screen, below its location path.
    const area = this.chrome?.getBoundingClientRect();
    if (!area?.height) return;
    const path = this.chrome
      ?.querySelector(".town-in-place-path")
      ?.getBoundingClientRect();
    // Screen pixels per pixel of the card's parent: its drawn height over
    // its own height, less its own zoom (`--iz`).
    const box = frame.getBoundingClientRect();
    const zoom = Number(getComputedStyle(frame).getPropertyValue("--iz")) || 1;
    const scale = box.height / frame.offsetHeight / zoom;
    const lift = townInPlaceCardLift(
      box,
      { top: (path?.bottom ?? area.top) + 8, bottom: area.bottom - 8 },
      scale,
      this.cardLift,
    );
    // Within half a screen pixel is where it is; none is exactly none.
    if (
      lift === this.cardLift ||
      (lift && Math.abs(lift - this.cardLift) * scale < 0.5)
    )
      return;
    this.cardLift = lift;
    frame.style.translate = lift ? `0 ${-lift}px` : "";
  }

  /**
   * Once per drawn frame: the inside layers are sampled crisp only at rest,
   * by the close-up art's rule (`townArtSharp`: two or more canvas pixels,
   * or a whole number, under each art pixel), and smoothed while they
   * shrink or move. The camera moves freely while a place is open: zooming,
   * panning and moving never close it nor step it out a level (#1665); only
   * Close, Escape, Back, the path or opening another place do.
   */
  drew(camera: TownCamera) {
    this.settle();
    this.fitCardSoon();
    this.placeClose(camera);
    if (!this.state.shown) return;
    const crisp =
      !camera.moving && townArtSharp((camera.z * (devicePixelRatio || 1)) / D);
    if (crisp === this.crisp) return;
    this.crisp = crisp;
    this.write();
  }

  /**
   * The open building's Close on the building (#1791), every drawn frame,
   * by townInPlaceCloseOn.ts, loaded the first time a place opens so Town's
   * startup stays small. Until then, and for a hall, it keeps its place at
   * the screen part's top right (townInPlace.css). Without a `drawn` camera
   * the screen part rendered. It never reads the page's layout here, which
   * can run inside a frame: a ResizeObserver measures (townInPlaceCloseOn).
   * All but the load is in that module: this runs in Town's startup chunk.
   */
  placeClose(drawn?: TownCamera) {
    if (this.state.open)
      void (this.closeOn ??= import("./townInPlaceCloseOn")).then((on) =>
        on.townInPlaceCloseOn(this, drawn),
      );
  }
}

export const TownInPlaceContext = createContext<TownInPlaceController | null>(
  null,
);

/** Town's controller, made once and attached while Town shows. */
export function useTownInPlaceController(
  renderer: RefObject<TownRendererHandle | null>,
) {
  const [controller] = useState(() => new TownInPlaceController(renderer));
  useEffect(() => controller.attach(), [controller]);
  const { state } = controller;
  useSyncExternalStore(state.subscribe, state.snapshot, state.snapshot);
  return controller;
}

/**
 * A place opens in place: from its building, its sign, the town center's
 * ring or another view (requestTownPlace). Returns how its own sign opens
 * it, or null outside Town.
 */
export function useTownInPlace(place: TownInPlacePlace | null) {
  const controller = useContext(TownInPlaceContext);
  const key = place?.key ?? null;
  useLayoutEffect(() => {
    if (controller && place) controller.define(place);
  });
  useLayoutEffect(() => {
    if (!controller || !key) return;
    return () => controller.forget(key);
  }, [controller, key]);
  const opener = useMemo<TownPlaceOpener | null>(
    () =>
      controller && key ? (from) => void controller.enter(key, { from }) : null,
    [controller, key],
  );
  useTownPlaceInPlace(key, opener);
  return useMemo(
    () =>
      controller && key
        ? (entry: TownInPlaceEntry = { from: "sign" }) =>
            void controller.enter(key, entry)
        : null,
    [controller, key],
  );
}

/** A phone's screen: cards open as a bottom sheet. */
export const TOWN_IN_PLACE_PHONE = "(max-width: 640px)";
const PHONE = TOWN_IN_PLACE_PHONE;
const box = (b: TownBox) => ({
  left: b.x0,
  top: b.y0,
  width: b.x1 - b.x0,
  height: b.y1 - b.y0,
});

/**
 * The open place in Town's overlay, in world pixels: the dimmed rest of Town,
 * the inside layers, the second level growing above the building, the open
 * level's controls and, on a desktop, the card beside its object.
 */
export function TownInPlaceStage({
  controller,
  layout,
}: {
  controller: TownInPlaceController;
  layout: TownLayout;
}) {
  const { state } = controller;
  useSyncExternalStore(state.subscribe, state.snapshot, state.snapshot);
  const phone = useMediaQuery(PHONE);
  const shown = state.shown && controller.place(state.shown.key);
  const ref = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    controller.stage = ref.current;
    controller.write();
  });
  if (!shown) return null;
  const open = state.open?.place.key === shown.key ? state.open : null;
  const { shape } = shown;
  // The second level stands where it last grew, also while it folds.
  const upper = townInPlaceUpper(shape, state.grown);
  const town = { w: layout.width * T, h: layout.height * T };
  const margin = Math.max(town.w, town.h);
  const dim = townDimRects(
    {
      x0: -margin,
      y0: -margin - shape.rise,
      x1: town.w + margin,
      y1: town.h + margin,
    },
    [shape.box, upper, shape.keep],
  );
  const controls = open ? shown.controls(open.level, open.target) : [];
  const labels = open ? (shown.labels?.(open.level, open.target) ?? []) : [];
  const card = open?.card
    ? controls.find((control) => control.id === open.card)
    : undefined;
  const buttons = controls.filter((control) => !control.pinned);
  const layer = (layer: TownInPlaceLayer, origin: TownBox) =>
    layer.vector !== undefined ? (
      <div
        key={layer.id}
        className="town-in-place-vector"
        data-layer={layer.id}
        style={box({
          x0: layer.box.x0 - origin.x0,
          y0: layer.box.y0 - origin.y0,
          x1: layer.box.x1 - origin.x0,
          y1: layer.box.y1 - origin.y0,
        })}
      >
        {layer.vector}
      </div>
    ) : (
      <TownInPlaceCanvas key={layer.id} layer={layer} origin={origin} />
    );
  const whole = { x0: 0, y0: 0, x1: 0, y1: 0 };
  // Controls, tags and cards render here, outside the buildings' provider:
  // a card that steps the place (the observatory's Table) finds it.
  return (
    <TownInPlaceContext.Provider value={controller}>
      <div
        ref={ref}
        className="town-in-place"
        data-place={shown.key}
        data-level={open?.level ?? 0}
        data-wall={shape.wall ? "" : undefined}
      >
        <div className="town-in-place-dim" aria-hidden="true">
          {dim.map((rect, index) => (
            <div key={index} style={box(rect)} />
          ))}
          {/*
           * The second level's sky, less the building it stands over: one
           * path, so the outline's steps leave no seams.
           */}
          {townInPlaceDimsUpper(upper, shape.keep) ? (
            <svg
              className="town-in-place-dim-upper"
              style={box(upper)}
              viewBox={`0 0 ${upper.x1 - upper.x0} ${upper.y1 - upper.y0}`}
              preserveAspectRatio="none"
            >
              <path
                fillRule="evenodd"
                shapeRendering="crispEdges"
                d={townDimPath(upper, shape.outline ?? [shape.box])}
              />
            </svg>
          ) : null}
        </div>
        <div className="town-in-place-inside" aria-hidden="true">
          {shown.layers
            .filter((l) => l.level === 1)
            .map((l) => layer(l, whole))}
        </div>
        {upper ? (
          <div
            className="town-in-place-upper"
            style={box(upper)}
            aria-hidden="true"
          >
            <div className="town-in-place-grow">
              {shown.layers
                .filter((l) => l.level === 2)
                .map((l) => layer(l, upper))}
            </div>
          </div>
        ) : null}
        {open ? (
          <div className="town-in-place-controls" data-level={open.level}>
            {labels.map((label) => (
              <div
                key={label.id}
                className="town-in-place-label"
                data-label={label.id}
                data-look={label.look}
                style={box(label.box)}
                onPointerDown={(event) => event.stopPropagation()}
              >
                {label.content}
              </div>
            ))}
            {buttons.map((control) => {
              const hit = control.hit ?? control.box;
              const object = control.hit
                ? (children: ReactNode) => (
                    <span
                      className="town-in-place-object"
                      style={box({
                        x0: control.box.x0 - hit.x0,
                        y0: control.box.y0 - hit.y0,
                        x1: control.box.x1 - hit.x0,
                        y1: control.box.y1 - hit.y0,
                      })}
                    >
                      {children}
                    </span>
                  )
                : (children: ReactNode) => children;
              return (
                <button
                  key={control.id}
                  type="button"
                  className="town-in-place-control"
                  data-control={control.id}
                  data-look={control.look}
                  aria-label={control.label}
                  tabIndex={
                    control.tab === false || control.pointerOnly
                      ? -1
                      : undefined
                  }
                  aria-hidden={control.pointerOnly ? true : undefined}
                  aria-expanded={
                    control.card ? open.card === control.id : undefined
                  }
                  aria-pressed={control.pressed}
                  style={box(hit)}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => {
                    if (control.card)
                      controller.showCard(
                        open.card === control.id ? null : control.id,
                      );
                    else if (control.up)
                      controller.stepTo(2, control.up.target);
                    else if (control.down) controller.stepTo(1);
                    else control.run?.();
                  }}
                >
                  {object(
                    <>
                      {control.text ? (
                        <span className="town-in-place-tag">
                          {control.text}
                        </span>
                      ) : null}
                      {control.content}
                    </>,
                  )}
                </button>
              );
            })}
          </div>
        ) : null}
        {open && shown.overlay ? (
          <div className="town-in-place-overlay" aria-hidden="true">
            {shown.overlay}
          </div>
        ) : null}
        {card?.card && !phone ? (
          <div
            ref={controller.card}
            className="town-in-place-card"
            role="dialog"
            aria-label={card.card.title}
            style={{
              left: (card.cardAt ?? card.box).x1 + 4,
              top: (card.cardAt ?? card.box).y0,
            }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <TownInPlaceCard
              key={card.id}
              card={card.card}
              onClose={() => controller.showCard(null)}
            />
          </div>
        ) : null}
      </div>
    </TownInPlaceContext.Provider>
  );
}

function TownInPlaceCard({
  card,
  onClose,
}: {
  card: NonNullable<TownInPlaceControl["card"]>;
  onClose(): void;
}) {
  // A card opened from another card (a run from the Table) replaces the
  // button that opened it: focus comes to this card instead of the page.
  const close = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (!active || active === document.body)
      close.current?.focus({ preventScroll: true });
  }, []);
  return (
    <>
      <div className="town-in-place-card-head">
        <h3>{card.title}</h3>
        <button
          ref={close}
          type="button"
          className="town-in-place-card-close"
          aria-label={`Close ${card.title}`}
          onClick={onClose}
        >
          ×
        </button>
      </div>
      <TownInPlaceScroll label={card.title} className="town-in-place-card-body">
        {card.body}
      </TownInPlaceScroll>
    </>
  );
}

/** A layer's picture, painted only when its facts change. */
function TownInPlaceCanvas({
  layer,
  origin,
}: {
  layer: TownInPlaceLayer;
  origin: TownBox;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const paint = useRef(layer.paint);
  paint.current = layer.paint;
  const { x0, y0, x1, y1 } = layer.box;
  useLayoutEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    canvas.width = Math.round((x1 - x0) * D);
    canvas.height = Math.round((y1 - y0) * D);
    context.setTransform(D, 0, 0, D, -x0 * D, -y0 * D);
    paint.current?.(context);
    canvas.dataset.paints = String(Number(canvas.dataset.paints ?? 0) + 1);
  }, [layer.facts, x0, y0, x1, y1]);
  return (
    <canvas
      ref={ref}
      className="town-in-place-layer"
      data-layer={layer.id}
      style={box({
        x0: x0 - origin.x0,
        y0: y0 - origin.y0,
        x1: x1 - origin.x0,
        y1: y1 - origin.y0,
      })}
    />
  );
}

/**
 * The open place's screen part: the location path (Back, Town › place ›
 * steps and the place's slot), Close (PlaceClose) on the building's top
 * right (the controller keeps it there, `placeClose`) and, on
 * a phone, the card as a bottom sheet with the place framed above it. Back, Escape and the path step out
 * one level at a time (layerStack.ts): the card, then the second level, then
 * the place; Close leaves the place at once. A press outside closes only the
 * card: the place's levels stay open while the user pans and zooms Town.
 */
export function TownInPlaceChrome({
  controller,
}: {
  controller: TownInPlaceController;
}) {
  const { state } = controller;
  useSyncExternalStore(state.subscribe, state.snapshot, state.snapshot);
  const phone = useMediaQuery(PHONE);
  const open = state.open;
  const place = open ? controller.place(open.place.key) : null;
  const ref = useRef<HTMLDivElement | null>(null);
  const sheet = useRef<HTMLDivElement | null>(null);
  const element = () => controller.stage;
  const anchors = () => [ref.current];
  const hall = open ? controller.place(open.place.key)?.hall : undefined;
  const stays = true;
  useLayer(!!open, () => controller.stepTo(0), { element, anchors, stays });
  useLayer(open?.level === 2, () => controller.stepTo(1), {
    element,
    anchors,
    stays,
  });
  useLayer(!!open?.card, () => controller.showCard(null), { element, anchors });
  useLayoutEffect(() => {
    controller.chrome = ref.current;
    // The screen the sheet takes from the bottom, the band below it too.
    controller.cover(
      sheet.current && ref.current
        ? ref.current.clientHeight - sheet.current.offsetTop
        : 0,
    );
    controller.placeClose();
  });
  // Each level starts at its first control, so Tab and Enter work at once.
  const level = open ? `${open.place.key}:${open.level}` : "";
  // A hall focuses its own first field.
  useEffect(() => {
    if (!level || hall) return;
    controller.stage
      ?.querySelector<HTMLElement>(
        '.town-in-place-control:not([tabindex="-1"])',
      )
      ?.focus({ preventScroll: true });
    // `hall` is read when the level changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controller, level]);
  if (!open || !place) return null;
  // Every building's one Close, at the top right of its expanded view: the
  // building's own, or a hall's.
  const close = (
    <PlaceClose name={place.name} onClose={() => controller.stepTo(0)} />
  );
  if (place.hall)
    return (
      <TownInPlaceContext.Provider value={controller}>
        <div ref={ref} className="town-in-place-chrome" data-hall="">
          <section
            className="town-in-place-hall"
            role="dialog"
            aria-label={place.name}
            onPointerDown={(event) => event.stopPropagation()}
          >
            {place.hall}
            {close}
          </section>
        </div>
      </TownInPlaceContext.Provider>
    );
  const path = townInPlacePath(
    place.name,
    place.steps(open.level, open.target),
  );
  const card =
    phone && open.card
      ? place
          .controls(open.level, open.target)
          .find((control) => control.id === open.card)?.card
      : undefined;
  // A phone's sheet renders its card here, outside the buildings' provider.
  return (
    <TownInPlaceContext.Provider value={controller}>
      <div ref={ref} className="town-in-place-chrome">
        <nav className="town-in-place-path" aria-label="Location">
          <button
            type="button"
            className="town-in-place-back"
            data-layer-back
            aria-label="Back"
            onClick={() => closeTopLayer()}
          >
            ‹
          </button>
          <ol>
            {path.map((step, index) =>
              index === path.length - 1 ? (
                <li key={index}>
                  <span aria-current="location">{step.label}</span>
                </li>
              ) : (
                <li key={index}>
                  <button
                    type="button"
                    onClick={() => {
                      controller.stepTo(step.level, step.target);
                    }}
                  >
                    {step.label}
                  </button>
                </li>
              ),
            )}
          </ol>
          {place.slot ? (
            <div className="town-in-place-slot">{place.slot}</div>
          ) : null}
        </nav>
        {close}
        {card ? (
          <div
            ref={sheet}
            className="town-in-place-sheet"
            role="dialog"
            aria-label={card.title}
          >
            <TownInPlaceCard
              key={open.card}
              card={card}
              onClose={() => controller.showCard(null)}
            />
          </div>
        ) : null}
      </div>
    </TownInPlaceContext.Provider>
  );
}
