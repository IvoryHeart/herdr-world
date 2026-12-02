import {
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  USAGE_WORK,
  usageHarnessName,
  usagePaceShort,
  usageRoleLabel,
  usageRunForPane,
  usageRunList,
  usageTime,
  type UsageRunRow,
} from "../../../../shared/usageDerived";
import { clock } from "../../clock";
import type { OfficeAgent, OfficeRoom } from "../officeProjectionTypes";
import type { UsageReadState } from "../usage/usageStore";
import { createTownLookResolver, usePublishedLooks } from "./townAppearance";
import { townCloseupFrame } from "./townCloseup";
import {
  TownInPlaceContext,
  useTownInPlace,
  type TownInPlaceControl,
  type TownInPlaceLayer,
  type TownInPlacePlace,
} from "./TownInPlaceLayer";
import { townInPlaceUpper, type TownBox } from "./townInPlace";
import type { TownLayout } from "./townLayout";
import { townFuelClock } from "./townLimits";
import {
  TOWN_DOME_AGENTS,
  TOWN_SKY_GROUP_LABEL,
  TOWN_SKY_GROUPS,
  townDomeFixtures,
  townDomeGauges,
  townDomeSpots,
  townObservatoryInsideShape,
  townSky,
  townSkyAreas,
  townSkyGroupOf,
  skyCount,
  townSkyline,
  townStarLabelled,
  townStarTitle,
  type TownDomeGauge,
  type TownSky,
  type TownSkyGroup,
  type TownSkyNames,
  type TownStar,
} from "./townObservatoryInsideModel";
import {
  paintDomeGauge,
  paintDomePlate,
  paintDomeRoom,
  paintPlanetarium,
  townDomeHarnessColour,
} from "./townObservatoryInsidePaint";
import { townObservatoryWorking } from "./townObservatoryModel";
import { townPlaceBoxes } from "./townPlaces";
import type { TownLook } from "./townSprites";
import {
  BudgetCard,
  cellText,
  GroupCard,
  ReadCard,
  RolesCard,
  RunCard,
  TableCard,
  townStarColour,
  WORK_COLOUR,
} from "./TownObservatoryCards";
import "./townObservatoryInside.css";

/**
 * The observatory inside (change town-observatory-inside): it opens in place
 * (TownInPlaceLayer.tsx) at the dome, a gauge per harness with its agents at
 * work, and grows into the sky chart, the week's runs as stars. Every fact
 * comes from the one usage read and World's agents and rooms; this file
 * places and words them, and writes nothing.
 */

/** Every few stars twinkle, by a fixed pick of their key. */
const twinkles = (key: string) => {
  let h = 0;
  for (let i = 0; i < key.length; i += 1) h = (h * 31 + key.charCodeAt(i)) | 0;
  return Math.abs(h) % 4 === 0;
};

type TownObservatoryInsideInput = {
  layout: TownLayout;
  agents: ReadonlyMap<string, OfficeAgent>;
  rooms: ReadonlyMap<string, OfficeRoom>;
  state: UsageReadState;
  now: number;
  /** The sky chart's open grouping (the second level's target). */
  target: string | null;
  skyline: string | null;
  setSkyline(harness: string | null): void;
  lookOf(agent: OfficeAgent): TownLook;
};

