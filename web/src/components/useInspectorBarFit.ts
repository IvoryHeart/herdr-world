import { type RefObject, useLayoutEffect, useState } from "react";
import type { ManagedWindowControls } from "../world/windows/WindowControls";

const IDENTITY =
  ".workspace-inspector-agent-identity, .workspace-inspector-identity";
const BACK_TO_CHAT = "workspace-inspector-back-to-chat";
// The width from which the views show their labels (WorkspaceInspectorHost.css).
const LABELS_FROM = 640;

/**
 * What fits in an Inspector's top bar. When the tabs do not fit, the views
 * move into the one view menu (#1361): a window whose bar is crowded or
 * compact, or a docked Inspector below 360px, where the tabs' labels and
 * icons would no longer fit.
 *
 * An agent window's inner view leads its bar with an icon-only ‹ Back to chat
 * (#1636). It comes before the tabs: the views join the view menu to make
 * room for it, while maximize, minimize, ⋯ and Close stay where the bar
 * without it puts them (`crowded`). Only when even then the name would have
 * less than its least 72px (WorkspaceInspectorFrame.css) is Back to chat the
 * first ⋯ item instead (`backRoom` false), as in the narrowest Columns.
 * Before the views leave the bar for the ‹, their labels do (`tabIcons`).
 */
export function useInspectorBarFit({
  headRef,
  windowControls,
  hostWidth,
  mobile,
  view,
  backWanted,
}: {
  headRef: RefObject<HTMLElement | null>;
  windowControls: ManagedWindowControls | undefined;
  hostWidth: number;
  mobile: boolean;
  view: string;
  /** An inner view of an agent window would show Back to chat. */
  backWanted: boolean;
}) {
  // The window width the bar needs with its views inline and a readable
  // name, without Back to chat; below it a managed window's views join ⋯.
  const [barNeeds, setBarNeeds] = useState(360);
  // Whether the bar has room for Back to chat, and its width with its gap.
  const [back, setBack] = useState({ room: true, space: 48 });
  // The view labels' width with their gaps, last measured while shown. They
  // show from 640px (WorkspaceInspectorHost.css) and are left out of
  // barNeeds, so beside Back to chat they could squeeze the name below 120px.
  const [labelsWidth, setLabelsWidth] = useState(0);
  const crowded = windowControls
    ? windowControls.compact || (hostWidth > 0 && hostWidth < barNeeds)
    : hostWidth > 0 && hostWidth < 360;
  const backInBar = backWanted && back.room;
  const viewsInMenu =
    crowded ||
    (!!windowControls &&
      backInBar &&
      hostWidth > 0 &&
      hostWidth < barNeeds + back.space);
  // Where Back to chat leaves the views inline but not their labels, the tabs
  // show icons only, as below 640px.
  const tabIcons =
    !viewsInMenu &&
    !!windowControls &&
    backInBar &&
    hostWidth >= LABELS_FROM &&
    hostWidth < barNeeds + back.space + labelsWidth;
  // A phone window shows its views from the header menu at every width.
  const viewMenu = viewsInMenu || (mobile && !!windowControls);

  // While the views are inline, measure what the bar needs: everything but
  // the name, plus 120px so the name stays readable. The Town skin's larger
  // targets need more than 360px. It is a property of the bar's content, so
  // a passing overflow (a zoom, a font still loading) does not stick.
  useLayoutEffect(() => {
    const head = headRef.current;
    if (!windowControls || viewsInMenu || !head || hostWidth <= 0) return;
    const identity = head.querySelector<HTMLElement>(IDENTITY);
    if (!identity) return;
    // The bar needs its other controls, the gaps and padding, and 120px for
    // the name. View labels show only at 640px and wider, so they are left
    // out; otherwise a window that narrows keeps a wide need. Back to chat
    // is added separately (back.space).
    const style = getComputedStyle(head);
    const shown = [...head.children].filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement &&
        child.offsetWidth > 0 &&
        !child.classList.contains(BACK_TO_CHAT),
    );
    const labelGap = (label: HTMLElement) =>
      label.offsetWidth
        ? parseFloat(getComputedStyle(label.parentElement!).columnGap) || 0
        : 0;
    const labelElements = [
      ...head.querySelectorAll<HTMLElement>(".workspace-inspector-tab-label"),
    ];
    const labels = labelElements.reduce(
      (width, label) => width + label.offsetWidth + labelGap(label),
      0,
    );
    // The labels' own count is exact: rounded widths could leave the name a
    // fraction short of 120px.
    const shownLabels = Math.ceil(
      labelElements.reduce(
        (width, label) =>
          width + label.getBoundingClientRect().width + labelGap(label),
        0,
      ),
    );
    const needs = Math.max(
      360,
      Math.ceil(
        shown.reduce(
          (width, child) =>
            child === identity ? width : width + child.offsetWidth,
          0,
        ) -
          labels +
          120 +
          (parseFloat(style.columnGap) || 0) * (shown.length - 1) +
          parseFloat(style.paddingLeft) +
          parseFloat(style.paddingRight),
      ),
    );
    if (Math.abs(needs - barNeeds) > 1) setBarNeeds(needs);
    if (shownLabels > 0 && shownLabels !== labelsWidth)
      setLabelsWidth(shownLabels);
  }, [
    windowControls,
    viewsInMenu,
    hostWidth,
    barNeeds,
    labelsWidth,
    view,
    headRef,
  ]);

  // Back to chat's room: the bar as laid out without it must still leave the
  // name 72px beside it.
  useLayoutEffect(() => {
    const head = headRef.current;
    if (!windowControls || !head || hostWidth <= 0) return;
    const identity = head.querySelector<HTMLElement>(IDENTITY);
    if (!identity) return;
    const style = getComputedStyle(head);
    const gap = parseFloat(style.columnGap) || 0;
    const button = head.querySelector<HTMLElement>(`.${BACK_TO_CHAT}`);
    const others = [...head.children].filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement &&
        child !== identity &&
        child !== button &&
        child.offsetWidth > 0,
    );
    // The ‹ has the size of the bar's other icon buttons.
    const width =
      button?.offsetWidth ||
      head.querySelector<HTMLElement>(".world-window-controls > button")
        ?.offsetWidth ||
      40;
    const room =
      head.clientWidth -
      parseFloat(style.paddingLeft) -
      parseFloat(style.paddingRight) -
      others.reduce(
        // A shrunken child (the tabs) counts at its full content width.
        (sum, child) => sum + Math.max(child.offsetWidth, child.scrollWidth),
        0,
      ) -
      gap * others.length -
      72;
    const next = { room: room >= width + gap, space: width + gap };
    if (next.room !== back.room || Math.abs(next.space - back.space) > 1)
      setBack(next);
  }, [windowControls, viewMenu, hostWidth, barNeeds, back, view, headRef]);

  return { crowded, viewsInMenu, viewMenu, tabIcons, backRoom: back.room };
}
