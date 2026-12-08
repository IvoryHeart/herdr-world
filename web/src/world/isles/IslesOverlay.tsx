import { useLayer } from "../../layerStack";
import { TownSkyControl } from "../spatial/TownSkyControl";
import {
  StageMoreButton,
  useStageShellControls,
} from "../spatial/StageMoreButton";
import { AGENT_MARKS } from "../agentMarks";
import { AGENT_MARK_COLORS } from "../spatial/stateColors";
import {
  Layers,
  Map as MapIcon,
  Maximize,
  RotateCcw,
  RotateCw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { matchesShortcut } from "../../shortcutBindings";
import {
  getShortcutSnapshot,
  shortcutTitle,
  useShortcutPreferences,
} from "../../shortcutPreferences";
import { townKeyIgnored } from "../spatial/next";
import {
  type IslesLabelFit,
  type IslesLabelSpot,
  type IslesScreenBox,
  islesVisibleLabels,
} from "./islesLabels";
import { TOWN_LENS_HINTS, TOWN_LENS_NAMES } from "../spatial/lens";
import { ISLES_LENSES, type IslesLensId, islesLensStep } from "./islesLens";
import type { IslesStageHandle } from "./islesStage";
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
export type IslesAnchor = { x: number; y: number };

type Props = {
  stage: IslesStageHandle | null;
  targets: readonly IslesTarget[];
  /** The target the keyboard or Next is on; its label always shows. */
  focused: string | null;
  onFocus(key: string | null): void;
  /** Press a target: an agent's peek, a room's selection, an island framed. */
  onActivate(target: IslesTarget, anchor: IslesAnchor): void;
  /** N and Shift+N: the next thing that needs you. */
  onNext(direction: 1 | -1): void;
  /** Next's "2 of 7 · N next", read out as it changes. */
  status: string;
  /** The lens on (islesLens.ts) and how to change it. */
  lens: IslesLensId;
  onLens(lens: IslesLensId): void;
  /** A place is open in place: the world's keys wait (design D7). */
  placeOpen?: boolean;
  /** M on an agent in the list moves it, as in Town (useIslesMoves.tsx). */
  onMove?: (target: IslesTarget) => void;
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
  // The prototype's calm chips: the Town master's star, no signal, idle.
  master: "\u2605",
  stale: AGENT_MARKS["no-signal"].glyph,
  idle: "z",
};
const PIN_INK: Record<IslesPinMark, string> = {
  blocked: "#2a1a04",
  ask: "#ffffff",
  fuel: "#ffffff",
  done: "#0d2a14",
  master: "#0d2a24",
  stale: "#ffffff",
  idle: "#ffffff",
};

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
  master: "#7fd8c4",
  stale: "#8b93ad",
  idle: "#9b7fd6",
};

/**
 * The World view's DOM over its stage (world-view design D2, D11): labels
 * projected over their anchors, placed only when the camera or the facts
 * change; the list tree (island, room, agent) that keyboards and screen
 * readers use; the visible controls for every gesture; and the stage's keys,
 * which work only while focus is in it, never while typing.
 */
