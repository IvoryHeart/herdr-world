import { harnessColour, harnessName } from "../../../../shared/harnessLabels";
import {
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import {
  usageRunForPane,
  usageRunList,
  type UsageRunRow,
} from "../../../../shared/usageDerived";
import { clock } from "../../clock";
import { useMediaQuery } from "../deskMediaQuery";
import type { OfficeAgent, OfficeRoom } from "../officeProjectionTypes";
import {
  type UsageReadState,
  usageAnalyticsStore,
  useUsageAnalytics,
} from "../usage/usageStore";
import { createTownLookResolver, usePublishedLooks } from "./townAppearance";
import { townCloseupFrame } from "./townCloseup";
import {
  TownInPlaceContext,
  TOWN_IN_PLACE_PHONE,
  useTownInPlace,
  type TownInPlaceControl,
  type TownInPlaceLabel,
  type TownInPlaceLayer,
  type TownInPlacePlace,
} from "./TownInPlaceLayer";
import { townInPlaceUpper, type TownBox } from "./townInPlace";
import type { TownLayout } from "./townLayout";
import {
  TOWN_LIMIT_FIGURES,
  townBoardFloor,
  townLimitBoardBoxes,
  townLimitsHall,
  townObservatoryGeometry,
  townObservatoryInsideShape,
  townObservatorySectionRead,
  townWeekDays,
  townWeekGroupOf,
  townWeekPlaque,
  townWeekRows,
  townWeekSeries,
  townWeekValue,
  type TownLimitHarness,
  type TownWeekMeasure,
  type TownWeekNames,
} from "./townObservatoryInsideModel";
import { townObservatoryAtWork } from "./townObservatoryModel";
import { paintDomeRoom } from "./townObservatoryInsidePaint";
import { townPlaceBoxes } from "./townPlaces";
import { TownSectionStrip, type TownSectionNouns } from "./TownSectionStrip";
import {
  townSectionNoted,
  useTownSection,
  type TownSectionModel,
} from "./townSections";
import type { TownLook } from "./townSprites";
import {
  AtWorkCard,
  BudgetCard,
  GroupCard,
  NotUsedCard,
  OtherHarnessCard,
  RunCard,
  RunsCard,
  TableCard,
  townRunTitle,
} from "./TownObservatoryCards";
import {
  harnessStyle,
  LimitBoard,
  OtherBoard,
  Scaled,
  WeekBoard,
  WeekWaiting,
} from "./TownObservatoryBoards";
import "./townObservatoryInside.css";

/**
 * The observatory inside (change town-observatory-inside, v2): it opens in
 * place (TownInPlaceLayer.tsx) on Limits, a board per harness with a limits
 * reading, the Other harnesses board and the agents at work on the floor in
 * front of them, and grows into This week, the week's usage by harness, by
 * day and by what used it. Every fact comes from the one usage read and
 * World's agents and rooms; this file places them (the boards are drawn by
 * TownObservatoryBoards.tsx), and writes nothing. The Tokens / Time at work switch is per-browser presentation.
 */

type TownObservatoryInsideInput = {
  layout: TownLayout;
  agents: ReadonlyMap<string, OfficeAgent>;
  rooms: ReadonlyMap<string, OfficeRoom>;
  state: UsageReadState;
  /** The agents at work World published, by harness (shared/agentStatus.ts). */
  atWork: ReadonlyMap<string, number>;
  now: number;
  /** What used the most's grouping (the second level's target). */
  target: string | null;
  measure: TownWeekMeasure;
  setMeasure(measure: TownWeekMeasure): void;
  lookOf(agent: OfficeAgent): TownLook;
  phone?: boolean;
  /**
   * The open host's section when World publishes more than one
   * (towns-per-host 3.2): `state` and `atWork` are then that host's own
   * read, only its agents stand, and its strip sits in the slot. The sign
   * stays.
   */
  sections?: TownSectionModel;
};

/** Town's names for what a run belongs to: World's agents and rooms. */
function townWeekNames(
  agents: ReadonlyMap<string, OfficeAgent>,
  rooms: ReadonlyMap<string, OfficeRoom>,
): TownWeekNames {
  const byId = new Map<string, OfficeAgent>();
  const byPane = new Map<string, OfficeAgent>();
  for (const agent of agents.values()) {
    if (agent.agentId) byId.set(agent.agentId, agent);
    const pane = agent.currentPaneRef;
    byPane.set(`${pane.connectionId}:${pane.nativeId}`, agent);
  }
  const byRoom = new Map<string, OfficeRoom>();
  for (const room of rooms.values())
    byRoom.set(
      `${room.workspaceRef.connectionId}:${room.workspaceRef.nativeId}`,
      room,
    );
  return {
    agent(id) {
      if (!id) return null;
      const agent =
        (id.agent_id ? byId.get(id.agent_id) : undefined) ??
        (id.pane_id ? byPane.get(`${id.connection_id}:${id.pane_id}`) : null);
      return agent?.displayLabel ?? null;
    },
    room(id) {
      if (!id?.workspace_id) return null;
      return (
        byRoom.get(`${id.connection_id}:${id.workspace_id}`)?.displayLabel ??
        null
      );
    },
  };
}

/** @internal The observatory as a place that opens in place. */
export function townObservatoryPlace(
  input: TownObservatoryInsideInput,
): TownInPlacePlace {
  const { layout, agents, rooms, state, atWork, now } = input;
  const phone = !!input.phone;
  const house = townPlaceBoxes(layout).find(
    ([key]) => key === "observatory",
  )![1];
  const shape = townObservatoryInsideShape(house, phone);
  const g = townObservatoryGeometry(house, phone);
  const upper = townInPlaceUpper(shape)!;
  const data = state.status === "ready" ? state.data : null;
  const many = (input.sections?.sections.length ?? 0) > 1;
  const one =
    input.sections?.sections.length === 1 ? input.sections.open : null;
  const sectionData = data
    ? townObservatorySectionRead(
        data,
        many ? (input.sections?.open?.connections ?? []) : null,
      )
    : null;
  const names = townWeekNames(agents, rooms);
  const runs = data ? usageRunList(data.rows) : [];
  const rowOf = new Map(runs.map((row) => [row.key, row]));
  const runOf = (agent: OfficeAgent) =>
    usageRunForPane(runs, {
      connectionId: agent.currentPaneRef.connectionId,
      generation: agent.currentPaneRef.generation,
      paneId: agent.currentPaneRef.nativeId,
    });
  const runCard = (row: UsageRunRow) => ({
    title: townRunTitle(row),
    body: <RunCard row={row} names={names} data={data!} />,
  });

  // ── Limits ──────────────────────────────────────────────────────────
  // World counts who is at work; Town stands the ones it shows, by the
  // status and harness World published for them.
  // In one host's section, only the agents on its connections stand.
  const onHost = many ? new Set(input.sections?.open?.connections ?? []) : null;
  const standing = new Map<string, OfficeAgent[]>();
  for (const agent of agents.values())
    if (
      agent.semanticStatus === "working" &&
      agent.harness &&
      (!onHost || onHost.has(agent.currentPaneRef.connectionId))
    )
      standing.set(agent.harness, [
        ...(standing.get(agent.harness) ?? []),
        agent,
      ]);
  const hall = sectionData
    ? townLimitsHall(sectionData, atWork, standing, now, phone)
    : null;
  const boards: {
    key: string;
    box: TownBox;
    harness: TownLimitHarness<OfficeAgent> | null;
    agents: OfficeAgent[];
  }[] = [];
  if (hall) {
    const count = hall.full.length + (hall.other ? 1 : 0);
    const boxes = townLimitBoardBoxes(g, count);
    hall.full.forEach((h, i) =>
      boards.push({
        key: h.harness,
        box: boxes[i]!,
        harness: h,
        agents: h.agents,
      }),
    );
    if (hall.other)
      boards.push({
        key: "other",
        box: boxes[count - 1]!,
        harness: null,
        agents: hall.other.flatMap((h) => h.agents),
      });
  }
  const figures = phone ? TOWN_LIMIT_FIGURES.phone : TOWN_LIMIT_FIGURES.desktop;
  const floors = boards.map((board, i) => {
    const shown = Math.min(board.agents.length, figures);
    return townBoardFloor(
      g,
      board.box,
      i,
      boards.length,
      shown,
      board.agents.length > shown,
    );
  });
  // A card opens beside its board, over the last one so it stays on screen.
  const cardAt = (box: TownBox, last: boolean) =>
    last ? { x0: box.x0, y0: box.y0, x1: box.x0 + 2, y1: box.y1 } : box;
  const waiting =
    state.status === "failed"
      ? "Usage unavailable"
      : !data
        ? "Reading usage…"
        : boards.length
          ? null
          : "No harness at work, no limits reading and no runs this week yet";

  const level1Labels: TownInPlaceLabel[] = [];
  const level1: TownInPlaceControl[] = [];
  boards.forEach((board, i) => {
    const last = i === boards.length - 1;
    const at = cardAt(board.box, last);
    level1Labels.push({
      id: `board:${board.key}`,
      box: board.box,
      content: (
        <Scaled
          box={board.box}
          scale={g.scale}
          className="town-limit-board"
          style={harnessStyle(board.harness?.colour ?? null)}
        >
          {board.harness ? (
            <LimitBoard harness={board.harness} />
          ) : (
            <OtherBoard rows={hall!.other!} unused={hall!.unused} />
          )}
        </Scaled>
      ),
    });
    const listCard = {
      title: board.harness
        ? `${board.harness.name}: at work`
        : "Other harnesses: at work",
      body: <AtWorkCard agents={board.agents} runOf={runOf} />,
    };
    level1.push({
      id: `atwork:${board.key}`,
      label: listCard.title,
      box: board.box,
      cardAt: at,
      card: listCard,
      pinned: true,
    });
    if (board.harness)
      level1.push({
        id: `limits:${board.key}`,
        label: `${board.harness.name} limits`,
        box: board.box,
        cardAt: at,
        card: {
          title: `${board.harness.name} limits`,
          body: (
            <BudgetCard
              harness={board.harness}
              data={data!}
              now={now}
              runOf={runOf}
            />
          ),
        },
        pinned: true,
      });
    else
      for (const h of hall!.other!)
        level1.push({
          id: `other:${h.harness}`,
          label: h.name,
          box: board.box,
          cardAt: at,
          card: {
            title: h.name,
            body: <OtherHarnessCard harness={h} runOf={runOf} />,
          },
          pinned: true,
        });
    const floor = floors[i]!;
    // Every agent at work has its card: a figure's opens from it, the rest
    // from the list ("+N more", "N at work ›"), pinned beside the board.
    board.agents.forEach((agent, n) => {
      const feet = floor.feet[n];
      const row = runOf(agent);
      level1.push({
        id: `agent:${agent.key}`,
        label: `${agent.displayLabel}, at work on ${harnessName(agent.harness!)}: its current run`,
        ...(feet
          ? {
              box: {
                x0: feet.x - 6,
                y0: feet.y - 20,
                x1: feet.x + 6,
                y1: feet.y,
              },
            }
          : { box: board.box, cardAt: at, pinned: true as const }),
        card: row
          ? runCard(row)
          : {
              title: agent.displayLabel,
              body: (
                <p>
                  At work on {harnessName(agent.harness!)}. World has read no
                  run for it yet.
                </p>
              ),
            },
      });
    });
    if (floor.plate) {
      const more = board.agents.length - floor.feet.length;
      level1.push({
        id: `more:${board.key}`,
        label: `${more} more at work`,
        box: floor.plate,
        content: <span className="town-limit-more">+{more} more</span>,
        card: listCard,
        cardAt: at,
      });
    }
  });
  // The full list with the harnesses not used ("N not used this week ›"):
  // each used harness in it opens its own card.
  if (hall?.unused.length)
    level1.push({
      id: "notused",
      label: "Harnesses this week",
      box: boards.at(-1)?.box ?? g.wall,
      cardAt: cardAt(boards.at(-1)?.box ?? g.wall, true),
      card: {
        title: "Harnesses this week",
        body: <NotUsedCard hall={hall} />,
      },
      pinned: true,
    });
  const plaque = townWeekPlaque(data);
  level1.push(
    {
      id: "week",
      label: plaque.line
        ? `This week's usage: ${plaque.line}`
        : "This week's usage",
      box: g.plaque,
      content: (
        <Scaled box={g.plaque} scale={g.scale} className="town-week-plaque">
          <b>{phone ? "This week ›" : "This week's usage ›"}</b>
          {plaque.line ? (
            <small>{phone ? plaque.short : plaque.line}</small>
          ) : null}
        </Scaled>
      ),
      up: { target: null },
    },
    {
      // The dome, its telescope and the tower: a press opens This week.
      id: "top",
      label: "Open This week",
      box: g.top,
      up: { target: null },
      tab: false,
    },
  );
  level1Labels.push({
    id: "caption",
    box: g.caption,
    content: (
      <Scaled box={g.caption} scale={g.scale} className="town-limit-caption">
        {waiting ? (
          <span>{waiting}</span>
        ) : phone ? (
          <span>
            Bar: share used · <i className="town-limit-even-key" /> even use ·{" "}
            <em data-tone="bad">red</em> runs out first
          </span>
        ) : (
          <span>
            <b>Will you hit a limit?</b> Bar: share of the limit used ·{" "}
            <i className="town-limit-even-key" /> white line: even use up to the
            reset · <em data-tone="good">green</em> on pace ·{" "}
            <em data-tone="bad">red</em> runs out before the reset
          </span>
        )}
      </Scaled>
    ),
  });

  const looks = boards.flatMap((board, i) =>
    board.agents
      .slice(0, floors[i]!.feet.length)
      .map((agent, n) => ({ agent, feet: floors[i]!.feet[n]! })),
  );
  const corner = { x0: house.x0, y0: shape.wall!.y0 };
  const hallRel = {
    x0: g.hall.x0 - house.x0,
    y0: g.hall.y0 - corner.y0,
    x1: g.hall.x1 - house.x0,
    y1: g.hall.y1 - corner.y0,
  };
  const layers: TownInPlaceLayer[] = [
    {
      id: "hall",
      level: 1,
      box: shape.box,
      facts: `hall:${phone}`,
      paint: (context) =>
        paintDomeRoom(
          context,
          corner,
          { tube: g.tube },
          hallRel,
          g.floor - corner.y0,
        ),
    },
    {
      id: "agents",
      level: 1,
      box: shape.box,
      facts: looks
        .map(
          ({ agent, feet }) =>
            `${feet.x},${feet.y}=${JSON.stringify(input.lookOf(agent))}`,
        )
        .join("|"),
      paint(context) {
        for (const { agent, feet } of looks) {
          const frame = townCloseupFrame(
            input.lookOf(agent),
            "down",
            0,
            "stand",
            false,
          );
          const w = frame.width / 4;
          const h = frame.height / 4;
          context.drawImage(frame, feet.x - w / 2, feet.y - h, w, h);
        }
      },
    },
  ];

  // ── This week ───────────────────────────────────────────────────────
  const group = townWeekGroupOf(input.target);
  const week = data?.runs?.week ?? null;
  const { series, total, notRead } = week
    ? townWeekSeries(week, input.measure)
    : { series: [], total: null, notRead: [] };
  const days = week ? townWeekDays(week, input.measure, series, now) : [];
  const rows = data
    ? townWeekRows(data, group, input.measure, series, names)
    : [];
  // Cards open over the board: a row's over the chart, a day's over the rows.
  const W = upper.x1 - upper.x0;
  const over = (at: number): TownBox => ({
    x0: upper.x0 + W * at - 1,
    y0: upper.y0 + (upper.y1 - upper.y0) * 0.12,
    x1: upper.x0 + W * at,
    y1: upper.y0 + (upper.y1 - upper.y0) * 0.12 + 1,
  });
  const left = over(0.03);
  const right = over(0.5);
  const level2Labels: TownInPlaceLabel[] = [
    {
      id: "this-week",
      box: upper,
      content: (
        <Scaled
          box={upper}
          scale={g.week.scale}
          className="town-week-board"
          style={{ "--week-w": `${g.week.w}px` } as CSSProperties}
        >
          {data && week ? (
            <WeekBoard
              data={data}
              phone={phone}
              measure={input.measure}
              setMeasure={input.setMeasure}
              group={group}
              series={series}
              total={total}
              notRead={notRead}
              days={days}
              rows={rows}
            />
          ) : (
            <WeekWaiting
              text={state.status === "failed" ? "Usage unavailable" : null}
            />
          )}
        </Scaled>
      ),
    },
  ];
  const level2: TownInPlaceControl[] = [];
  if (data) {
    level2.push({
      id: "table",
      label: "Table of every run",
      box: left,
      card: {
        title: "Every run this week",
        body: <TableCard data={data} names={names} />,
      },
      pinned: true,
    });
    const other = series.find((s) => s.key === "other");
    if (other)
      level2.push({
        id: "other-series",
        label: other.name,
        box: right,
        card: {
          title: other.name,
          body: (
            <ul className="town-week-card-list">
              {week!.harnesses
                .filter((h) => other.members.includes(h.harness))
                .map((h) => (
                  <li key={h.harness}>
                    <i
                      className="town-week-dot"
                      // A member keeps its own colour; only the aggregate
                      // Other series is drawn without one (#1690).
                      style={harnessStyle(harnessColour(h.harness))}
                    />
                    {harnessName(h.harness)} ·{" "}
                    {townWeekValue(
                      input.measure === "tokens"
                        ? h.tokens.value
                        : h.time.value,
                      input.measure,
                    )}{" "}
                    · {h.runs} run{h.runs === 1 ? "" : "s"}
                  </li>
                ))}
            </ul>
          ),
        },
        pinned: true,
      });
    for (const day of days)
      level2.push({
        id: `day:${day.day}`,
        label: `${day.label}: ${townWeekValue(day.total.value, input.measure)}`,
        box: right,
        card: {
          title: `${day.label}${day.today ? ", today so far" : ""}`,
          body: (
            <RunsCard
              runKeys={day.runs}
              count={day.count}
              rowOf={rowOf}
              names={names}
              lead={`${townWeekValue(day.total.value, input.measure)} ${input.measure === "tokens" ? "tokens" : "at work"} · ${day.count} run${day.count === 1 ? "" : "s"}`}
            />
          ),
        },
        pinned: true,
      });
    for (const row of rows)
      level2.push({
        id: `group:${row.key}`,
        label: row.label,
        box: left,
        card: {
          title: row.label,
          body: (
            <GroupCard
              row={row}
              measure={input.measure}
              rowOf={rowOf}
              names={names}
            />
          ),
        },
        pinned: true,
      });
    for (const row of runs)
      level2.push({
        id: `run:${row.key}`,
        label: townRunTitle(row),
        box: left,
        card: runCard(row),
        pinned: true,
      });
  }

  return {
    key: "observatory",
    name: "Observatory",
    shape,
    layers,
    controls: (level) => (level === 1 ? level1 : level2),
    // One host has no strip, only its name, unless its section has a
    // note: what World could not read there (its keyring login) or why it
    // shows nothing, so a single-host Observatory still says why.
    ...(many || (one && townSectionNoted(one))
      ? {
          slot: (
            <TownSectionStrip
              model={input.sections!}
              nouns={OBSERVATORY_NOUNS}
            />
          ),
        }
      : {}),
    labels: (level) => (level === 1 ? level1Labels : level2Labels),
    steps: (level, target) =>
      level === 1
        ? [{ label: "Limits", level: 1, target: null }]
        : [{ label: "This week", level: 2, target }],
  };
}

/**
 * The observatory opens in place; null `state` or `enabled` false leaves
 * it out (the testing-only test place holds its key). Returns how its sign
 * opens it.
 */
export function useTownObservatoryInside({
  layout,
  agents,
  rooms,
  state,
  atWork,
  enabled,
}: {
  layout: TownLayout;
  agents: ReadonlyMap<string, OfficeAgent>;
  rooms: ReadonlyMap<string, OfficeRoom>;
  state: UsageReadState;
  atWork: ReadonlyMap<string, number>;
  enabled: boolean;
}) {
  const [measure, setMeasure] = useState<TownWeekMeasure>("tokens");
  const phone = useMediaQuery(TOWN_IN_PLACE_PHONE);
  const target = useOpenWeekTarget();
  const looks = usePublishedLooks();
  const resolveLook = useMemo(() => createTownLookResolver(), []);
  const sections = useTownSection("observatory");
  // One host's section reads that host's usage alone (towns-per-host 3.2):
  // its gauges, budget cards, This week and who is at work. The sign keeps
  // the whole read.
  const host =
    sections.sections.length > 1
      ? (sections.open?.connections.join("\n") ?? "")
      : null;
  const hostStore = useMemo(
    () =>
      host === null
        ? null
        : usageAnalyticsStore("run", "7d", host ? host.split("\n") : []),
    [host],
  );
  const hostState = useUsageAnalytics(
    "run",
    "7d",
    enabled && !!host,
    hostStore ?? undefined,
  );
  const shownState = hostStore
    ? host
      ? hostState
      : ({ status: "loading" } as const)
    : state;
  const hostAtWork = useMemo(
    () =>
      hostStore
        ? townObservatoryAtWork(
            hostState.status === "ready" ? hostState.data.at_work : undefined,
          )
        : null,
    [hostStore, hostState],
  );
  const place = useMemo(
    () =>
      enabled
        ? townObservatoryPlace({
            layout,
            agents,
            rooms,
            state: shownState,
            atWork: hostAtWork ?? atWork,
            now: clock.now(),
            target,
            measure,
            setMeasure,
            lookOf: (agent) => resolveLook(agent, agent.key),
            phone,
            sections,
          })
        : null,
    // A new publication's looks draw the agents again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      enabled,
      layout,
      agents,
      rooms,
      shownState,
      atWork,
      hostAtWork,
      target,
      measure,
      resolveLook,
      looks,
      phone,
      sections,
    ],
  );
  return useTownInPlace(place);
}

const OBSERVATORY_NOUNS: TownSectionNouns = {
  count: (n) => `${n} limit reading${n === 1 ? "" : "s"}`,
  needs: (n) => `${n} need${n === 1 ? "s" : ""} sign-in`,
};

/** This week's open grouping, from Town's in-place state. */
function useOpenWeekTarget() {
  const controller = useContext(TownInPlaceContext);
  const state = controller?.state;
  const read = () => {
    const open = state?.open;
    return open?.place.key === "observatory" && open.level === 2
      ? open.target
      : null;
  };
  return useSyncExternalStore(state?.subscribe ?? noSubscribe, read, read);
}
const noSubscribe = () => () => {};
