import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import type { ManagedWindowControls } from "../world/windows/WindowControls";

const IDENTITY =
  ".workspace-inspector-agent-identity, .workspace-inspector-identity";
const BACK_TO_CHAT = "workspace-inspector-back-to-chat";
/** The views' frame: the tabs, or the view menu standing in for them. */
const VIEWS = "workspace-inspector-tabs";
const VIEW_SELECT = ".workspace-inspector-view-select";
const PANE_GLYPH = ".inspector-pane-map-glyph";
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
 * without it puts them (`crowded`). Only when even then the name would be
 * less than readable (`readableIdentity`) is Back to chat the first ⋯ item
 * instead (`backRoom` false), as in the narrowest Columns.
 * Before the views leave the bar for the ‹, their labels do (`tabIcons`);
 * so do they wherever they would leave the name less than its first ten
 * characters (`readableIdentity`), as beside the pane switcher glyph (#1846).
 */
/** Characters of the name the bar keeps readable, its ellipsis included. */
const NAME_CHARACTERS = 11;

/** A shown view label's gap to its icon; 0 while the label is hidden. */
function labelGap(label: HTMLElement) {
  return label.offsetWidth
    ? parseFloat(getComputedStyle(label.parentElement!).columnGap) || 0
    : 0;
}

/** The width the view labels take now, with their gaps, unrounded. */
function shownLabelsWidth(head: HTMLElement) {
  return [
    ...head.querySelectorAll<HTMLElement>(".workspace-inspector-tab-label"),
  ].reduce(
    (width, label) =>
      label.offsetWidth
        ? width + label.getBoundingClientRect().width + labelGap(label)
        : width,
    0,
  );
}

/**
 * The identity's width with a readable name (owner report 12-17): its icon,
 * the pane switcher glyph and their gaps as laid out, plus the whole name or
 * its first ten characters and an ellipsis, whichever is shorter; never less
 * than `least`, what the bar kept before (120px beside the views, 72px
 * beside Back to chat). The name's own width is its unclipped
 * text width at the bar's font, so the Town skin's wider letters count.
 */
function readableIdentity(identity: HTMLElement, least = 120) {
  const name = identity.querySelector<HTMLElement>(
    ".workspace-inspector-checkout",
  );
  const characters = name?.textContent?.length ?? 0;
  if (!name || !characters) return least;
  const full = name.scrollWidth;
  const readable = Math.min(
    full,
    Math.ceil((full / characters) * NAME_CHARACTERS),
  );
  // What stands before the name keeps its columns however squeezed the
  // identity is; its right edge has no padding.
  const before =
    name.getBoundingClientRect().left - identity.getBoundingClientRect().left;
  return Math.max(least, Math.ceil(before) + readable);
}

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
  // Whether the bar has room for Back to chat, its width with its gap, and
  // whether the pane switcher glyph still shows beside it.
  const [back, setBack] = useState({ room: true, space: 48, glyph: true });
  // The view menu's and the glyph's widths, last measured while shown.
  const menuWidth = useRef(56);
  const glyphSpace = useRef(0);
  // The view labels' width with their gaps, last measured while shown. They
  // show from 640px (WorkspaceInspectorHost.css) and are left out of
  // barNeeds, so they could squeeze the name (to one letter, 12-17).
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
  // Where the bar has room for the views but not their labels beside a
  // readable name (and Back to chat, when shown), the tabs show icons only,
  // as below 640px: the labels give way before the name does.
  const tabIcons =
    !viewsInMenu &&
    !!windowControls &&
    hostWidth >= LABELS_FROM &&
    hostWidth < barNeeds + (backInBar ? back.space : 0) + labelsWidth;
  // A phone window shows its views from the header menu at every width.
  const viewMenu = viewsInMenu || (mobile && !!windowControls);

  // While the views are inline, measure what the bar needs: everything but
  // the name, plus the identity's room for a readable name
  // (`readableIdentity`). The Town skin's larger
  // targets need more than 360px. It is a property of the bar's content, so
  // a passing overflow (a zoom, a font still loading) does not stick.
  useLayoutEffect(() => {
    const head = headRef.current;
    if (!windowControls || viewsInMenu || !head || hostWidth <= 0) return;
    const identity = head.querySelector<HTMLElement>(IDENTITY);
    if (!identity) return;
    // The bar needs its other controls, the gaps and padding, and the
    // identity with a readable name. View labels show only at 640px and wider, so they are left
    // out; otherwise a window that narrows keeps a wide need. Back to chat
    // is added separately (back.space).
    const style = getComputedStyle(head);
    const shown = [...head.children].filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement &&
        child.offsetWidth > 0 &&
        !child.classList.contains(BACK_TO_CHAT),
    );
    const labels = [
      ...head.querySelectorAll<HTMLElement>(".workspace-inspector-tab-label"),
    ].reduce((width, label) => width + label.offsetWidth + labelGap(label), 0);
    // The labels' own count is exact: rounded widths could leave the name a
    // fraction short of 120px.
    const shownLabels = Math.ceil(shownLabelsWidth(head));
    const needs = Math.max(
      360,
      Math.ceil(
        shown.reduce(
          (width, child) =>
            child === identity ? width : width + child.offsetWidth,
          0,
        ) -
          labels +
          readableIdentity(identity) +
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

  // Back to chat's room: the bar with its views folded into the view menu
  // must still leave the identity its readable name beside it
  // (`readableIdentity`). The views give way to Back to chat, so they count
  // at the menu's width wherever they are now, and the decision does not
  // depend on where they are: the two never take turns.
  useLayoutEffect(() => {
    const head = headRef.current;
    if (!windowControls || !head || hostWidth <= 0) return;
    const identity = head.querySelector<HTMLElement>(IDENTITY);
    if (!identity) return;
    const style = getComputedStyle(head);
    const gap = parseFloat(style.columnGap) || 0;
    const button = head.querySelector<HTMLElement>(`.${BACK_TO_CHAT}`);
    // The view menu sits in the tabs' frame on a wide bar and stands alone
    // in a phone's header.
    const select = head.querySelector<HTMLElement>(VIEW_SELECT);
    const menu = select?.closest<HTMLElement>(`.${VIEWS}`) ?? select;
    if (menu?.offsetWidth) menuWidth.current = menu.offsetWidth;
    const others = [...head.children].filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement &&
        child !== identity &&
        child !== button &&
        child !== menu &&
        !child.classList.contains(VIEWS) &&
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
        (sum, child) => sum + Math.max(child.offsetWidth, child.scrollWidth),
        0,
      ) -
      menuWidth.current -
      gap * (others.length + 1) -
      readableIdentity(identity, 72);
    // A phone's Terminal also switches panes from its pane strip, so there
    // the pane switcher glyph gives way to Back to chat first. It counts at its last
    // width whether it shows or not, so the two never take turns.
    const glyph = identity.querySelector<HTMLElement>(PANE_GLYPH);
    if (glyph?.offsetWidth)
      glyphSpace.current =
        glyph.offsetWidth +
        (parseFloat(getComputedStyle(identity).columnGap) || 0);
    const bare = room + (glyph?.offsetWidth ? glyphSpace.current : 0);
    const need = width + gap;
    const next =
      bare - (glyph ? glyphSpace.current : 0) >= need
        ? { room: true, glyph: true }
        : mobile && view === "terminal" && backWanted && glyph && bare >= need
          ? { room: true, glyph: false }
          : { room: false, glyph: true };
    if (
      next.room !== back.room ||
      next.glyph !== back.glyph ||
      Math.abs(need - back.space) > 1
    )
      setBack({ ...next, space: need });
  }, [
    windowControls,
    viewMenu,
    hostWidth,
    barNeeds,
    back,
    view,
    mobile,
    backWanted,
    headRef,
  ]);

  return {
    crowded,
    viewsInMenu,
    viewMenu,
    backRoom: back.room,
    // The bar's own attributes: labels hidden (WorkspaceInspectorHost.css)
    // and, only while Back to chat shows, the glyph that gave way to it
    // (InspectorPaneMap.css).
    barData: {
      "data-tab-icons": tabIcons ? "" : undefined,
      "data-pane-map-hidden": backWanted && !back.glyph ? "" : undefined,
    },
  };
}
