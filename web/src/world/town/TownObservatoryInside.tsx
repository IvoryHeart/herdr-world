import {
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { UsageRunRole } from "../../../../shared/usage";
import type {
  UsageAnalyticsMetrics,
  WorldUsageAnalytics,
} from "../../../../shared/usageAnalytics";
import {
  USAGE_WORK,
  USAGE_WORK_LABEL,
  usageCostText,
  usageCount,
  usageDuration,
  usageFlagText,
  usageHarnessName,
  usageMetricText,
  usagePaceShort,
  usagePaceText,
  usageRoleLabel,
  usageRunForPane,
  usageRunList,
  usageTime,
  type UsageRunRow,
} from "../../../../shared/usageDerived";
import {
  usageReader,
  usageReadsTokens,
} from "../../../../shared/usageHarnesses";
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
import { townLimitSourceName, townResetTime, townSeenAge } from "./townLimits";
import {
  TOWN_DOME_AGENTS,
  TOWN_SKY_GROUP_LABEL,
  TOWN_SKY_GROUPS,
  skyCount,
  townDomeFixtures,
  townDomeGauges,
  townDomeSpots,
  townObservatoryInsideShape,
  townSky,
  townSkyAreas,
  townSkyGroupOf,
  townSkyline,
  townStarLabelled,
  townStarTitle,
  type TownConstellation,
  type TownDomeGauge,
  type TownDomeRing,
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
  paintSkyPlaque,
} from "./townObservatoryInsidePaint";
import { townObservatoryWorking } from "./townObservatoryModel";
import { townPlaceBoxes } from "./townPlaces";
import type { TownLook } from "./townSprites";
import "./townObservatoryInside.css";

/**
 * The observatory inside (change town-observatory-inside): it opens in place
 * (TownInPlaceLayer.tsx) at the dome, a gauge per harness with its agents at
 * work, and grows into the sky chart, the week's runs as stars. Every fact
 * comes from the one usage read and World's agents and rooms; this file
 * places and words them, and writes nothing.
 */

/** A role's star colour; the By role card shows the same as its legend. */
const ROLE_COLOUR: Record<UsageRunRole | "none", string> = {
  worker: "#ffd166",
  fixer: "#ff9f5a",
  reviewer: "#7fd3ff",
  checker: "#8ee6b0",
  scout: "#d7a6ff",
  none: "#b8bcc8",
};
export const townStarColour = (role: UsageRunRole | null) =>
  ROLE_COLOUR[role ?? "none"];
const WORK_COLOUR = {
  building: "#ffb347",
  checking: "#7fd3ff",
  other: "#9aa0b4",
} as const;

/** Every few stars twinkle, by a fixed pick of their key. */
const twinkles = (key: string) => {
  let h = 0;
  for (let i = 0; i < key.length; i += 1) h = (h * 31 + key.charCodeAt(i)) | 0;
  return Math.abs(h) % 4 === 0;
};

export type TownObservatoryInsideInput = {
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
export function townSkyNames(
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
    agent(row) {
      const id = row.identity;
      if (!id) return null;
      const agent =
        (id.agent_id ? byId.get(id.agent_id) : undefined) ??
        (id.pane_id ? byPane.get(`${id.connection_id}:${id.pane_id}`) : null);
      return agent?.displayLabel ?? null;
    },
    room(row) {
      const id = row.identity;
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

function cellText(ring: TownDomeRing) {
  const { cell } = ring;
  if (cell.kind === "none") return "no reading";
  const reset =
    cell.resetsAt === null ? "" : ` · resets ${townResetTime(cell.resetsAt)}`;
  return cell.kind === "reached"
    ? `limit reached${reset}`
    : `${cell.used}% used${reset}`;
}

function gaugeSpoken(gauge: TownDomeGauge, now: number) {
  if (gauge.covered) return `${gauge.name}: no reading. ${gauge.why}`;
  const [five, week] = gauge.rings;
  const pace = five.pace ? `. ${usagePaceShort(five.pace, now)}` : "";
  return `${gauge.name}: 5 h ${cellText(five)}, week ${cellText(week)}${pace}${gauge.stale ? ". Out of date" : ""}`;
}

/** The observatory as a place that opens in place. */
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
  level1.push({
    id: "sky",
    label: "Open the sky chart",
    box: fixtures.plaque,
    text: "Open the sky chart",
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
      paint: (context) => paintDomeRoom(context, wall),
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
        paintSkyPlaque(context, fixtures.plaque);
        gauges.forEach((gauge, index) => {
          const spot = spots[index]!;
          context.save();
          if (gauge.stale) context.globalAlpha = 0.45;
          paintDomePlate(context, spot.plate);
          paintDomeGauge(context, spot.gauge, gauge);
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
      paint: (context) => paintPlanetarium(context, upper),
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

  const level2 = (target: string | null): TownInPlaceControl[] => {
    const sky = skyOf(target);
    const current = townSkyGroupOf(target);
    const controls: TownInPlaceControl[] = TOWN_SKY_GROUPS.map((g, i) => ({
      id: `by:${g}`,
      label: `Stars by ${TOWN_SKY_GROUP_LABEL[g]}`,
      box: {
        x0: upper.x0 + 6,
        y0: upper.y0 + 22 + i * 14,
        x1: upper.x0 + 70,
        y1: upper.y0 + 23 + i * 14,
      },
      text:
        i === 0
          ? `Stars by ${TOWN_SKY_GROUP_LABEL[g]}`
          : TOWN_SKY_GROUP_LABEL[g],
      up: { target: g === "day" ? null : g },
      pressed: g === current,
    }));
    const cards: [string, string, ReactNode][] = data
      ? [
          ["table", "Table", <TableCard key="t" sky={sky!} data={data} />],
          ["roles", "By role", <RolesCard key="r" data={data} />],
          ["read", "What World can read", <ReadCard key="w" data={data} />],
        ]
      : [];
    cards.forEach(([id, title, body], i) =>
      controls.push({
        id,
        label: title,
        box: {
          x0: upper.x1 - 90,
          y0: upper.y0 + 22 + i * 14,
          x1: upper.x1 - 6,
          y1: upper.y0 + 23 + i * 14,
        },
        text: title,
        card: { title, body },
      }),
    );
    [null, ...skylineHarnesses].forEach((harness, i, all) =>
      controls.push({
        id: `skyline:${harness ?? "all"}`,
        label: `Runs at once: ${harness ? usageHarnessName(harness) : "every harness"}`,
        box: {
          x0: upper.x1 - 90 + (i * 84) / all.length,
          y0: upper.y0 + 76,
          x1: upper.x1 - 90 + ((i + 1) * 84) / all.length,
          y1: upper.y0 + 77,
        },
        text: harness ? usageHarnessName(harness) : "All",
        run: () => input.setSkyline(harness),
        pressed: input.skyline === harness,
      }),
    );
    if (!sky) return controls;
    const stars = areas.stars;
    const sw = stars.x1 - stars.x0;
    const sh = stars.y1 - stars.y0;
    for (const c of sky.constellations)
      controls.push({
        id: `group:${c.key}`,
        label: `${c.label}: ${c.stars.length} run${c.stars.length === 1 ? "" : "s"}, ${c.caption}`,
        box: {
          x0: stars.x0 + c.x0 * sw + 1,
          y0: stars.y0 - 2,
          x1: stars.x0 + c.x1 * sw - 1,
          y1: stars.y0 - 1,
        },
        text: (
          <>
            <span>{c.label}</span>
            <small>{c.caption}</small>
          </>
        ),
        card: { title: c.label, body: <GroupCard group={c} /> },
      });
    for (const star of sky.stars) {
      const labelled = townStarLabelled(star);
      const x = stars.x0 + star.x * sw;
      const y = stars.y1 - star.y * sh;
      const r = Math.max(2.5, star.r * sh + 1);
      controls.push({
        id: `run:${star.key}`,
        label: `${townStarTitle(star)}, ${usageTime(star.row.run.first_at)}`,
        box: { x0: x - r, y0: y - r, x1: x + r, y1: y + r },
        text:
          labelled && current === "day"
            ? star.row.run.item.key === "none"
              ? usageRoleLabel(star.role)
              : star.row.run.item.label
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
      if (level === 1) return [];
      const g = townSkyGroupOf(target);
      return [
        { label: "Sky chart", level: 2, target: null },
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
  return (
    <span
      className="town-dome-tag"
      data-stale={gauge.stale || undefined}
      data-covered={gauge.covered || undefined}
    >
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
      {gauge.covered ? (
        <span className="town-dome-tag-more">{gauge.why}</span>
      ) : (
        <>
          <span className="town-dome-tag-more">5 h {cellText(five)}</span>
          <span className="town-dome-tag-more">week {cellText(week)}</span>
          <span className="town-dome-tag-more" data-tone={five.tone}>
            {gauge.stale
              ? "Out of date: pace unknown"
              : five.pace
                ? usagePaceShort(five.pace, now)
                : "Pace unknown"}
          </span>
        </>
      )}
    </span>
  );
}

function DomeReadouts({
  wall,
  gauges,
  spots,
  standing,
  waiting,
}: {
  wall: TownBox;
  gauges: readonly TownDomeGauge[];
  spots: ReturnType<typeof townDomeSpots>;
  standing: readonly (readonly OfficeAgent[])[];
  waiting: string | null;
}) {
  return (
    <div className="town-dome-readouts" aria-hidden="true">
      {waiting ? (
        <p className="town-dome-waiting" style={{ top: 84 }}>
          {waiting}
        </p>
      ) : null}
      {gauges.map((gauge, index) => {
        const spot = spots[index]!;
        const size = spot.gauge.x1 - spot.gauge.x0;
        const [five, week] = gauge.rings;
        const more = standing[index]!.length - TOWN_DOME_AGENTS;
        return (
          <div key={gauge.harness} data-stale={gauge.stale || undefined}>
            <span
              className="town-dome-plate"
              style={{ ...at(spot.plate, wall), fontSize: 4.5 }}
            >
              {gauge.name}
            </span>
            <span
              className="town-dome-dial"
              data-tone={five.tone}
              style={{ ...at(spot.gauge, wall), fontSize: size * 0.1 }}
            >
              {gauge.covered ? (
                <em>no reading</em>
              ) : (
                <>
                  <strong style={{ fontSize: size * 0.22 }}>
                    {five.cell.kind === "used"
                      ? `${five.cell.used}%`
                      : five.cell.kind === "reached"
                        ? "limit"
                        : "—"}
                  </strong>
                  <span>
                    week{" "}
                    {week.cell.kind === "used"
                      ? `${week.cell.used}%`
                      : week.cell.kind === "reached"
                        ? "limit"
                        : "—"}
                  </span>
                  {five.cell.kind !== "none" && five.cell.resetsAt !== null ? (
                    <span>{townResetTime(five.cell.resetsAt)}</span>
                  ) : null}
                  {gauge.stale ? <span>out of date</span> : null}
                </>
              )}
            </span>
            {more > 0 ? (
              <span
                className="town-dome-more"
                style={{
                  left: spot.feet[TOWN_DOME_AGENTS - 1]!.x - wall.x0 + 8,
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
      className="town-sky"
      viewBox={`0 0 ${w} ${h}`}
      aria-hidden="true"
      data-group={sky?.group}
    >
      {waiting ? (
        <text x={w / 2} y={s.y0 + sh / 2} className="town-sky-note">
          {waiting}
        </text>
      ) : null}
      {sky?.ticks.map((tick) => (
        <g key={tick.label} className="town-sky-grid">
          <line
            x1={s.x0}
            x2={s.x1}
            y1={s.y1 - tick.y * sh}
            y2={s.y1 - tick.y * sh}
          />
          <text x={s.x0 - 2} y={s.y1 - tick.y * sh + 1.5}>
            {tick.label}
          </text>
        </g>
      ))}
      {sky?.constellations.map((c) => (
        <line
          key={c.key}
          className="town-sky-slot"
          x1={s.x0 + c.x0 * sw}
          x2={s.x0 + c.x0 * sw}
          y1={s.y0}
          y2={s.y1}
        />
      ))}
      {sky && !sky.stars.length ? (
        <text x={w / 2} y={s.y0 + sh / 2} className="town-sky-note">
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
            className="town-sky-round"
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
      <g className="town-skyline" data-hours={skyline.length}>
        <line
          className="town-sky-grid-base"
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

// ── Cards ──────────────────────────────────────────────────────────────

function Bar({ ring }: { ring: TownDomeRing }) {
  const { cell } = ring;
  const used =
    cell.kind === "used" ? cell.used : cell.kind === "reached" ? 100 : 0;
  return (
    <div className="town-dome-bar" data-tone={ring.tone}>
      {cell.kind === "none" ? null : <i style={{ width: `${used}%` }} />}
      {ring.even === null ? null : (
        <b style={{ left: `${ring.even}%` }} title="Even use now" />
      )}
    </div>
  );
}

function BudgetCard({
  gauge,
  data,
  now,
  agents,
  runOf,
}: {
  gauge: TownDomeGauge;
  data: WorldUsageAnalytics;
  now: number;
  agents: readonly OfficeAgent[];
  runOf(agent: OfficeAgent): UsageRunRow | null;
}) {
  const seen = data.limits
    .filter((l) => l.harness === gauge.harness && l.observed_at !== null)
    .sort((a, b) => b.observed_at! - a.observed_at!)[0];
  const hosts = [...new Set(gauge.hosts.map((p) => p.connection_id))];
  return (
    <div className="town-dome-card">
      {gauge.covered ? (
        <p>
          <strong>No reading.</strong> {gauge.why}
        </p>
      ) : (
        gauge.rings.map((ring) => (
          <section key={ring.label}>
            <h4>
              {ring.label}: {cellText(ring)}
            </h4>
            <Bar ring={ring} />
            <p data-tone={ring.tone}>
              {gauge.stale
                ? "Out of date: pace unknown"
                : ring.pace
                  ? usagePaceText(ring.pace, now)
                  : "Pace unknown"}
            </p>
          </section>
        ))
      )}
      {seen ? (
        <p className="town-dome-seen">
          Seen {townSeenAge(seen.observed_at!, now)}
          {seen.source ? ` · ${townLimitSourceName(seen.source)}` : ""}
          {gauge.stale ? " · out of date" : ""}
        </p>
      ) : null}
      {hosts.length > 1 ? (
        <>
          <h4>Each host</h4>
          <ul>
            {hosts.map((host, i) => (
              <li key={host}>
                Host {i + 1}:{" "}
                {gauge.hosts
                  .filter((p) => p.connection_id === host)
                  .map(
                    (p) =>
                      `${p.window_minutes === 300 ? "5 h" : p.window_minutes === 10080 ? "week" : "limit"} ${
                        p.used_percent === null
                          ? "reached"
                          : `${p.used_percent}%`
                      }`,
                  )
                  .join(" · ")}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <h4>At work now</h4>
      {agents.length ? (
        <ul>
          {agents.map((agent) => {
            const row = runOf(agent);
            return (
              <li key={agent.key}>
                {agent.displayLabel}
                {row
                  ? ` · ${row.run.item.label} · ${usageCount(row.total_tokens.value)} tokens${
                      row.run.context_percent === null
                        ? ""
                        : ` · context ${row.run.context_percent}%`
                    }`
                  : " · no run read yet"}
              </li>
            );
          })}
        </ul>
      ) : (
        <p>No agent at work on {gauge.name} in Town.</p>
      )}
    </div>
  );
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </>
  );
}

function RunCard({
  row,
  names,
  data,
}: {
  row: UsageRunRow;
  names: TownSkyNames;
  data: WorldUsageAnalytics;
}) {
  const { run } = row;
  const tokens = usageReadsTokens(run.harness) && run.source !== "world";
  const project = row.identity?.project_id
    ? (data.projects.find((p) => p.id === row.identity!.project_id)?.label ??
      "Earlier project")
    : "No project";
  return (
    <dl className="town-sky-card">
      <Fact name="Item">
        {run.item.key === "none" ? "No branch" : run.item.label}
        {run.round ? ` · fixer round ${run.round}` : ""}
      </Fact>
      <Fact name="Role">
        <i
          className="town-sky-dot"
          style={{ background: townStarColour(run.role) }}
        />
        {usageRoleLabel(run.role)}
      </Fact>
      <Fact name="Agent">{names.agent(row) ?? "Earlier agent"}</Fact>
      <Fact name="Harness">{usageHarnessName(run.harness)}</Fact>
      <Fact name="Project">{project}</Fact>
      <Fact name="When">
        {usageTime(run.first_at)}
        {run.live ? " · running now" : ` – ${usageTime(run.last_at)}`}
      </Fact>
      <Fact name="Tokens">
        {tokens
          ? usageMetricText(row.total_tokens, usageCount)
          : "not available for this harness"}
      </Fact>
      <Fact name="Calls">{run.calls === null ? "unknown" : run.calls}</Fact>
      <Fact name="Context">
        {run.context_percent === null
          ? "unknown"
          : `${run.context_percent}% full`}
      </Fact>
      <Fact name="Cost">{usageCostText(row)}</Fact>
      <Fact name="At work">
        {usageMetricText(row.active_ms, usageDuration)}
      </Fact>
      <Fact name="Flags">
        {run.flags.length ? run.flags.map(usageFlagText).join("; ") : "none"}
      </Fact>
    </dl>
  );
}

function metricsFacts(metrics: UsageAnalyticsMetrics) {
  return (
    <>
      <Fact name="At work">
        {usageMetricText(metrics.active_ms, usageDuration)}
      </Fact>
      <Fact name="Waiting on you">
        {usageMetricText(metrics.waiting_on_you_ms, usageDuration)}
      </Fact>
      <Fact name="Tokens">
        {usageMetricText(metrics.total_tokens, usageCount)}
      </Fact>
      <Fact name="Cost">{usageCostText(metrics)}</Fact>
      <Fact name="Pull requests">
        {usageMetricText(metrics.prs_opened, String)} opened ·{" "}
        {usageMetricText(metrics.prs_merged, String)} merged
      </Fact>
    </>
  );
}

function GroupCard({ group }: { group: TownConstellation }) {
  const heaviest = [...group.stars]
    .filter((star) => star.row.total_tokens.value !== null)
    .sort((a, b) => b.row.total_tokens.value! - a.row.total_tokens.value!)
    .slice(0, 3);
  return (
    <div className="town-sky-card">
      <dl>
        <Fact name="Runs">{group.stars.length}</Fact>
        {metricsFacts(group.metrics)}
      </dl>
      {heaviest.length ? (
        <>
          <h4>Heaviest runs</h4>
          <ul>
            {heaviest.map((star) => (
              <li key={star.key}>
                {townStarTitle(star)} ·{" "}
                {usageCount(star.row.total_tokens.value)} tokens
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

function TableCard({ sky, data }: { sky: TownSky; data: WorldUsageAnalytics }) {
  const items = (data.runs?.by_item ?? []).slice(0, 5);
  return (
    <div className="town-sky-card town-sky-table">
      <table>
        <caption>
          Every run shown as stars, by{" "}
          {TOWN_SKY_GROUP_LABEL[sky.group].toLowerCase()}
        </caption>
        <thead>
          <tr>
            <th scope="col">Run</th>
            <th scope="col">Tokens</th>
            <th scope="col">Cost</th>
          </tr>
        </thead>
        {sky.constellations.map((c) => (
          <tbody key={c.key}>
            <tr className="town-sky-table-group">
              <th scope="rowgroup">
                {c.label} · {c.stars.length} run
                {c.stars.length === 1 ? "" : "s"}
              </th>
              <td>{skyCount(c.metrics.total_tokens.value)}</td>
              <td>{usageCostText(c.metrics)}</td>
            </tr>
            {c.stars.map((star) => (
              <tr key={star.key} data-run={star.key}>
                <th scope="row">
                  {usageTime(star.row.run.first_at)} · {townStarTitle(star)}
                  {star.row.run.flags.length
                    ? ` · ${star.row.run.flags.map(usageFlagText).join("; ")}`
                    : ""}
                  {star.live ? " · running" : ""}
                </th>
                <td>
                  {star.hollow
                    ? "not available"
                    : usageCount(star.row.total_tokens.value)}
                </td>
                <td>{usageCostText(star.row)}</td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
      {items.length ? (
        <>
          <h4>Top items by tokens</h4>
          <ul>
            {items.map((item) => (
              <li key={item.item.key}>
                {item.item.label} · {usageCount(item.tokens)} tokens ·{" "}
                {item.runs} run{item.runs === 1 ? "" : "s"}
                {item.fixer_rounds > 1
                  ? ` · ${item.fixer_rounds} fixer rounds`
                  : ""}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

function RolesCard({ data }: { data: WorldUsageAnalytics }) {
  const roles = data.runs?.by_role ?? [];
  return (
    <div className="town-sky-card">
      <table>
        <thead>
          <tr>
            <th scope="col">Role</th>
            <th scope="col">Runs</th>
            <th scope="col">Tokens</th>
            <th scope="col">Typical run</th>
            <th scope="col">Typical calls</th>
          </tr>
        </thead>
        <tbody>
          {roles.map((role) => (
            <tr key={role.role ?? "none"}>
              <th scope="row">
                <i
                  className="town-sky-dot"
                  style={{ background: townStarColour(role.role) }}
                />
                {usageRoleLabel(role.role)}
              </th>
              <td>{role.runs}</td>
              <td>{usageCount(role.tokens)}</td>
              <td>{usageCount(role.per_run)}</td>
              <td>{usageCount(role.calls_per_run)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {roles.length ? null : <p>No runs this week.</p>}
      <h4>Runs at once</h4>
      <ul className="town-sky-legend">
        {USAGE_WORK.map((work) => (
          <li key={work}>
            <i
              className="town-sky-dot"
              style={{ background: WORK_COLOUR[work] }}
            />
            {USAGE_WORK_LABEL[work]}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ReadCard({ data }: { data: WorldUsageAnalytics }) {
  const harnesses = [
    ...new Set([
      ...usageRunList(data.rows).map((row) => row.run.harness),
      ...data.limits.map((limit) => limit.harness),
    ]),
  ].sort();
  return (
    <ul className="town-sky-card town-sky-read">
      {harnesses.map((harness) => (
        <li key={harness}>
          <strong>{usageHarnessName(harness)}</strong>{" "}
          {usageReadsTokens(harness)
            ? "tokens, calls and cost from its session logs; time at work and waiting from World."
            : "tokens and cost not available: it keeps no log World reads. World measures its time at work and waiting, and its runs."}{" "}
          {usageReader(harness).limits
            ? "Limits from its own records."
            : "No limits reader: its gauge stays covered."}
        </li>
      ))}
      {harnesses.length ? null : <li>No harness at work this week.</li>}
      <li>
        <strong>Pull requests</strong>{" "}
        {data.coverage.pull_requests === "partial"
          ? "from GitHub, for work World linked to an agent."
          : "unknown: GitHub is not connected or could not be read."}
      </li>
    </ul>
  );
}
