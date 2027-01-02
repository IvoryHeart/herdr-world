import { worldLocalStorage } from "../browserStorage";
import { askLeaves } from "./worldAskTargets";
import { askerName, type WorldAsk } from "./worldAsks";
import { blockedLeaves, type WorldNeedsYou } from "./worldNeedsYou";
import {
  isLiveNode,
  type WorldLeafObject,
  type WorldObject,
} from "./worldObject";

/**
 * What waits on the owner, as one conversation: World's published "needs
 * you" set (`needs_you`: questions agents asked, oldest first, then agents
 * blocked on their own question, oldest first), then finished work not
 * reviewed yet (newest first): done agents and idle ones whose turn ended
 * recently, as Desk's review lane.
 */
export type NeedsYouItem =
  | {
      kind: "result";
      key: string;
      result: import("../../../shared/worldResults").WorldResult;
      leaf: null;
    }
  | { kind: "asks"; key: string; ask: WorldAsk; leaf: WorldLeafObject | null }
  | { kind: "needs"; key: string; leaf: WorldLeafObject }
  | { kind: "done"; key: string; leaf: WorldLeafObject };

/** What an item is called: its agent's World name, else its ask's. */
export const itemName = (item: NeedsYouItem) =>
  item.leaf
    ? item.leaf.name
    : item.kind === "asks"
      ? askerName(item.ask)
      : item.kind === "result"
        ? `Result for ${item.result.receiver}`
        : "";

/** The item key for an agent, so openers can show the window at it. */
export const needsYouLeafKey = (leafId: string) => `leaf:${leafId}`;
export const needsYouAskKey = (askId: string) => `ask:${askId}`;

export function needsYouItems(
  world: Pick<WorldObject, "leaves" | "nodeById">,
  asks: readonly WorldAsk[],
  toReview: (leaf: WorldLeafObject) => boolean,
  published: WorldNeedsYou,
): NeedsYouItem[] {
  const askedBy = askLeaves(asks, world, published);
  const leafOf = (id: string | undefined) => {
    const node = id ? world.nodeById.get(id) : undefined;
    return node && node.kind !== "host" && node.kind !== "space" ? node : null;
  };
  const askById = new Map(asks.map((ask) => [ask.id, ask]));
  const blocked = blockedLeaves(published, world);
  const live = world.leaves.filter(
    (leaf) => leaf.kind === "agent" && isLiveNode(leaf),
  );
  const at = (leaf: WorldLeafObject) => leaf.lastActivityAt ?? 0;
  return [
    ...published.entries.flatMap((entry): NeedsYouItem[] => {
      if (entry.kind === "result")
        return [
          {
            kind: "result",
            key: `result:${entry.result.id}`,
            result: entry.result,
            leaf: null,
          },
        ];
      const ask = entry.kind === "ask" ? askById.get(entry.askId) : undefined;
      return ask
        ? [
            {
              kind: "asks",
              key: needsYouAskKey(ask.id),
              ask,
              leaf: leafOf(askedBy.get(ask.id)),
            },
          ]
        : [];
    }),
    ...blocked.map(
      (leaf): NeedsYouItem => ({
        kind: "needs",
        key: needsYouLeafKey(leaf.id),
        leaf,
      }),
    ),
    ...live
      .filter((leaf) => leaf.status !== "blocked" && toReview(leaf))
      .sort((left, right) => at(right) - at(left))
      .map(
        (leaf): NeedsYouItem => ({
          kind: "done",
          key: needsYouLeafKey(leaf.id),
          leaf,
        }),
      ),
  ];
}

/** The counter: questions and blocked agents; finished work waits below. */
export const needsYouCount = (items: readonly NeedsYouItem[]) =>
  items.filter((item) => item.kind !== "done").length;

/**
 * Whether the top bar carries the Needs you counter. Spaces has none. In Zen
 * the floating view picker carries it (the top bar is hidden). A phone's top
 * bar carries it on root screens outside Zen, so after Exit Zen the counter
 * stays one tap away; an agent window's bar on a phone is a detail screen's.
 */
export function needsYouInTopbar({
  view,
  mobile,
  zen,
  detail,
}: {
  view: string;
  mobile: boolean;
  zen: boolean;
  detail: boolean;
}) {
  return view !== "spaces" && !zen && !(mobile && detail);
}

/**
 * The Needs you tab's shared state: open or closed (remembered per device),
 * the newest opener request, and Town's Outbox opener while Town shows.
 * Every opener request gets a new sequence number, so asking again for the
 * same item still turns the list to that item's page.
 */
export type NeedsYouState = {
  open: boolean;
  request: { itemKey?: string; sequence: number };
  openOutbox: (() => void) | null;
  /**
   * Open as Town's post office window (PlaceWindow, #1170) rather than the
   * tab; closing it returns to the tab as it was (`tabOpen`). Never
   * remembered.
   */
  window?: boolean;
  tabOpen?: boolean;
};

const OPEN_KEY = "needsYou.open.v1";
const listeners = new Set<() => void>();
let state: NeedsYouState | null = null;

const readOpen = () => {
  try {
    return worldLocalStorage.getItem(OPEN_KEY) === "1";
  } catch {
    return false;
  }
};

export const needsYouState = () =>
  (state ??= {
    open: readOpen(),
    request: { sequence: 0 },
    openOutbox: null,
  });

export const subscribeNeedsYou = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

function update(patch: Partial<NeedsYouState>) {
  const previous = needsYouState();
  state = { ...previous, ...patch };
  // Only the tab's own open or closed is remembered, never the window's.
  const tabWas = previous.window ? (previous.tabOpen ?? false) : previous.open;
  if (!state.window && state.open !== tabWas)
    try {
      worldLocalStorage.setItem(OPEN_KEY, state.open ? "1" : "0");
    } catch {
      // Private windows: the tab still opens; it is not remembered.
    }
  listeners.forEach((listener) => listener());
}

/**
 * Openers (the counter, reception, Desk, Board) show the tab at an item;
 * Town's post office (`window`) opens the list in Town's one window.
 */
export function openNeedsYou(
  itemKey?: string,
  options: { window?: boolean } = {},
) {
  const previous = needsYouState();
  const request = { itemKey, sequence: previous.request.sequence + 1 };
  if (options.window)
    update({
      open: true,
      window: true,
      tabOpen: previous.window ? previous.tabOpen : previous.open,
      request,
    });
  else update({ open: true, window: false, request });
}

/** Closes the tab, or the post office's window back to the tab as it was. */
export const closeNeedsYou = () => {
  const previous = needsYouState();
  if (previous.window)
    update({ open: previous.tabOpen ?? false, window: false, tabOpen: false });
  else update({ open: false });
};

export function toggleNeedsYou() {
  if (needsYouState().open) closeNeedsYou();
  else openNeedsYou();
}

/** Town offers its Outbox (saved answers to check) while it shows. */
export function offerNeedsYouOutbox(open: () => void) {
  update({ openOutbox: open });
  return () => {
    if (needsYouState().openOutbox === open) update({ openOutbox: null });
  };
}

/** Tests start from a closed tab. */
export function resetNeedsYouForTest() {
  state = null;
  listeners.clear();
}
