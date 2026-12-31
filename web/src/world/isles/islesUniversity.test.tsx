import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  type HostHarness,
  harnessSupports,
  type WorldHostHarnesses,
} from "../../../../shared/hostHarnesses";
import type { AgentProfile } from "../../../../shared/agentProfile";
import { HARNESS_REGISTRY } from "../../../../shared/harnessRegistry";
import { layoutIslands } from "../spatial/islands";
import { townLookFor } from "../spatial/look";
import type { WorldObject } from "../worldObject";
import { hidden, overlapping } from "./islesCampus.fixture";
import { islesCampusBase } from "./islesCampus";
import {
  type IslesUniversityFacts,
  islesUniversityPlace,
} from "./islesUniversity";

/*
 * The University's campus: the hiring hall at its gate and a school per
 * harness behind it. A signed-out school carries a "Log in" plate that opens
 * its panel, and while World's read of the host is stale every school
 * carries a "Stale" plate with the read's age and no actions. Synthetic
 * facts on a synthetic host.
 */

const HOUR = 60 * 60 * 1000;
const NOW = 10 * 24 * HOUR;

const row = (harness: string, state: HostHarness["state"]): HostHarness => ({
  harness,
  readiness: null,
  state,
  supports: harnessSupports(harness),
  skills: [],
  servers: [],
});

const TWO = [row("claude", "ready"), row("codex", "logged-out")];

const colleges = (stale: boolean, harnesses = TWO): WorldHostHarnesses => ({
  connection_id: "c1",
  generation: 1,
  read_at: NOW - 3 * HOUR,
  ...(stale ? { stale: { message: "The host is offline." } } : {}),
  harnesses,
});

const HOME = layoutIslands([]).islands.find((island) => island.home)!;
const BUILDING = islesCampusBase(
  HOME,
  HOME.plots.find((plot) => plot.key === "university")!,
);

const profile = (name: string, harness: string): AgentProfile =>
  ({
    id: name,
    name,
    harness,
    look: townLookFor(name),
    model: "",
    effort: "",
    role: "",
    skills: [],
    mcp_servers: [],
  }) as unknown as AgentProfile;

const place = (
  stale: boolean,
  phone = false,
  profiles: AgentProfile[] = [],
  harnesses = TWO,
) => {
  const facts: IslesUniversityFacts = {
    profiles,
    colleges: colleges(stale, harnesses),
    host: "studio",
    note: null,
    now: NOW,
    world: {} as WorldObject,
  };
  const act = {
    hire() {},
    edit() {},
    enrol() {},
    hired() {},
    college() {},
  };
  return islesUniversityPlace(facts, BUILDING, phone, act);
};

test("a signed-out school carries a Log in plate, opening its panel", () => {
  const controls = place(false).controls(2, null);
  const plate = controls.find((one) => one.id === "login:codex");
  expect(plate?.label).toBe("Log in to Codex");
  expect(plate?.card?.title).toBe("College of Codex");
  expect(plate?.up).toEqual({ target: "codex" });
  const words = renderToStaticMarkup(<>{plate!.content}</>);
  expect(words).toContain("Log in");
  expect(words).toContain("Codex is logged out on studio");
  // Its plaque stands beside it; an open school has none.
  expect(controls.some((one) => one.id === "college:codex")).toBe(true);
  expect(controls.some((one) => one.id === "login:claude")).toBe(false);
  // On its own school, turned to the camera.
  const plaque = controls.find((one) => one.id === "college:codex")!;
  expect(plate!.rect.x).toBe(plaque.rect.x);
  expect(plate!.rect.facing).toBe(true);
});

test("while World's read is stale every school carries a Stale plate with its age and no actions", () => {
  const university = place(true);
  const plates = university.labels!(2, null).filter((one) =>
    one.id.startsWith("stale:"),
  );
  expect(plates.map((one) => one.id)).toEqual(["stale:claude", "stale:codex"]);
  const words = renderToStaticMarkup(<>{plates[0]!.content}</>);
  expect(words).toContain("Stale");
  expect(words).toContain("last checked 3 h ago · no actions");
  // Nothing to press in a stale school.
  expect(
    university.controls(2, null).some((one) => one.id.startsWith("login:")),
  ).toBe(false);
  // A fresh read has none.
  expect(
    place(false).labels!(2, null).some((one) => one.id.startsWith("stale:")),
  ).toBe(false);
});

test("a phone shows each school's plaque and state, and none of its rooms", () => {
  const ids = place(false, true)
    .controls(1, null)
    .map((one) => one.id);
  expect(ids).toEqual([
    "new",
    "college:claude",
    "college:codex",
    "login:codex",
  ]);
  expect(
    place(true, true).labels!(1, null).some((one) => one.id === "stale:claude"),
  ).toBe(true);
});

