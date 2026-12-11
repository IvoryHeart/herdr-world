import {
  ChartColumn,
  CloudSun,
  FileText,
  GitPullRequest,
  House,
  Layers,
  MapPin,
  Maximize,
  Minus,
  MoreHorizontal,
  Plus,
  RotateCcw,
  RotateCw,
  Search,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import {
  CHIME_DEVICE_CHANGED_EVENT,
  chimeDevice,
  setChimeDevice,
} from "../../chimes/chimeCenter";
import { clock } from "../../clock";
import { openCommandBox } from "../../commandBoxKey";
import { openHelp } from "../../help/openHelp";
import { useLayer } from "../../layerStack";
import { shortcutTitle } from "../../shortcutPreferences";
import { binBusLabel } from "../bin/binStore";
import { useWorldBin } from "../bin/useWorldBin";
import { openWorldBin } from "../bin/worldBinEvents";
import { needsYouState, subscribeNeedsYou, toggleNeedsYou } from "../needsYou";
import { useWorldNeedsYou } from "../useWorldNeedsYou";
import { useIslesRail } from "./useIslesRail";
import { TOWN_LENS_HINTS, TOWN_LENS_NAMES } from "../spatial/lens";
import {
  StageMoreButton,
  useStageShellControls,
} from "../spatial/StageMoreButton";
import { TownSkyControl } from "../spatial/TownSkyControl";
import { sharedGreeting } from "../townMasterGreeting";
import { ISLES_LENSES, type IslesLensId } from "./islesLens";
import type { IslesStageHandle } from "./islesStage";
import type { IslesTarget } from "./islesTargets";
import "./islesDock.css";

/**
 * The World view's frame, as the prototype's (world-view design D14): a
 * glass dock at the bottom centre (the lens, the time of day, the turns,
 * All and Next) and, on a desktop, Find or act, chimes, Spec and Needs you
 * at the top right, under World's own bar. What World offers beyond the
 * prototype's frame folds into the dock's More: zoom, the islands, the
 * Town Master and the bin. A phone keeps World's bottom bar and has
 * Town's camera rail instead, with the turns, and the rest in its More.
 */

const LENS_ICON: Record<IslesLensId, typeof House> = {
  attention: House,
  spend: ChartColumn,
  pulls: GitPullRequest,
};

/**
 * The prototype's dock holds its two lenses, Town and Spend; World's further
 * lenses (Pull requests) wait in the dock's More on a desktop.
 */
const DOCK_LENSES: readonly IslesLensId[] = ISLES_LENSES.filter(
  (id) => id !== "pulls",
);
const MORE_LENSES = ISLES_LENSES.filter((id) => !DOCK_LENSES.includes(id));
const isLens = (key: string): key is IslesLensId =>
  (ISLES_LENSES as readonly string[]).includes(key);

/** Menu keys that are actions, not islands. */
const ZOOM_IN = "zoom-in";
const ZOOM_OUT = "zoom-out";
const MASTER = "town-master";
const BIN = "bin";
const NEXT = "next";

export function IslesDock({
  stage,
  lens,
  onLens,
  islands,
  onIsland,
  onNext,
  placeOpen,
  onLeave,
}: {
  stage: IslesStageHandle | null;
  lens: IslesLensId;
  onLens(lens: IslesLensId): void;
  islands: readonly IslesTarget[];
  onIsland(island: IslesTarget): void;
  onNext(): void;
  placeOpen: boolean;
  /** Leaves the open place: All, Next and an island fly to the world. */
  onLeave(): void;
}) {
  const shell = useStageShellControls();
  const rail = useIslesRail(!!shell);
  const [sky, setSky] = useState(false);
  const bin = useWorldBin();
  const held = bin.entries.length + bin.closing.length;
  // The prototype keeps its whole dock while a place is open: All, Next and
  // an island leave the place first, as its own buttons do.
  const leave = (then: () => void) => () => {
    if (placeOpen) onLeave();
    then();
  };
  const button = (
    label: string,
    icon: ReactNode,
    onClick: () => void,
    text?: string,
    title = label,
  ) => (
    <button
      type="button"
      className="isles-dock-button"
      aria-label={label}
      title={title}
      onClick={onClick}
    >
      {icon}
      {text ? <span>{text}</span> : null}
    </button>
  );
  const islandItems = islands.map((island, n) => ({
    key: island.key,
    label: island.text,
    name: island.name,
    kbd: n < 9 ? String(n + 1) : undefined,
  }));
  const binItem = {
    key: BIN,
    label: held
      ? `Bin · ${held} · ${binBusLabel(bin, clock.now())}`
      : "Bin, empty",
    name: held ? `Bin, ${held} ${held === 1 ? "agent" : "agents"}` : undefined,
  };
  const turns = (
    <>
      {button(
        "Turn left",
        <RotateCcw size={18} aria-hidden="true" />,
        () => stage?.turnStep(1),
        undefined,
        shortcutTitle("Turn left", "stage.turnLeft"),
      )}
      {button(
        "Turn right",
        <RotateCw size={18} aria-hidden="true" />,
        () => stage?.turnStep(-1),
        undefined,
        shortcutTitle("Turn right", "stage.turnRight"),
      )}
    </>
  );
  const pick = (key: string) => {
    if (key === NEXT) leave(onNext)();
    else if (key === ZOOM_IN) stage?.zoomStep(1);
    else if (key === ZOOM_OUT) stage?.zoomStep(-1);
    else if (key === MASTER) sharedGreeting().toggle();
    else if (key === BIN) openWorldBin();
    else if (isLens(key)) onLens(key);
    else {
      const island = islands.find((one) => one.key === key);
      if (island) leave(() => onIsland(island))();
    }
  };
  // A phone keeps World's usual frame (design D14): its bottom bar, and a
  // camera rail on the right edge of five: All, the turns, the lenses and
  // More. What only the desktop dock holds (the lens, Next, the islands,
  // the bin, the Town Master) waits in the rail's lenses and islands;
  // zoom (pinch zooms too) and the sky in World's More.
  if (shell)
    return (
      <div
        ref={rail}
        className="isles-controls isles-dock"
        role="toolbar"
        aria-label="World view controls"
        aria-orientation="vertical"
        data-phone="true"
      >
        {/* In an open place its path's World leaves it, so the rail keeps
            one column in the band its path and search leave. */}
        {placeOpen
          ? null
          : button(
              "Frame all islands",
              <Maximize size={18} aria-hidden="true" />,
              leave(() => stage?.frameAll(true)),
            )}
        {turns}
        {/* Pinch zooms; the zoom steps and the sky wait in More, which
            opens the sky's panel here, beside the rail. */}
        <div className="isles-sky" data-bare="">
          <TownSkyControl trigger={false} open={sky} onOpenChange={setSky} />
        </div>
        {shell.moreOpen ? (
          <IslesMoreRows
            onZoom={(direction) => stage?.zoomStep(direction)}
            onSky={() => setSky(true)}
            onDone={shell.toggleMore}
          />
        ) : null}
        {/* Not "More": World's own More options (⋮) stands under it. */}
        <IslesMenu
          label="Lenses and islands"
          menu="Lenses and islands"
          icon={<Layers size={18} aria-hidden="true" />}
          items={[
            ...ISLES_LENSES.map((id) => ({
              key: id,
              label: TOWN_LENS_NAMES[id],
              checked: lens === id,
            })),
            { key: NEXT, label: "Next that needs you" },
            { key: MASTER, label: "Town Master" },
            binItem,
            ...islandItems,
          ]}
          onPick={pick}
        />
        <StageMoreButton controls={shell} className="isles-dock-button" />
      </div>
    );
  return (
    <div
      className="isles-controls isles-dock"
      role="toolbar"
      aria-label="World view controls"
    >
      <div
        className="isles-lenses"
        role="group"
        aria-label="Lens"
        title={shortcutTitle("Lens", "stage.lens")}
      >
        {DOCK_LENSES.map((id) => {
          const Icon = LENS_ICON[id];
          return (
            <button
              key={id}
              type="button"
              className="isles-dock-button"
              aria-pressed={lens === id}
              title={TOWN_LENS_HINTS[id]}
              onClick={() => onLens(id)}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{TOWN_LENS_NAMES[id]}</span>
            </button>
          );
        })}
      </div>
      <span className="isles-dock-sep" />
      <div className="isles-sky">
        <TownSkyControl named />
      </div>
      <span className="isles-dock-sep" />
      {turns}
      {button(
        "Frame all islands",
        <Maximize size={18} aria-hidden="true" />,
        leave(() => stage?.frameAll(true)),
        "All",
      )}
      {button(
        "Next that needs you",
        <MapPin size={18} aria-hidden="true" />,
        leave(onNext),
        "Next",
        shortcutTitle("Next that needs you", "town.next"),
      )}
      <IslesMenu
        label="More"
        menu="More"
        icon={<MoreHorizontal size={18} aria-hidden="true" />}
        items={[
          ...MORE_LENSES.map((id) => ({
            key: id,
            label: TOWN_LENS_NAMES[id],
            checked: lens === id,
          })),
          { key: ZOOM_IN, label: "Zoom in" },
          { key: ZOOM_OUT, label: "Zoom out" },
          { key: MASTER, label: "Town Master" },
          binItem,
          ...islandItems,
        ]}
        onPick={pick}
      />
    </div>
  );
}

/**
 * The World view's rows in World's More sheet on a phone: zoom in and out,
 * and the sky, whose panel opens beside the rail. They stand in the sheet
 * as its own rows do, so they share its icon column (MobileControls.css).
 */
function IslesMoreRows({
  onZoom,
  onSky,
  onDone,
}: {
  onZoom(direction: 1 | -1): void;
  onSky(): void;
  /** Closes the sheet, as its own rows do: a portal's press never reaches the sheet's handler. */
  onDone(): void;
}) {
  const sheet = document.querySelector(".mobile-controls-stack");
  if (!sheet) return null;
  const row = (label: string, icon: ReactNode, act: () => void) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => {
        act();
        onDone();
      }}
    >
      {icon}
      <span className="mobile-nav-label">{label}</span>
    </button>
  );
  return createPortal(
    <nav className="mobile-nav isles-more-rows" aria-label="World view">
      {row("Zoom in", <Plus size={16} aria-hidden="true" />, () => onZoom(1))}
      {row("Zoom out", <Minus size={16} aria-hidden="true" />, () =>
        onZoom(-1),
      )}
      {row("Sky", <CloudSun size={16} aria-hidden="true" />, onSky)}
    </nav>,
    sheet,
  );
}

