import {
  EllipsisVertical,
  GitPullRequest,
  Layers,
  Maximize2,
  Minus,
  Plus,
  Sparkles,
  SkipForward,
} from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import { helpAnchor } from "../../help/helpEntry";
import { useLayer } from "../../layerStack";
import { binDock, onBinDock } from "../bin/binDock";
import { onZenCorner, zenCorner } from "../zenCorner";
import {
  boardControlsClearance,
  boardControlsLayout,
  type BoardControl,
  type BoardControlsLayout,
} from "./boardControlsLayout";
import "./boardControls.css";
import { BoardSettingsDialog } from "./BoardSettingsDialog";
import { useViewControlRequest } from "../../settings/viewControls";
import { BOARD_SURFACES, type BoardAppearance } from "./boardAppearance";

const CONTROLS: readonly BoardControl[] = [
  "work",
  "lens",
  "next",
  "home",
  "zoomOut",
  "fit",
  "zoomIn",
  "tidy",
  "menu",
];
/** The controls a help entry points at (board.help.ts). */
const HELP_ANCHORS: Partial<Record<BoardControl, { "data-help": string }>> = {
  next: helpAnchor("board.next"),
  lens: helpAnchor("board.lenses"),
  work: helpAnchor("board.github-issues"),
  fit: helpAnchor("board.camera"),
};

const INITIAL_WIDTHS = {
  work: 76,
  lens: 84,
  next: 64,
  home: 140,
  zoomOut: 36,
  fit: 36,
  zoomIn: 36,
  tidy: 36,
  menu: 36,
};
/** The clear space between Board's dock and its controls. */
const DOCK_GAP = 12;
const icon = (control: BoardControl) => {
  const Icon = {
    work: GitPullRequest,
    lens: Layers,
    next: SkipForward,
    home: null,
    zoomOut: Minus,
    fit: Maximize2,
    zoomIn: Plus,
    tidy: Sparkles,
    menu: EllipsisVertical,
  }[control];
  return Icon ? <Icon size={16} aria-hidden="true" /> : null;
};

