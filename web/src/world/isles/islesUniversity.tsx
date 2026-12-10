import { Landmark } from "lucide-react";
import type * as React from "react";
import { Suspense } from "react";
import { CircleGeometry, ConeGeometry, TorusGeometry } from "three";
import {
  type AgentProfile,
  PROFILE_LIMITS,
} from "../../../../shared/agentProfile";
import { harnessColour, harnessName } from "../../../../shared/harnessLabels";
import { harnessEntry } from "../../../../shared/harnessRegistry";
import {
  type HarnessServer,
  type HostHarness,
  hireWarning,
  hostHarness,
  type WorldHostHarnesses,
} from "../../../../shared/hostHarnesses";
import { lazyWithReload } from "../../lazyWithReload";
import { UNIVERSITY_FULL } from "../places/university/universityText";
import { townLetterAge } from "../places/post/model";
import { townLookOf } from "../agentProfiles";
import {
  type CollegeFloorState,
  collegeFloorState,
  collegeTower,
} from "../colleges";
import type { WorldObject } from "../worldObject";
import type { TownInPlaceLevel, TownInPlaceStep } from "../spatial/inPlace";
import { islesFigure } from "./islesFigure";
import {
  gableGeo,
  glass,
  type IslesKit,
  islesPrototypeFrame,
  islesPrototypeRect,
  lit,
} from "./islesKit";
import type {
  IslesInPlaceControl,
  IslesInPlaceLabel,
  IslesInPlacePlace,
} from "./islesPlaceController";
import { ISLES_GROUND } from "./islesPlaces";
import "./islesCivicInside.css";
import "./islesUniversity.css";

/**
 * The University opened in place in the World view (world-view design D6,
 * D7; agent-university): the prototype's hiring hall and colleges
 * (docs/design/world-view/prototype.html, the University's `build`,
 * `rebuildHall` and `buildFloors`), in its units. The hall holds every
 * saved agent profile (World's profiles store, agentProfiles.ts) on a pool
 * of light in its harness's colour, in the look the profile keeps, with a
 * Hire tag that opens World's launcher with the profile chosen, and a
 * "+ New agent" spot that opens the profile editor. Above, the colleges
 * on the University's host from World's one published harness list
 * (colleges.ts, as Town's University reads it): a floor per installed
 * harness, open, signed out or stale, cut into a Library of its skills, a
 * Laboratory of its MCP servers and a Lecture hall of its models and saved
 * agents, with one boarded band for the harnesses not installed. Every
 * plaque and room opens the University's one panel for that harness
 * (places/university/UniversityCards.tsx, Town's too).
 */

// The cards load when the first opens, not with the World view.
const cards = () => import("../places/university/UniversityCards");
const HarnessBody = lazyWithReload("isles-university-harness", () =>
  cards().then((module) => ({ default: module.UniversityHarness })),
);
const OthersBody = lazyWithReload("isles-university-others", () =>
  cards().then((module) => ({ default: module.UniversityNotInstalled })),
);
const reading = <p className="isles-library-card-sub">Reading…</p>;

const P = 0.5;
const FL = 0.27;
const CEIL = 3.6;
const FH = 2.9;
const BH = 1.3;
const FD = 2.3;
const BZ = -2.45;
/** At most this many colleges, the tower's height. */
const COLLEGES = 6;
/** At most this many students drawn in a college's lecture hall. */
const STUDENTS = 4;
/** A student's seat along its lecture hall's bench. */
const SEAT = (n: number) => 2.85 + n * 0.92;

const stone = lit("#efe3c8");
const stoneD = lit("#dccdab");
const slate = lit("#4a5878");
const gold = lit("#d4a142");
const plaster = lit("#f3ead6");
const wood = lit("#6e4a30");
const woodD = lit("#553824");

/** How a floor stands: World's college state (colleges.ts). */
type CollegeState = "ok" | "out" | "stale" | "none";

const STATE_OF: Record<CollegeFloorState, CollegeState> = {
  open: "ok",
  locked: "out",
  stale: "stale",
  missing: "none",
};

export type IslesUniversityFacts = {
  profiles: readonly AgentProfile[];
  /** The University's host's harnesses as World published them. */
  colleges: WorldHostHarnesses | null;
  /** The host the colleges describe. */
  host: string | null;
  /** Why the colleges are not shown, or are not current. */
  note: string | null;
  /** The clock's time the facts were read at, for a stale floor's age. */
  now?: number;
  world: WorldObject;
};

