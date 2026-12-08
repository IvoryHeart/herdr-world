import {
  ChartColumn,
  FileText,
  GitPullRequest,
  House,
  Layers,
  Map as MapIcon,
  MapPin,
  Maximize,
  MoreHorizontal,
  RotateCcw,
  RotateCw,
  Search,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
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
 * Town Master and the bin. A phone's dock has no labels and seven 48 px
 * targets: its lens is a menu, and All, the islands and the bin share a
 * chooser, beside the shell's More.
 */

const LENS_ICON: Record<IslesLensId, typeof House> = {
  attention: House,
  spend: ChartColumn,
  pulls: GitPullRequest,
};

/** Menu keys that are actions, not islands. */
const ZOOM_IN = "zoom-in";
const ZOOM_OUT = "zoom-out";
const MASTER = "town-master";
const BIN = "bin";
const FRAME_ALL = "frame-all";

export function IslesDock({
  stage,
  lens,
  onLens,
  islands,
  onIsland,
  onNext,
  placeOpen,
}: {
  stage: IslesStageHandle | null;
  lens: IslesLensId;
  onLens(lens: IslesLensId): void;
  islands: readonly IslesTarget[];
  onIsland(island: IslesTarget): void;
  onNext(): void;
  placeOpen: boolean;
}) {
  const shell = useStageShellControls();
  const phone = shell !== null;
  const bin = useWorldBin();
  const held = bin.entries.length + bin.closing.length;
  // While a place is open the camera's controls stay (zooming out steps
  // out, as a pinch does) and those that fly to the world wait, as the
  // world's keys do. A phone keeps only zoom and More, so the place has
  // the screen; its world dock has no zoom, as the prototype's has none.
  const world = !placeOpen;
  const turns = world || !phone;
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
      {text && !phone ? <span>{text}</span> : null}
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
  const pick = (key: string) => {
    if (key === ZOOM_IN) stage?.zoomStep(1);
    else if (key === ZOOM_OUT) stage?.zoomStep(-1);
    else if (key === MASTER) sharedGreeting().toggle();
    else if (key === BIN) openWorldBin();
    else if (key === FRAME_ALL) stage?.frameAll(true);
    else {
      const island = islands.find((one) => one.key === key);
      if (island) onIsland(island);
    }
  };
  return (
    <div
      className="isles-controls isles-dock"
      role="toolbar"
      aria-label="World view controls"
      data-phone={phone ? "true" : undefined}
    >
      {!world ? null : phone ? (
        <IslesMenu
          label="Lens"
          icon={<Layers size={18} aria-hidden="true" />}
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
          {ISLES_LENSES.map((id) => {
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
      )}
      {turns ? (
        <>
          {world && !phone ? <span className="isles-dock-sep" /> : null}
          <div className="isles-sky">
            <TownSkyControl named={!phone} />
          </div>
          {!phone ? <span className="isles-dock-sep" /> : null}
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
      ) : null}
      {world ? (
        <>
          {/* A phone's seven 48 px targets: All is its chooser's first. */}
          {phone
            ? null
            : button(
                "Frame all islands",
                <Maximize size={18} aria-hidden="true" />,
                () => stage?.frameAll(true),
                "All",
              )}
          {button(
            "Next that needs you",
            <MapPin size={18} aria-hidden="true" />,
            onNext,
            "Next",
            shortcutTitle("Next that needs you", "town.next"),
          )}
        </>
      ) : null}
      {phone ? (
        world ? (
          <IslesMenu
            label="Choose an island"
            menu="Islands"
            icon={<MapIcon size={18} aria-hidden="true" />}
            items={[
              {
                key: FRAME_ALL,
                label: "All islands",
                name: "Frame all islands",
              },
              ...islandItems,
              binItem,
            ]}
            onPick={pick}
          />
        ) : (
          <>
            {button(
              "Zoom in",
              <ZoomIn size={18} aria-hidden="true" />,
              () => stage?.zoomStep(1),
              undefined,
              shortcutTitle("Zoom in", "stage.zoomIn"),
            )}
            {button(
              "Zoom out",
              <ZoomOut size={18} aria-hidden="true" />,
              () => stage?.zoomStep(-1),
              undefined,
              shortcutTitle("Zoom out", "stage.zoomOut"),
            )}
          </>
        )
      ) : (
        <IslesMenu
          label="More"
          menu="More"
          icon={<MoreHorizontal size={18} aria-hidden="true" />}
          items={[
            { key: ZOOM_IN, label: "Zoom in" },
            { key: ZOOM_OUT, label: "Zoom out" },
            ...(world
              ? [{ key: MASTER, label: "Town Master" }, binItem, ...islandItems]
              : []),
          ]}
          onPick={pick}
        />
      )}
      {shell ? (
        <StageMoreButton controls={shell} className="isles-dock-button" />
      ) : null}
    </div>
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
 * A control that opens a menu above it: the island chooser, More, and the
 * lenses on the phone. Arrow keys move through it and Escape closes it;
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
