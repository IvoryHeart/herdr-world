import { harnessName } from "../../../../shared/harnessLabels";
import { usageReader } from "../../../../shared/usageHarnesses";
import type { ObservatoryGrouping } from "../places/observatory/runGroups";
import type {
  IslesInPlaceControl,
  IslesInPlaceLabel,
} from "./islesPlaceController";
import { ISLES_SKY_PHONE_WIDTH } from "./islesSkyline";

/*
 * The sky chart's board, as the prototype's "Stars by" board: its stars
 * laid out by the day they began, or gathered by agent, project or room
 * into constellations (the service's groups of the week's runs, named by
 * World, places/observatory/runGroups.ts), and the Table, By role and
 * What World can read cards. Which layout shows is this browser's own.
 */

/** How the sky chart lays out its stars. */
export type IslesStarsBy = "day" | ObservatoryGrouping;

const LAYOUTS: readonly [IslesStarsBy, string][] = [
  ["day", "Day"],
  ["agent", "Agent"],
  ["project", "Project"],
  ["room", "Room"],
];

/** One group of the week's runs, as World names it. */
export type IslesStarGroup = {
  key: string;
  label: string;
  /** Its runs' keys (the read may list fewer than `runs`). */
  runKeys: readonly string[];
  runs: number;
  tokens: number | null;
};

/** A run on the chart: what the board's cards read of it. */
type BoardRun = {
  key: string;
  harness: string;
  role: string | null;
  tokens: number | null;
};

/** The roles the chart colours, as the prototype's. */
export const ISLES_RUN_ROLES: Record<string, [string, string]> = {
  worker: ["Worker", "#f2c45a"],
  fixer: ["Fixer", "#8fd0ff"],
  reviewer: ["Reviewer", "#ff7a8a"],
  checker: ["Checker", "#ffffff"],
  scout: ["Scout", "#c3a8ff"],
};

const tok = (n: number | null) =>
  n === null
    ? "not read"
    : n >= 1e6
      ? `${(n / 1e6).toFixed(1)}M`
      : n >= 1e3
        ? `${Math.round(n / 1e3)}k`
        : String(n);

/** At most this many constellations: the heaviest, then the rest as one. */
const SHOWN = 7;

/**
 * The constellations shown: the groups that read most (most runs first
 * among the unread), and past seven the rest gathered as "N more", as the
 * prototype's.
 */
export function islesStarGroups(
  groups: readonly IslesStarGroup[],
): IslesStarGroup[] {
  const sorted = [...groups].sort(
    (a, b) =>
      (b.tokens ?? -1) - (a.tokens ?? -1) ||
      b.runs - a.runs ||
      a.label.localeCompare(b.label),
  );
  if (sorted.length <= SHOWN + 1) return sorted;
  const rest = sorted.slice(SHOWN);
  const read = rest.filter((group) => group.tokens !== null);
  return [
    ...sorted.slice(0, SHOWN),
    {
      key: "more",
      label: `${rest.length} more`,
      runKeys: rest.flatMap((group) => group.runKeys),
      runs: rest.reduce((sum, group) => sum + group.runs, 0),
      tokens: read.length
        ? read.reduce((sum, group) => sum + group.tokens!, 0)
        : null,
    },
  ];
}

/**
 * Where each shown run stands when gathered (the prototype's `setMode`):
 * two rows of constellations, the upper narrower under the dome's curve;
 * in each, its runs spiral out from the centre. `top` is over each
 * constellation, for its name. Prototype units, over the chart's floor.
 */
