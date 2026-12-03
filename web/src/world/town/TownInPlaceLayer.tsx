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
import { townBrowserFrames } from "./townBrowserClock";
import type { TownCamera } from "./townCamera";
import { townArtSharp } from "./townCloseup";
import {
  TOWN_IN_PLACE_DENSITY as D,
  townDimRects,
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
 * per Town pixel and painted again only when `facts` changes.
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
  paint(context: CanvasRenderingContext2D): void;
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
  text?: string;
  /** What the control shows over its object, filling its box (a list row). */
  content?: ReactNode;
  /** A place's own look for it (`data-look`), for its stylesheet. */
  look?: string;
  /** Pressing it opens this card beside its object (a sheet on a phone). */
  card?: { title: string; body: ReactNode };
  /** Pressing it goes up to the second level, opened on `target`. */
  up?: { target: string | null };
  /** Pressing it does this. */
  run?: () => void;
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
  /** A control in the location path, such as a host picker. */
  slot?: ReactNode;
  /**
   * A bar pinned below the location path while the place is open, such as a
   * search field; the camera frames the place below it.
   */
  bar?: ReactNode;
  /**
   * A card the place opens by ID from its own bar or cards (showCard), in
   * the same frame as a control's, beside `box` (a sheet on a phone).
   */
  card?(
    id: string,
    level: TownInPlaceLevel,
    target: string | null,
  ): TownInPlaceCardOpen | null;
  /**
   * The place's own marks and tags over the open level, in world pixels
   * (such as name tags below the building); in tab order after the bar and
   * before the controls.
   */
  marks?(level: TownInPlaceLevel, target: string | null): ReactNode;
  /**
   * What the camera frames at `level` with `target`, when not the whole
   * place (one floor of the second level); null keeps the whole place.
   */
  frame?(level: TownInPlaceLevel, target: string | null): TownBox | null;
  /**
   * A desktop card's width in screen pixels, when the place sets it: the
   * card stands right of the framed area, so the camera keeps that much of
   * the view free on the right and the whole card shows at any zoom.
   */
  cardWidth?: number;
  /**
   * What moves inside the place for a moment, in world pixels, such as an
   * agent walking from its seat to the door before Town's own walk takes it
   * on (agentStarts.ts `door`).
   */
  overlay?: ReactNode;
};

/** A card opened by ID (TownInPlacePlace.card), beside `box`. */
export type TownInPlaceCardOpen = {
  title: string;
  body: ReactNode;
  box: TownBox;
};

/** The open card: a control's, else the place's own by ID. */
function openCard(
  place: TownInPlacePlace,
  open: { level: TownInPlaceLevel; target: string | null; card: string | null },
  controls: readonly TownInPlaceControl[],
): TownInPlaceCardOpen | null {
  if (!open.card) return null;
  const control = controls.find((one) => one.id === open.card);
  if (control?.card) return { ...control.card, box: control.box };
  return place.card?.(open.card, open.level, open.target) ?? null;
}

const reducedMotion = () =>
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Zooming out below this share of the open level's zoom steps out a level
 * (TownInPlaceController.foldOnZoom).
 */
const TOWN_IN_PLACE_FOLD = 0.75;

/** Where a place is opened from outside Town, once Town shows it. */
let request: { key: TownPlaceKey; entry: TownInPlaceEntry } | null = null;
const requested = new Set<() => void>();

/**
 * Another view asks Town to open a place in place: it switches to Town
 * first, and Town opens the place as soon as the place is there.
 */
export function requestTownPlace(key: TownPlaceKey, entry: TownInPlaceEntry) {
  request = { key, entry };
  for (const take of requested) take();
}