/** What the University's cards do in the World view. */
export type IslesUniversityActions = {
  /** Hire: World's launcher with the profile chosen. */
  hire(profile: AgentProfile): void;
  /** The profile editor; a new profile without an id. */
  edit(id?: string): void;
  /** + New agent with this harness. */
  enrol(harness: string): void;
  /** A hire from a college's panel was confirmed. */
  hired(started: {
    connectionId: string;
    generation: number;
    terminalId: string;
  }): void;
  /** A panel's Open <harness>: that college's card. */
  college(harness: string): void;
};

type College = {
  kind: string;
  name: string;
  state: CollegeState;
  /** World's row for it; null for the Other harnesses band. */
  row: HostHarness | null;
  students: AgentProfile[];
  /** The band's harnesses not installed on the host. */
  others?: HostHarness[];
};

/**
 * The colleges, bottom up, in World's order: a floor per installed
 * harness, then one boarded band for the rest.
 */
function colleges(facts: IslesUniversityFacts): College[] {
  const { floors, others } = collegeTower(facts.colleges);
  const list: College[] = floors
    .slice(0, COLLEGES - (others.length ? 1 : 0))
    .map((kind) => ({
      kind,
      name: harnessName(kind),
      state: STATE_OF[collegeFloorState(facts.colleges, kind)],
      row: hostHarness(facts.colleges, kind) ?? null,
      students: facts.profiles.filter((p) => p.harness === kind),
    }));
  if (others.length)
    list.push({
      kind: "others",
      name: "Other harnesses",
      state: "none",
      row: null,
      students: [],
      others,
    });
  return list;
}

const count = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

/**
 * A college's plaque line: in Town's words for its accessible name, and
 * `short`, the prototype's, on the plaque itself.
 */
function summaryOf(college: College, short = false) {
  if (college.others)
    return short
      ? `${college.others.length} not installed here`
      : `${college.others.length} not installed here · how to install`;
  if (college.state === "out") return "signed out · Log in";
  if (college.state === "stale") return "last read · not current";
  const skills = college.row?.skills.length ?? 0;
  const servers = college.row?.servers.length ?? 0;
  return short
    ? `${count(skills, "skill")} · ${servers} MCP · ${count(college.students.length, "agent")}`
    : [
        count(skills, "skill"),
        count(servers, "MCP server"),
        count(college.students.length, "saved agent"),
      ].join(" · ");
}

/** A server's rack light, by its state. */
const RACK: Record<HarnessServer["state"], string | null> = {
  enabled: "#3fae6a",
  "needs-approval": "#e0a030",
  "needs-sign-in": "#e0a030",
  disabled: "#9ea3a8",
  "not-attachable": null,
};

const heightOf = (college: College) => (college.state === "none" ? BH : FH);

/** Each college's floor height over the upper level's base. */
function floorsY(list: readonly College[]) {
  let y = 0.2;
  return list.map((college) => {
    const at = y;
    y += heightOf(college);
    return at;
  });
}

const towerHeight = (list: readonly College[]) =>
  0.2 + list.reduce((sum, college) => sum + heightOf(college), 0);