export function islesStarCluster(
  groups: readonly IslesStarGroup[],
  shown: ReadonlySet<string>,
) {
  const n = groups.length;
  const upper = Math.min(4, Math.ceil(n / 2));
  const at = new Map<string, { x: number; y: number }>();
  const centres = groups.map((group, i) => {
    const up = i < upper;
    const k = up ? i : i - upper;
    const m = up ? upper : n - upper;
    const span = up ? 9.2 : 15.4;
    const x = m === 1 ? 0 : -span / 2 + (span * k) / (m - 1);
    const y = up ? 6.9 : 3.3;
    const runs = group.runKeys.filter((key) => shown.has(key));
    runs.forEach((key, j) => {
      if (at.has(key)) return;
      const r = 0.27 * Math.sqrt(j + 0.5);
      const a = j * 2.399;
      at.set(key, {
        x: x + Math.cos(a) * r * 1.25,
        y: y + Math.sin(a) * r * 0.7,
      });
    });
    return { x, y, top: y + 0.27 * Math.sqrt(runs.length) * 0.7 + 0.3 };
  });
  return { at, centres };
}

const median = (values: readonly number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)]!;
};

/** The By role card: each role's runs, tokens and typical run. */
function RoleCard({ runs }: { runs: readonly BoardRun[] }) {
  return (
    <div className="isles-library-card">
      <table className="isles-obs-table">
        <thead>
          <tr>
            <th>Role</th>
            <th>Runs</th>
            <th>Tokens</th>
            <th>Typical run</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(ISLES_RUN_ROLES).map(([role, [name, colour]]) => {
            const of = runs.filter((run) => run.role === role);
            const read = of.flatMap((run) =>
              run.tokens === null ? [] : [run.tokens],
            );
            return (
              <tr key={role}>
                <td>
                  <i style={{ background: colour }} />
                  {name}
                </td>
                <td>{of.length}</td>
                <td>
                  {of.length
                    ? tok(read.length ? read.reduce((a, b) => a + b, 0) : null)
                    : "–"}
                </td>
                <td>{of.length ? tok(median(read)) : "–"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="isles-library-card-sub">
        Role is read from each run's first prompt. Colours on the sky chart:
        worker gold, fixer light blue, reviewer pink-red, checker white, scout
        lavender.
      </p>
    </div>
  );
}

/** The What World can read card: per harness, from the usage reader. */
function ReadCard({ harnesses }: { harnesses: readonly string[] }) {
  return (
    <div className="isles-library-card">
      <table className="isles-obs-table">
        <thead>
          <tr>
            <th>Harness</th>
            <th>Tokens</th>
            <th>Limits</th>
          </tr>
        </thead>
        <tbody>
          {harnesses.map((harness) => {
            const reader = usageReader(harness);
            return (
              <tr key={harness}>
                <td>
                  <b>{harnessName(harness)}</b>
                </td>
                <td>
                  {reader.tokens
                    ? "session log"
                    : "not read: World's own time only"}
                </td>
                <td>
                  {reader.limits === "status-line"
                    ? "status line"
                    : reader.limits === "session-log"
                      ? "session log"
                      : "none (covered gauge)"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="isles-library-card-sub">
        Every harness also gets World's own measurement: time at work, waiting
        on you, and its runs. Tokens World cannot read are unknown, never zero.
      </p>
    </div>
  );
}

/** The Table card's part for gathered stars: each constellation's totals. */
export function IslesStarGroupsTable({
  by,
  groups,
}: {
  by: IslesStarsBy;
  groups: readonly IslesStarGroup[];
}) {
  if (by === "day" || !groups.length) return null;
  return (
    <table className="isles-obs-table">
      <caption>Stars by {by}</caption>
      <thead>
        <tr>
          <th>Group</th>
          <th>Runs</th>
          <th>Tokens</th>
        </tr>
      </thead>
      <tbody>
        {groups.map((group) => (
          <tr key={group.key}>
            <td>{group.label}</td>
            <td>{group.runs}</td>
            <td>{tok(group.tokens)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * The board over the chart: the four layouts in a row after "Stars by",
 * the three cards in a row under them; above the dome on a phone. `table`
 * is the Table card the chart already has.
 */
export function islesSkyBoard(options: {
  by: IslesStarsBy;
  /** The shown constellations and their centres, when gathered. */
  gathered: {
    groups: readonly IslesStarGroup[];
    centres: readonly { x: number; top: number }[];
  };
  choose(by: IslesStarsBy): void;
  runs: readonly BoardRun[];
  harnesses: readonly string[];
  table: IslesInPlaceControl["card"];
  phone: boolean;
  /** The board's top, in prototype units over the ground. */
  top: number;
  /** The chart's floor, in prototype units over the ground. */
  up: number;
  at(x: number, y: number, w: number, h: number): IslesInPlaceControl["rect"];
}): {
  labels: IslesInPlaceLabel[];
  controls: IslesInPlaceControl[];
  /** The board's lower edge. */
  bottom: number;
} {
  const { by, phone, top, at } = options;
  // A phone's 44 px targets need its rows wider and further apart.
  // A phone's title stands in a row of its own, over the layouts.
  const row = phone ? 2.4 : 0.95;
  const one = top - (phone ? 3.0 : 0.62);
  const two = one - row;
  const bottom = two - (phone ? 1.3 : 0.5);
  const labels: IslesInPlaceLabel[] = [
    {
      id: "stars-board",
      look: "library-bar-back",
      rect: at(0, (top + bottom) / 2, phone ? 21 : 12.8, top - bottom),
      content: <span data-rows="2">Stars by</span>,
    },
  ];
  // The chart's key over the board: two lines on a phone (X28).
  labels.push({
    id: "hollow",
    look: "obs-sky",
    rect: phone
      ? at(0, top + 1.1, ISLES_SKY_PHONE_WIDTH, 1.1)
      : at(0, top + 0.75, 11, 0.45),
    content: (
      <span>
        One star per run this week:{phone ? <br /> : " "}higher read more
        tokens; ◦ tokens not read
      </span>
    ),
  });
  // Gathered, each constellation carries its name and tokens over it.
  options.gathered.groups.forEach((group, n) => {
    const centre = options.gathered.centres[n]!;
    labels.push({
      id: `group:${group.key}`,
      look: "obs-star",
      rect: at(
        centre.x,
        options.up + centre.top,
        phone ? 2.6 : 3.8,
        phone ? 0.3 : 0.45,
      ),
      content: (
        <span>
          {group.label} · {tok(group.tokens)}
        </span>
      ),
    });
  });
  const layoutX = phone ? [-7.5, -2.5, 2.5, 7.5] : [-2.3, -0.2, 2, 4.1];
  const controls: IslesInPlaceControl[] = LAYOUTS.map(([key, name], n) => ({
    id: `stars:${key}`,
    label: `Stars by ${name.toLowerCase()}`,
    look: key === by ? "library-bar" : "library-bar-sec",
    text: name,
    pressed: key === by,
    run: () => options.choose(key),
    rect: at(layoutX[n]!, one, phone ? 4.4 : 1.9, phone ? 1.6 : 0.68),
  }));
  // A phone's three a clear 1 apart, within the board (X28).
  const cardX = phone ? [-7.85, -2.45, 5.25] : [-4.1, -1.75, 2.45];
  const cardW = phone ? [4, 4.6, 8.7] : [1.9, 2.3, 4.8];
  const cards: [string, string, IslesInPlaceControl["card"]][] = [
    ["runs", "Table", options.table],
    [
      "role",
      "By role",
      { title: "By role", body: <RoleCard runs={options.runs} /> },
    ],
    [
      "read",
      "What World can read",
      {
        title: "What World can read",
        body: <ReadCard harnesses={options.harnesses} />,
      },
    ],
  ];
  cards.forEach(([id, text, card], n) =>
    controls.push({
      id,
      label: id === "runs" ? "The week's runs" : text,
      look: "library-bar-sec",
      text,
      card,
      rect: at(cardX[n]!, two, cardW[n]!, phone ? 1.6 : 0.68),
    }),
  );
  return { labels, controls, bottom };
}