export function IslesOverlay({
  stage,
  targets,
  focused,
  onFocus,
  onActivate,
  onNext,
  status,
  lens,
  onLens,
  placeOpen = false,
  onMove,
  children,
}: Props) {
  useShortcutPreferences();
  const root = useRef<HTMLDivElement>(null);
  const labels = useRef(new Map<string, HTMLButtonElement>());
  const spots = useRef(new Map<string, IslesLabelSpot>());
  const focusedRef = useRef(focused);
  focusedRef.current = focused;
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

  /** Projects every label and shows those that fit. */
  const place = useCallback(() => {
    if (!stage) return;
    const next = new Map<string, IslesLabelSpot>();
    for (const target of labelled)
      next.set(target.key, {
        key: target.key,
        ...stage.project(target.x, target.y, target.z),
      });
    spots.current = next;
    const fits = new Map<string, IslesLabelFit>();
    const shown = islesVisibleLabels(
      labelled,
      next,
      { ...stage.size, distance: stage.distance },
      focusedRef.current,
      undefined,
      fits,
      furniture(root.current),
    );
    for (const [key, element] of labels.current) {
      const spot = next.get(key);
      const show = Boolean(spot) && shown.has(key);
      // A hidden label is inert: neither seen, read nor pressed.
      element.hidden = !show;
      const fit = fits.get(key);
      element.dataset.signed = fit?.signed ? "true" : "false";
      element.dataset.named = fit?.named ? "true" : "false";
      element.dataset.plain = fit?.plain ? "true" : "false";
      if (show && spot)
        element.style.transform = `translate(${Math.round(spot.x + (fit?.dx ?? 0))}px, ${Math.round(spot.y + (fit?.dy ?? 0))}px) translate(-50%, -100%)`;
    }
    root.current?.setAttribute("data-labels", String(shown.size));
  }, [stage, labelled]);
  const placeRef = useRef(place);
  placeRef.current = place;
  useLayoutEffect(() => place(), [place, focused]);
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
    onFocus(target.key);
    if (target.kind === "island") stage?.frameIsland(target.island);
    else stage?.focus(target.x, target.z, target.radius * 4);
  };

  const islands = targets.filter((target) => target.kind === "island");
  const keydown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || !stage || townKeyIgnored(event.target))
      return;
    const { bindings } = getShortcutSnapshot().preset;
    const is = (id: Parameters<typeof matchesShortcut>[1]) =>
      matchesShortcut(event.nativeEvent, id, bindings);
    let handled = true;
    if (is("stage.turnLeft")) stage.turnStep(1);
    else if (is("stage.turnRight")) stage.turnStep(-1);
    else if (is("stage.zoomIn")) stage.zoomStep(1);
    else if (is("stage.zoomOut")) stage.zoomStep(-1);
    // While a place is open the camera keys stay (its controls follow the
    // camera, and the place stays open however far it zooms out); the
    // world's own keys wait, so the
    // camera never flies off with the place left open behind it.
    else if (placeOpen) handled = false;
    else if (!event.repeat && is("town.next")) onNext(1);
    else if (!event.repeat && is("town.previous")) onNext(-1);
    else if (!event.repeat && is("stage.lens")) onLens(islesLensStep(lens, 1));
    else if (!event.repeat && is("stage.lensPrevious"))
      onLens(islesLensStep(lens, -1));
    else {
      const n = ([1, 2, 3, 4, 5, 6, 7, 8, 9] as const).find((k) =>
        is(`stage.island${k}`),
      );
      const island = n ? islands[n - 1] : undefined;
      if (island) reach(island);
      else handled = false;
    }
    if (handled) event.preventDefault();
  };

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
    // Those in the bin wait at the island's bus stop, by its gate; the
    // home island has no gate (no road home), so there they follow the
    // reception.
    const waiting = riders(own);
    const gated = own.some((target) => target.kind === "gate");
    const housed = new Set(houses.map((house) => house.plot));
    return treeItem(
      island,
      <>
        {own
          .filter(
            (target) => target.kind === "gate" || target.kind === "reception",
          )
          .map((target) =>
            treeItem(
              target,
              // The gate holds the bus stop: those in the bin waiting there.
              target.kind === "gate" && waiting.length
                ? waiting.map((rider) => treeItem(rider))
                : undefined,
            ),
          )}
        {gated ? null : waiting.map((rider) => treeItem(rider))}
        {houses.map((house) =>
          treeItem(
            house,
            agentsOf(house.plot).map((a) => treeItem(a)),
          ),
        )}
        {own
          .filter(
            (target) => target.kind === "agent" && !housed.has(target.plot),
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
    // biome-ignore lint/a11y/noStaticElementInteractions: the stage's keys
    <div
      ref={root}
      className="isles-overlay"
      onKeyDown={keydown}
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
            style={
              target.kind === "agent" && target.mark
                ? {
                    background: PIN_COLORS[target.mark],
                    color: PIN_INK[target.mark],
                  }
                : undefined
            }
            data-focused={target.key === focused ? "true" : undefined}
            data-tone={target.kind === "truck" ? target.tone : undefined}
            data-look={target.look}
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
                      ? trucks.map((truck) => treeItem(truck))
                      : undefined,
                  ),
                )}
                {piers.map((pier) => treeItem(pier))}
              </ul>
            </li>
          ) : null}
        </ul>
      </nav>
      <IslesControls
        stage={stage}
        lens={lens}
        onLens={onLens}
        islands={islands}
        onIsland={(island) => reach(byKey.get(island.key) ?? island)}
        placeOpen={placeOpen}
      />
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

