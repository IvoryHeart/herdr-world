import { Landmark } from "lucide-react";
import type * as React from "react";
import { Suspense } from "react";
import {
  type AgentProfile,
  PROFILE_LIMITS,
} from "../../../../shared/agentProfile";
import { harnessColour, harnessName } from "../../../../shared/harnessLabels";
import {
  type HostHarness,
  hireWarning,
  hostHarness,
  type WorldHostHarnesses,
} from "../../../../shared/hostHarnesses";
import { lazyWithReload } from "../../lazyWithReload";
import { UNIVERSITY_FULL } from "../places/university/universityText";
import { townLetterAge } from "../places/post/model";
import {
  type CollegeFloorState,
  collegeFloorState,
  collegeTower,
} from "../colleges";
import type { WorldObject } from "../worldObject";
import type { TownInPlaceLevel, TownInPlaceStep } from "../spatial/inPlace";
import type {
  IslesInPlaceControl,
  IslesInPlaceLabel,
  IslesCampusPlace,
  IslesRect,
} from "./islesPlaceController";
import type { RoomOpening } from "../spatial/makeRoom";
import { universityCampus } from "../spatial/campus";
import {
  ISLES_CAMPUS_FLOOR,
  ISLES_CAMPUS_WALL,
  islesCampusSpot,
} from "./islesCampus";
import { ISLES_GROUND } from "./islesPlaces";
import {
  drawUniversity,
  type School,
  SCHOOL_ROOMS,
  SCHOOL_STUDENTS,
  schoolSeat,
  type SchoolState,
} from "./islesUniversityCampus";
import "./islesCivicInside.css";
import "./islesUniversity.css";

/**
 * The University opened in place in the World view (world-view design D6,
 * D7; agent-university): a campus on one floor. The hiring hall at its gate
 * holds every saved agent profile (World's profiles store,
 * agentProfiles.ts) on a pool of light in its harness's colour, in the look
 * the profile keeps, with a Hire tag that opens World's launcher with the
 * profile chosen, and a "+ New agent" spot that opens the profile editor.
 * Behind it stands a school per harness World publishes for the
 * University's host (colleges.ts, as Town's University reads it): open, a
 * Library of its skills, a Laboratory of its MCP servers and a Lecture hall
 * of its saved agents; signed out or stale, grey; not installed, a fenced
 * plot. Every plaque and room opens the University's one panel for that
 * harness (places/university/UniversityCards.tsx, Town's too). A school
 * pressed is the second level Town calls a college, framed where it stands.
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

const STATE_OF: Record<CollegeFloorState, SchoolState> = {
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

/**
 * The schools in World's order: the installed harnesses, then the rest. The
 * first stand nearest the gate (spatial/campus.ts).
 */
function schoolsOf(facts: IslesUniversityFacts): School[] {
  const { floors, others } = collegeTower(facts.colleges);
  const one = (row: HostHarness, state: SchoolState): School => ({
    kind: row.harness,
    name: harnessName(row.harness),
    state,
    row,
    students: facts.profiles.filter((p) => p.harness === row.harness),
  });
  return [
    ...floors.flatMap((kind) => {
      const row = hostHarness(facts.colleges, kind);
      return row
        ? [one(row, STATE_OF[collegeFloorState(facts.colleges, kind)])]
        : [];
    }),
    ...others.map((row) => one(row, "none")),
  ];
}

const count = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

/**
 * A school's plaque line: in Town's words for its accessible name, and
 * `short`, the prototype's, on the plaque itself.
 */
function summaryOf(school: School, short = false) {
  if (school.state === "none")
    return short ? "not installed here" : "not installed here · how to install";
  if (school.state === "out") return "signed out · Log in";
  if (school.state === "stale") return "last read · not current";
  const skills = school.row.skills.length;
  const servers = school.row.servers.length;
  return short
    ? `${count(skills, "skill")} · ${servers} MCP · ${count(school.students.length, "agent")}`
    : [
        count(skills, "skill"),
        count(servers, "MCP server"),
        count(school.students.length, "saved agent"),
      ].join(" · ");
}

