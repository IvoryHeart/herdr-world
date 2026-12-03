import { featuresIn } from "../features/FeatureHosts";
import { leaveDefaultOpening, openDefaultView } from "./defaultOpening";

export { leaveDefaultOpening };

/**
 * View features in their order: one with a negative order sits before Town
 * (the World view), the rest after Board. The switcher follows this order.
 */
const viewFeatures = featuresIn("view");
const beforeTown = viewFeatures.filter(({ order }) => order < 0);
const afterBoard = viewFeatures.filter(({ order }) => order >= 0);

export const WORLD_VIEWS = [
  ...beforeTown.map(({ id }) => id),
  "town",
  "board",
  ...afterBoard.map(({ id }) => id),
  "code",
  "spaces",
] as const;
/**
 * Each view's name as a plain string literal: feature ids arrive as
 * widening literals (a mount's `export const id`), which a union of two or
 * more widens to `string` wherever TypeScript infers a mutable type.
 */
export type WorldView = `${(typeof WORLD_VIEWS)[number]}`;

const SPATIAL_VIEWS: ReadonlySet<string> = new Set([
  "town",
  ...viewFeatures.filter(({ spatial }) => spatial).map(({ id }) => id),
]);

/**
 * A spatial view draws World as a place to move around in (Town, and a view
 * feature that declares `spatial: true`). The shell gives it the search
 * slot, selection, Inspector, terminals, the bin's bus and the stage slot,
 * and checks this capability instead of a view's name (world-view D1).
 */
export function isSpatialView(view: string) {
  return SPATIAL_VIEWS.has(view);
}

export const WORLD_VIEW_PATHS = Object.fromEntries(
  WORLD_VIEWS.map((view) => [view, `/${view}`]),
) as Record<WorldView, string>;

/**
 * Retired views and where they now open: Office's successor is Town, and
 * Graph and Tree showed the hierarchy Board now arranges.
 */
const RETIRED_VIEWS: ReadonlyMap<string, WorldView> = new Map([
  ["office", "town"],
  ["graph", "board"],
  ["tree", "board"],
]);

let firstView: WorldView | null = null;

/**
 * The view the root, unknown paths and invalid view values open, decided
 * once per page load so resizing never switches views (world-view D13):
 * the first view feature that claims it (`opensFirst`), else Town.
 */
function defaultWorldView(): WorldView {
  firstView ??=
    (viewFeatures.find((feature) => feature.opensFirst?.())?.id as
      | WorldView
      | undefined) ?? "town";
  return firstView;
}

/** @internal Tests: decide the default view again on next use. */
export function resetDefaultWorldView() {
  firstView = null;
  leaveDefaultOpening();
}

/**
 * A view name, a retired one's successor, or the default view. A Map, not
 * an object, so names like `constructor` or `__proto__` are unknown rather
 * than inherited.
 */
function viewNamed(name: unknown): WorldView {
  if (typeof name !== "string") return defaultWorldView();
  if (WORLD_VIEWS.includes(name as WorldView)) return name as WorldView;
  return RETIRED_VIEWS.get(name) ?? defaultWorldView();
}

export function parseWorldView(value: unknown): WorldView {
  return viewNamed(value);
}

export function worldViewFromPath(pathname: string): WorldView {
  return viewNamed(pathname.replace(/^\//, ""));
}

/** True when the address is not the canonical one for its view (root, retired or unknown). */
export function worldPathNeedsCanonical(pathname: string) {
  return pathname !== WORLD_VIEW_PATHS[worldViewFromPath(pathname)];
}

export function initialView() {
  const view = worldViewFromPath(window.location.pathname);
  const name = window.location.pathname.replace(/^\//, "");
  if (!WORLD_VIEWS.includes(name as WorldView) && !RETIRED_VIEWS.has(name))
    openDefaultView(view);
  return view;
}