/** One Town's places that open in place, and the one that is open. */
export class TownInPlaceController {
  // A place's latest description says whether it has a second level (its
  // floors may arrive after it opened).
  readonly state = new TownInPlaceState<TownInPlacePlace>((place) => {
    const { shape } = this.places.get(place.key) ?? place;
    return shape.rise > 0 || shape.inside === true;
  });
  readonly motion = new TownInPlaceMotion(reducedMotion);
  /** The world part, inside Town's overlay. */
  stage: HTMLElement | null = null;
  /** The location path and the phone's sheet. */
  chrome: HTMLElement | null = null;
  private readonly places = new Map<TownPlaceKey, TownInPlacePlace>();
  /** Screen pixels a phone's sheet covers at the bottom. */
  private below = 0;
  /** Screen pixels a place's pinned bar covers at the top. */
  private above = 0;
  /** The open level the camera last settled on (or was left at). */
  private aimed = "";
  /**
   * The zoom the open level was settled at, or the user zoomed out to when
   * the place folded: zooming out past TOWN_IN_PLACE_FOLD of it steps out.
   */
  private settledZ: number | null = null;
  /** The camera's refused zoom-outs (TownCamera.refusedOut) when it settled. */
  private refused = 0;
  private frame: (() => void) | null = null;
  private crisp = false;

  constructor(
    private readonly renderer: RefObject<TownRendererHandle | null>,
  ) {}

