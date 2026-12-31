import {
  ArrowDownToDot,
  CloudSun,
  FileText,
  Layers,
  LayoutDashboard,
  MapPin,
  Maximize,
  Minus,
  MoreHorizontal,
  Plus,
  RotateCcw,
  RotateCw,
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
import { openHelp } from "../../help/openHelp";
import { useLayer } from "../../layerStack";
import {
  formatShortcut,
  type ShortcutId,
  type ShortcutNumber,
} from "../../shortcutBindings";
import {
  shortcutTitle,
  useShortcutPreferences,
} from "../../shortcutPreferences";
import { binBusLabel } from "../bin/binStore";
import { useWorldBin } from "../bin/useWorldBin";
import { openWorldBin } from "../bin/worldBinEvents";
import { useIslesRail } from "./useIslesRail";
import { TOWN_LENS_NAMES } from "../spatial/lens";
import {
  StageMoreButton,
  useStageShellControls,
} from "../spatial/StageMoreButton";
import { usePlayKeyBadge } from "../spatial/play/playKeyBadge";
import { TownSkyControl } from "../spatial/TownSkyControl";
import { sharedGreeting } from "../townMasterGreeting";
import { ISLES_LENSES, type IslesLensId } from "./islesLens";
import { islesPlanView } from "./islesPlanView";
import type { IslesStageHandle } from "./islesStage";
import type { IslesTarget } from "./islesTargets";
import "../town/townOverlay.css";
import "./islesDock.css";

/**
 * The World view's frame (world-view design D14): on a desktop, one card at
 * the bottom left with the minimap over the camera's controls (zoom, the
 * turns, Roofs off, Straight down, All and Next), there whatever is open, and
 * chimes and Spec at the top right, under World's own bar. The rest folds
 * into the card's More: the sky, the islands, the Town Master and the bin. A phone keeps World's bottom bar and has
 * Town's camera rail instead, with the turns, and the rest in its More.
 */

const isLens = (key: string): key is IslesLensId =>
  (ISLES_LENSES as readonly string[]).includes(key);

/** Menu keys that are actions, not islands. */
const SKY = "sky";
const MASTER = "town-master";
const BIN = "bin";
const NEXT = "next";
const ROOFS = "roofs";
const DOWN = "down";

export function IslesDock({
  stage,
  lens,
  onLens,
  islands,
  onIsland,
  onNext,
  placeOpen,
  onLeave,
  map,
  legend,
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
  /** The desktop's minimap (IslesMinimap.tsx), over the controls. */
  map?: ReactNode;
  /** What the lens on shows (IslesLegend.tsx), above them. */
  legend?: ReactNode;
}) {
  const shell = useStageShellControls();
  const rail = useIslesRail(!!shell);
  const { preset, platform } = useShortcutPreferences();
  const badge = usePlayKeyBadge();
  /** The key it really has here; nothing when it was taken off. */
  const keyOf = (id: ShortcutId) => {
    const binding = preset.bindings[id][0];
    return binding ? formatShortcut(binding, platform) : "";
  };
  const [sky, setSky] = useState(false);
  const plan = useSyncExternalStore(islesPlanView.subscribe, islesPlanView.get);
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
    shortcut?: ShortcutId,
    /** A switch: whether it is on. */
    on?: boolean,
  ) => (
    <button
      type="button"
      className="isles-dock-button"
      aria-label={label}
      title={title}
      aria-pressed={on}
      data-play-key={shortcut && badge(shortcut)}
      data-wide={text && ""}
      onClick={onClick}
    >
      {icon}
      {text ? <span>{text}</span> : null}
    </button>
  );
  // "G 2" when the island's key is that; none when it was taken off.
  const islandItems = islands.map((island, n) => ({
    key: island.key,
    label: island.text,
    name: island.name,
    kbd:
      n < 9
        ? keyOf(`stage.island${(n + 1) as ShortcutNumber}`) || undefined
        : undefined,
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
        () => stage?.turnStep(-1),
        undefined,
        shortcutTitle("Turn left", "stage.turnLeft"),
        "stage.turnLeft",
      )}
      {button(
        "Turn right",
        <RotateCw size={18} aria-hidden="true" />,
        () => stage?.turnStep(1),
        undefined,
        shortcutTitle("Turn right", "stage.turnRight"),
        "stage.turnRight",
      )}
    </>
  );
  const pick = (key: string) => {
    if (key === NEXT) leave(onNext)();
    else if (key === ROOFS) islesPlanView.toggleRoofs();
    else if (key === DOWN) islesPlanView.toggleDown();
    else if (key === SKY) setSky(true);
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
      <>
        {legend}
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
              // The town as a plan: no roofs, seen from above (islesPlanView.ts).
              { key: ROOFS, label: "Roofs off", on: plan.roofless },
              { key: DOWN, label: "Straight down", on: plan.down },
              { key: NEXT, label: "Next that needs you" },
              { key: MASTER, label: "Town Master" },
              binItem,
              ...islandItems,
            ]}
            onPick={pick}
          />
          <StageMoreButton controls={shell} className="isles-dock-button" />
        </div>
      </>
    );
  // A desktop's controls stand under its map; the sky (Your clock) waits in
  // More, with the Town Master, the bin and the islands. The lenses stand on
  // the summary card (owner try 6, item 6).
  const controls = (
    <div
      className="isles-controls isles-dock"
      role="toolbar"
      aria-label="World view controls"
    >
      {button(
        "Zoom out",
        <Minus size={18} aria-hidden="true" />,
        () => stage?.zoomStep(-1),
        undefined,
        shortcutTitle("Zoom out", "stage.zoomOut"),
        "stage.zoomOut",
      )}
      {button(
        "Zoom in",
        <Plus size={18} aria-hidden="true" />,
        () => stage?.zoomStep(1),
        undefined,
        shortcutTitle("Zoom in", "stage.zoomIn"),
        "stage.zoomIn",
      )}
      {turns}
      {button(
        "Roofs off",
        <LayoutDashboard size={18} aria-hidden="true" />,
        islesPlanView.toggleRoofs,
        undefined,
        shortcutTitle("Roofs off", "stage.roofs"),
        "stage.roofs",
        plan.roofless,
      )}
      {button(
        "Straight down",
        <ArrowDownToDot size={18} aria-hidden="true" />,
        islesPlanView.toggleDown,
        undefined,
        shortcutTitle("Straight down", "stage.down"),
        "stage.down",
        plan.down,
      )}
      {button(
        "Frame all islands",
        <Maximize size={18} aria-hidden="true" />,
        leave(() => stage?.frameAll(true)),
        "All",
        shortcutTitle("Frame all islands", "stage.all"),
        "stage.all",
      )}
      {button(
        "Next that needs you",
        <MapPin size={18} aria-hidden="true" />,
        leave(onNext),
        "Next",
        shortcutTitle("Next that needs you", "town.next"),
        "town.next",
      )}
      {/* The sky's panel, opened from More, stands beside the card. */}
      <div className="isles-sky" data-bare="">
        <TownSkyControl trigger={false} open={sky} onOpenChange={setSky} />
      </div>
      <IslesMenu
        label="More"
        menu="More"
        icon={<MoreHorizontal size={18} aria-hidden="true" />}
        items={[
          { key: SKY, label: "Sky" },
          { key: MASTER, label: "Town Master" },
          binItem,
          ...islandItems,
        ]}
        onPick={pick}
      />
    </div>
  );
  return (
    <div className="isles-corner">
      {legend}
      <div className="isles-panel">
        {map}
        {controls}
      </div>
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
 * The top right, on a desktop: chimes on this device and Spec (Help at this
 * view: what each element shows). World's own bar has the one search and
 * the one Needs you, over every view.
 */
export function IslesTopRight() {
  const chimes = useSyncExternalStore(subscribeChimes, chimesOn);
  // A phone's frame is the prototype's: no top right (World's own bar
  // carries search and Needs you there).
  if (useStageShellControls() !== null) return null;
  return (
    <div className="isles-topright" role="group" aria-label="Chimes and Spec">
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
    </div>
  );
}

/**
 * A control that opens a menu: the desktop card's More, above it, or the phone
 * rail's, beside it. Arrow keys move through it and Escape closes it;
 * an item with `checked` is a radio item, one with `on` a switch.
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
    /** One of several to choose from. */
    checked?: boolean;
    /** A switch of its own. */
    on?: boolean;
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
                role={
                  item.on !== undefined
                    ? "menuitemcheckbox"
                    : item.checked === undefined
                      ? "menuitem"
                      : "menuitemradio"
                }
                aria-checked={item.on ?? item.checked}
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
