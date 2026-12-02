import {
  type AgentProfile,
  STARTER_PROFILES,
} from "../../../../shared/agentProfile";
import {
  apartmentBlocks,
  apartmentCounts,
  parseApartmentBlocksQuery,
} from "../../../../shared/apartmentBlocks";
import type {
  ApartmentAppearance,
  ApartmentMoveOut,
  ApartmentResident,
  ApartmentState,
} from "../../../../shared/apartments";
import { EMPTY_APARTMENTS } from "../../../../shared/apartments";
import { residentShownLook } from "../../../../shared/worldAppearance";
import type { ApartmentsClient } from "../places/apartments/apartmentsStore";

/** Synthetic Apartments residents and an in-memory client, for tests. */
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

const starterLook = (id: string) =>
  STARTER_PROFILES.find((profile) => profile.id === id)!.look;

/**
 * One resident per way World finds a resident's avatar (residentShownLook,
 * shared/worldAppearance.ts), by name.
 */
const LOOKS: Record<string, ApartmentAppearance | null> = {
  // Launched from the Builder profile: its look, kept at move-in.
  ada: { profile_id: "builder", look: starterLook("builder"), color: "orange" },
  // An avatar chosen for it in World.
  grace: { profile_id: null, look: starterLook("designer"), color: "purple" },
  // Started by hand: the character Town drew from its own key.
  linus: { profile_id: null, look: null, color: "teal" },
  // From before World kept looks: the nearest, a profile of its harness.
  hopper: null,
  // Its look no longer reads: its profile's look now.
  lovelace: { profile_id: "reviewer", look: null, color: "blue" },
  // A harness with no profile, from before World kept looks: the default.
  turing: null,
};

/**
 * The usage agent IDs residents were counted under, matching the Usage
 * fixture's agents (usage/usageFixture.ts `fixture-agent-N`), so
 * `?usageFixture&apartments-preview=avatars` shows residents' usage. Linus
 * ran twice in one terminal; the others moved in before World kept usage.
 */
const USAGE: Record<string, string[]> = {
  ada: ["fixture-agent-5"],
  grace: ["fixture-agent-1"],
  linus: ["fixture-agent-0", "fixture-agent-2"],
};

/** Synthetic residents ending at `now`; example.com and example paths only. */
export function fixtureResidents(now: number): ApartmentResident[] {
  const base = {
    connection_id: "fixture",
    connection_label: "Fixture host",
    runtime: "herdr" as const,
    tab: null,
  };
  const people: [
    string,
    string,
    string,
    number,
    ApartmentMoveOut,
    string,
    number | null,
  ][] = [
    [
      "ada",
      "claude",
      "project-alpha",
      2 * HOUR,
      "ended",
      "Fixed the widget parser and opened a PR",
      42,
    ],
    [
      "grace",
      "codex",
      "project-beta",
      26 * HOUR,
      "retired",
      "Reviewed the storage migration",
      17,
    ],
    [
      "linus",
      "claude",
      "project-alpha",
      3 * DAY,
      "ended",
      "Wrote the release notes draft",
      null,
    ],
    [
      "hopper",
      "codex",
      "project-gamma",
      9 * DAY,
      "ended",
      "Investigated the flaky menu test",
      88,
    ],
    [
      "lovelace",
      "codex",
      "project-gamma",
      12 * DAY,
      "retired",
      "Answered the release checklist questions",
      null,
    ],
    [
      "turing",
      "pi",
      "project-beta",
      20 * DAY,
      "retired",
      "Sketched the onboarding copy",
      null,
    ],
  ];
  return people.map(
    ([name, harness, project, ago, move, summary, pr], index) => ({
      ...base,
      id: `r-fixture${index + 1}`,
      name,
      harness,
      cwd: `/srv/example/${project}`,
      room: project,
      terminal_id: `t-fixture${index + 1}`,
      first_seen_at: now - ago - 40 * 60 * 1000,
      moved_out_at: now - ago,
      move_out: move,
      summary,
      last_report: pr ? `Opened PR #${pr}; checks are green.` : null,
      links: pr
        ? [
            {
              kind: "pr" as const,
              number: pr,
              repo: "example/project",
              url: `https://example.com/example/project/pull/${pr}`,
              title: summary,
            },
          ]
        : [],
      session_id:
        harness === "pi" ? null : `0f0e0d0c-0000-4000-8000-00000000000${index}`,
      // A herdr-core resident shares the one look.
      ...(name === "turing"
        ? { runtime: "herdr-core" as const, connection_label: "Fixture core" }
        : {}),
      appearance: LOOKS[name] ?? null,
      usage_agent_ids: USAGE[name] ?? [],
    }),
  );
}