/** A colour halfway to the floor's, for a pool of light. */
function pool(colour: string) {
  const hex = (c: string) =>
    [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16));
  const [a, b] = [hex(colour), hex("#e9d9b8")];
  return `#${a
    .map((v, i) =>
      Math.round((v + b[i]!) / 2)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** The hall's slots: profiles, then the New agent spot. */
function roster(facts: IslesUniversityFacts, phone: boolean) {
  const size = phone ? 3 : 9;
  const shown = facts.profiles.slice(0, size - 1);
  return {
    shown,
    more: facts.profiles.length - shown.length,
    x: (i: number) => (phone ? (i - 1) * 1.4 : -6.2 + i * 1.45),
  };
}

function clockTower(k: IslesKit, y: number, z: number) {
  const t = k.grp(0, y, z);
  k.box(2.6, 3.8, 2.2, stone, 0, 1.9, 0, t);
  k.box(2.9, 0.22, 2.5, stoneD, 0, 3.85, 0, t);
  k.mesh(new CircleGeometry(0.72, 16), lit("#f7f2e6"), 0, 2.55, 1.11, t);
  k.mesh(new TorusGeometry(0.74, 0.06, 6, 16), gold, 0, 2.55, 1.12, t);
  k.box(0.06, 0.4, 0.02, lit("#2e3439"), 0, 2.72, 1.15, t);
  k.box(0.04, 0.58, 0.02, lit("#2e3439"), 0.12, 2.6, 1.16, t).rotation.z = -1.2;
  k.box(2.0, 1.2, 1.7, stone, 0, 4.55, 0, t);
  for (const x of [-0.6, 0.6])
    k.box(0.38, 0.8, 0.06, lit("#2a2f3a"), x, 4.55, 0.86, t);
  k.mesh(new ConeGeometry(1.35, 1.8, 4), slate, 0, 6.05, 0, t).rotation.y =
    Math.PI / 4;
}

/** The roof and clock behind, at `y`. */
function crown(k: IslesKit, y: number) {
  k.mesh(gableGeo(15.4, 1.8, 1.2), slate, 0, y + 0.15, -3.4);
  k.box(15.6, 0.2, 2.0, stoneD, 0, y + 0.1, -3.4);
  clockTower(k, y + 0.2, -3.4);
}

/** The hiring hall, from the plot's centre on the ground. */
function hall(k: IslesKit, facts: IslesUniversityFacts, phone: boolean) {
  // Plank floor: warm boards and their seams.
  k.box(14.8, 0.04, 4.4, lit("#a87648"), 0, FL + 0.02, -0.2);
  for (let n = 0; n < 11; n++)
    k.box(14.8, 0.005, 0.03, lit("#7d5232"), 0, FL + 0.045, -2.3 + n * 0.4);
  k.box(14.8, CEIL - FL, 0.14, plaster, 0, (CEIL + FL) / 2, BZ);
  k.box(14.8, 1.0, 0.1, wood, 0, FL + 0.5, BZ + 0.09);
  for (let i = 0; i < 12; i++)
    k.box(1.0, 0.66, 0.03, woodD, -6.6 + i * 1.2, FL + 0.5, BZ + 0.15);
  k.box(14.8, 0.08, 0.14, gold, 0, FL + 1.02, BZ + 0.12);
  const win = glass("#33466e");
  for (const x of [-5.1, -2.6, 0, 2.6]) {
    k.box(0.8, 1.5, 0.05, win, x, 2.25, BZ + 0.08);
    k.mesh(new CircleGeometry(0.4, 10, 0, Math.PI), win, x, 3.0, BZ + 0.08);
  }
  for (const x of [-6.35, -3.85, -1.3, 1.3, 3.85])
    k.box(0.3, CEIL - FL, 0.2, stoneD, x, (CEIL + FL) / 2, BZ + 0.11);
  for (const x of [-7.5, 7.5]) {
    k.box(0.32, CEIL, 4.7, stone, x, CEIL / 2, -0.2);
    k.box(0.46, 0.22, 4.8, stoneD, x, CEIL + 0.05, -0.2);
  }
  k.box(15.3, 0.2, 0.32, stoneD, 0, CEIL + 0.05, BZ);
  for (const x of [-3.8, 3.8]) {
    k.cyl(0.012, 0.012, 0.5, 4, lit("#333333"), x, CEIL - 0.25, -1.6);
    k.mesh(
      new ConeGeometry(0.22, 0.16, 10, 1, true),
      gold,
      x,
      CEIL - 0.55,
      -1.6,
    );
  }
  // The lift: a gold cage at the right end, up to the colleges.
  const lift = k.grp(6.75, 0, -1.6);
  for (let i = 0; i < 6; i++)
    k.cyl(
      0.02,
      0.02,
      CEIL - FL,
      4,
      gold,
      -0.4 + i * 0.16,
      (CEIL + FL) / 2,
      0.45,
      lift,
    );
  k.box(0.95, 0.06, 0.95, gold, 0, CEIL - 0.05, 0, lift);
  k.box(0.95, 0.06, 0.95, gold, 0, FL + 0.03, 0, lift);
  k.box(
    0.85,
    CEIL - FL - 0.1,
    0.04,
    lit("#2a2f3a"),
    0,
    (CEIL + FL) / 2,
    -0.42,
    lift,
  );
  crown(k, CEIL);
  // Each profile on a pool of light in its harness's colour.
  const { shown, x } = roster(facts, phone);
  shown.forEach((profile, i) => {
    const disc = k.mesh(
      new CircleGeometry(0.62, 20),
      lit(pool(harnessColour(profile.harness))),
      x(i),
      FL + 0.03,
      -0.6,
    );
    disc.rotation.x = -Math.PI / 2;
    islesFigure(
      k,
      townLookOf(profile.look),
      "stand",
      { x: x(i), y: FL, z: -0.6 },
      { scale: 0.86 },
    );
  });
  // The New agent spot: a gold ring of dashes and a cross.
  const spot = k.grp(x(shown.length), FL + 0.01, -0.6);
  for (let n = 0; n < 14; n++) {
    const a = (n / 14) * Math.PI * 2;
    k.box(
      0.16,
      0.02,
      0.05,
      gold,
      Math.cos(a) * 0.48,
      0.01,
      Math.sin(a) * 0.48,
      spot,
    ).rotation.y = -a;
  }
  k.box(0.36, 0.05, 0.07, gold, 0, 0.03, 0, spot);
  k.box(0.07, 0.05, 0.36, gold, 0, 0.03, 0, spot);
}

/** The colleges, from the upper level's base. */
function floors(k: IslesKit, facts: IslesUniversityFacts) {
  const list = colleges(facts);
  const ys = floorsY(list);
  const fz = BZ + FD;
  list.forEach((college, i) => {
    const g = k.grp(0, ys[i]!, 0);
    const h = heightOf(college);
    const colour = harnessColour(college.kind);
    k.box(15.2, 0.14, FD + 0.1, lit("#a87648"), 0, 0.07, BZ + FD / 2, g);
    k.box(15.2, 0.1, 0.08, lit(colour), 0, 0.1, fz + 0.04, g);
    for (const x of [-7.5, 7.5])
      k.box(0.32, h, FD + 0.1, stone, x, h / 2, BZ + FD / 2, g);
    if (college.state === "none") {
      // Not installed: boarded up.
      k.box(14.7, h - 0.14, 0.1, lit("#7a5a3a"), 0, h / 2 + 0.07, BZ, g);
      for (let n = 0; n < 4; n++)
        k.box(
          14.4,
          0.22,
          0.06,
          lit(n % 2 ? "#8b6a46" : "#9a7650"),
          0,
          0.32 + n * 0.25,
          fz - 0.05,
          g,
        ).rotation.z = (n % 2 ? 1 : -1) * 0.012;
      return;
    }
    const wall =
      college.state === "ok"
        ? "#ece1c8"
        : college.state === "out"
          ? "#8a7f96"
          : "#b9b4a8";
    k.box(4.85, h - 0.14, 0.1, lit(wall), -4.95, h / 2 + 0.07, BZ, g);
    k.box(
      4.4,
      h - 0.14,
      0.1,
      lit(college.state === "ok" ? "#f4f4f0" : "#9ea3a8"),
      -0.3,
      h / 2 + 0.07,
      BZ,
      g,
    );
    k.box(4.4, h - 0.14, 0.1, lit(wall), 4.2, h / 2 + 0.07, BZ, g);
    for (const x of [-2.5, 1.95])
      k.box(
        0.12,
        h - 0.14,
        FD,
        lit("#e7dcc2"),
        x,
        h / 2 + 0.07,
        BZ + FD / 2,
        g,
      );
    // Library: a book per skill (up to two shelves of six) in the
    // harness's colour.
    k.box(4.3, 1.45, 0.36, lit("#5a3a24"), -4.95, 0.86, BZ + 0.22, g);
    for (const sy of [0.55, 1.05, 1.5])
      k.box(4.2, 0.05, 0.34, lit("#7a5135"), -4.95, sy, BZ + 0.26, g);
    const books = [colour, "#3d5a80", "#6a8a5a", "#8a5a7a"];
    const skills = Math.min(college.row?.skills.length ?? 0, 12);
    for (let n = 0; n < skills; n++)
      k.box(
        0.26,
        0.4,
        0.26,
        lit(books[n % books.length]!),
        -6.75 + (n % 6) * 0.34,
        n < 6 ? 1.27 : 0.77,
        BZ + 0.3,
        g,
      );
    k.box(1.4, 0.06, 0.7, wood, -4.4, 0.78, BZ + 1.4, g);
    // Laboratory: a rack per MCP server (up to four), its lights in the
    // server's state; a bare wall without servers.
    const servers = college.row?.servers.slice(0, 4) ?? [];
    servers.forEach((server, n) => {
      const x = -1.8 + n * 0.85;
      k.box(0.6, 1.35, 0.38, lit("#4a525c"), x, 0.82, BZ + 0.26, g);
      const light = RACK[server.state];
      for (let j = 0; j < 3; j++)
        k.box(
          0.07,
          0.05,
          0.02,
          light ? glass(light) : lit("#3a3f45"),
          x - 0.14 + j * 0.14,
          0.95,
          BZ + 0.46,
          g,
        );
    });
    if (!servers.length)
      k.box(3.6, 1.0, 0.3, lit("#8a8f96"), -0.3, 0.64, BZ + 0.3, g);
    // Laboratory: a bench of flasks.
    k.box(2.6, 0.08, 0.55, lit("#2d3640"), -0.3, 0.76, BZ + 1.5, g);
    for (const x of [-1.5, 0.9])
      k.box(0.06, 0.64, 0.5, lit("#2d3640"), x, 0.44, BZ + 1.5, g);
    ["#8fd0ff", "#ffb0c0", "#c3f0a0"].forEach((fc, n) =>
      k.cyl(0.05, 0.08, 0.2, 8, lit(fc), -0.9 + n * 0.3, 0.9, BZ + 1.5, g),
    );
    // Lecture hall: a blackboard and its students.
    k.box(2.6, 1.0, 0.06, lit("#26352c"), 4.2, 1.2, BZ + 0.1, g);
    // The lectern beside the students' bench.
    k.box(0.5, 0.9, 0.4, wood, 6.3, 0.55, BZ + 1.85, g);
    college.students
      .slice(0, STUDENTS)
      .forEach((profile, n) =>
        islesFigure(
          k,
          townLookOf(profile.look),
          "stand",
          { x: SEAT(n), y: 0.14, z: BZ + 1.3 },
          { scale: 0.66 },
        ),
      );
    if (college.state === "out")
      // Logged out: a curtain across the front.
      k.box(14.6, h - 0.3, 0.04, lit("#4a2f5c"), 0, h / 2 + 0.1, fz - 0.2, g);
  });
  crown(k, towerHeight(list));
}

/** A profile's card: what it is, and Hire or why it can't be hired. */
function ProfileCard({
  profile,
  note,
  blocked,
  hire,
  edit,
}: {
  profile: AgentProfile;
  note: string | null;
  blocked: boolean;
  hire(): void;
  edit(): void;
}) {
  const tier = [profile.model, profile.effort, profile.permission]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="isles-library-card">
      <p className="isles-library-card-sub">
        {harnessName(profile.harness)}
        {tier ? ` · ${tier}` : " · its own defaults"}
      </p>
      {profile.role ? <p>{profile.role}</p> : null}
      {profile.skills.length ? (
        <>
          <h5>Skills</h5>
          <p className="isles-library-card-sub">{profile.skills.join(", ")}</p>
        </>
      ) : null}
      {note ? <p className="isles-library-card-sub">{note}</p> : null}
      <div className="isles-uni-actions">
        <button
          type="button"
          className="isles-post-answer"
          disabled={blocked}
          onClick={hire}
        >
          Hire
        </button>
        <button type="button" onClick={edit}>
          Edit profile
        </button>
      </div>
    </div>
  );
}

/**
 * The University opened in place at `at` (its floor's centre in world
 * metres; its building's centre `dz` in front of its plot's), its cards
 * doing `act`.
 */
export function islesUniversityPlace(
  facts: IslesUniversityFacts,
  at: { x: number; y: number; z: number },
  building: { w: number; h: number; d: number },
  dz: number,
  phone: boolean,
  act: IslesUniversityActions,
): IslesInPlacePlace {
  const rect = islesPrototypeRect(at, ISLES_GROUND, dz);
  const UP = (at.y + building.h - ISLES_GROUND) / P;
  const { shown, more, x } = roster(facts, phone);
  const list = colleges(facts);
  const ys = floorsY(list);
  const H = towerHeight(list);

  const firstControls: IslesInPlaceControl[] = shown.map((profile, i) => {
    // Why World would refuse its start on this host, as Town says it.
    const note = hireWarning(profile, facts.colleges);
    const blocked = note !== null;
    const tier = profile.model || profile.effort || "own model";
    return {
      id: `profile:${profile.id}`,
      label: `${profile.name}, ${harnessName(profile.harness)} · ${tier}${note ? `: can't hire, ${note}` : ""}`,
      look: "uni-tag",
      rect: rect(x(i), FL + 2.42, -0.6, 1.35, phone ? 0.7 : 0.96),
      card: {
        title: profile.name,
        body: (
          <ProfileCard
            profile={profile}
            note={note}
            blocked={blocked}
            hire={() => act.hire(profile)}
            edit={() => act.edit(profile.id)}
          />
        ),
      },
      content: (
        <span
          className="isles-uni-tag"
          style={
            { "--c": harnessColour(profile.harness) } as React.CSSProperties
          }
        >
          <b>{profile.name}</b>
          <small>
            {profile.harness} · {tier}
          </small>
          <em data-blocked={blocked || undefined}>
            {blocked ? "Can't hire" : "Hire"}
          </em>
        </span>
      ),
    };
  });
  firstControls.push({
    id: "new",
    label:
      more > 0
        ? `New agent, or ${more} more profiles in the editor`
        : "New agent",
    look: "uni-new",
    rect: rect(x(shown.length), FL + 1.1, -0.6, 1.35, 0.6),
    run: () => act.edit(),
    content: (
      <span className="isles-uni-new">
        <b>+ New agent</b>
        <small>
          {more > 0 ? `${more} more in the editor` : "choose a harness"}
        </small>
      </span>
    ),
  });
  firstControls.push({
    id: "colleges",
    label: "Up to the colleges",
    look: "library-bar",
    text: "▲ Up to the colleges",
    up: { target: null },
    rect: rect(0, CEIL + 0.9, BZ, 3.4, 0.5),
  });
  const firstLabels: IslesInPlaceLabel[] = facts.profiles.length
    ? []
    : [
        {
          id: "empty",
          look: "post-none",
          rect: rect(0, FL + 1.6, -0.6, 5, 0.5),
          content: <span>No saved agent profile yet.</span>,
        },
      ];

  // A college's one panel (Town's): its plaque and each room open it, at
  // the part that room holds.
  const panel = (
    college: College,
    focus?: "skills" | "mcp" | "agents",
  ): React.ReactNode =>
    college.others ? (
      <Suspense fallback={reading}>
        <OthersBody harnesses={college.others} />
      </Suspense>
    ) : facts.colleges && college.row ? (
      <Suspense fallback={reading}>
        <HarnessBody
          host={facts.colleges}
          row={college.row}
          profiles={facts.profiles}
          world={facts.world}
          {...(focus ? { focus } : {})}
          compact
          hostName={facts.host}
          onHired={(_profile, started) => act.hired(started)}
          onCollege={act.college}
        />
      </Suspense>
    ) : (
      reading
    );
  // As the prototype's college card: a tile in the harness's colour and
  // what the college holds under its name.
  const cardOf = (
    college: College,
    title: string,
    focus?: "skills" | "mcp" | "agents",
  ) => ({
    title,
    body: panel(college, focus),
    dock: "right" as const,
    ...(college.row
      ? {
          sub: `${count(college.row.skills.length, "skill")} · ${college.row.servers.length} MCP · ${count(facts.profiles.filter((p) => p.harness === college.kind).length, "agent")}`,
          icon: <Landmark size={22} />,
          tone: harnessColour(college.kind),
        }
      : {}),
  });
  const full = facts.profiles.length >= PROFILE_LIMITS.profiles;
  const secondControls: IslesInPlaceControl[] = list.flatMap((college, i) => {
    const y = UP + ys[i]!;
    const title = college.others ? college.name : `College of ${college.name}`;
    const plaque: IslesInPlaceControl = {
      id: `college:${college.kind}`,
      label: `${title}: ${summaryOf(college)}`,
      look: "uni-college",
      // On a phone, against the floor's left wall over its Library.
      rect: rect(
        phone ? -2.5 : -10.5,
        y + heightOf(college) / 2,
        BZ + FD,
        phone ? 10 : 5.4,
        // Room for its name and its line at their full height.
        phone ? 1.45 : 1.05,
      ),
      card: cardOf(college, title),
      // Pressed, its floor is framed with the card beside it.
      up: { target: college.kind },
      content: (
        <span
          className="isles-uni-college"
          data-state={college.state}
          style={
            {
              "--c": college.others ? "#8a6a46" : harnessColour(college.kind),
              "--n": title.length,
            } as React.CSSProperties
          }
        >
          <b>{title}</b>
          <small>{summaryOf(college, true)}</small>
        </span>
      ),
    };
    // On a phone the plaques alone: each opens the whole panel.
    if (phone) return [plaque];
    // A signed-out floor's "Log in" plate across its front, as the
    // prototype's; it opens the college's panel, whose Log in starts it.
    if (college.state === "out")
      return [
        plaque,
        {
          id: `login:${college.kind}`,
          label: `Log in to ${college.name}`,
          look: "uni-plate",
          rect: rect(0, y + heightOf(college) / 2, BZ + FD, 6.2, 0.62),
          card: cardOf(college, title),
          up: { target: college.kind },
          content: (
            <span className="isles-uni-plate" data-state="out">
              <b>Log in</b>
              <small>
                {college.name} is logged out
                {facts.host ? ` on ${facts.host}` : ""}
              </small>
            </span>
          ),
        },
      ];
    if (college.state !== "ok" || !college.row) return [plaque];
    const name = college.name;
    const row = college.row;
    const room = (
      id: "skills" | "mcp" | "agents",
      x: number,
      text: string,
      label: string,
    ): IslesInPlaceControl => ({
      id: `${id}:${college.kind}`,
      label,
      look: "uni-room",
      text,
      rect: rect(x, y + 1.95, BZ + 0.2, 2.6, 0.36),
      card: cardOf(college, title, id),
    });
    const seated = college.students.slice(0, STUDENTS);
    return [
      plaque,
      room(
        "skills",
        -4.95,
        `Library · ${count(row.skills.length, "skill")}`,
        `${name} skills: ${count(row.skills.length, "skill")}`,
      ),
      room(
        "mcp",
        -0.3,
        `Laboratory · ${row.servers.length} MCP`,
        `${name} MCP servers: ${count(row.servers.length, "server")}`,
      ),
      room(
        "agents",
        4.2,
        `Lecture hall · ${count(college.students.length, "agent")}`,
        `${name} saved agents: ${count(college.students.length, "saved agent")}`,
      ),
      ...seated.map(
        (student, n): IslesInPlaceControl => ({
          id: `seat:${student.id}`,
          label: `Edit ${student.name}`,
          look: "uni-seat",
          text: student.name,
          rect: rect(SEAT(n), y + 0.32, BZ + 1.6, 0.86, 0.3),
          run: () => act.edit(student.id),
        }),
      ),
      {
        id: `enrol:${college.kind}`,
        label: full
          ? `New agent with ${name}: ${UNIVERSITY_FULL}`
          : `New agent with ${name}`,
        look: "uni-enrol",
        // The prototype's "+ Enrol", in the seat after the students.
        text: "+ Enrol",
        rect: rect(SEAT(seated.length), y + 0.32, BZ + 1.6, 0.86, 0.3),
        ...(full
          ? {
              card: {
                title: `New agent with ${name}`,
                body: <p>{UNIVERSITY_FULL}.</p>,
              },
            }
          : { run: () => act.enrol(college.kind) }),
      },
    ];
  });
  secondControls.push({
    id: "hall",
    label: "Down to the hiring hall",
    look: "library-bar",
    text: "▼ Hiring hall",
    down: true,
    // On a phone clear of the bottom plaque's line, its words wider than it.
    rect: rect(phone ? 6 : 9.4, UP + 0.8, BZ + FD, 2.4, 0.5),
  });
  // Each open college's blackboard: the models, efforts and permission
  // modes World maps when it starts that harness (its one registry).
  const boards: IslesInPlaceLabel[] = phone
    ? []
    : list.flatMap((college, i) => {
        if (college.state !== "ok" || college.others) return [];
        const launch = harnessEntry(college.kind).launch;
        const lines = launch
          ? launch.models.length
            ? ["MODELS", ...launch.models]
            : launch.efforts.length
              ? ["EFFORTS", ...launch.efforts]
              : []
          : [];
        return [
          {
            id: `board:${college.kind}`,
            look: "uni-board",
            rect: rect(4.2, UP + ys[i]! + 1.2, BZ + 0.15, 2.4, 0.8),
            content: (
              <span className="isles-uni-board">
                <span>{lines[0] ?? "MODELS"}</span>
                <span>
                  {lines.length ? lines.slice(1).join(" · ") : "its own"}
                </span>
              </span>
            ),
          },
        ];
      });
  // A stale floor's plate, as the prototype's: shown, but no actions.
  const readAt = facts.colleges?.read_at ?? null;
  const checked =
    readAt !== null && facts.now !== undefined
      ? `last checked ${townLetterAge(readAt, facts.now)}`
      : "last read";
  const stale: IslesInPlaceLabel[] = phone
    ? []
    : list.flatMap((college, i) =>
        college.state === "stale"
          ? [
              {
                id: `stale:${college.kind}`,
                look: "uni-plate",
                rect: rect(
                  0,
                  UP + ys[i]! + heightOf(college) / 2,
                  BZ + FD,
                  6.2,
                  0.62,
                ),
                content: (
                  <span className="isles-uni-plate" data-state="stale">
                    <b>Stale</b>
                    <small>{checked} · no actions</small>
                  </span>
                ),
              },
            ]
          : [],
      );
  const secondLabels: IslesInPlaceLabel[] = facts.note
    ? [
        ...stale,
        ...boards,
        {
          id: "note",
          look: "post-none",
          rect: rect(0, UP + H + 0.6, BZ + FD, 6, 0.5),
          content: <span>{facts.note}</span>,
        },
      ]
    : [...stale, ...boards];

  const named = (target: string | null) =>
    list.find((college) => college.kind === target) ?? null;
  const steps = (
    level: TownInPlaceLevel,
    target: string | null,
  ): readonly TownInPlaceStep[] => {
    const college = level === 2 ? named(target) : null;
    return level === 2
      ? [
          { label: "Hiring hall", level: 1, target: null },
          { label: "Colleges", level: 2, target: null },
          ...(college
            ? [{ label: college.name, level: 2 as const, target: college.kind }]
            : []),
        ]
      : [{ label: "Hiring hall", level: 1, target: null }];
  };
  return {
    key: "university",
    name: "University",
    // The prototype's search field under the path (InPlaceSearch.tsx).
    search: { placeholder: "Search agents: name, harness, skill" },
    hasUpper: true,
    steps,
    controls: (level) => (level === 2 ? secondControls : firstControls),
    labels: (level) => (level === 2 ? secondLabels : firstLabels),
    drawing: {
      key: "university",
      at,
      size: building,
      rise: (H + 7.6) * P,
      walls: 0xefe3c8,
      civic: true,
      facts: JSON.stringify([
        shown.map((p) => [p.id, p.harness, p.look]),
        list.map((c) => [
          c.kind,
          c.state,
          c.row?.skills.length ?? 0,
          c.row?.servers.slice(0, 4).map((server) => server.state) ?? [],
          c.students.slice(0, STUDENTS).map((p) => p.look),
        ]),
        phone,
      ]),
      inside: [],
      upper: [],
      art: {
        inside: (k) => hall(k, facts, phone),
        upper: (k) => floors(k, facts),
      },
    },
    frame: (level, target) => {
      // A college chosen: its whole floor, in the room the docked card
      // leaves on the left (a phone's card is a sheet below).
      const at = level === 2 ? list.findIndex((c) => c.kind === target) : -1;
      if (at >= 0)
        return islesPrototypeFrame(
          rect,
          0,
          UP + ys[at]! + heightOf(list[at]!) / 2,
          -0.3,
          phone ? 23.5 : 21,
          phone,
          phone ? 16 : 10.5,
        );
      return level === 2
        ? islesPrototypeFrame(
            rect,
            0,
            UP + H / 2 + 1,
            -1,
            phone ? Math.max(85, H * 5.8) : Math.max(36, H * 2.7),
            phone,
            phone ? 16 : 25,
          )
        : // The hiring hall close, its alcoves across the frame, as the
          // prototype's: the clock tower rises out of the top.
          // A desktop's centred on its slots (x(0) to the New agent's).
          islesPrototypeFrame(
            rect,
            phone ? 0 : -0.4,
            phone ? 1.6 : 2.0,
            -0.3,
            phone ? 23.5 : 11.5,
            phone,
            phone ? 5.2 : 11.2,
          );
    },
  };
}
