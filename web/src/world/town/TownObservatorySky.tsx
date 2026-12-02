import { USAGE_WORK } from "../../../../shared/usageDerived";
import type { TownBox } from "./townInPlace";
import type {
  TownSky,
  TownStar,
  townSkyAreas,
  townSkyline,
} from "./townObservatoryInsideModel";
import { townStarColour, WORK_COLOUR } from "./TownObservatoryCards";

/**
 * The sky chart's picture (change town-observatory-inside): the week's runs
 * as crisp vector stars over the token scale and day columns, fixer lines,
 * flag and live rings, and the horizon skyline of runs at once. It draws
 * what `townSky` and `townSkyline` placed; its controls and cards are the
 * place's (TownObservatoryInside.tsx).
 */

/** Every few stars twinkle, by a fixed pick of their key. */
const twinkles = (key: string) => {
  let h = 0;
  for (let i = 0; i < key.length; i += 1) h = (h * 31 + key.charCodeAt(i)) | 0;
  return Math.abs(h) % 4 === 0;
};

export function SkySvg({
  upper,
  areas,
  sky,
  skyline,
  waiting,
  unread,
}: {
  upper: TownBox;
  areas: ReturnType<typeof townSkyAreas>;
  sky: TownSky | null;
  skyline: ReturnType<typeof townSkyline>;
  waiting: string | null;
  /** By day: the part of the week whose logs were not all read (0–x1). */
  unread: { x1: number; label: string } | null;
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
      {/* Before the reader's reach, the week is marked unread. */}
      {unread && sky?.group === "day" ? (
        <g className="town-chart-unread">
          <rect
            x={s.x0}
            y={s.y0}
            width={Math.max(0, unread.x1 * sw)}
            height={sh}
          />
          {unread.x1 > 0.12 ? (
            <text x={s.x0 + (unread.x1 * sw) / 2} y={s.y0 + sh * 0.45}>
              {unread.label}
            </text>
          ) : null}
        </g>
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
      {/* All seven days stand, a day without runs named here (a day with
          runs is named by its button). */}
      {sky?.group !== "day"
        ? null
        : sky.days.map((day) => (
            <g key={day.key}>
              <line
                className="town-chart-slot"
                x1={s.x0 + day.x0 * sw}
                x2={s.x0 + day.x0 * sw}
                y1={s.y0}
                y2={s.y1}
              />
              {sky.constellations.some((c) => c.key === day.key) ? null : (
                <text
                  className="town-chart-day"
                  x={s.x0 + ((day.x0 + day.x1) / 2) * sw}
                  y={areas.days - upper.y0 - 1}
                >
                  {/* A phone's narrow days keep the weekday alone. */}
                  <tspan className="town-chart-date">{day.label}</tspan>
                  <tspan className="town-chart-weekday">{day.weekday}</tspan>
                </text>
              )}
            </g>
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