/** Town's names for what a run belongs to: World's agents and rooms. */
function townSkyNames(
  agents: ReadonlyMap<string, OfficeAgent>,
  rooms: ReadonlyMap<string, OfficeRoom>,
): TownSkyNames {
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

const at = (b: TownBox, origin: TownBox): CSSProperties => ({
  left: b.x0 - origin.x0,
  top: b.y0 - origin.y0,
  width: b.x1 - b.x0,
  height: b.y1 - b.y0,
});

function gaugeSpoken(gauge: TownDomeGauge, now: number) {
  if (gauge.covered) return `${gauge.name}: no reading. ${gauge.why}`;
  const [five, week] = gauge.rings;
  const pace = five.pace ? `. ${usagePaceShort(five.pace, now)}` : "";
  return `${gauge.name}: 5 h ${cellText(five)}, week ${cellText(week)}${pace}${gauge.stale ? ". Out of date" : ""}`;
}

/** @internal The observatory as a place that opens in place. */
/**
 * The plaque's second line: the week's tokens over its runs, the tokens
 * World could not read left out by name, never counted as zero.
 */
function weekLine(runs: readonly UsageRunRow[]) {
  if (!runs.length) return null;
  const known = runs.filter((row) => row.total_tokens.value !== null);
  const tokens = known.reduce((sum, row) => sum + row.total_tokens.value!, 0);
  const count = `${runs.length} run${runs.length === 1 ? "" : "s"}`;
  if (!known.length) return `${count} this week, tokens unknown`;
  return known.length === runs.length
    ? `${skyCount(tokens)} tokens over ${count} this week`
    : `${skyCount(tokens)} tokens read over ${count} this week`;
}

/** @internal The observatory as a place that opens in place. */
export function townObservatoryPlace(
  input: TownObservatoryInsideInput,
): TownInPlacePlace {
  const { layout, agents, rooms, state, now } = input;
  const house = townPlaceBoxes(layout).find(
    ([key]) => key === "observatory",
  )![1];
  const shape = townObservatoryInsideShape(house);
  const wall = shape.wall!;
  const upper = townInPlaceUpper(shape)!;
  const data = state.status === "ready" ? state.data : null;
  const working = townObservatoryWorking(agents.values());
  const gauges = data ? townDomeGauges(data, working, now) : [];
  const spots = townDomeSpots(shape, gauges.length);
  const fixtures = townDomeFixtures(shape);
  const runs = data ? usageRunList(data.rows) : [];
  const names = townSkyNames(agents, rooms);
  const atWork = [...agents.values()].filter(
    (agent) => agent.semanticStatus === "working" && agent.harness,
  );
  const runOf = (agent: OfficeAgent) =>
    usageRunForPane(runs, {
      connectionId: agent.currentPaneRef.connectionId,
      generation: agent.currentPaneRef.generation,
      paneId: agent.currentPaneRef.nativeId,
    });
  const standing = gauges.map((gauge) =>
    atWork.filter((agent) => agent.harness === gauge.harness),
  );
  const waiting =
    state.status === "failed"
      ? "Usage unavailable"
      : !data
        ? "Reading usage…"
        : gauges.length
          ? null
          : "No harness at work and no budget reading yet";

  const runCard = (row: UsageRunRow) => ({
    title: townStarTitle({ row } as TownStar),
    body: <RunCard row={row} names={names} data={data!} />,
  });

  const level1: TownInPlaceControl[] = [
    {
      id: "telescope",
      label: "Open the sky chart",
      box: fixtures.telescope,
      up: { target: null },
      tab: false,
    },
  ];
  gauges.forEach((gauge, index) => {
    const spot = spots[index]!;
    const card = {
      title: `${gauge.name} budget`,
      body: (
        <BudgetCard
          gauge={gauge}
          data={data!}
          now={now}
          agents={standing[index]!}
          runOf={runOf}
        />
      ),
    };
    level1.push({
      id: `gauge:${gauge.harness}`,
      label: gaugeSpoken(gauge, now),
      box: spot.gauge,
      card,
    });
    standing[index]!.slice(0, TOWN_DOME_AGENTS).forEach((agent, i) => {
      const feet = spot.feet[i]!;
      const row = runOf(agent);
      level1.push({
        id: `agent:${agent.key}`,
        label: `${agent.displayLabel}, at work: its current run`,
        box: { x0: feet.x - 6, y0: feet.y - 20, x1: feet.x + 6, y1: feet.y },
        card: row
          ? runCard(row)
          : {
              title: agent.displayLabel,
              body: (
                <p>
                  At work on {usageHarnessName(agent.harness!)}. World has read
                  no run for it yet.
                </p>
              ),
            },
      });
    });
    level1.push({
      id: `tag:${gauge.harness}`,
      label: gaugeSpoken(gauge, now),
      box: spot.tag,
      text: <GaugeTag gauge={gauge} now={now} />,
      card,
      tab: false,
    });
  });
  const week = weekLine(runs);
  level1.push({
    id: "sky",
    label: week ? `Open the sky chart: ${week}` : "Open the sky chart",
    box: fixtures.plaque,
    text: (
      <span className="town-dome-plaque">
        <b>Open the sky chart</b>
        {week ? <small>{week}</small> : null}
      </span>
    ),
    up: { target: null },
  });

  const lookFacts = atWork
    .map((agent) => `${agent.key}=${JSON.stringify(input.lookOf(agent))}`)
    .join(",");
  const layers: TownInPlaceLayer[] = [
    {
      id: "dome",
      level: 1,
      box: wall,
      facts: "room",
      paint: (context) =>
        paintDomeRoom(context, { x0: wall.x0, y0: wall.y0 }, fixtures),
    },
    {
      id: "gauges",
      level: 1,
      box: wall,
      facts: JSON.stringify(
        gauges.map((g, i) => [
          spots[i]!.gauge,
          g.harness,
          g.covered,
          g.stale,
          g.rings.map((r) => [r.cell, r.tone, r.even]),
        ]),
      ),
      paint(context) {
        gauges.forEach((gauge, index) => {
          const spot = spots[index]!;
          context.save();
          if (gauge.stale) context.globalAlpha = 0.45;
          paintDomePlate(context, spot.plate);
          paintDomeGauge(context, spot.gauge, gauge, spot.feet[0]!.y - 1);
          context.restore();
        });
      },
    },
    {
      id: "agents",
      level: 1,
      box: wall,
      facts: `${spots.map((s) => s.gauge.x0).join(",")}|${standing.map((s) => s.map((a) => a.key).join("+")).join("/")}|${lookFacts}`,
      paint(context) {
        standing.forEach((list, index) =>
          list.slice(0, TOWN_DOME_AGENTS).forEach((agent, i) => {
            const feet = spots[index]!.feet[i]!;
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
          }),
        );
      },
    },
    {
      id: "readouts",
      level: 1,
      box: wall,
      facts: "",
      vector: (
        <DomeReadouts
          wall={wall}
          picture={fixtures.picture}
          gauges={gauges}
          spots={spots}
          standing={standing}
          waiting={waiting}
        />
      ),
    },
  ];

  // The second level: the sky chart.
  const skies = new Map<TownSkyGroup, TownSky | null>();
  const skyOf = (target: string | null) => {
    const g = townSkyGroupOf(target);
    if (!skies.has(g)) skies.set(g, data ? townSky(data, g, names) : null);
    return skies.get(g)!;
  };
  const areas = townSkyAreas(upper);
  const skylineHarnesses = data
    ? [
        ...new Set(
          (data.runs?.at_once.hours ?? []).flatMap((h) =>
            Object.keys(h.harnesses),
          ),
        ),
      ].sort()
    : [];
  const skyline = data ? townSkyline(data, input.skyline) : [];
  layers.push(
    {
      id: "planetarium",
      level: 2,
      box: upper,
      facts: "planetarium",
      paint: (context) => paintPlanetarium(context, upper, areas.disc),
    },
    {
      id: "sky",
      level: 2,
      box: upper,
      facts: "",
      vector: (
        <SkySvg
          upper={upper}
          areas={areas}
          sky={skyOf(input.target)}
          skyline={skyline}
          waiting={
            state.status === "failed"
              ? "Usage unavailable"
              : data
                ? null
                : "Reading usage…"
          }
        />
      ),
    },
  );

  // The chart's buttons are chips that keep one size on screen: a row of
  // them hangs from one point (`anchor`), laid out in screen pixels.
  const disc = areas.disc;
  const toolbar = { x: disc.cx, y: upper.y0 + 1 };
  const below = { y: disc.base + 16 };
  const level2 = (target: string | null): TownInPlaceControl[] => {
    const sky = skyOf(target);
    const current = townSkyGroupOf(target);
    const point = (x: number, y: number): TownBox => ({
      x0: x,
      y0: y,
      x1: x + 1,
      y1: y + 1,
    });
    const groups = TOWN_SKY_GROUPS.map((g) => TOWN_SKY_GROUP_LABEL[g]);
    const cards: [string, string, ReactNode][] = data
      ? [
          ["table", "Table", <TableCard key="t" sky={sky!} data={data} />],
          ["roles", "By role", <RolesCard key="r" data={data} />],
          ["read", "What World can read", <ReadCard key="w" data={data} />],
        ]
      : [];
    const bar = chipRow(
      [
        { text: "Stars by", label: true },
        ...groups.map((text) => ({ text })),
        { text: "", gap: true },
        ...cards.map(([, title]) => ({ text: title })),
      ],
      "centre",
    );
    const chips = bar.slice(1).filter((chip) => !chip.gap);
    const controls: TownInPlaceControl[] = TOWN_SKY_GROUPS.map((g, i) => ({
      id: `by:${g}`,
      label: `Stars by ${TOWN_SKY_GROUP_LABEL[g]}`,
      box: point(toolbar.x, toolbar.y),
      text: (
        <>
          {i === 0 ? <ChipBar row={bar} /> : null}
          <Chip at={chips[i]!} />
        </>
      ),
      up: { target: g === "day" ? null : g },
      pressed: g === current,
    }));
    cards.forEach(([id, title, body], i) =>
      controls.push({
        id,
        label: title,
        box: point(toolbar.x, toolbar.y),
        text: <Chip at={chips[groups.length + i]!} />,
        card: { title, body },
      }),
    );
    const switches = [null, ...skylineHarnesses];
    const runs = chipRow(
      [
        { text: "Runs at once · last 24 h", label: true },
        ...switches.map((h) => ({ text: h ? usageHarnessName(h) : "All" })),
      ],
      "end",
    );
    switches.forEach((harness, i) =>
      controls.push({
        id: `skyline:${harness ?? "all"}`,
        label: `Runs at once: ${harness ? usageHarnessName(harness) : "every harness"}`,
        box: point(shape.box.x0 - 4, below.y),
        text: (
          <>
            {i === 0 ? <ChipBar row={runs} /> : null}
            <Chip at={runs[i + 1]!} />
          </>
        ),
        run: () => input.setSkyline(harness),
        pressed: input.skyline === harness,
      }),
    );
    controls.push({
      id: "dome",
      label: "Back to the dome",
      box: point(shape.box.x1 + 4, below.y),
      text: (
        <Chip at={chipRow([{ text: "▼ Back to the dome" }], "start")[0]!} />
      ),
      down: true,
    });
    if (!sky) return controls;
    const stars = areas.stars;
    const sw = stars.x1 - stars.x0;
    const sh = stars.y1 - stars.y0;
    // Past seven groups a label keeps only its name so the two arcs stay
    // legible; the caption stays in the card and the spoken label.
    const crowded = sky.constellations.length > 7;
    for (const c of sky.constellations) {
      const day = current === "day";
      const top = Math.min(...c.stars.map((star) => stars.y1 - star.y * sh));
      const cx = day
        ? stars.x0 + ((c.x0 + c.x1) / 2) * sw
        : stars.x0 +
          (c.stars.reduce((sum, star) => sum + star.x, 0) / c.stars.length) *
            sw;
      controls.push({
        id: `group:${c.key}`,
        label: `${c.label}: ${c.stars.length} run${c.stars.length === 1 ? "" : "s"}, ${c.caption}`,
        box: day
          ? { x0: cx - 1, y0: areas.days, x1: cx + 1, y1: areas.days + 1 }
          : { x0: cx - 1, y0: top - 5, x1: cx + 1, y1: top - 4 },
        text: (
          <>
            <span>{c.label}</span>
            {crowded && !day ? null : <small>{c.caption}</small>}
          </>
        ),
        card: { title: c.label, body: <GroupCard group={c} /> },
      });
    }
    // A day's labels skip a star whose label would sit on one already
    // written; the star keeps its card and its place in the tab order.
    const written: { x: number; y: number }[] = [];
    for (const star of sky.stars) {
      const labelled = townStarLabelled(star);
      const x = stars.x0 + star.x * sw;
      const y = stars.y1 - star.y * sh;
      const room =
        labelled &&
        current === "day" &&
        !written.some(
          (at) =>
            Math.abs(at.x - x) < sw * 0.1 && Math.abs(at.y - y) < sh * 0.06,
        );
      if (room) written.push({ x, y });
      const r = Math.max(2.5, star.r * sh + 1);
      const { run } = star.row;
      controls.push({
        id: `run:${star.key}`,
        label: `${townStarTitle(star)}, ${usageTime(run.first_at)}`,
        box: { x0: x - r, y0: y - r, x1: x + r, y1: y + r },
        text: room
          ? run.live
            ? `${usageRoleLabel(star.role)} · now`
            : [
                run.item.key === "none"
                  ? usageRoleLabel(star.role)
                  : run.item.label,
                skyCount(star.row.total_tokens.value),
              ].join(" · ")
          : undefined,
        card: runCard(star.row),
        ...(labelled ? {} : { tab: false as const }),
      });
    }
    return controls;
  };

  return {
    key: "observatory",
    name: "Observatory",
    shape,
    layers,
    controls: (level, target) => (level === 1 ? level1 : level2(target)),
    steps: (level, target) => {
      if (level === 1) return [{ label: "The dome", level: 1, target: null }];
      const g = townSkyGroupOf(target);
      return [
        { label: "The sky chart", level: 2, target: null },
        ...(g === "day"
          ? []
          : [
              {
                label: `By ${TOWN_SKY_GROUP_LABEL[g]}`,
                level: 2 as const,
                target: g,
              },
            ]),
      ];
    },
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
  enabled,
}: {
  layout: TownLayout;
  agents: ReadonlyMap<string, OfficeAgent>;
  rooms: ReadonlyMap<string, OfficeRoom>;
  state: UsageReadState;
  enabled: boolean;
}) {
  const [skyline, setSkyline] = useState<string | null>(null);
  const target = useOpenSkyTarget();
  const looks = usePublishedLooks();
  const resolveLook = useMemo(() => createTownLookResolver(), []);
  const place = useMemo(
    () =>
      enabled
        ? townObservatoryPlace({
            layout,
            agents,
            rooms,
            state,
            now: clock.now(),
            target,
            skyline,
            setSkyline,
            lookOf: (agent) => resolveLook(agent, agent.key),
          })
        : null,
    // A new publication's looks draw the agents again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      enabled,
      layout,
      agents,
      rooms,
      state,
      target,
      skyline,
      resolveLook,
      looks,
    ],
  );
  return useTownInPlace(place);
}