/** The phone's chooser item that frames every island. */
const FRAME_ALL = "frame-all";

function IslesControls({
  stage,
  lens,
  onLens,
  islands,
  onIsland,
  placeOpen,
}: {
  stage: IslesStageHandle | null;
  lens: IslesLensId;
  onLens(lens: IslesLensId): void;
  islands: readonly IslesTarget[];
  onIsland(island: IslesTarget): void;
  placeOpen: boolean;
}) {
  // On the phone the controls are Town's rail, carrying the shell's More
  // button, and the lenses fold into a menu (design D14).
  const shell = useStageShellControls();
  const phone = shell !== null;
  // While a place is open the camera's controls stay (zooming out steps
  // out, as a pinch does) and those that fly to the world wait, as the
  // world's keys do: the lens, Frame all and the island chooser. A phone
  // keeps only zoom and More, so the place has the screen. A phone's world
  // bar has no zoom, as the prototype's has none: a pinch zooms, and seven
  // 48 px touch targets are all a 390 px phone fits.
  const world = !placeOpen;
  const turns = world || !phone;
  const zooms = !(world && phone);
  return (
    <div
      className="isles-controls"
      role="toolbar"
      aria-label="World view controls"
      data-phone={phone ? "true" : undefined}
    >
      {!world ? null : phone ? (
        <IslesMenu
          label="Lens"
          icon={<Layers size={16} aria-hidden="true" />}
          items={ISLES_LENSES.map((id) => ({
            key: id,
            label: TOWN_LENS_NAMES[id],
            checked: lens === id,
          }))}
          onPick={(id) => onLens(id as IslesLensId)}
        />
      ) : (
        <div
          className="isles-lenses"
          role="group"
          aria-label="Lens"
          title={shortcutTitle("Lens", "stage.lens")}
        >
          {ISLES_LENSES.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={lens === id}
              title={TOWN_LENS_HINTS[id]}
              onClick={() => onLens(id)}
            >
              {TOWN_LENS_NAMES[id]}
            </button>
          ))}
        </div>
      )}
      {zooms ? (
        <>
          <button
            type="button"
            aria-label="Zoom in"
            title={shortcutTitle("Zoom in", "stage.zoomIn")}
            onClick={() => stage?.zoomStep(1)}
          >
            <ZoomIn size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            title={shortcutTitle("Zoom out", "stage.zoomOut")}
            onClick={() => stage?.zoomStep(-1)}
          >
            <ZoomOut size={16} aria-hidden="true" />
          </button>
        </>
      ) : null}
      {turns ? (
        <>
          <button
            type="button"
            aria-label="Turn left"
            title={shortcutTitle("Turn left", "stage.turnLeft")}
            onClick={() => stage?.turnStep(1)}
          >
            <RotateCcw size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Turn right"
            title={shortcutTitle("Turn right", "stage.turnRight")}
            onClick={() => stage?.turnStep(-1)}
          >
            <RotateCw size={16} aria-hidden="true" />
          </button>
        </>
      ) : null}
      {world && !phone ? (
        <button
          type="button"
          aria-label="Frame all islands"
          title="Frame all islands"
          onClick={() => stage?.frameAll(true)}
        >
          <Maximize size={16} aria-hidden="true" />
        </button>
      ) : null}
      {turns ? (
        <div className="isles-sky">
          <TownSkyControl />
        </div>
      ) : null}
      {world ? (
        <IslesMenu
          label="Choose an island"
          menu="Islands"
          icon={<MapIcon size={16} aria-hidden="true" />}
          // A phone's bar holds eight targets: Frame all is the chooser's first.
          items={[
            ...(phone
              ? [
                  {
                    key: FRAME_ALL,
                    label: "All islands",
                    name: "Frame all islands",
                  },
                ]
              : []),
            ...islands.map((island, n) => ({
              key: island.key,
              label: island.text,
              name: island.name,
              kbd: n < 9 ? String(n + 1) : undefined,
            })),
          ]}
          onPick={(key) => {
            if (key === FRAME_ALL) {
              stage?.frameAll(true);
              return;
            }
            const island = islands.find((one) => one.key === key);
            if (island) onIsland(island);
          }}
        />
      ) : null}
      {shell ? <StageMoreButton controls={shell} /> : null}
    </div>
  );
}