/** Agents drawn in the hiring hall; the editor lists any more. */
const HALL_AGENTS = { desktop: 17, phone: 7 };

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
 * The University opened in place from `building` (islesCampusBase), its cards
 * doing `act`. Where things stand is told in the layout, as islesCampusSpot
 * says: opening stretches it out to the campus.
 */
export function islesUniversityPlace(
  facts: IslesUniversityFacts,
  building: Pick<RoomOpening, "key" | "island" | "base">,
  phone: boolean,
  act: IslesUniversityActions,
): IslesCampusPlace {
  const list = schoolsOf(facts);
  const shown = facts.profiles.slice(
    0,
    phone ? HALL_AGENTS.phone : HALL_AGENTS.desktop,
  );
  const more = facts.profiles.length - shown.length;
  const plan = universityCampus(
    list.map((school) => school.kind),
    shown.length + 1,
    phone,
  );
  const opening: RoomOpening = {
    ...building,
    grown: { w: plan.w, d: plan.d },
    open: 1,
  };
  const spot = islesCampusSpot(opening);
  /** A plate at (x, z) on the campus, `y` over its floors, facing the camera. */
  const plate = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
  ): IslesRect => ({
    ...spot(x, z),
    y: ISLES_GROUND + ISLES_CAMPUS_FLOOR + y,
    w,
    h,
    facing: true,
  });
  const zoneOf = new Map(plan.zones.map((zone) => [zone.key, zone]));
  const hall = zoneOf.get("hall")!;

  const people: IslesInPlaceControl[] = shown.map((profile, i) => {
    // Why World would refuse its start on this host, as Town says it.
    const note = hireWarning(profile, facts.colleges);
    const blocked = note !== null;
    const tier = profile.model || profile.effort || "own model";
    const at = plan.places[i]!;
    return {
      id: `profile:${profile.id}`,
      label: `${profile.name}, ${harnessName(profile.harness)} · ${tier}${note ? `: can't hire, ${note}` : ""}`,
      look: "uni-tag",
      rect: plate(at.x, 2.2, at.z, 1.8, 1.2),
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
  const fresh = plan.places[shown.length]!;
  people.push({
    id: "new",
    label:
      more > 0
        ? `New agent, or ${more} more profiles in the editor`
        : "New agent",
    look: "uni-new",
    rect: plate(fresh.x, 0.9, fresh.z, 1.64, 0.7),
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
  const signs: IslesInPlaceLabel[] = [
    {
      id: "hall",
      look: "uni-hall",
      // Beside its back wall: behind it stand the schools' names, before it the
      // small card. A phone's has only its wall.
      rect: phone
        ? plate(hall.x, ISLES_CAMPUS_WALL + 0.75, hall.z - hall.d / 2, 3.4, 0.5)
        : plate(
            hall.x - hall.w / 2 - 1.7,
            0.1,
            hall.z - hall.d / 2 + 0.3,
            2.6,
            0.5,
          ),
      content: <span className="isles-uni-hall">Hiring hall</span>,
    },
  ];
  if (!facts.profiles.length)
    signs.push({
      id: "empty",
      look: "post-none",
      rect: plate(hall.x, 0.4, hall.z + hall.d / 2 - 0.4, 4.4, 0.5),
      content: <span>No saved agent profile yet.</span>,
    });

  // A school's one panel (Town's): its plaque and each room open it, at
  // the part that room holds.
  const panel = (
    school: School,
    focus?: "skills" | "mcp" | "agents",
  ): React.ReactNode =>
    school.state === "none" ? (
      <Suspense fallback={reading}>
        <OthersBody harnesses={[school.row]} />
      </Suspense>
    ) : facts.colleges ? (
      <Suspense fallback={reading}>
        <HarnessBody
          host={facts.colleges}
          row={school.row}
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
  // what the school holds under its name.
  const cardOf = (school: School, focus?: "skills" | "mcp" | "agents") => ({
    title: `College of ${school.name}`,
    body: panel(school, focus),
    dock: "right" as const,
    ...(school.state === "none"
      ? {}
      : {
          sub: `${count(school.row.skills.length, "skill")} · ${school.row.servers.length} MCP · ${count(school.students.length, "agent")}`,
          icon: <Landmark size={22} />,
          tone: harnessColour(school.kind),
        }),
  });
  const full = facts.profiles.length >= PROFILE_LIMITS.profiles;
  // A stale read's age, on each school it left standing.
  const readAt = facts.colleges?.read_at ?? null;
  const checked =
    readAt !== null && facts.now !== undefined
      ? `last checked ${townLetterAge(readAt, facts.now)}`
      : "last read";
  /** What stands on the campus, the school `closer` framed (null: none). */
  const contents = (closer: string | null) => {
    const controls = [...people];
    // The hall's own sign is for the whole campus, not a school framed.
    const labels: IslesInPlaceLabel[] = signs.filter(
      (sign) => sign.id !== "hall" || closer === null,
    );
    for (const school of list) {
      const zone = zoneOf.get(school.kind)!;
      const { name, row } = school;
      const card = cardOf(school);
      controls.push({
        id: `college:${school.kind}`,
        label: `${card.title}: ${summaryOf(school)}`,
        look: "uni-college",
        // A fenced plot's in its middle. The others' at their gates: the
        // walls behind may be off the screen or under the search field. A
        // framed one's moves left on a desktop, clear of the small card.
        rect:
          school.state === "none"
            ? plate(zone.x, 0.8, zone.z, 4.6, 0.85)
            : !phone
              ? plate(
                  zone.x - (closer === school.kind ? 1.6 : 0),
                  0.1,
                  zone.z + zone.d / 2 + 0.2,
                  3.7,
                  0.68,
                )
              : closer === school.kind
                ? plate(
                    zone.x,
                    ISLES_CAMPUS_WALL + 0.15,
                    zone.z - zone.d / 2,
                    4.6,
                    0.85,
                  )
                : plate(zone.x, 0.1, zone.z + zone.d / 2 - 0.5, 4.6, 0.85),
        card,
        // Pressed, it is framed with its card beside it.
        up: { target: school.kind },
        content: (
          <span
            className="isles-uni-college"
            data-state={school.state}
            style={
              {
                "--c":
                  school.state === "none"
                    ? "#8a6a46"
                    : harnessColour(school.kind),
                "--n": name.length,
              } as React.CSSProperties
            }
          >
            <b>{name}</b>
            <small>{summaryOf(school, true)}</small>
          </span>
        ),
      });
      // A signed-out school's "Log in" plate; it opens the panel, whose Log
      // in starts it.
      if (school.state === "out")
        controls.push({
          id: `login:${school.kind}`,
          label: `Log in to ${name}`,
          look: "uni-plate",
          rect: plate(zone.x, 0.5, zone.z + 0.2, 5.6, 0.95),
          card,
          up: { target: school.kind },
          content: (
            <span className="isles-uni-plate" data-state="out">
              <b>Log in</b>
              <small>
                {name} is logged out
                {facts.host ? ` on ${facts.host}` : ""}
              </small>
            </span>
          ),
        });
      if (school.state === "stale")
        labels.push({
          id: `stale:${school.kind}`,
          look: "uni-plate",
          rect: plate(zone.x, 0.5, zone.z + 0.2, 5.6, 0.95),
          content: (
            <span className="isles-uni-plate" data-state="stale">
              <b>Stale</b>
              <small>{checked} · no actions</small>
            </span>
          ),
        });
      // On a phone a school's plaque alone: it opens the whole panel.
      if (school.state !== "ok" || phone) continue;
      const room = (
        id: "skills" | "mcp" | "agents",
        name: string,
        held: string,
        label: string,
      ): IslesInPlaceControl => ({
        id: `${id}:${school.kind}`,
        label,
        look: "uni-room",
        text: closer === school.kind ? `${name} · ${held}` : name,
        rect: plate(
          zone.x + SCHOOL_ROOMS[id],
          0.12,
          zone.z + zone.d / 2 - 0.68,
          2.3,
          0.42,
        ),
        card: cardOf(school, id),
      });
      const seat = (n: number) => {
        const at = schoolSeat(n);
        return plate(zone.x + at.x, 0.02, zone.z + at.z + 0.32, 1.14, 0.36);
      };
      // Their names fit once the school is framed; the hall names them all.
      const seated =
        closer === school.kind ? school.students.slice(0, SCHOOL_STUDENTS) : [];
      controls.push(
        room(
          "skills",
          "Library",
          count(row.skills.length, "skill"),
          `${name} skills: ${count(row.skills.length, "skill")}`,
        ),
        room(
          "mcp",
          "Laboratory",
          `${row.servers.length} MCP`,
          `${name} MCP servers: ${count(row.servers.length, "server")}`,
        ),
        room(
          "agents",
          "Lecture hall",
          count(school.students.length, "agent"),
          `${name} saved agents: ${count(school.students.length, "saved agent")}`,
        ),
        ...seated.map(
          (student, n): IslesInPlaceControl => ({
            id: `seat:${student.id}`,
            label: `Edit ${student.name}`,
            look: "uni-seat",
            text: student.name,
            rect: seat(n),
            run: () => act.edit(student.id),
          }),
        ),
        {
          id: `enrol:${school.kind}`,
          label: full
            ? `New agent with ${name}: ${UNIVERSITY_FULL}`
            : `New agent with ${name}`,
          look: "uni-enrol",
          // The prototype's "+ Enrol", before the blackboard.
          text: "+ Enrol",
          rect: plate(
            zone.x + SCHOOL_ROOMS.agents,
            0.42,
            zone.z - zone.d / 2 + 0.3,
            1.14,
            0.36,
          ),
          ...(full
            ? {
                card: {
                  title: `New agent with ${name}`,
                  body: <p>{UNIVERSITY_FULL}.</p>,
                },
              }
            : { run: () => act.enrol(school.kind) }),
        },
      );
    }
    if (facts.note)
      labels.push({
        id: "note",
        look: "post-none",
        rect: plate(0, 0.6, -plan.d / 2 + 0.4, 6, 0.5),
        content: <span>{facts.note}</span>,
      });
    return { controls, labels };
  };
  // Each framing's contents once: the overlay tells changes by identity.
  const made = new Map<string | null, ReturnType<typeof contents>>();
  const at = (level: TownInPlaceLevel, target: string | null) => {
    const closer = level === 2 ? target : null;
    const known = made.get(closer) ?? contents(closer);
    made.set(closer, known);
    return known;
  };

  const zoneAt = (target: string | null) =>
    target === null || target === "hall" ? null : (zoneOf.get(target) ?? null);
  return {
    key: "university",
    name: "University",
    // The prototype's search field under the path (InPlaceSearch.tsx).
    search: { placeholder: "Search agents: name, harness, skill" },
    hasUpper: true,
    steps: (level, target): readonly TownInPlaceStep[] => {
      const school =
        level === 2 ? list.find((one) => one.kind === target) : undefined;
      return school
        ? [{ label: school.name, level: 2, target: school.kind }]
        : [];
    },
    controls: (level, target) => at(level, target).controls,
    labels: (level, target) => at(level, target).labels,
    campus: {
      opening,
      facts: JSON.stringify([
        shown.map((p) => [p.id, p.harness, p.look]),
        list.map((one) => [
          one.kind,
          one.state,
          one.row.skills.length,
          one.row.servers.slice(0, 4).map((server) => server.state),
          one.students.slice(0, SCHOOL_STUDENTS).map((p) => p.look),
        ]),
        phone,
      ]),
      draw: () => drawUniversity(plan, list, shown),
    },
    /** The ground the camera frames: a school pressed, else the campus. */
    ground: (level, target) => {
      const zone = level === 2 ? zoneAt(target) : null;
      return zone
        ? { x: zone.x, z: zone.z - 0.4, w: zone.w + 1.2, d: zone.d + 2 }
        : { x: 0, z: 0, w: plan.w, d: plan.d };
    },
  };
}