// ── The dome's text ────────────────────────────────────────────────────

function GaugeTag({ gauge, now }: { gauge: TownDomeGauge; now: number }) {
  const [five, week] = gauge.rings;
  const pace = gauge.stale
    ? "Out of date: pace unknown"
    : five.pace
      ? usagePaceShort(five.pace, now)
      : "Pace unknown";
  return (
    <span
      className="town-dome-tag"
      data-stale={gauge.stale || undefined}
      data-covered={gauge.covered || undefined}
      style={
        { "--harness": townDomeHarnessColour(gauge.harness) } as CSSProperties
      }
    >
      <span className="town-dome-tag-head">
        <b>
          {gauge.name}
          <span className="town-dome-tag-short">
            {" "}
            {gauge.covered
              ? "no reading"
              : five.cell.kind === "used"
                ? `${five.cell.used}%`
                : five.cell.kind === "reached"
                  ? "limit"
                  : "—"}
          </span>
        </b>
        {gauge.atWork ? (
          <span className="town-dome-tag-more">{gauge.atWork} at work</span>
        ) : null}
      </span>
      {gauge.covered ? (
        <>
          <span className="town-dome-tag-more">
            <i>limits</i> no reading
          </span>
          <span className="town-dome-tag-more">{gauge.why}</span>
          <span className="town-dome-tag-short">
            {gauge.atWork} at work · tokens still count
          </span>
        </>
      ) : (
        <>
          <span className="town-dome-tag-more">
            <i>5 h</i> {cellText(five)}
          </span>
          <span className="town-dome-tag-more">
            <i>week</i> {cellText(week)}
          </span>
          <span className="town-dome-tag-pace" data-tone={five.tone}>
            {pace}
          </span>
        </>
      )}
    </span>
  );
}

