import type { TownInPlaceLevel } from "./inPlace";

/**
 * The open place every spatial view shares (world-view design D6, D12): its
 * key, level, what each level opened on and the open card. The view on
 * screen keeps it current (TownInPlaceState.share); the next view to show
 * opens the same place at the same level with the same card. Per-browser
 * presentation in this page's memory: never stored, never a World fact.
 */
type SharedOpenPlace = {
  key: string;
  level: TownInPlaceLevel;
  /** What the open level opened on. */
  target: string | null;
  /** What the first level opened on, kept while the second is open. */
  first: string | null;
  card: string | null;
  /** The host whose section is chosen in a view that has sections. */
  host?: string | null;
};

let shared: SharedOpenPlace | null = null;

const same = (a: SharedOpenPlace | null, b: SharedOpenPlace | null) =>
  a === b ||
  (!!a &&
    !!b &&
    a.key === b.key &&
    a.level === b.level &&
    a.target === b.target &&
    a.first === b.first &&
    a.card === b.card &&
    (a.host ?? null) === (b.host ?? null));

export const openPlace = {
  get: () => shared,
  set(next: SharedOpenPlace | null) {
    if (!same(shared, next)) shared = next;
  },
};
