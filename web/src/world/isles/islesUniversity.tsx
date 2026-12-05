import { CircleGeometry, ConeGeometry, TorusGeometry } from "three";
import type { AgentProfile } from "../../../../shared/agentProfile";
import { harnessColour, harnessName } from "../../../../shared/harnessLabels";
import type { LauncherCatalog } from "../agentProfiles";
import { readinessNote, townLookOf } from "../agentProfiles";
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

/**
 * The University opened in place in the World view (world-view design D6,
 * D7; agent-university): the prototype's hiring hall and colleges
 * (docs/design/world-view/prototype.html, the University's `build`,
 * `rebuildHall` and `buildFloors`), in its units. The hall holds every
 * saved agent profile (World's profiles store, agentProfiles.ts) on a pool
 * of light in its harness's colour, in the look the profile keeps, with a
 * Hire tag that opens World's launcher with the profile chosen, and a
 * "+ New agent" spot that opens the profile editor. Above, one college
 * floor per harness on the default host, as its launcher catalog reports
 * it: ready, logged out, not installed (boarded up) or not yet checked,
 * and the profiles of that harness as its students.
 */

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

const stone = lit("#efe3c8");
const stoneD = lit("#dccdab");
const slate = lit("#4a5878");
const gold = lit("#d4a142");
const plaster = lit("#f3ead6");
const wood = lit("#6e4a30");
const woodD = lit("#553824");

/** A harness's state on the host, from its launcher catalog. */
type CollegeState = "ok" | "out" | "none" | "unknown";

export type IslesUniversityFacts = {
  profiles: readonly AgentProfile[];
  /** The default host's launcher catalog; null until read. */
  catalog: LauncherCatalog | null;
  /** The host the colleges describe. */
  host: string | null;
  /** Why the catalog is not shown, when it is not. */
  note: string | null;
};

type College = {
  kind: string;
  name: string;
  state: CollegeState;
  note: string | null;
  students: AgentProfile[];
};

function stateOf(kind: string, catalog: LauncherCatalog | null): CollegeState {
  if (!catalog) return "unknown";
  if (!catalog.kinds.includes(kind)) return "none";
  const ready = catalog.readiness.find((r) => r.kind === kind);
  if (!ready || ready.installed === null) return "unknown";
  if (ready.installed === false) return "none";
  if (ready.logged_in === false) return "out";
  return ready.logged_in === true ? "ok" : "unknown";
}

const STATE_RANK: Record<CollegeState, number> = {
  ok: 0,
  unknown: 1,
  out: 2,
  none: 3,
};

/** The colleges, bottom up: ready ones first, then by students. */
function colleges(facts: IslesUniversityFacts): College[] {
  const kinds = new Set<string>(facts.catalog?.kinds ?? []);
  for (const profile of facts.profiles) kinds.add(profile.harness);
  return [...kinds]
    .map((kind) => ({
      kind,
      name: harnessName(kind),
      state: stateOf(kind, facts.catalog),
      note: readinessNote(kind, facts.catalog)?.text ?? null,
      students: facts.profiles.filter((p) => p.harness === kind),
    }))
    .sort(
      (a, b) =>
        STATE_RANK[a.state] - STATE_RANK[b.state] ||
        b.students.length - a.students.length ||
        a.name.localeCompare(b.name),
    )
    .slice(0, COLLEGES);
}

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
          : "#c9c2b2";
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
    // Library: a shelf of books in the harness's colour.
    k.box(4.3, 1.45, 0.36, lit("#5a3a24"), -4.95, 0.86, BZ + 0.22, g);
    for (const sy of [0.55, 1.05, 1.5])
      k.box(4.2, 0.05, 0.34, lit("#7a5135"), -4.95, sy, BZ + 0.26, g);
    for (let n = 0; n < 9; n++)
      k.box(
        0.22,
        0.36,
        0.24,
        lit(n % 3 ? colour : "#3d5a80"),
        -6.75 + n * 0.34,
        n < 5 ? 1.27 : 0.77,
        BZ + 0.3,
        g,
      );
    k.box(1.4, 0.06, 0.7, wood, -4.4, 0.78, BZ + 1.4, g);
    // Laboratory: a bench of flasks.
    k.box(2.6, 0.08, 0.55, lit("#2d3640"), -0.3, 0.76, BZ + 1.5, g);
    for (const x of [-1.5, 0.9])
      k.box(0.06, 0.64, 0.5, lit("#2d3640"), x, 0.44, BZ + 1.5, g);
    ["#8fd0ff", "#ffb0c0", "#c3f0a0"].forEach((fc, n) =>
      k.cyl(0.05, 0.08, 0.2, 8, lit(fc), -0.9 + n * 0.3, 0.9, BZ + 1.5, g),
    );
    // Lecture hall: a blackboard and its students.
    k.box(2.6, 1.0, 0.06, lit("#26352c"), 4.2, 1.5, BZ + 0.1, g);
    college.students
      .slice(0, STUDENTS)
      .forEach((profile, n) =>
        islesFigure(
          k,
          townLookOf(profile.look),
          "stand",
          { x: 3.0 + n * 0.8, y: 0.14, z: BZ + 1.3 },
          { scale: 0.66 },
        ),
      );
    if (college.state === "out")
      // Logged out: a curtain across the front.
      k.box(14.6, h - 0.3, 0.04, lit("#4a2f5c"), 0, h / 2 + 0.1, fz - 0.2, g);
  });
  crown(k, towerHeight(list));
}