function subscribeChimes(listener: () => void) {
  window.addEventListener(CHIME_DEVICE_CHANGED_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(CHIME_DEVICE_CHANGED_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}
const chimesOn = () => chimeDevice().on;

/**
 * The prototype's top right, on a desktop: Find or act (World's one
 * search), chimes on this device, Spec (Help at this view: what each
 * element shows) and Needs you with its count, which opens World's list.
 */
export function IslesTopRight() {
  const chimes = useSyncExternalStore(subscribeChimes, chimesOn);
  // World's published count, as the counter and the tab count it.
  const count = useWorldNeedsYou().count;
  const { open } = useSyncExternalStore(
    subscribeNeedsYou,
    needsYouState,
    needsYouState,
  );
  // A phone's frame is the prototype's: no top right (World's own bar
  // carries search and Needs you there).
  if (useStageShellControls() !== null) return null;
  return (
    <div className="isles-topright" role="group" aria-label="Find and alerts">
      <button
        type="button"
        className="isles-glass-button"
        aria-label="Find or act"
        onClick={() => openCommandBox()}
      >
        <Search size={17} aria-hidden="true" />
        <span>Find or act</span>
        <kbd>⌘K</kbd>
      </button>
      <button
        type="button"
        className="isles-glass-button"
        aria-pressed={chimes}
        aria-label={chimes ? "Chimes on" : "Chimes off"}
        title="Chimes, on this device"
        onClick={() => setChimeDevice({ ...chimeDevice(), on: !chimes })}
      >
        {chimes ? (
          <Volume2 size={17} aria-hidden="true" />
        ) : (
          <VolumeX size={17} aria-hidden="true" />
        )}
      </button>
      <button
        type="button"
        className="isles-glass-button"
        aria-label="Spec: what each element shows"
        title="Spec: what each element shows"
        // Help has no place of its own for this view: what works everywhere.
        onClick={() => openHelp("world")}
      >
        <FileText size={17} aria-hidden="true" />
        <span>Spec</span>
      </button>
      <button
        type="button"
        className="isles-glass-button isles-needs-you"
        aria-pressed={open}
        aria-label={`Needs you: ${count}`}
        title={open ? "Hide Needs you" : "Show Needs you"}
        onClick={toggleNeedsYou}
      >
        <span>Needs you</span>
        <b data-zero={count ? undefined : ""}>{count}</b>
      </button>
    </div>
  );
}

/**
 * A control that opens a menu: the dock's More, above it, or the phone
 * rail's, beside it. Arrow keys move through it and Escape closes it;
 * an item with `checked` is a radio item.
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
        className="isles-dock-button"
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
                {item.label}
                {item.kbd ? <kbd>{item.kbd}</kbd> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
