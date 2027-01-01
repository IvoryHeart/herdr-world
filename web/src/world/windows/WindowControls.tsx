import {
  INTEREST_CHOICES,
  type InterestChoice,
} from "../../components/InterestButton";
import {
  ChevronLeft,
  Maximize2,
  Menu as MenuIcon,
  Minimize2,
  Minus,
  MoreHorizontal,
  Pin,
  X,
} from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  type ColorChoice,
  ColorSwatchButton,
  type ColorValue,
} from "../../components/ColorSwatch";
import { measuredFixedPositionScale } from "../../fixedPositionScale";
import { useLayer } from "../../layerStack";
import { openMenu, useMenuParked } from "../../components/menuReach";
import { clock } from "../../clock";
import type { FitSide, SnapTarget } from "./windowManager";
import "./windows.css";
import "../../components/WorkspaceInspectorActions.css";

export type ManagedWindowControls = {
  maximized: boolean;
  compact: boolean;
  onMinimize(): void;
  onMaximize(): void;
  onClose(): void;
  onSnap(target: SnapTarget): void;
  /** Against one edge at the normal docked width, not half the screen. */
  onFit(side: FitSide): void;
  onFloat(): void;
  /** A terminal window's colour, chosen in its menu. */
  color?: {
    palette: readonly ColorChoice[];
    current: ColorValue;
    onColor(id: string | null): void;
  } | null;
  /** An agent window's Town desk pin (useDeskPins.ts), toggled in its menu. */
  pin?: { pinned: boolean; onPin(pinned: boolean): void } | null;
  /** An agent window: show its project in the Code view (#1942). */
  code?: { onCode(): void } | null;
  /** An agent window: put the agent in the bin (bin/WorldBin.tsx). */
  bin?: { onBin(): void } | null;
  /** Close is shown as Back at the start of the bar, as Town's window does. */
  back?: { label: string };
  /**
   * A Back the bar has no room for (an agent window's Back to chat, #1636):
   * the first ⋯ item.
   */
  backItem?: { label: string; onBack(): void } | null;
  /** A narrow window: maximize joins ⋯ so the bar still fits. */
  narrow?: boolean;
  /** Mobile Inspector attention settings, independent of the selected view. */
  attention?: InterestChoice | null;
  /** Other agents and terminals this window can switch to. */
  switchTo?: readonly {
    id: string;
    label: string;
    detail?: string;
    onSelect(): void;
  }[];
};

/** Close presented as Back, for the leading edge of a window bar. */
export function WindowBackButton({
  controls,
  label = "window",
}: {
  controls: ManagedWindowControls;
  label?: string;
}) {
  if (!controls.back) return null;
  // It closes the window, so it keeps the window's Close name; the tooltip
  // says where Back leads.
  return (
    <button
      type="button"
      className="world-window-back"
      aria-label={`Close ${label}`}
      title={controls.back.label}
      onClick={controls.onClose}
    >
      <ChevronLeft size={18} aria-hidden="true" />
    </button>
  );
}
const fitChoices: { side: FitSide; label: string }[] = [
  { side: "right", label: "Fit right" },
  { side: "left", label: "Fit left" },
];
const choices: { target: SnapTarget; label: string }[] = [
  { target: "left", label: "Left half" },
  { target: "right", label: "Right half" },
  { target: "top", label: "Top half" },
  { target: "bottom", label: "Bottom half" },
  { target: "top-left", label: "Top left" },
  { target: "top-right", label: "Top right" },
  { target: "bottom-left", label: "Bottom left" },
  { target: "bottom-right", label: "Bottom right" },
];
type MenuItem = {
  key?: string;
  label: string;
  detail?: string;
  checked?: boolean;
  /** A setting turned on and off (the desk pin), not a choice among views. */
  toggle?: boolean;
  section?: string;
  run(): void;
};

/**
 * The window bar keeps minimise, maximise and close as buttons. Additional
 * actions and the existing menu shortcut for minimise share ⋯.
 */
