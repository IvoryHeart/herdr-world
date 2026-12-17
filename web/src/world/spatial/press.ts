/**
 * Actionability and press rules for every spatial view (Town, the World
 * view): what a press on a desk, agent or pane opens, and that a stale or
 * view-only target never acts. Each view hit-tests its own art and asks
 * these rules what the press means (world-view design D3, D6).
 */

import type {
  HerdrOfficeProjection,
  OfficeAgent,
} from "../herdrOfficeProjection";

/**
 * Cached entities may be inspected as history, never opened as live
 * endpoints. A live herdr-core pane, desk or agent opens too, in World's
 * Inspector (its terminal, or an agent's Chat): World only cannot mark its
 * work reviewed, and that restriction belongs on review controls, never on
 * opening it.
 */
export function townTargetActionable(
  office: HerdrOfficeProjection,
  key: string,
) {
  const target =
    office.paneRoster.find((x) => x.device.key === key)?.device ??
    office.roster.find((x) => x.agent.key === key)?.agent ??
    office.deskRoster.find((x) => x.desk.key === key)?.desk;
  if (!target || target.stale) return false;
  return (
    target.canOpenInSpaces ||
    ("coreChat" in target && Boolean(target.coreChat)) ||
    ("coreOpen" in target && Boolean(target.coreOpen))
  );
}

/**
 * What tapping a desk opens: its one pane, else the pane Herdr reports
 * focused, else an agent there that needs you (waiting, then finished),
 * else the pane most recently active. A desk with more panes than seats and
 * none of those to go by returns null: the chooser lists them. Otherwise the
 * seated agent, else the first pane. The key is an agent's when the pane
 * holds one, else the pane's. The same for Herdr TUI and herdr-core desks.
 *
 * @internal Views press desks through townDeskPress.
 */
export function townDeskOpenKey(
  office: Pick<HerdrOfficeProjection, "deskRoster" | "roster" | "paneRoster">,
  deskKey: string,
): string | null {
  const desk = office.deskRoster.find((x) => x.desk.key === deskKey)?.desk;
  if (!desk) return null;
  const panes = office.paneRoster
    .filter(({ device }) => device.deskKey === deskKey && !device.stale)
    .map(({ device }) => device)
    .sort((a, b) => a.order - b.order);
  const keyOf = (device: (typeof panes)[number]) =>
    device.agentKey ?? device.key;
  if (panes.length === 1 && desk.observedPaneCount <= 1)
    return keyOf(panes[0]!);
  const focused = panes.find((device) => device.focused);
  if (focused) return keyOf(focused);
  const calling = townDeskAgentKey(office, deskKey);
  const callingAgent = calling
    ? office.roster.find((x) => x.agent.key === calling)?.agent
    : undefined;
  if (
    callingAgent &&
    (callingAgent.semanticStatus === "blocked" ||
      callingAgent.semanticStatus === "done")
  )
    return callingAgent.key;
  let latest: (typeof panes)[number] | undefined;
  for (const device of panes)
    if (
      typeof device.lastActivityAt === "number" &&
      (!latest || device.lastActivityAt > (latest.lastActivityAt ?? 0))
    )
      latest = device;
  if (latest) return keyOf(latest);
  if (desk.observedPaneCount > desk.paneDevices.length) return null;
  return calling ?? (panes[0] ? keyOf(panes[0]) : null);
}

const NO_TERMINAL =
  "Nothing to open: this desk has no terminal. Its tab is empty, or its terminal has ended.";

/**
 * This desk's tab holds no terminal: an empty tab, or one whose terminal
 * ended. Every view shows it so (Town's empty desk, the World view's
 * screen) and a press on it says so (`townDeskEmptyReason`).
 */
export function townDeskEnded(
  office: Pick<HerdrOfficeProjection, "deskRoster" | "paneRoster">,
  deskKey: string,
): boolean {
  return townDeskEmptyReason(office, deskKey) === NO_TERMINAL;
}

/**
 * Why a tap on this desk opens nothing, or null when it has something to
 * open or list. A desk whose tab holds no terminal (an empty tab, or one
 * whose terminal ended) says so instead of doing nothing.
 *
 * @internal Views press desks through townDeskPress.
 */
export function townDeskEmptyReason(
  office: Pick<HerdrOfficeProjection, "deskRoster" | "paneRoster">,
  deskKey: string,
): string | null {
  const desk = office.deskRoster.find((x) => x.desk.key === deskKey)?.desk;
  if (!desk) return null;
  const panes = office.paneRoster.filter(
    ({ device }) => device.deskKey === deskKey,
  );
  if (panes.some(({ device }) => !device.stale)) return null;
  if (panes.length > 0)
    return "This desk's terminal can't be reached right now. It opens again once its host is back.";
  if (desk.observedPaneCount > 0) return null;
  return NO_TERMINAL;
}

/**
 * What a press on a desk does, in every spatial view: open the agent or
 * pane `townDeskOpenKey` names, when it may open; list a crowded desk's
 * panes (`choose`); or nothing, with the reason when there is one
 * (`townDeskEmptyReason`).
 */
export type TownDeskPress =
  | { kind: "open"; key: string }
  | { kind: "choose" }
  | { kind: "none"; reason: string | null };

export function townDeskPress(
  office: HerdrOfficeProjection,
  deskKey: string,
): TownDeskPress {
  const key = townDeskOpenKey(office, deskKey);
  if (key !== null)
    return townTargetActionable(office, key)
      ? { kind: "open", key }
      : { kind: "none", reason: null };
  const desk = office.deskRoster.find((x) => x.desk.key === deskKey)?.desk;
  if (
    desk &&
    desk.observedPaneCount > desk.paneDevices.length &&
    townTargetActionable(office, deskKey)
  )
    return { kind: "choose" };
  return { kind: "none", reason: townDeskEmptyReason(office, deskKey) };
}