/**
 * A resident of a harness World reads no log of (OpenCode): its usage says
 * tokens are not available. The preview adds it after the avatar cases.
 */
export function fixtureLoglessResident(now: number): ApartmentResident {
  return {
    id: "r-fixture-logless",
    name: "hamilton",
    harness: "opencode",
    cwd: "/srv/example/project-beta",
    room: "project-beta",
    tab: null,
    connection_id: "fixture",
    connection_label: "Fixture host",
    runtime: "herdr",
    terminal_id: "t-fixture-logless",
    first_seen_at: now - 28 * HOUR,
    moved_out_at: now - 26 * HOUR,
    move_out: "ended",
    summary: "Tidied the synthetic style sheet",
    last_report: null,
    links: [],
    session_id: null,
    appearance: null,
    usage_agent_ids: ["fixture-agent-15"],
  };
}

const BLOCK_NAMES = [
  "ada",
  "basil",
  "cleo",
  "dara",
  "emil",
  "faye",
  "gus",
  "hana",
  "ivo",
  "juno",
  "kai",
  "lena",
  "milo",
  "nora",
  "otto",
  "pia",
  "quin",
  "rhea",
  "sami",
  "tove",
  "uma",
  "vito",
  "wren",
  "xena",
  "yara",
  "zeno",
] as const;
const COLOURS = ["orange", "purple", "teal", "blue", null] as const;

/**
 * Synthetic residents for Apartments' blocks in Town
 * (`?apartments-preview=blocks`): four harnesses; 28 Claude Code residents
 * today (a floor of three flats says "+25 more"); Claude Code's older days
 * fill three directory pages; a Pi resident World cannot resume; and two
 * away Claude Code agents, one from an older day. Days are `now`'s local
 * days. example.com and example paths only.
 */
export function fixtureBlockResidents(now: number): ApartmentResident[] {
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  const todayStart = midnight.getTime();
  /** A moment on the day `back` days ago: today's lie before `now`. */
  const on = (back: number, index: number, of: number) => {
    // Whole milliseconds, as the service records them.
    if (back === 0)
      return Math.floor(
        todayStart + ((now - todayStart) * (index + 1)) / (of + 1),
      );
    const day = new Date(todayStart);
    day.setDate(day.getDate() - back);
    return Math.floor(
      day.getTime() + 8 * HOUR + ((12 * HOUR) / (of + 1)) * (index + 1),
    );
  };
  const plan: [harness: string, back: number, count: number][] = [
    ["claude", 0, 28],
    ["claude", 1, 3],
    ...[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 19, 23].map(
      (back) => ["claude", back, (back % 3) + 1] as [string, number, number],
    ),
    ["codex", 0, 2],
    ["codex", 1, 1],
    ["codex", 3, 1],
    ["codex", 5, 2],
    ["pi", 0, 1],
    ["pi", 4, 1],
    ["omp", 1, 2],
  ];
  const residents: ApartmentResident[] = [];
  for (const [harness, back, count] of plan)
    for (let index = 0; index < count; index += 1) {
      const n = residents.length;
      const at = on(back, index, count);
      const name = `${BLOCK_NAMES[n % BLOCK_NAMES.length]}-${Math.floor(n / BLOCK_NAMES.length) + 1}`;
      const colour = COLOURS[n % COLOURS.length]!;
      residents.push({
        id: `r-block${n + 1}`,
        name,
        harness,
        cwd: `/srv/example/project-${(n % 3) + 1}`,
        room: `project-${(n % 3) + 1}`,
        tab: null,
        connection_id: "fixture",
        connection_label: "Fixture host",
        runtime: "herdr",
        terminal_id: `t-block${n + 1}`,
        first_seen_at: at - 40 * 60 * 1000,
        moved_out_at: at,
        move_out: "ended",
        summary: `Worked on synthetic task ${n + 1}`,
        last_report: null,
        links: [],
        session_id:
          harness === "pi"
            ? null
            : `0f0e0d0c-0000-4000-8000-${String(n + 1).padStart(12, "0")}`,
        appearance: colour
          ? { profile_id: null, look: null, color: colour }
          : null,
        usage_agent_ids: [],
      });
    }
  // Two Claude Code agents away after a runtime restart: yesterday's and
  // one from an older day (world-agent-identity).
  for (const [index, back] of [
    [0, 1],
    [1, 9],
  ] as const) {
    const at = on(back, 3 + index, 6);
    residents.push({
      id: `r-away${index + 1}`,
      name: `away-${index + 1}`,
      harness: "claude",
      cwd: "/srv/example/project-1",
      room: "project-1",
      tab: null,
      connection_id: "fixture",
      connection_label: "Fixture host",
      runtime: "herdr",
      terminal_id: `t-away${index + 1}`,
      first_seen_at: at - HOUR,
      moved_out_at: at,
      move_out: "found",
      summary: "Was working when its runtime restarted",
      last_report: null,
      links: [],
      session_id: `0f0e0d0c-0000-4000-8000-a0a${index + 1}00000000`,
      appearance: null,
      usage_agent_ids: [],
      away_agent_id: `agent-fixture-away-${index + 1}`,
    });
  }
  return residents;
}

