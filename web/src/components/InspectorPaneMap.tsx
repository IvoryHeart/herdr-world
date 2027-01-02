import { runtimeHas } from "../../../shared/runtimeAbilities";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Check, PanelsTopLeft } from "lucide-react";
import type { Pane, PaneLayout } from "../types";
import { useVisibleTabLayoutState } from "../visibleTabLayout";
import { inspectorAgentContext } from "./agentDisplayName";
import { useWorldPublishedHost, worldPaneName } from "../world/runtimeHooks";
import type { PublishedHost } from "../world/publishedRows";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import "./InspectorPaneMap.css";

type MapPane = {
  paneId: string;
  name: string;
  stateLabel: string;
  tone: string;
  style: CSSProperties;
};

/**
 * The tab's split, first in a multi-pane window's title. One tap opens a map
 * of Herdr's real layout; tapping a pane shows that agent in this window.
 * Membership comes from World's published tab; geometry only enhances the picker.
 */
export function InspectorPaneMap({
  tabPanes,
  ...props
}: {
  /**
   * The tab's connection, whose published pane names, room and statuses the
   * map shows (`unknown` on a stale host, as Town shows it).
   */
  connectionId: string;
  workspaceId: string;
  tabId: string;
  /** The tab's published name; none shows no prefix. */
  tabLabel?: string;
  tabPanes: readonly Pane[];
  selectedPaneId?: string;
  onSelect(paneId: string): void;
}) {
  // A single-pane tab shows no glyph and reads no layout.
  return tabPanes.length > 1 ? (
    tabPanes.some((pane) => runtimeHas(pane.runtime, "sharedLayout")) ? (
      <PaneMapButton tabPanes={tabPanes} {...props} layout={null} />
    ) : (
      <TuiPaneMap tabPanes={tabPanes} {...props} />
    )
  ) : null;
}

function TuiPaneMap(props: Parameters<typeof InspectorPaneMap>[0]) {
  const { layout } = useVisibleTabLayoutState(props.workspaceId, props.tabId);
  return <PaneMapButton {...props} layout={layout} />;
}

function PaneMapButton({
  connectionId,
  tabLabel,
  tabPanes,
  selectedPaneId,
  onSelect,
  layout,
}: Parameters<typeof InspectorPaneMap>[0] & { layout: PaneLayout | null }) {
  const [open, setOpen] = useState(false);
  const host = useWorldPublishedHost(connectionId);
  const mapped = layout ? mapPanes(layout, tabPanes, host) : [];
  const hasGeometry = mapped.length === tabPanes.length;
  const cells = hasGeometry
    ? mapped
    : tabPanes.map((pane) => {
        const name = worldPaneName(host?.snapshot?.panes, pane);
        const agent = inspectorAgentContext(pane, host, name);
        return {
          paneId: pane.pane_id,
          name: agent?.label ?? name ?? "Terminal",
          stateLabel: agent?.stateLabel ?? "terminal",
          tone: agent?.statusTone ?? "unknown",
          style: {},
        };
      });
  const glyph = useRef<HTMLButtonElement | null>(null);
  // The window title makes room for the glyph. An attribute, not
  // `:has(> .inspector-pane-map-glyph)`: that rule restyled the whole World
  // on every key typed in Chat (#1231).
  useLayoutEffect(() => {
    const identity = glyph.current?.parentElement;
    if (!identity) return;
    identity.setAttribute("data-pane-map", "");
    return () => identity.removeAttribute("data-pane-map");
  }, []);
  const selected = cells.find((cell) => cell.paneId === selectedPaneId);
  const title = `${tabLabel ? `${tabLabel} · ` : ""}${cells.length} panes`;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          ref={glyph}
          type="button"
          className="inspector-pane-map-glyph"
          aria-label={`Panes in this tab: ${cells.length}${
            selected ? `, showing ${selected.name}` : ""
          }`}
          title={`Switch pane · ${cells.length} panes in this tab`}
        >
          {hasGeometry ? (
            cells.map((cell) => (
              <i
                key={cell.paneId}
                style={cell.style}
                data-tone={cell.tone}
                className={cell.paneId === selectedPaneId ? "is-selected" : ""}
              />
            ))
          ) : (
            <PanelsTopLeft size={18} aria-hidden="true" />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="inspector-pane-map"
        align="start"
        aria-label="Panes in this tab"
      >
        <strong className="inspector-pane-map-title">{title}</strong>
        <div
          className={
            hasGeometry ? "inspector-pane-map-area" : "inspector-pane-map-list"
          }
        >
          {cells.map((cell) => (
            <button
              key={cell.paneId}
              type="button"
              className="inspector-pane-map-cell"
              style={cell.style}
              data-tone={cell.tone}
              data-map-pane-id={cell.paneId}
              aria-pressed={cell.paneId === selectedPaneId}
              aria-label={`${cell.name}, ${cell.stateLabel}`}
              onClick={() => {
                setOpen(false);
                if (cell.paneId !== selectedPaneId) onSelect(cell.paneId);
              }}
            >
              <span className="inspector-pane-map-mark" aria-hidden="true">
                {cell.tone === "done" ? (
                  <Check size={9} strokeWidth={3.5} />
                ) : cell.tone === "blocked" ? (
                  "!"
                ) : null}
              </span>
              <b>{cell.name}</b>
              <small>{cell.stateLabel}</small>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Herdr's pane rects as percentages of the tab, with each pane's agent. */
function mapPanes(
  layout: PaneLayout,
  tabPanes: readonly Pane[],
  host: PublishedHost | undefined,
): MapPane[] {
  const { area } = layout;
  const width = Math.max(1, area.width);
  const height = Math.max(1, area.height);
  return layout.panes.flatMap((layoutPane) => {
    const pane = tabPanes.find((item) => item.pane_id === layoutPane.pane_id);
    if (!pane) return [];
    const name = worldPaneName(host?.snapshot?.panes, pane);
    const agent = inspectorAgentContext(pane, host, name);
    const { rect } = layoutPane;
    return [
      {
        paneId: pane.pane_id,
        name: agent?.label ?? name ?? "Terminal",
        stateLabel: agent?.stateLabel ?? "terminal",
        tone: agent?.statusTone ?? "unknown",
        style: {
          left: `${((rect.x - area.x) / width) * 100}%`,
          top: `${((rect.y - area.y) / height) * 100}%`,
          width: `${(rect.width / width) * 100}%`,
          height: `${(rect.height / height) * 100}%`,
        },
      },
    ];
  });
}
