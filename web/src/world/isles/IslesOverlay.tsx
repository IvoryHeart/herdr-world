import { AGENT_MARKS } from "../agentMarks";
import { AGENT_MARK_COLORS } from "../spatial/stateColors";
import { IslesDock, IslesTopRight } from "./IslesDock";
import {
  Fragment,
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { useShortcutPreferences } from "../../shortcutPreferences";
import { islesDots } from "./islesDots";
import {
  type IslesLabelFit,
  type IslesLabelSpot,
  type IslesScreenBox,
  islesVisibleLabels,
} from "./islesLabels";
import {
  islesNameEnd,
  islesNameLimit,
  islesRowsBelow,
  islesSaysWork,
} from "./islesDeskNames";
import type { IslesLensId } from "./islesLens";
import type { IslesStageHandle } from "./islesStage";
import {
  type IslesBox,
  type IslesBubble,
  islesClearBubbles,
  islesLayBubbles,
} from "./islesBubbles";
import {
  ISLES_BUS_DEPOT_KEY,
  type IslesPinMark,
  type IslesTarget,
} from "./islesTargets";
import type { IslesWindow } from "./islesModel";
import {
  Anchor,
  Building2,
  Bus,
  GraduationCap,
  Landmark,
  LibraryBig,
  Map as MapIcon,
  type LucideIcon,
  Mail,
  Hammer,
  ListChecks,
  Repeat,
  Target,
  Telescope,
  Truck,
  Warehouse,
} from "lucide-react";

/** A client point beside a target, where its card stands. */
export type IslesAnchor = import("../spatial/peek/usePeekPlacement").PeekAnchor;

type Props = {
  stage: IslesStageHandle | null;
  targets: readonly IslesTarget[];
  /** The target the keyboard or Next is on; its label always shows. */
  focused: string | null;
  /** What is selected: its label is ringed. */
  selected?: string | null;
  /** What a mouse over the stage or a label would press (useIslesAim.ts). */
  hovered?: string | null;
  onHover?(key: string | null): void;
  /** A label out of sight: behind the building opened close up (useIslesAim.ts). */
  hides?(target: IslesTarget): boolean;
  /** True when an open room shows it already: the camera stays with the room. */
  onFocus(key: string | null): unknown;
  /** Press a target: an agent's peek, a room's selection, an island framed. */
  onActivate(target: IslesTarget, anchor: IslesAnchor): void;
  /** The dock's Next: the next thing that needs you, as N. */
  onNext(direction: 1 | -1): void;
  /** What the view says for a moment, read out as it changes. */
  status: string;
  /** The lens on (islesLens.ts) and how to change it. */
  lens: IslesLensId;
  onLens(lens: IslesLensId): void;
  /** A place is open in place: lenses and island keys wait (design D7). */
  placeOpen?: boolean;
  /** Leaves the open place (the dock's All, Next and islands). */
  onLeavePlace?: () => void;
  /** The desktop card's minimap and a lens's legend (IslesDock.tsx). */
  map?: ReactNode;
  legend?: ReactNode;
  /** M on an agent in the list moves it, as in Town (useIslesMoves.tsx). */
  onMove?: (target: IslesTarget) => void;
  /** The overlay's element, for what listens on its labels (useIslesCarry.ts). */
  onRoot?: (element: HTMLDivElement | null) => void;
  children?: ReactNode;
};

/**
 * A pin's glyph and ink for Town's mark: the shared marks' glyphs
 * (agentMarks.ts) and colours (spatial/stateColors.ts), and Town's fuel can
 * as a pump.
 */
const PIN_GLYPHS: Record<IslesPinMark, string> = {
  blocked: AGENT_MARKS.needs.glyph,
  ask: AGENT_MARKS.asks.glyph,
  done: AGENT_MARKS.done.glyph,
  fuel: "\u26fd\ufe0e",
  // The prototype's calm chips: no signal, idle.
  stale: AGENT_MARKS["no-signal"].glyph,
  idle: "z",
};
const PIN_INK: Record<IslesPinMark, string> = {
  blocked: "#2a1a04",
  ask: "#ffffff",
  fuel: "#ffffff",
  done: "#0d2a14",
  stale: "#ffffff",
  idle: "#ffffff",
};

/** A bubble's width before the page has laid it out: its widest, 210 px. */
const BUBBLE_WIDTH = 214;
/** A plain name at a desk, not a pin that calls for the user. */
const namesDesk = ({ kind, mark }: IslesTarget) =>
  kind === "desk" || (kind === "agent" && !mark);
/** Its height before layout: three lines, 44 px. */
const BUBBLE_HEIGHT = 44;
/** A bubble under its label (a tower desk's) stands this far below it, as isles.css. */
const BUBBLE_UNDER = 6;

/** A work bubble's icon: its quest's source, or the runtime's task. */
const WORK_ICONS: Record<NonNullable<IslesTarget["workKind"]>, LucideIcon> = {
  todo: ListChecks,
  plan: MapIcon,
  goal: Target,
  loop: Repeat,
  task: Hammer,
};

/** A pin's colour: the shared marks', and the calm chips' as the prototype's. */
const PIN_COLORS: Record<IslesPinMark, string> = {
  ...AGENT_MARK_COLORS,
  stale: "#8b93ad",
  idle: "#9b7fd6",
};

/**
 * The World view's DOM over its stage (world-view design D2, D11): labels
 * projected over their anchors, placed only when the camera or the facts
 * change; the list tree (island, room, agent) that keyboards and screen
 * readers use; and the visible controls for every gesture. The view's keys
 * are every spatial view's (spatial/play/usePlayKeys.ts).
 */
export function IslesOverlay({
  stage,
  targets,
  focused,
  selected = null,
  hovered = null,
  onHover,
  hides,
  onFocus,
  onActivate,
  onNext,
  status,
  lens,
  onLens,
  placeOpen = false,
  onLeavePlace,
  map,
  legend,
  onMove,
  onRoot,
  children,
}: Props) {
  useShortcutPreferences();
  const root = useRef<HTMLDivElement>(null);
  const rootRef = useCallback(
    (element: HTMLDivElement | null) => {
      root.current = element;
      onRoot?.(element);
    },
    [onRoot],
  );
  const hidesRef = useRef(hides);
  hidesRef.current = hides;
  const labels = useRef(new Map<string, HTMLButtonElement>());
  const spots = useRef(new Map<string, IslesLabelSpot>());
  const focusedRef = useRef(focused);
  focusedRef.current = focused;
  const hoveredRef = useRef(hovered);
  hoveredRef.current = hovered;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  // Labels for every target that may show: names, pins and the focused one.
  const labelled = useMemo(
    () =>
      targets.filter(
        (target) => Number.isFinite(target.priority) || target.key === focused,
      ),
    [targets, focused],
  );
  const byKey = useMemo(
    () => new Map(targets.map((target) => [target.key, target])),
    [targets],
  );

  const rowsBelow = useMemo(() => islesRowsBelow(targets), [targets]);

  /** Projects every label and shows those that fit. */
  const place = useCallback(() => {
    if (!stage) return;
    const next = new Map<string, IslesLabelSpot>();
    // Shut offices show their desks: names and bubbles keep off their screens.
    const plan = stage.down || stage.roofless;
    const project = (x: number, y: number, z: number) => stage.project(x, y, z);
    for (const target of labelled) {
      const { y, z } = (stage.roofless && target.low) || target;
      const spot = stage.project(target.x, y, z);
      if (plan && namesDesk(target)) {
        const below = rowsBelow.get(target.key);
        spot.y = stage.down
          ? islesNameEnd(target, below, project)
          : Math.min(spot.y, islesNameLimit(target, below, project));
      }
      const middle = target.middle
        ? stage.project(target.middle.x, 0, target.middle.z)
        : null;
      next.set(target.key, {
        key: target.key,
        ...spot,
        front: spot.front && !hidesRef.current?.(target),
        ...(middle ? { middle: { x: middle.x, y: middle.y } } : {}),
      });
    }
    spots.current = next;
    const fits = new Map<string, IslesLabelFit>();
    const shown = islesVisibleLabels(
      labelled,
      next,
      {
        ...stage.size,
        distance: stage.distance,
        roofless: stage.roofless,
        ...(stage.view ? { at: { x: stage.view.x, z: stage.view.z } } : {}),
      },
      focusedRef.current,
      undefined,
      fits,
      furniture(root.current),
      // Names wait for a hover (item 12); a touch screen, which cannot
      // hover, names a building once it is tapped (port-67, X20).
      { hovered: hoveredRef.current },
    );
    const leans = new Map(
      labelled.flatMap((target) =>
        target.lean ? [[target.key, target.lean] as const] : [],
      ),
    );
    const meant = [focusedRef.current, hoveredRef.current, selectedRef.current];
    const silent = new Set(
      labelled.flatMap((target) =>
        plan && namesDesk(target) && !islesSaysWork(target, meant)
          ? [target.key]
          : [],
      ),
    );
    const bubbles: (IslesBubble & {
      element: HTMLElement;
      work: HTMLElement;
    })[] = [];
    for (const [key, element] of labels.current) {
      const spot = next.get(key);
      const show = Boolean(spot) && shown.has(key);
      // A hidden label is inert: neither seen, read nor pressed.
      element.hidden = !show;
      element.dataset.silent = silent.has(key) ? "true" : "false";
      const fit = fits.get(key);
      element.dataset.signed = fit?.signed ? "true" : "false";
      element.dataset.named = fit?.named ? "true" : "false";
      element.dataset.plain = fit?.plain ? "true" : "false";
      element.dataset.bare = fit?.bare ? "true" : "false";
      element.dataset.numeral = fit?.numeral ? "true" : "false";
      if (show && spot) {
        const x = spot.x + (fit?.dx ?? 0);
        element.style.transform = `translate(${Math.round(x)}px, ${Math.round(spot.y + (fit?.dy ?? 0))}px) translate(-50%, -100%)`;
        const lean = silent.has(key) ? undefined : leans.get(key);
        const bubble = lean
          ? element.querySelector<HTMLElement>(".isles-pin-work")
          : null;
        if (lean && bubble)
          bubbles.push({
            key,
            x,
            y: spot.y + (fit?.dy ?? 0),
            w: bubble.offsetWidth || BUBBLE_WIDTH,
            lean,
            element,
            work: bubble,
          });
      }
    }
    // The desks' bubbles: each leaning away from its room's middle, in at
    // the stage's edge and clear of its neighbours (islesBubbles.ts).
    const laid = islesLayBubbles(bubbles, stage.size.width);
    // Then off every shown label's own box (a desk's name, a room's chip)
    // and the bubbles moved before it; a bubble stands 34 px over its label
    // (isles.css).
    const boxes: IslesBox[] = [];
    for (const [key, element] of labels.current) {
      const spot = next.get(key);
      if (element.hidden || !spot) continue;
      const fit = fits.get(key);
      const w = element.offsetWidth;
      const h = element.offsetHeight;
      boxes.push({
        left: spot.x + (fit?.dx ?? 0) - w / 2,
        top: spot.y + (fit?.dy ?? 0) - h,
        w,
        h,
      });
    }
    const cleared = islesClearBubbles(
      bubbles.map((bubble) => {
        const h = bubble.work.offsetHeight || BUBBLE_HEIGHT;
        return {
          key: bubble.key,
          left: laid.get(bubble.key)!.left,
          // Over its label, or under it in a tower (isles.css).
          top:
            bubble.element.dataset.under === "true"
              ? bubble.y + BUBBLE_UNDER
              : bubble.y - bubble.element.offsetHeight - 34 - h,
          w: bubble.w,
          h,
        };
      }),
      boxes,
      stage.size.width,
    );
    for (const bubble of bubbles) {
      const at = laid.get(bubble.key)!;
      const move = cleared.get(bubble.key) ?? { dx: 0, dy: 0 };
      bubble.element.dataset.lean = at.side;
      bubble.work.style.setProperty(
        "transform",
        `translate(${Math.round(at.left + move.dx - bubble.x)}px, ${move.dy}px)`,
      );
    }
    root.current?.setAttribute("data-labels", String(shown.size));
  }, [stage, labelled, rowsBelow]);
  const placeRef = useRef(place);
  placeRef.current = place;
  useLayoutEffect(() => place(), [place, focused, hovered, selected]);
  useEffect(() => {
    if (!stage) return;
    return stage.onView(() => placeRef.current());
  }, [stage]);

  /** A target's client point, for its card. */
  const anchorOf = (target: IslesTarget): IslesAnchor => {
    const box = root.current?.getBoundingClientRect();
    const spot =
      spots.current.get(target.key) ??
      (stage ? stage.project(target.x, target.y, target.z) : null);
    return {
      x: (box?.left ?? 0) + (spot?.x ?? 0),
      y: (box?.top ?? 0) + (spot?.y ?? 0),
    };
  };

  /** The keyboard reached a target: the camera goes to it. */
  const reach = (target: IslesTarget) => {
    if (onFocus(target.key) === true) return;
    if (target.kind === "island") stage?.frameIsland(target.island);
    else stage?.focus(target.x, target.z, target.radius * 4);
  };

  const islands = targets.filter((target) => target.kind === "island");
  useStageFocusReturn(root);
  usePressFocus(root);

  // The list is one Tab stop: the keyboard's target, or the first entry.
  // The arrow keys, Home and End move through it (SC3, design D11).
  const treeKeys = new Set(targets.map((target) => target.key));
  const stop =
    focused && treeKeys.has(focused) ? focused : (targets[0]?.key ?? null);
  const treeKeydown = (event: KeyboardEvent<HTMLElement>) => {
    // M moves the agent in focus, as on Town's targets.
    if (
      (event.key === "m" || event.key === "M") &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey
    ) {
      const key = (event.target as HTMLElement).dataset.target;
      const target = key ? byKey.get(key) : undefined;
      if (onMove && target?.kind === "agent") {
        event.preventDefault();
        event.stopPropagation();
        onMove(target);
      }
      return;
    }
    const step =
      event.key === "ArrowDown" || event.key === "ArrowRight"
        ? 1
        : event.key === "ArrowUp" || event.key === "ArrowLeft"
          ? -1
          : event.key === "Home"
            ? -Infinity
            : event.key === "End"
              ? Infinity
              : 0;
    if (!step) return;
    const items = [
      ...event.currentTarget.querySelectorAll<HTMLButtonElement>(
        "button[data-target]",
      ),
    ];
    const at = items.indexOf(event.target as HTMLButtonElement);
    const next =
      step === -Infinity
        ? 0
        : step === Infinity
          ? items.length - 1
          : Math.min(items.length - 1, Math.max(0, at + step));
    event.preventDefault();
    event.stopPropagation();
    items[next]?.focus({ preventScroll: true });
  };

  const treeItem = (target: IslesTarget, nested?: ReactNode) => (
    <li key={target.key}>
      <button
        type="button"
        data-target={target.key}
        tabIndex={target.key === stop ? 0 : -1}
        aria-label={target.name}
        aria-current={target.key === focused ? "true" : undefined}
        onFocus={() => reach(target)}
        onClick={() => onActivate(target, anchorOf(target))}
      >
        {target.text}
      </button>
      {nested ? <ul>{nested}</ul> : null}
    </li>
  );
  // Robots have no agent. A pull request's checker (`item`) is listed under
  // its truck; a tick (`plot`) in its room, or on its island without one.
  const robots = targets.filter((target) => target.key.startsWith("robot:"));
  const robotsAt = (at: "item" | "plot", key: string | undefined) =>
    robots
      .filter((robot) => key !== undefined && robot[at] === key)
      .map((robot) => treeItem(robot));
  const riders = (own: readonly IslesTarget[]) =>
    own.filter((target) => target.kind === "rider");
  const tree = islands.map((island) => {
    const own = targets.filter(
      (target) => target.island === island.island && target !== island,
    );
    // A house holds its agents, then its +, then the desks no agent sits at.
    const agentsOf = (plot: string | undefined) =>
      own.filter(
        (target) =>
          (target.kind === "agent" ||
            target.kind === "seat" ||
            target.kind === "desk") &&
          target.plot === plot,
      );
    const houses = own.filter((target) => target.kind === "house");
    // Those in the bin wait at the island's bus stop, by its gate: the
    // stop holds them; an island without one lists them after its gate.
    const waiting = riders(own);
    const stop = own.find((target) => target.kind === "stop");
    const housed = new Set(houses.map((house) => house.plot));
    return treeItem(
      island,
      <>
        {own
          .filter(
            (target) => target.kind === "gate" || target.kind === "reception",
          )
          .map((target) => treeItem(target))}
        {stop
          ? treeItem(
              stop,
              waiting.length
                ? waiting.map((rider) => treeItem(rider))
                : undefined,
            )
          : waiting.map((rider) => treeItem(rider))}
        {houses.map((house) =>
          treeItem(
            house,
            <>
              {agentsOf(house.plot).map((a) => treeItem(a))}
              {robotsAt("plot", house.plot)}
            </>,
          ),
        )}
        {own
          .filter(
            (target) =>
              !housed.has(target.plot) &&
              (target.kind === "agent" ||
                (robots.includes(target) && target.plot !== undefined)),
          )
          .map((target) => treeItem(target))}
      </>,
    );
  });
  const places = targets.filter((target) => target.kind === "place");
  // The Warehouse holds its trucks; the harbour's piers follow the places.
  const trucks = targets.filter((target) => target.kind === "truck");
  const piers = targets.filter((target) => target.kind === "pier");

  return (
    <div
      ref={rootRef}
      className="isles-overlay"
      // The stage shows a hand where a press would open something.
      data-pointing={hovered ? "true" : undefined}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the stage takes focus for its keys
      tabIndex={0}
      aria-label="World map: use the list of islands, or the controls"
    >
      <div className="isles-labels" aria-hidden="true">
        {labelled.map((target) => (
          <button
            key={target.key}
            type="button"
            tabIndex={-1}
            hidden
            ref={(element) => {
              if (element) labels.current.set(target.key, element);
              else labels.current.delete(target.key);
            }}
            className={`isles-label isles-label-${target.kind}`}
            data-names={target.key}
            style={
              target.kind === "agent" && target.mark
                ? {
                    background: PIN_COLORS[target.mark],
                    color: PIN_INK[target.mark],
                  }
                : undefined
            }
            data-focused={target.key === focused ? "true" : undefined}
            data-selected={target.key === selected ? "true" : undefined}
            data-hover={target.key === hovered ? "true" : undefined}
            onPointerEnter={() => onHover?.(target.key)}
            onPointerLeave={() => onHover?.(null)}
            // A label focused (by script or a press) is the keyboard's
            // target too: what hides it fades, as for its list entry.
            onFocus={() => onFocus(target.key)}
            data-tone={target.kind === "truck" ? target.tone : undefined}
            // A desk's plate is clipped to its desk; its whole name on hover, as Town's.
            title={target.kind === "desk" ? target.text : undefined}
            data-look={target.look}
            data-under={target.under ? "true" : undefined}
            // An agent's or desk's plate is carried, as Town carries
            // them, and an agent's onto a stop or the bin (useIslesCarry.ts).
            data-label={
              target.kind === "agent" || target.kind === "desk"
                ? target.key
                : undefined
            }
            data-bin-drop={target.kind === "stop" ? "" : undefined}
            data-quiet={
              target.kind === "agent" && !target.mark ? "true" : undefined
            }
            onClick={() => onActivate(target, anchorOf(target))}
          >
            <IslesLabelBody target={target} />
          </button>
        ))}
      </div>
      {/* While a place is open its own controls are the keyboard's: the
          world's list waits, as focusing an entry flies the camera to it. */}
      <nav
        hidden={placeOpen}
        className="isles-tree world-sr-only"
        aria-label="Islands: the arrow keys move through the list"
        onKeyDown={treeKeydown}
      >
        <ul>
          {tree}
          {places.length ? (
            <li>
              <span>Places</span>
              <ul>
                {places.map((place) =>
                  treeItem(
                    place,
                    place.plot === "warehouse" && trucks.length
                      ? trucks.map((truck) => {
                          const own = robotsAt("item", truck.item);
                          return treeItem(truck, own.length ? own : undefined);
                        })
                      : undefined,
                  ),
                )}
                {piers.map((pier) => treeItem(pier))}
              </ul>
            </li>
          ) : null}
        </ul>
      </nav>
      <IslesDock
        stage={stage}
        lens={lens}
        onLens={onLens}
        islands={islands}
        onIsland={(island) => reach(byKey.get(island.key) ?? island)}
        onNext={() => onNext(1)}
        placeOpen={placeOpen}
        onLeave={() => onLeavePlace?.()}
        map={map}
        legend={legend}
      />
      <IslesTopRight />
      <div className="world-sr-only" role="status" aria-live="polite">
        {status}
      </div>
      {status ? (
        <div className="isles-next" aria-hidden="true">
          {status}
        </div>
      ) : null}
      {children}
    </div>
  );
}

/**
 * Closing the command box returns focus to the stage when the stage had it
 * (design D11). The box (a Radix popover) gives focus back to its trigger
 * as it closes; when the box was opened from the stage, the stage takes it.
 */
/**
 * A press on the map (the stage beside the overlay, which takes no presses
 * itself) gives the overlay focus, so the stage's keys work at once (SC1).
 * The press's mousedown would move focus back to the page: it is held.
 */
function usePressFocus(root: { current: HTMLElement | null }) {
  useEffect(() => {
    const stage =
      root.current?.parentElement?.querySelector<HTMLElement>(".isles-stage");
    if (!stage) return;
    const take = () => root.current?.focus({ preventScroll: true });
    const hold = (event: MouseEvent) => event.preventDefault();
    stage.addEventListener("pointerdown", take);
    stage.addEventListener("mousedown", hold);
    return () => {
      stage.removeEventListener("pointerdown", take);
      stage.removeEventListener("mousedown", hold);
    };
  }, [root]);
}

function useStageFocusReturn(root: { current: HTMLElement | null }) {
  useEffect(() => {
    let fromStage = false;
    const focusout = (event: FocusEvent) => {
      const from = event.target instanceof Node ? event.target : null;
      const to =
        event.relatedTarget instanceof Element ? event.relatedTarget : null;
      if (from && root.current?.contains(from))
        fromStage = Boolean(to?.closest(".command-popover"));
    };
    const focusin = (event: FocusEvent) => {
      const to = event.target instanceof Element ? event.target : null;
      if (!fromStage || !to || to.closest(".command-popover")) return;
      fromStage = false;
      // Only the box's own trigger, never a place the person chose.
      if (to.matches('[aria-haspopup="dialog"][data-state]'))
        root.current?.focus({ preventScroll: true });
    };
    document.addEventListener("focusout", focusout, true);
    document.addEventListener("focusin", focusin, true);
    return () => {
      document.removeEventListener("focusout", focusout, true);
      document.removeEventListener("focusin", focusin, true);
    };
  }, [root]);
}

/** A civic place's icon on its plate, as the prototype's landmarks carry. */
const PLACE_ICONS: Record<string, LucideIcon> = {
  apartments: Building2,
  library: LibraryBig,
  "post-office": Mail,
  observatory: Telescope,
  warehouse: Warehouse,
  university: GraduationCap,
  "town-centre": Landmark,
  shipyard: Anchor,
};

/** The prototype's state dots: working, asking, finished, out of fuel, quiet. */
const DOT_STATE: Record<NonNullable<IslesWindow>, string> = {
  working: "w",
  blocked: "a",
  ask: "a",
  done: "d",
  fuel: "t",
};

/** An island's name, runtimes and status line, as the prototype's. */
function IslandLabelBody({ target }: { target: IslesTarget }) {
  const line = target.line;
  return (
    <>
      <b className="isles-label-name">{target.text}</b>
      {target.runtimes ? (
        <span className="isles-label-runtimes">
          {target.runtimes.map((runtime, index) => (
            <span key={`${runtime.kind}:${index}`} data-lamp={runtime.lamp}>
              {runtime.kind}
            </span>
          ))}
        </span>
      ) : null}
      {line ? (
        <span
          className="isles-label-line"
          data-state={line.down ? "down" : undefined}
        >
          {line.down ? (
            <span className="isles-label-state">{line.state}</span>
          ) : (
            <>
              <span className="isles-label-busy">{line.busy} busy</span>
              {line.needs ? (
                <span className="isles-label-needs">
                  {line.needs} {line.needs === 1 ? "needs" : "need"} you
                </span>
              ) : null}
              {line.state ? (
                <span className="isles-label-state">{line.state}</span>
              ) : null}
            </>
          )}
          {line.local ? (
            <span className="isles-label-local">this machine</span>
          ) : null}
        </span>
      ) : null}
    </>
  );
}

/** A label's content in the prototype's styles (isles.css). */
function IslesLabelBody({ target }: { target: IslesTarget }) {
  if (target.kind === "island") return <IslandLabelBody target={target} />;
  if (target.kind === "agent")
    return (
      <>
        {target.mark ? (
          <span className="isles-pin-glyph" aria-hidden="true">
            {PIN_GLYPHS[target.mark]}
          </span>
        ) : null}
        {target.work ? (
          <span className="isles-pin-work">
            {target.workKind ? (
              <span className="isles-pin-work-icon" aria-hidden="true">
                {(() => {
                  const Icon = WORK_ICONS[target.workKind];
                  return <Icon size={13} />;
                })()}
              </span>
            ) : null}
            <span className="isles-pin-work-text">
              <b>{target.work}</b>
              {target.workLine ? <small>{target.workLine}</small> : null}
            </span>
          </span>
        ) : null}
        <span className="isles-pin-name">{target.text}</span>
        {/* Its quest's pennant, as Town's beside its seat. */}
        {target.quest ? (
          <span
            className="isles-quest"
            data-status={target.quest}
            aria-hidden="true"
          />
        ) : null}
      </>
    );
  if (target.kind === "truck" && target.tone)
    return (
      <>
        <span className="isles-truck-tag" aria-hidden="true">
          {target.tone === "fail" ? "\u2715" : <Truck size={12} />}
        </span>
        <span>{target.text}</span>
      </>
    );
  const Icon =
    target.kind === "place" && target.plot
      ? PLACE_ICONS[target.plot]
      : target.key === ISLES_BUS_DEPOT_KEY
        ? Bus
        : undefined;
  return (
    <>
      {Icon ? <Icon className="isles-label-icon" aria-hidden="true" /> : null}
      {target.kind === "stop" && target.count ? (
        // Its badge on a phone's overview (islesBadges.css): the bus and
        // how many wait.
        <span className="isles-stop-badge" aria-hidden="true">
          <Bus className="isles-label-icon" />
          {target.count}
        </span>
      ) : null}
      {target.number === undefined ? null : (
        // Herdr's number for the room, as its workspace list shows it.
        <span className="isles-room-number">{target.number}</span>
      )}
      <span className="isles-label-text">{target.text}</span>
      {target.dots ? (
        <span className="isles-label-dots" aria-hidden="true">
          {islesDots(target.dots).map(({ dot, count }, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a desk's place
            <Fragment key={index}>
              <i data-state={dot ? DOT_STATE[dot] : undefined} />
              {count ? <b>{count}</b> : null}
            </Fragment>
          ))}
        </span>
      ) : null}
      {target.sign ? (
        <span className="isles-label-sign">
          {target.look === "post" ? "" : " · "}
          {target.sign}
        </span>
      ) : null}
    </>
  );
}

/**
 * The screen the view's furniture holds, in the overlay's pixels: its
 * summary card, map corner and controls, the Town Master's figure and an
 * open room's name, so no label hides under them (the prototype's island
 * names clear its card).
 *
 * @internal Exported for its test.
 */
export function furniture(overlay: HTMLElement | null): IslesScreenBox[] {
  if (!overlay) return [];
  const origin = overlay.getBoundingClientRect();
  const pieces = [
    ...overlay.querySelectorAll<HTMLElement>(
      ":scope > :is(.isles-controls, .isles-topright, .isles-phone-card, .isles-corner)",
    ),
    ...(overlay.parentElement?.querySelectorAll<HTMLElement>(
      ":scope > .town-master-figure",
    ) ?? []),
    ...overlay.querySelectorAll<HTMLElement>(".isles-office-name"),
  ];
  return pieces.flatMap((piece) => {
    const box = piece.getBoundingClientRect();
    if (!box.width || !box.height) return [];
    return [
      {
        x0: box.left - origin.left,
        y0: box.top - origin.top,
        x1: box.right - origin.left,
        y1: box.bottom - origin.top,
      },
    ];
  });
}