/** One measured row: primary modes stay visible; secondary actions remain in the menu. */
export function BoardControls(props: {
  workRef: RefObject<HTMLButtonElement | null>;
  workOpen: boolean;
  onWork(): void;
  /** The lens on, by name, or null in Attention (Board as usual). */
  lens: string | null;
  /** Opens the lens chooser, or leaves the lens on. */
  onLens(): void;
  onNext?(): void;
  appearance: BoardAppearance;
  onAppearance(next: BoardAppearance): void;
  count: number;
  onHome(): void;
  onZoom(factor: number): void;
  onFit(): void;
  onTidy(): void;
  tidyLabel: string;
  pulses: boolean;
  onPulses(): void;
  tracing: boolean;
  onTrace?(): void;
}) {
  const space = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const measurements = useRef(new Map<BoardControl, HTMLSpanElement>());
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<"help" | "colors" | null>(null);
  const [layout, setLayout] = useState<BoardControlsLayout>(() =>
    boardControlsLayout({
      available: Infinity,
      widths: INITIAL_WIDTHS,
      count: props.count,
      phone: false,
      gap: 2,
      chrome: 10,
    }),
  );
  const measuredLayout = useRef(layout);
  // How far the row rises above the floating controls on its band.
  const lift = useRef(0);
  const [lifted, setLifted] = useState(0);
  // Settings and the command box open this menu or its colours (#1035).
  useViewControlRequest("board.settings", () => setOpen(true));
  useViewControlRequest("board.colours", () => setDialog("colors"));
  useLayer(open, () => setOpen(false), {
    element: () => menu.current,
    anchors: () => [trigger.current],
  });
  useEffect(() => {
    if (open)
      menu.current
        ?.querySelector<HTMLButtonElement>("button:not(:disabled)")
        ?.focus({ preventScroll: true });
  }, [open]);
  useLayoutEffect(() => {
    const measure = () => {
      if (
        !space.current ||
        !row.current ||
        measurements.current.size !== CONTROLS.length
      )
        return;
      const style = getComputedStyle(row.current);
      const number = (value: string) => Number.parseFloat(value) || 0;
      const widths = Object.fromEntries(
        CONTROLS.map((control) => {
          const node = measurements.current.get(control)!;
          const style = getComputedStyle(node);
          return [
            control,
            node.getBoundingClientRect().width +
              number(style.marginLeft) +
              number(style.marginRight),
          ];
        }),
      ) as Record<BoardControl, number>;
      const gap = number(style.columnGap);
      const chrome =
        number(style.paddingLeft) +
        number(style.paddingRight) +
        number(style.borderLeftWidth) +
        number(style.borderRightWidth);
      // Board's dock (the hub and bin, centred over the page) and the
      // phone's Zen corner (the views button and Needs you) keep their
      // places: the row only fills the width right of them, and rises above
      // them when Work and the menu no longer fit there (#1918).
      const box = space.current.getBoundingClientRect();
      const band = {
        left: box.left,
        right: box.left + space.current.clientWidth,
        top: box.top + lift.current,
        bottom: box.bottom + lift.current,
      };
      const floating = [binDock(), ...zenCorner()]
        .filter((node): node is HTMLElement => Boolean(node))
        .map((node) => node.getBoundingClientRect());
      const clearance = boardControlsClearance(
        band,
        floating,
        chrome + widths.work + gap + widths.menu,
        DOCK_GAP,
      );
      if (clearance.lift !== lift.current) {
        lift.current = clearance.lift;
        setLifted(clearance.lift);
      }
      const next = boardControlsLayout({
        available: space.current.clientWidth - clearance.reserve,
        widths,
        count: props.count,
        phone:
          getComputedStyle(space.current)
            .getPropertyValue("--board-control-phone")
            .trim() === "1",
        gap,
        chrome,
      });
      const before = measuredLayout.current;
      if (
        before.inline.join() === next.inline.join() &&
        before.overflow.join() === next.overflow.join()
      )
        return;
      // A no-op updater after the layout-effect update can still commit in
      // React. Compare before dispatch, including observer deliveries that
      // arrive before the previous measurement has rendered.
      measuredLayout.current = next;
      setLayout(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(space.current!);
    for (const node of measurements.current.values()) observer.observe(node);
    // The dock grows with the bin's count and bus, and comes and goes.
    let dock = binDock();
    if (dock) observer.observe(dock);
    const stop = onBinDock(() => {
      if (dock) observer.unobserve(dock);
      dock = binDock();
      if (dock) observer.observe(dock);
      measure();
    });
    // So does the Zen corner (Needs you's count), and the page under the row
    // moves it as a phone's navigation comes and goes with Zen.
    let corner = zenCorner();
    for (const node of corner) observer.observe(node);
    const page = space.current!.parentElement;
    if (page) observer.observe(page);
    const leave = onZenCorner(() => {
      for (const node of corner) observer.unobserve(node);
      corner = zenCorner();
      for (const node of corner) observer.observe(node);
      measure();
    });
    return () => {
      leave();
      stop();
      observer.disconnect();
    };
  }, [props.count]);
  const label = (control: BoardControl) =>
    ({
      work: "Work",
      lens: props.lens ?? "Lenses",
      next: "Next",
      home: `Needs a home · ${props.count}`,
      zoomOut: "Zoom out",
      fit: "Fit everything",
      zoomIn: "Zoom in",
      tidy: "Tidy",
      menu: "Board settings",
    })[control];
  const accessible = (control: BoardControl) =>
    control === "work"
      ? "Work: pull requests and tickets"
      : control === "lens"
        ? props.lens
          ? `Lens: ${props.lens}. Leave the lens`
          : "Lenses (L)"
        : control === "next"
          ? "Next agent needing you"
          : control === "home"
            ? `Needs a home: ${props.count} string${props.count === 1 ? "" : "s"}`
            : control === "tidy"
              ? props.tidyLabel
              : label(control);
  const content = (control: BoardControl, inMenu = false) => (
    <>
      {icon(control)}
      {control === "work" ||
      control === "lens" ||
      control === "home" ||
      control === "next" ||
      inMenu ? (
        <span>
          {inMenu && control === "home"
            ? `Needs a home (${props.count})`
            : label(control)}
        </span>
      ) : null}
    </>
  );
  const className = (control: BoardControl, measuring = false) =>
    `board-control board-control-${control}${control === "home" && !measuring ? " board-tray-button" : ""}`;
  const act = (control: BoardControl) => {
    setOpen(false);
    if (control === "work") props.onWork();
    else if (control === "lens") props.onLens();
    else if (control === "next") props.onNext?.();
    else if (control === "home") props.onHome();
    else if (control === "fit") props.onFit();
    else if (control === "zoomIn") props.onZoom(1.25);
    else if (control === "zoomOut") props.onZoom(1 / 1.25);
    else if (control === "tidy") props.onTidy();
  };
  return (
    <div
      ref={space}
      className="board-controls-space"
      style={
        lifted
          ? ({ "--board-controls-lift": `${lifted}px` } as CSSProperties)
          : undefined
      }
    >
      <div
        ref={row}
        className="board-controls"
        role="group"
        aria-label="Board controls"
      >
        {layout.inline.map((control) =>
          control === "menu" ? (
            <div className="board-menu-wrap" key={control}>
              <button
                ref={trigger}
                type="button"
                className={className(control)}
                aria-label="Board settings"
                data-help-opens={
                  layout.overflow
                    .map((hidden) => HELP_ANCHORS[hidden]?.["data-help"])
                    .filter(Boolean)
                    .join(" ") || undefined
                }
                aria-haspopup="menu"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
              >
                {content(control)}
              </button>
              {open && (
                <div
                  ref={menu}
                  className="board-menu"
                  role="menu"
                  onKeyDown={(event) => {
                    if (
                      !["ArrowDown", "ArrowUp", "Home", "End"].includes(
                        event.key,
                      )
                    )
                      return;
                    const buttons = [
                      ...event.currentTarget.querySelectorAll<HTMLButtonElement>(
                        "button:not(:disabled)",
                      ),
                    ];
                    const current = buttons.indexOf(
                      document.activeElement as HTMLButtonElement,
                    );
                    const next =
                      event.key === "Home"
                        ? 0
                        : event.key === "End"
                          ? buttons.length - 1
                          : (current +
                              (event.key === "ArrowDown" ? 1 : -1) +
                              buttons.length) %
                            buttons.length;
                    event.preventDefault();
                    buttons[next]?.focus();
                  }}
                >
                  {layout.overflow.map((control) => (
                    <button
                      type="button"
                      key={control}
                      className={className(control)}
                      {...HELP_ANCHORS[control]}
                      role="menuitem"
                      aria-label={accessible(control)}
                      disabled={control === "next" && !props.onNext}
                      onClick={() => act(control)}
                    >
                      {content(control, true)}
                    </button>
                  ))}
                  <div role="presentation" className="board-menu-section">
                    Surface
                  </div>
                  {BOARD_SURFACES.map((surface) => (
                    <button
                      key={surface}
                      type="button"
                      role="menuitemradio"
                      aria-checked={props.appearance.surface === surface}
                      onClick={() => {
                        props.onAppearance({ ...props.appearance, surface });
                        setOpen(false);
                      }}
                    >
                      {surface === "theme"
                        ? "Follow theme"
                        : surface === "whiteboard"
                          ? "Whiteboard"
                          : "Blackboard"}
                    </button>
                  ))}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false);
                      setDialog("colors");
                    }}
                  >
                    Status colours…
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false);
                      setDialog("help");
                    }}
                  >
                    Help
                  </button>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={props.pulses}
                    onClick={props.onPulses}
                  >
                    Status pulses <span className="board-switch" />
                  </button>
                  {props.onTrace && (
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={props.tracing}
                      onClick={props.onTrace}
                    >
                      Event trace <span className="board-switch" />
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              key={control}
              className={className(control)}
              {...HELP_ANCHORS[control]}
              ref={control === "work" ? props.workRef : undefined}
              aria-label={accessible(control)}
              disabled={control === "next" && !props.onNext}
              aria-pressed={
                control === "work"
                  ? props.workOpen
                  : control === "lens"
                    ? props.lens !== null
                    : undefined
              }
              onClick={() => act(control)}
            >
              {content(control)}
            </button>
          ),
        )}
      </div>
      {dialog ? (
        <BoardSettingsDialog
          mode={dialog}
          appearance={props.appearance}
          onChange={props.onAppearance}
          onClose={() => setDialog(null)}
        />
      ) : null}
      <div className="board-controls board-controls-measure" aria-hidden="true">
        {CONTROLS.map((control) => (
          <span
            key={control}
            className={className(control, true)}
            ref={(node) => {
              if (node) measurements.current.set(control, node);
              else measurements.current.delete(control);
            }}
          >
            {content(control)}
          </span>
        ))}
      </div>
    </div>
  );
}