  /** Take requests from other views while Town shows; returns the undo. */
  attach() {
    requested.add(this.take);
    this.take();
    return () => {
      requested.delete(this.take);
      this.frame?.();
      this.frame = null;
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
    if (!request || !this.places.has(request.key)) return;
    const { key, entry } = request;
    request = null;
    this.enter(key, entry);
  };

  enter(key: TownPlaceKey, entry: TownInPlaceEntry) {
    const place = this.places.get(key);
    if (!place) return false;
    this.state.enter(place, entry);
    this.moved();
    return true;
  }

  stepTo(
    level: 0 | TownInPlaceLevel,
    target?: string | null,
    card: string | null = null,
  ) {
    this.state.stepTo(level, target, card);
    this.moved();
  }

  showCard(id: string | null) {
    this.state.showCard(id);
  }

  /**
   * A phone's sheet now covers `below` screen pixels and a pinned bar
   * `above`: frame between them.
   */
  cover(below: number, above = 0) {
    if (below === this.below && above === this.above) return;
    this.below = below;
    this.above = above;
    this.moved();
  }

  /**
   * After the open level changed: aim the motion and settle the camera.
   * `follow`: the user's zoom stepped out, so the camera stays where they
   * put it.
   */
  private moved(follow?: TownCamera) {
    const open = this.state.open;
    this.motion.to(open?.level ?? 0, clock.monotonic());
    if (follow) {
      this.aimed = this.aim();
      this.settledZ = open ? follow.z : null;
      this.refused = follow.refusedOut;
      if (!open) follow.settleBack();
      this.renderer.current?.invalidate("place");
    } else this.settle();
    this.step();
  }

  /**
   * What the camera frames now: the open place's latest description (its
   * floors may arrive after it opened, and its geometry may move while open,
   * as the harbour's lanes arrive one read at a time) at the open level and
   * target, on the part its second level grew from.
   */
  private area() {
    const open = this.state.open;
    if (!open) return null;
    const place = this.places.get(open.place.key) ?? open.place;
    const { shape } = place;
    const part = open.level === 2 && shape.part ? this.state.grown : null;
    return {
      place,
      part,
      box:
        place.frame?.(open.level, open.target) ??
        townInPlaceFrame(shape, open.level, part),
      right: place.cardWidth ?? 0,
    };
  }

  private aim() {
    const open = this.state.open;
    const area = this.area();
    if (!open || !area) return "";
    const { x0, y0, x1, y1 } = area.box;
    return `${open.place.key}:${open.level}:${area.part ?? ""}:${x0},${y0},${x1},${y1}:${area.place.shape.artPixel}:${area.right}:${this.below}:${this.above}`;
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
    this.refused = camera.refusedOut;
    const area = this.area();
    if (area) {
      this.settledZ = camera.settleOn(
        area.box,
        area.place.shape.artPixel,
        devicePixelRatio || 1,
        this.below,
        undefined,
        this.above,
        area.right,
      );
    } else {
      this.settledZ = null;
      camera.settleBack();
    }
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

  /**
   * Once per drawn frame: the inside layers are sampled crisp only at rest,
   * by the close-up art's rule (`townArtSharp`: two or more canvas pixels,
   * or a whole number, under each art pixel), and smoothed while they
   * shrink or move.
   */
  drew(camera: TownCamera) {
    this.settle();
    this.foldOnZoom(camera);
    if (!this.state.shown) return;
    const crisp =
      !camera.moving && townArtSharp((camera.z * (devicePixelRatio || 1)) / D);
    if (crisp === this.crisp) return;
    this.crisp = crisp;
    this.write();
  }

  /**
   * Zooming out steps out one level at a time (design D1): past
   * TOWN_IN_PLACE_FOLD of the open level's zoom, the second level folds to
   * the first, and the first returns to Town. A zoom-out the minimum zoom
   * refuses steps out too, so a level folded at the minimum still steps out.
   * The camera stays where the user's zoom put it; its own flights never
   * step out.
   */
  private foldOnZoom(camera: TownCamera) {
    const open = this.state.open;
    const settled = this.settledZ;
    if (!open || settled === null || camera.flying) return;
    const refused = camera.refusedOut !== this.refused;
    if (!refused && camera.z >= settled * TOWN_IN_PLACE_FOLD) return;
    this.state.stepTo(open.level === 2 ? 1 : 0);
    this.moved(camera);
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
  const card = open ? openCard(shown, open, controls) : null;
  const buttons = controls.filter((control) => !control.pinned);
  const layer = (layer: TownInPlaceLayer, origin: TownBox) => (
    <TownInPlaceCanvas key={layer.id} layer={layer} origin={origin} />
  );
  const whole = { x0: 0, y0: 0, x1: 0, y1: 0 };
  return (
    <div
      ref={ref}
      className="town-in-place"
      data-place={shown.key}
      data-target={open?.target ?? undefined}
      data-level={open?.level ?? 0}
      data-wall={shape.wall ? "" : undefined}
    >
      <div className="town-in-place-dim" aria-hidden="true">
        {dim.map((rect, index) => (
          <div key={index} style={box(rect)} />
        ))}
        {townInPlaceDimsUpper(upper, shape.keep) ? (
          <div className="town-in-place-dim-upper" style={box(upper)} />
        ) : null}
      </div>
      <div className="town-in-place-inside" aria-hidden="true">
        {shown.layers.filter((l) => l.level === 1).map((l) => layer(l, whole))}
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
      {open && shown.marks ? (
        <div className="town-in-place-marks" data-level={open.level}>
          {shown.marks(open.level, open.target)}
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
                tabIndex={control.pointerOnly ? -1 : undefined}
                aria-hidden={control.pointerOnly ? true : undefined}
                aria-expanded={
                  control.card ? open.card === control.id : undefined
                }
                style={box(hit)}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => {
                  if (control.card)
                    controller.showCard(
                      open.card === control.id ? null : control.id,
                    );
                  else if (control.up) controller.stepTo(2, control.up.target);
                  else control.run?.();
                }}
              >
                {object(
                  <>
                    {control.text ? (
                      <span className="town-in-place-tag">{control.text}</span>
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
      {card && !phone ? (
        <div
          key={open?.card}
          className="town-in-place-card"
          role="dialog"
          aria-label={card.title}
          data-card={open?.card}
          style={{
            left: card.box.x1 + 4,
            top: card.box.y0,
            width: shown.cardWidth,
          }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <TownInPlaceCard
            card={card}
            onClose={() => controller.showCard(null)}
          />
        </div>
      ) : null}
    </div>
  );
}

function TownInPlaceCard({
  card,
  onClose,
}: {
  card: { title: string; body: ReactNode };
  onClose(): void;
}) {
  return (
    <>
      <div className="town-in-place-card-head">
        <h3>{card.title}</h3>
        <button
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
    paint.current(context);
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

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], summary, [tabindex]:not([tabindex="-1"])';

/**
 * The focusable elements shown in `root`, in page order; a pointer-only
 * control (tabindex -1) is out of the tab order.
 */
function focusables(root: HTMLElement) {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) => element.tabIndex >= 0 && element.getClientRects().length > 0,
  );
}

/**
 * The open place's screen part: the location path (Back, Town › place ›
 * steps, and the place's slot) and, on a phone, the card as a bottom sheet
 * with the place framed above it. Back, Escape and the path step out one
 * level at a time (layerStack.ts): the card, then the second level, then
 * the place.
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
  const top = useRef<HTMLDivElement | null>(null);
  const element = () => controller.stage;
  const anchors = () => [ref.current];
  useLayer(!!open, () => controller.stepTo(0), { element, anchors });
  useLayer(open?.level === 2, () => controller.stepTo(1), { element, anchors });
  useLayer(!!open?.card, () => controller.showCard(null), { element, anchors });
  const hasBar = !!place?.bar;
  useLayoutEffect(() => {
    controller.chrome = ref.current;
    // A pinned bar covers the top down to its bottom edge.
    const bar = hasBar ? top.current : null;
    const above = bar
      ? Math.max(
          0,
          bar.getBoundingClientRect().bottom -
            (ref.current?.getBoundingClientRect().top ?? 0),
        )
      : 0;
    controller.cover(sheet.current?.offsetHeight ?? 0, Math.round(above));
  });
  // Each level starts at the place's chosen field (its search) or else its
  // first control, so typing, Tab and Enter work at once.
  const level = open ? `${open.place.key}:${open.level}` : "";
  useEffect(() => {
    if (!level) return;
    (
      controller.chrome?.querySelector<HTMLElement>("[data-in-place-focus]") ??
      controller.stage?.querySelector<HTMLElement>(
        '.town-in-place-control:not([tabindex="-1"])',
      )
    )?.focus({ preventScroll: true });
  }, [controller, level]);
  // Tab runs from the location path and bar into the place (its marks,
  // controls and card) and the phone's sheet, though Town's world lies
  // before them in the page.
  useEffect(() => {
    if (!level) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || event.defaultPrevented) return;
      const groups = [top.current, sheet.current, controller.stage]
        .filter((group): group is HTMLElement => !!group)
        .map(focusables)
        .filter((group) => group.length);
      const at = document.activeElement;
      const index = groups.findIndex((group) =>
        event.shiftKey ? group[0] === at : group.at(-1) === at,
      );
      const next = groups[index + (event.shiftKey ? -1 : 1)];
      if (index < 0 || !next) return;
      event.preventDefault();
      (event.shiftKey ? next.at(-1) : next[0])?.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [controller, level]);
  if (!open || !place) return null;
  const path = townInPlacePath(
    place.name,
    place.steps(open.level, open.target),
  );
  const card = phone
    ? openCard(place, open, place.controls(open.level, open.target))
    : null;
  return (
    <div
      ref={ref}
      className="town-in-place-chrome"
      data-place={place.key}
      data-level={open.level}
    >
      <div ref={top} className="town-in-place-top">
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
        {place.bar ? (
          <div className="town-in-place-bar">{place.bar}</div>
        ) : null}
      </div>
      {card ? (
        <div
          ref={sheet}
          key={open.card}
          className="town-in-place-sheet"
          role="dialog"
          aria-label={card.title}
          data-card={open.card ?? undefined}
        >
          <TownInPlaceCard
            card={card}
            onClose={() => controller.showCard(null)}
          />
        </div>
      ) : null}
    </div>
  );
}