/** The host a synthetic resident shows on, asked at each list. */
export type FixtureApartmentsHost = () => Pick<
  ApartmentResident,
  "connection_id" | "connection_label" | "runtime"
> | null;

/** A client answering Apartments' calls from synthetic residents in memory. */
export function fixtureApartmentsClient(
  now: number,
  extra: readonly ApartmentResident[] = [],
  /** The profiles World resolves looks with; none by default. */
  profiles: readonly AgentProfile[] = [],
  {
    residents = fixtureResidents(now),
    host,
    reading = false,
  }: {
    /** In place of fixtureResidents. */
    residents?: readonly ApartmentResident[];
    /** Shows every resident on this host (a preview's own), when there is one. */
    host?: FixtureApartmentsHost;
    /** Counts as World's first census publishes them while it still reads. */
    reading?: boolean;
  } = {},
): ApartmentsClient {
  let state: ApartmentState = {
    ...EMPTY_APARTMENTS,
    revision: 1,
    residents: [...residents, ...extra],
  };
  // As World lists them: each with the look it resolved from these
  // profiles (residentShownLook, shared/worldAppearance.ts).
  const listed = () => {
    const on = host?.() ?? null;
    return state.residents.map((resident) => ({
      ...resident,
      ...(on ?? {}),
      shown_look: residentShownLook(resident, profiles),
    }));
  };
  return {
    counts: () => ({
      ...apartmentCounts(state.residents, now),
      ...(reading ? { reading: true as const } : {}),
    }),
    async call(method, params = {}) {
      if (method === "world.apartments.list") {
        const query = parseApartmentBlocksQuery(params.query);
        return query
          ? apartmentBlocks(listed(), query, now, state.revision)
          : { ...state, residents: listed() };
      }
      if (method === "world.apartments.evict") {
        const ids = new Set(params.ids as string[]);
        state = {
          ...state,
          revision: state.revision + 1,
          residents: state.residents.filter((item) => !ids.has(item.id)),
        };
        return state;
      }
      if (method === "world.apartments.history") {
        const resident = state.residents.find((item) => item.id === params.id);
        if (!resident) throw new Error("That resident has moved out.");
        const at = (offset: number) =>
          new Date(resident.first_seen_at + offset).toISOString();
        return {
          status: "ok",
          detail: "",
          truncated: false,
          report: resident.last_report,
          messages: [
            {
              id: "m1",
              role: "user",
              text: `Please: ${resident.summary}`,
              sent_at: at(0),
            },
            {
              id: "m2",
              role: "assistant",
              text: resident.last_report ?? "Done.",
              sent_at: at(30 * 60 * 1000),
            },
          ],
        };
      }
      throw new Error("Unavailable in the Apartments fixture");
    },
    onControl: () => () => undefined,
    onStatus: () => () => undefined,
  };
}