const AGENTS = ["Ada", "Lin", "Kay", "Joan"].map((name) =>
  profile(name, "claude"),
);
/** As many schools as World may publish, most of them ready. */
const schools = (count: number) =>
  ["claude", "codex", "pi", "kimi", "grok", "omp", "muse", "agy"]
    .slice(0, count)
    .map((kind) =>
      row(
        kind,
        kind === "kimi"
          ? "logged-out"
          : kind === "grok"
            ? "not-installed"
            : "ready",
      ),
    );

test("no name or button lies over another as drawn, on any screen", () => {
  for (const phone of [false, true])
    for (const stale of [false, true])
      for (const count of [1, 2, 3, 5, 6, 8, 21])
        expect({
          phone,
          stale,
          count,
          over: overlapping(
            place(
              stale,
              phone,
              AGENTS,
              count === 21 ? host(4) : schools(count),
            ),
            1,
            phone,
          ),
        }).toEqual({ phone, stale, count, over: [] });
});

/** Every harness World lists for a host, the first `installed` of them there. */
const host = (installed: number) =>
  HARNESS_REGISTRY.map(({ id }, n) =>
    row(id, n < installed ? "ready" : "not-installed"),
  );
const names = (rows: readonly HostHarness[]) =>
  rows
    .filter((one) => one.state !== "not-installed")
    .map((one) => `college:${one.harness}`);

test("a framed school's names and buttons lie clear of each other too", () => {
  for (const phone of [false, true])
    for (const rows of [schools(5), schools(8), host(4), host(6)])
      for (const target of names(rows).map((id) => id.slice(8)))
        expect({
          phone,
          rows: rows.length,
          target,
          over: overlapping(place(false, phone, AGENTS, rows), 2, phone, {
            target,
          }),
        }).toEqual({ phone, rows: rows.length, target, over: [] });
});

test("a desktop opens with the installed schools' names and the hall's in sight, clear of the path, the search field and the small card, however many harnesses World lists", () => {
  expect(HARNESS_REGISTRY.length).toBeGreaterThan(20);
  for (const rows of [
    ...[1, 2, 3, 5, 6].map(schools),
    ...[1, 2, 3, 4, 6].map(host),
  ])
    expect({
      rows: names(rows),
      hidden: hidden(place(false, false, AGENTS, rows), [
        "hall",
        ...names(rows),
      ]),
    }).toEqual({ rows: names(rows), hidden: [] });
});

test("a phone opens with the first installed school's name in sight", () => {
  for (const rows of [schools(5), host(4)])
    expect(
      hidden(place(false, true, AGENTS, rows), ["hall", names(rows)[0]!], true),
    ).toEqual([]);
});

test("a school's rooms say what they hold, and name its agents, once it is framed", () => {
  const university = place(false, false, [
    profile("Ada", "claude"),
    profile("Lin", "codex"),
  ]);
  const text = (level: 1 | 2, target: string | null, id: string) =>
    university.controls(level, target).find((one) => one.id === id)?.text;
  expect(text(1, null, "agents:claude")).toBe("Lecture hall");
  expect(text(2, "claude", "agents:claude")).toBe("Lecture hall · 1 agent");
  expect(text(1, null, "seat:Ada")).toBeUndefined();
  expect(text(2, "claude", "seat:Ada")).toBe("Ada");
  // Everyone stands in the hiring hall, whatever is framed.
  for (const [level, target] of [
    [1, null],
    [2, "claude"],
  ] as const)
    expect(
      university
        .controls(level, target)
        .filter((one) => one.id.startsWith("profile:")),
    ).toHaveLength(2);
  expect(university.steps(1, null)).toEqual([]);
  expect(university.steps(2, "claude")).toEqual([
    { label: "Claude Code", level: 2, target: "claude" },
  ]);
});

test("a school framed is a part of the campus, and every plate stands on the building the town makes room from", () => {
  const university = place(false, false, [profile("Ada", "claude")]);
  const { base, grown } = university.campus.opening;
  const all = university.ground(1, null);
  expect(all).toEqual({ x: 0, z: 0, ...grown });
  const one = university.ground(2, "claude");
  expect(one.w).toBeLessThan(grown.w);
  expect(Math.abs(one.x) + one.w / 2).toBeLessThanOrEqual(grown.w / 2 + 0.01);
  for (const { rect } of university.controls(2, "claude")) {
    expect(Math.abs(rect.x - base.x)).toBeLessThanOrEqual(base.w / 2);
    expect(Math.abs(rect.z - base.z)).toBeLessThanOrEqual(base.d / 2);
  }
});