const STATE_WORDS: Record<CollegeState, string> = {
  ok: "ready",
  out: "logged out",
  none: "not installed",
  unknown: "not checked yet",
};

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

/** A college's card: its state on the host and its students. */
function CollegeCard({
  college,
  host,
  edit,
}: {
  college: College;
  host: string | null;
  edit(id: string): void;
}) {
  return (
    <div className="isles-library-card">
      <p className="isles-library-card-sub">
        {host ? `On ${host}: ` : ""}
        {college.note ?? STATE_WORDS[college.state]}
      </p>
      <h5>Students</h5>
      {college.students.length ? (
        <ul>
          {college.students.map((profile) => (
            <li key={profile.id}>
              <button
                type="button"
                className="isles-uni-link"
                onClick={() => edit(profile.id)}
              >
                {profile.name}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="isles-library-card-sub">
          No saved profile uses {college.name}.
        </p>
      )}
    </div>
  );
}

/**
 * The University opened in place at `at` (its floor's centre in world
 * metres; its building's centre `dz` in front of its plot's). `hire` opens
 * the launcher with a profile chosen, `edit` the profile editor (a new
 * profile without an id).
 */
export function islesUniversityPlace(
  facts: IslesUniversityFacts,
  at: { x: number; y: number; z: number },
  building: { w: number; h: number; d: number },
  dz: number,
  phone: boolean,
  hire: (profile: AgentProfile) => void,
  edit: (id?: string) => void,
): IslesInPlacePlace {
  const rect = islesPrototypeRect(at, ISLES_GROUND, dz);
  const UP = (at.y + building.h - ISLES_GROUND) / P;
  const { shown, more, x } = roster(facts, phone);
  const list = colleges(facts);
  const ys = floorsY(list);
  const H = towerHeight(list);

  const firstControls: IslesInPlaceControl[] = shown.map((profile, i) => {
    const note = readinessNote(profile.harness, facts.catalog);
    const blocked = Boolean(note?.blocked);
    const tier = profile.model || profile.effort || "own model";
    return {
      id: `profile:${profile.id}`,
      label: `${profile.name}, ${harnessName(profile.harness)} · ${tier}${blocked ? `: can't hire, ${note!.text}` : ""}`,
      look: "uni-tag",
      rect: rect(x(i), FL + 2.3, -0.6, 1.35, phone ? 0.62 : 0.72),
      card: {
        title: profile.name,
        body: (
          <ProfileCard
            profile={profile}
            note={note?.text ?? null}
            blocked={blocked}
            hire={() => hire(profile)}
            edit={() => edit(profile.id)}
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
    run: () => edit(),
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

  const secondControls: IslesInPlaceControl[] = list.map((college, i) => ({
    id: `college:${college.kind}`,
    label: `College of ${college.name}: ${college.students.length} profiles, ${STATE_WORDS[college.state]}`,
    look: "uni-college",
    rect: rect(
      phone ? -4.6 : -10.0,
      UP + ys[i]! + heightOf(college) / 2,
      BZ + FD,
      4.4,
      0.8,
    ),
    card: {
      title: `College of ${college.name}`,
      body: <CollegeCard college={college} host={facts.host} edit={edit} />,
    },
    content: (
      <span
        className="isles-uni-college"
        data-state={college.state}
        style={{ "--c": harnessColour(college.kind) } as React.CSSProperties}
      >
        <b>College of {college.name}</b>
        <small>
          {college.students.length} profile
          {college.students.length === 1 ? "" : "s"} ·{" "}
          {STATE_WORDS[college.state]}
        </small>
      </span>
    ),
  }));
  secondControls.push({
    id: "hall",
    label: "Down to the hiring hall",
    look: "library-bar",
    text: "▼ Hiring hall",
    down: true,
    rect: rect(phone ? 2.5 : 9.4, UP + 0.8, BZ + FD, 2.4, 0.5),
  });
  const secondLabels: IslesInPlaceLabel[] = facts.note
    ? [
        {
          id: "note",
          look: "post-none",
          rect: rect(0, UP + H + 0.6, BZ + FD, 6, 0.5),
          content: <span>{facts.note}</span>,
        },
      ]
    : [];

  const steps = (level: TownInPlaceLevel): readonly TownInPlaceStep[] =>
    level === 2
      ? [
          { label: "Hiring hall", level: 1, target: null },
          { label: "Colleges", level: 2, target: null },
        ]
      : [{ label: "Hiring hall", level: 1, target: null }];
  return {
    key: "university",
    name: "University",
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
    frame: (level) =>
      level === 2
        ? islesPrototypeFrame(
            rect,
            0,
            UP + H / 2 + 1,
            -1,
            phone ? Math.max(60, H * 4) : Math.max(36, H * 2.7),
            phone,
            phone ? 14 : 25,
          )
        : islesPrototypeFrame(
            rect,
            0,
            phone ? 1.6 : 2.3,
            -0.3,
            phone ? 23.5 : 19,
            phone,
            phone ? 5.2 : 15,
          ),
  };
}