/**
 * Whether a tap on the desk opens something at once (townDeskOpenKey), so a
 * touch tap opens it rather than the desk's summary card first.
 *
 * @internal
 */
export function townDeskOpensAtOnce(
  office: HerdrOfficeProjection,
  deskKey: string,
) {
  const key = townDeskOpenKey(office, deskKey);
  return key !== null && townTargetActionable(office, key);
}

/**
 * Whether a tap on `deskKey` opens its table's card, with `open` the table
 * whose card is open. Only a table drawn with its nameplate (its room among
 * `shownRooms`), and with no pane a tap opens at once, has a card; a second
 * tap on the same table does what a tap always did.
 */
export function townDeskCardOpens(
  office: HerdrOfficeProjection,
  deskKey: string | null,
  open: string | null,
  roomKey: string | undefined,
  shownRooms: ReadonlySet<string>,
): boolean {
  return (
    deskKey !== null &&
    deskKey !== open &&
    !townDeskOpensAtOnce(office, deskKey) &&
    !!roomKey &&
    shownRooms.has(roomKey)
  );
}

export async function inspectTownTerminal(
  office: HerdrOfficeProjection,
  key: string,
  open: (nodeId: string) => unknown,
  reviewed?: (agent: OfficeAgent) => void,
) {
  if (!townTargetActionable(office, key)) return;
  const device = office.paneRoster.find((x) => x.device.key === key)?.device;
  if (device) {
    await open(device.nodeId);
    return;
  }
  const agent = office.roster.find((x) => x.agent.key === key)?.agent;
  if (agent) {
    await open(agent.nodeId);
    if (agent.semanticStatus === "done") reviewed?.(agent);
    return;
  }
  const desk = office.deskRoster.find((x) => x.desk.key === key)?.desk;
  if (!desk) return;
  const occupant = desk.occupantAgentKey
    ? office.roster.find((x) => x.agent.key === desk.occupantAgentKey)?.agent
    : null;
  const nodeId = occupant?.nodeId ?? desk.terminalSelectionKeys[0];
  if (nodeId) await open(nodeId);
}

/**
 * The peek's Terminal button, in every spatial view: an agent Town only
 * watches opens its terminal as it is; any other goes through
 * `inspectTownTerminal`, so a stale agent never opens and opening a
 * finished one marks its work reviewed (`reviewed`).
 */
export async function openPeekTerminal(
  office: HerdrOfficeProjection,
  agent: OfficeAgent,
  open: (nodeId: string) => unknown,
  reviewed?: (agent: OfficeAgent) => void,
) {
  if (agent.viewOnly?.watch) {
    await open(agent.nodeId);
    return;
  }
  await inspectTownTerminal(office, agent.key, open, reviewed);
}

/**
 * The agent a table stands for: one that needs you (waiting, then finished)
 * even while it is away at reception, else the one seated there.
 */
export function townDeskAgentKey(
  office: Pick<HerdrOfficeProjection, "deskRoster" | "roster">,
  deskKey: string,
) {
  const rank = (agent: OfficeAgent) =>
    agent.semanticStatus === "blocked"
      ? 0
      : agent.semanticStatus === "done"
        ? 1
        : 2;
  const occupant = office.deskRoster.find(({ desk }) => desk.key === deskKey)
    ?.desk.occupantAgentKey;
  let best: OfficeAgent | null = null;
  for (const { agent } of office.roster)
    if (
      agent.deskKey === deskKey &&
      (!best ||
        rank(agent) < rank(best) ||
        (rank(agent) === rank(best) && agent.key === occupant))
    )
      best = agent;
  return best?.key ?? occupant ?? null;
}

/** Another pane at an agent's desk, as its peek lists it. */
export type TownDeskMate = {
  /** Its agent's key, else its pane's: what `openTownDeskMate` opens. */
  key: string;
  label: string;
  /** The agent working in it; null for a shell. */
  agent: OfficeAgent | null;
  /** Whether its terminal may open (`townTargetActionable`). */
  open: boolean;
};

/**
 * Every other pane at an agent's desk (its tab), in tab order, in every
 * spatial view: a desk with several panes is one desk, and its peek lists
 * each of them with its state and its own Open terminal.
 */
export function townDeskMates(
  office: HerdrOfficeProjection,
  agent: OfficeAgent,
): TownDeskMate[] {
  if (!agent.deskKey) return [];
  const agents = new Map(office.roster.map((x) => [x.agent.key, x.agent]));
  return office.paneRoster
    .map(({ device }) => device)
    .filter(
      (device) =>
        device.deskKey === agent.deskKey && device.agentKey !== agent.key,
    )
    .sort((a, b) => a.order - b.order)
    .map((device) => {
      const mate = device.agentKey
        ? (agents.get(device.agentKey) ?? null)
        : null;
      const key = mate?.key ?? device.key;
      return {
        key,
        label: mate?.displayLabel ?? device.displayLabel,
        agent: mate,
        open: townTargetActionable(office, key),
      };
    });
}

/** A desk mate's Open terminal: its agent's as the peek's own, else its pane's. */
export async function openTownDeskMate(
  office: HerdrOfficeProjection,
  key: string,
  open: (nodeId: string) => unknown,
  reviewed?: (agent: OfficeAgent) => void,
) {
  const agent = office.roster.find((x) => x.agent.key === key)?.agent;
  if (agent) await openPeekTerminal(office, agent, open, reviewed);
  else await inspectTownTerminal(office, key, open, reviewed);
}