export function WindowControls({
  controls,
  label = "window",
  appMenu = false,
}: {
  controls: ManagedWindowControls;
  label?: string;
  /**
   * An agent window: while Zen or the window's own bar parks the topbar, the
   * bar offers the Menu (Settings, Help and the rest) itself (#1998).
   */
  appMenu?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const offerMenu = useMenuParked() && appMenu;
  // A compact or narrow bar has no room to spare: the Menu is a ⋯ item there,
  // so it never pushes Back to chat off the bar (#1998).
  const menuInBar = offerMenu && !controls.compact && !controls.narrow;
  const pinItems: MenuItem[] = controls.pin
    ? [
        {
          key: "pin",
          label: controls.pin.pinned
            ? "Unpin desk in Town"
            : "Pin desk in Town",
          checked: controls.pin.pinned,
          toggle: true,
          run: () => controls.pin?.onPin(!controls.pin.pinned),
        },
      ]
    : [];
  const items: MenuItem[] = [
    ...(controls.backItem
      ? [
          {
            key: "back",
            label: controls.backItem.label,
            run: controls.backItem.onBack,
          },
        ]
      : []),
    ...(controls.compact ? pinItems : []),
    // After the phone desk pin, which stays the first ⋯ item.
    ...(offerMenu && !menuInBar
      ? [
          {
            key: "app-menu",
            label: "Menu",
            detail: "Settings, Help and more",
            // Opens once ⋯ has closed and handed focus back.
            run: () => clock.setTimeout(openMenu),
          },
        ]
      : []),
    ...(controls.attention?.onDefault
      ? [
          {
            key: "attention:default",
            label: "Default (from groups)",
            detail: "Use group Focus or Mute; otherwise watch",
            checked: controls.attention.override === null,
            section: "Attention",
            run: () => controls.attention?.onDefault?.(),
          },
        ]
      : []),
    ...(controls.attention
      ? INTEREST_CHOICES.map((choice, index) => ({
          key: `attention:${choice.id}`,
          label:
            controls.attention?.onDefault && choice.id === "watching"
              ? "Watch"
              : choice.label,
          detail:
            controls.attention?.quiet && choice.id === "watching"
              ? "Quiet while an agent is focused"
              : choice.hint,
          checked:
            (controls.attention?.onDefault
              ? controls.attention.override
              : controls.attention?.current) === choice.id,
          section:
            index === 0 && !controls.attention?.onDefault
              ? "Attention"
              : undefined,
          run: () => controls.attention?.onInterest(choice.id),
        }))
      : []),
    ...(controls.switchTo ?? []).map((target, index) => ({
      key: `switch:${target.id}`,
      label: target.label,
      detail: target.detail,
      section: index === 0 ? "Switch to" : undefined,
      run: target.onSelect,
    })),
    ...(controls.narrow
      ? [
          {
            label: controls.maximized ? "Restore" : "Maximize",
            section:
              controls.switchTo?.length || controls.attention
                ? "Window"
                : undefined,
            run: controls.onMaximize,
          },
        ]
      : []),
    {
      label: "Minimize",
      section: controls.narrow
        ? undefined
        : controls.switchTo?.length || controls.attention
          ? "Window"
          : undefined,
      run: controls.onMinimize,
    },
    ...(controls.compact
      ? []
      : [
          ...fitChoices.map(({ side, label }) => ({
            label,
            run: () => controls.onFit(side),
          })),
          ...choices.map(({ target, label }) => ({
            label,
            run: () => controls.onSnap(target),
          })),
          { label: "Float window", run: controls.onFloat },
        ]),
    ...(!controls.compact ? pinItems : []),
    ...(controls.code
      ? [{ key: "code", label: "Open in Code", run: controls.code.onCode }]
      : []),
    ...(controls.bin
      ? [{ key: "bin", label: "Put in bin", run: controls.bin.onBin }]
      : []),
  ];
  const host = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useLayer(open, () => setOpen(false), {
    element: () => menu.current,
    anchors: () => [trigger.current],
  });
  useEffect(() => {
    if (!open) return;
    // The checked item (the current attention) first, else the first item.
    const items = menu.current;
    (
      items?.querySelector<HTMLButtonElement>(
        '[role="menuitemradio"][aria-checked="true"]',
      ) ??
      items?.querySelector<HTMLButtonElement>(
        '[role^="menuitem"]:not(.world-window-pin)',
      )
    )?.focus();
  }, [open]);
  const scale = open ? measuredFixedPositionScale() : 1;
  const anchor = trigger.current?.getBoundingClientRect();
  const position = anchor
    ? {
        left:
          Math.max(
            8,
            Math.min(
              anchor.right - 240 * scale,
              window.innerWidth - 240 * scale - 8,
            ),
          ) / scale,
        top:
          Math.max(
            8,
            Math.min(
              anchor.bottom + 4,
              window.innerHeight - (controls.color ? 290 : 250) * scale - 8,
            ),
          ) / scale,
      }
    : {};
  return (
    <div
      ref={host}
      className="world-window-controls workspace-inspector-actions"
      onKeyDown={(event) => {
        if (!open) return;
        if (event.key === "Tab") setOpen(false);
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          event.stopPropagation();
          const items = Array.from(
            menu.current?.querySelectorAll<HTMLButtonElement>(
              '[role^="menuitem"], .color-swatch-button',
            ) ?? [],
          );
          const index = items.indexOf(
            document.activeElement as HTMLButtonElement,
          );
          items[
            (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) %
              items.length
          ]?.focus();
        }
      }}
    >
      {menuInBar ? (
        <button
          type="button"
          className="world-window-app-menu"
          aria-label="Menu"
          title="Menu: Settings, Help and more"
          aria-haspopup="dialog"
          onClick={openMenu}
        >
          <MenuIcon size={16} aria-hidden="true" />
        </button>
      ) : null}
      <button
        ref={trigger}
        type="button"
        aria-label={`More actions for ${label}`}
        title="More window actions"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <MoreHorizontal size={16} />
      </button>
      <button
        type="button"
        aria-label={`Minimize ${label}`}
        title="Minimize window"
        onClick={controls.onMinimize}
      >
        <Minus size={16} aria-hidden="true" />
      </button>
      {!controls.compact && !controls.narrow && (
        <button
          type="button"
          aria-label={`${controls.maximized ? "Restore" : "Maximize"} ${label}`}
          title={controls.maximized ? "Restore window" : "Maximize window"}
          onClick={controls.onMaximize}
        >
          {controls.maximized ? (
            <Minimize2 size={15} />
          ) : (
            <Maximize2 size={15} />
          )}
        </button>
      )}
      {controls.back ? null : (
        <button
          type="button"
          className="world-window-close"
          aria-label={`Close ${label}`}
          title="Close window"
          onClick={controls.onClose}
        >
          <X size={16} />
        </button>
      )}
      {open &&
        createPortal(
          <div
            ref={menu}
            style={{
              ...position,
              maxHeight: `calc(100dvh - ${(position.top ?? 8) + 8}px)`,
            }}
            // The menu is portaled out of the window, so it carries the
            // window's dark scope (Town) with it.
            className={`world-window-snap-menu ${
              host.current?.closest(".theme-scope-dark")
                ? "theme-scope-dark"
                : ""
            }`}
            role="menu"
            aria-label="Window actions"
          >
            {items.map((item) => (
              <Fragment key={item.key ?? item.label}>
                {item.section ? (
                  <div
                    className="world-window-menu-section"
                    role="presentation"
                  >
                    {item.section}
                  </div>
                ) : null}
                <button
                  type="button"
                  className={
                    item.toggle
                      ? "is-wide world-window-pin"
                      : item.key
                        ? "is-wide"
                        : undefined
                  }
                  title={
                    item.toggle
                      ? "A pinned desk goes first in its room, and its agents stay at it"
                      : undefined
                  }
                  role={
                    item.checked === undefined
                      ? "menuitem"
                      : item.toggle
                        ? "menuitemcheckbox"
                        : "menuitemradio"
                  }
                  aria-checked={item.checked}
                  onClick={() => {
                    item.run();
                    setOpen(false);
                  }}
                >
                  {item.toggle ? <Pin size={14} aria-hidden="true" /> : null}
                  <span>{item.label}</span>
                  {item.detail ? <small>{item.detail}</small> : null}
                </button>
              </Fragment>
            ))}
            {controls.color ? (
              <ColorSwatchButton
                className="world-window-color"
                label="Terminal colour"
                text="Colour"
                palette={controls.color.palette}
                current={controls.color.current}
                onColor={(id) => {
                  setOpen(false);
                  controls.color?.onColor(id);
                }}
              />
            ) : null}
          </div>,
          document.body,
        )}
    </div>
  );
}