function DomeReadouts({
  wall,
  picture,
  gauges,
  spots,
  standing,
  waiting,
}: {
  wall: TownBox;
  picture: TownBox;
  gauges: readonly TownDomeGauge[];
  spots: ReturnType<typeof townDomeSpots>;
  standing: readonly (readonly OfficeAgent[])[];
  waiting: string | null;
}) {
  const percent = (cell: TownDomeGauge["rings"][number]["cell"]) =>
    cell.kind === "used"
      ? `${cell.used}%`
      : cell.kind === "reached"
        ? "limit"
        : "—";
  return (
    <div className="town-dome-readouts" aria-hidden="true">
      <span
        className="town-dome-picture"
        style={at({ ...picture, y0: picture.y1 - 6, y1: picture.y1 - 2 }, wall)}
      >
        Lyra
      </span>
      {waiting ? (
        <p className="town-dome-waiting" style={{ top: 130 }}>
          {waiting}
        </p>
      ) : null}
      {gauges.map((gauge, index) => {
        const spot = spots[index]!;
        const size = spot.gauge.x1 - spot.gauge.x0;
        const [five, week] = gauge.rings;
        const more = standing[index]!.length - TOWN_DOME_AGENTS;
        const reset =
          five.cell.kind !== "none" && five.cell.resetsAt !== null
            ? // Within five hours, so the time alone is unambiguous.
              townFuelClock(five.cell.resetsAt)
            : null;
        return (
          <div key={gauge.harness} data-stale={gauge.stale || undefined}>
            <span
              className="town-dome-plate"
              style={{ ...at(spot.plate, wall), fontSize: 3.6 }}
            >
              {gauge.name}
            </span>
            {gauge.covered ? (
              <span
                className="town-dome-bell"
                style={{
                  ...at(
                    {
                      ...spot.gauge,
                      y0: spot.gauge.y0 + size * 0.55,
                      y1: spot.gauge.y0 + size * 0.55 + 4,
                    },
                    wall,
                  ),
                  fontSize: 2.6,
                }}
              >
                no reading
              </span>
            ) : (
              <span
                className="town-dome-dial"
                data-tone={five.tone}
                style={{ ...at(spot.gauge, wall), fontSize: size * 0.062 }}
              >
                <span>5 h</span>
                <strong style={{ fontSize: size * 0.15 }}>
                  {percent(five.cell)}
                </strong>
                <span>wk {percent(week.cell)}</span>
                {gauge.stale ? <span>out of date</span> : null}
              </span>
            )}
            {!gauge.covered && reset ? (
              <span
                className="town-dome-reset"
                style={{
                  left: (spot.gauge.x0 + spot.gauge.x1) / 2 - wall.x0,
                  top: spot.gauge.y1 - wall.y0 - size * 0.1,
                  fontSize: Math.max(2, size * 0.06),
                }}
              >
                ↻ {reset}
              </span>
            ) : null}
            {more > 0 ? (
              <span
                className="town-dome-more"
                style={{
                  left: spot.feet[TOWN_DOME_AGENTS - 1]!.x - wall.x0 + 6,
                  top: spot.feet[0]!.y - wall.y0 - 10,
                }}
              >
                +{more}
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

// ── The sky ────────────────────────────────────────────────────────────

/** The sky chart's open grouping, from Town's in-place state. */
function useOpenSkyTarget() {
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

type TownChartChip = {
  text: string;
  /** Screen pixels from the row's point. */
  x: number;
  w: number;
  label?: boolean;
  gap?: boolean;
};

/**
 * A row of chips laid out in screen pixels from its point: centred on it,
 * starting at it or ending at it. Widths follow the text's length in the
 * chart's pixel font.
 */
function chipRow(
  items: readonly { text: string; label?: boolean; gap?: boolean }[],
  align: "centre" | "start" | "end",
): TownChartChip[] {
  let x = 8;
  const row = items.map((item) => {
    const w = item.gap
      ? 6
      : Math.round(item.text.length * (item.label ? 5.2 : 6.4) + 14);
    const chip = { ...item, x, w };
    x += w + 2;
    return chip;
  });
  const total = x + 6;
  const shift = align === "centre" ? -total / 2 : align === "end" ? -total : 0;
  return row.map((chip) => ({ ...chip, x: chip.x + shift }));
}

/** The panel behind a row of chips, with the row's label. */
function ChipBar({ row }: { row: readonly TownChartChip[] }) {
  const last = row[row.length - 1]!;
  const first = row[0]!;
  return (
    <i
      className="town-chart-bar"
      style={{ left: first.x - 8, width: last.x + last.w - first.x + 16 }}
    >
      {first.label ? (
        <span style={{ left: 8, width: first.w }}>{first.text}</span>
      ) : null}
    </i>
  );
}

function Chip({ at }: { at: TownChartChip }) {
  return (
    <span className="town-chart-chip" style={{ left: at.x, width: at.w }}>
      {at.text}
    </span>
  );
}

function SkySvg({
  upper,
  areas,
  sky,
  skyline,
  waiting,
}: {
  upper: TownBox;
  areas: ReturnType<typeof townSkyAreas>;
  sky: TownSky | null;
  skyline: ReturnType<typeof townSkyline>;
  waiting: string | null;
}) {
  const w = upper.x1 - upper.x0;
  const h = upper.y1 - upper.y0;
  const s = {
    x0: areas.stars.x0 - upper.x0,
    y0: areas.stars.y0 - upper.y0,
    x1: areas.stars.x1 - upper.x0,
    y1: areas.stars.y1 - upper.y0,
  };
  const sw = s.x1 - s.x0;
  const sh = s.y1 - s.y0;
  const k = {
    x0: areas.skyline.x0 - upper.x0,
    y0: areas.skyline.y0 - upper.y0,
    x1: areas.skyline.x1 - upper.x0,
    y1: areas.skyline.y1 - upper.y0,
  };
  const px = (star: TownStar) => s.x0 + star.x * sw;
  const py = (star: TownStar) => s.y1 - star.y * sh;
  const byKey = new Map(sky?.stars.map((star) => [star.key, star]));
  const peak = Math.max(
    1,
    ...skyline.map((hour) => hour.building + hour.checking + hour.other),
  );
  const bar = skyline.length ? (k.x1 - k.x0) / skyline.length : 0;
  return (
    <svg
      className="town-chart"
      viewBox={`0 0 ${w} ${h}`}
      aria-hidden="true"
      data-group={sky?.group}
    >
      {waiting ? (
        <text x={w / 2} y={s.y0 + sh / 2} className="town-chart-note">
          {waiting}
        </text>
      ) : null}
      {/* The token scale and the day columns belong to the week by day. */}
      {sky?.group !== "day"
        ? null
        : sky.ticks.map((tick) => (
            <g key={tick.label} className="town-chart-grid">
              <line
                x1={s.x0}
                x2={s.x1}
                y1={s.y1 - tick.y * sh}
                y2={s.y1 - tick.y * sh}
              />
              <text x={s.x0 + 1} y={s.y1 - tick.y * sh - 1}>
                {tick.label}
              </text>
            </g>
          ))}
      {sky?.group !== "day"
        ? null
        : sky.constellations.map((c) => (
            <line
              key={c.key}
              className="town-chart-slot"
              x1={s.x0 + c.x0 * sw}
              x2={s.x0 + c.x0 * sw}
              y1={s.y0}
              y2={s.y1}
            />
          ))}
      {sky && !sky.stars.length ? (
        <text x={w / 2} y={s.y0 + sh / 2} className="town-chart-note">
          No runs this week
        </text>
      ) : null}
      {sky?.lines.map((line) => {
        const points = line.keys
          .map((key) => byKey.get(key))
          .filter((star): star is TownStar => !!star);
        return (
          <polyline
            key={line.keys.join(",")}
            className="town-chart-round"
            points={points.map((star) => `${px(star)},${py(star)}`).join(" ")}
          />
        );
      })}
      {sky?.stars.map((star) => {
        const r = Math.max(0.9, star.r * sh);
        const colour = townStarColour(star.role);
        return (
          <g
            key={star.key}
            className="town-star"
            data-run={star.key}
            data-live={star.live || undefined}
            data-twinkle={twinkles(star.key) || undefined}
          >
            {star.hollow ? (
              <circle
                cx={px(star)}
                cy={py(star)}
                r={r}
                fill="none"
                stroke={colour}
                strokeWidth={0.5}
              />
            ) : (
              <circle cx={px(star)} cy={py(star)} r={r} fill={colour} />
            )}
            {star.ringed ? (
              <circle
                className="town-star-flag"
                cx={px(star)}
                cy={py(star)}
                r={r + 1.6}
              />
            ) : null}
            {star.live ? (
              <circle
                className="town-star-live"
                cx={px(star)}
                cy={py(star)}
                r={r + 2.6}
                stroke={colour}
              />
            ) : null}
          </g>
        );
      })}
      <g className="town-chartline" data-hours={skyline.length}>
        <line
          className="town-chart-grid-base"
          x1={k.x0}
          x2={k.x1}
          y1={k.y1}
          y2={k.y1}
        />
        {skyline.map((hour, i) => {
          let y = k.y1;
          return (
            <g key={hour.start}>
              {USAGE_WORK.map((work) => {
                const count = hour[work];
                if (!count) return null;
                const height = (count / peak) * (k.y1 - k.y0 - 6);
                y -= height;
                return (
                  <rect
                    key={work}
                    x={k.x0 + i * bar + 0.3}
                    y={y}
                    width={Math.max(0.4, bar - 0.6)}
                    height={height}
                    fill={WORK_COLOUR[work]}
                  />
                );
              })}
            </g>
          );
        })}
        <text x={k.x0} y={k.y0 + 3}>
          −24 h
        </text>
        <text x={(k.x0 + k.x1) / 2} y={k.y0 + 3}>
          −12 h
        </text>
        <text x={k.x1} y={k.y0 + 3}>
          now
        </text>
      </g>
    </svg>
  );
}
