/*
 * When a binned agent first shows at its bus stop, in Town and the World
 * view alike: whether it walks there or already stands there. Pure.
 */

/**
 * A waiting rider's walk outside: whether this page saw it indoors (on its
 * way out), and when it went out of its door (ms), or null while it is not
 * out.
 */
export type TownRiderOuting = { indoors: boolean; out: number | null };

/**
 * A rider's outing before a view first draws it. One this page has never
 * shown (binned here a moment ago, or on Board before the view was opened)
 * counts as on its way out, so it walks from its door; one this page
 * already showed outside (the view opened again) stands at its stop.
 */
export function townRiderFirstOuting(shownBefore: boolean): TownRiderOuting {
  return { indoors: !shownBefore, out: null };
}