/**
 * A control that opens a menu above it (to its left on the phone's rail):
 * the island chooser, and the lenses on the phone. Arrow keys move through
 * it and Escape closes it; an item with `checked` is a radio item.
 */
function IslesMenu({
  label,
  menu: menuLabel = label,
  icon,
  items,
  onPick,
}: {
  label: string;
  menu?: string;
  icon: ReactNode;
  items: readonly {
    key: string;
    label: string;
    name?: string;
    kbd?: string;
    checked?: boolean;
  }[];
  onPick(key: string): void;
}) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLUListElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  // On the layer stack, as World's other menus: Escape, or a press outside
  // it and its button (the map, another control), closes it.
  useLayer(open, () => setOpen(false), {
    element: () => menu.current,
    anchors: () => [trigger.current],
  });
  useEffect(() => {
    if (open) menu.current?.querySelector("button")?.focus();
  }, [open]);
  return (
    <div className="isles-chooser">
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
      >
        {icon}
      </button>
      {open ? (
        <ul
          ref={menu}
          role="menu"
          aria-label={menuLabel}
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
            event.preventDefault();
            const buttons = [
              ...(menu.current?.querySelectorAll("button") ?? []),
            ];
            const at = buttons.indexOf(
              document.activeElement as HTMLButtonElement,
            );
            const step = event.key === "ArrowDown" ? 1 : -1;
            buttons[(at + step + buttons.length) % buttons.length]?.focus();
          }}
        >
          {items.map((item) => (
            <li key={item.key} role="none">
              <button
                type="button"
                role={item.checked === undefined ? "menuitem" : "menuitemradio"}
                aria-checked={item.checked}
                aria-label={item.name ?? item.label}
                onClick={() => {
                  setOpen(false);
                  onPick(item.key);
                }}
              >
                {item.kbd ? <kbd>{item.kbd}</kbd> : null}
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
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
            <span>{line.state}</span>
          ) : (
            <>
              <span>{line.busy} busy</span>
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
          {line.local ? <span>this machine</span> : null}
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
      <span>{target.text}</span>
      {target.dots ? (
        <span className="isles-label-dots" aria-hidden="true">
          {target.dots.map((dot, index) => (
            <i
              // biome-ignore lint/suspicious/noArrayIndexKey: a desk's place
              key={index}
              data-state={dot ? DOT_STATE[dot] : undefined}
            />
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
 * summary card, map corner and controls, and the Town Master's figure, so
 * no label hides under them (the prototype's island names clear its card).
 */
function furniture(overlay: HTMLElement | null): IslesScreenBox[] {
  if (!overlay) return [];
  const origin = overlay.getBoundingClientRect();
  const pieces = [
    ...overlay.querySelectorAll<HTMLElement>(
      ":scope > :is(.isles-controls, .isles-phone-card, .isles-corner)",
    ),
    ...(overlay.parentElement?.querySelectorAll<HTMLElement>(
      ":scope > .town-master-figure",
    ) ?? []),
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
