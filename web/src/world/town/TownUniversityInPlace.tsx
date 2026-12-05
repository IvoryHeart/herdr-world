import {
  type CSSProperties,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  type AgentProfile,
  PROFILE_LIMITS,
} from "../../../../shared/agentProfile";
import {
  ATTACH_HARNESSES,
  type AttachHarness,
  HARNESS_ATTACH,
  hireWarning,
  type WorldHostHarnesses,
} from "../../../../shared/hostHarnesses";
import { townSectionRefusal } from "../../../../shared/townSections";
import { importWithReload, lazyWithReload } from "../../lazyWithReload";
import {
  takeProfileEditorInTown,
  townLookOf,
  useAgentProfiles,
} from "../agentProfiles";
import { noteAgentStarted } from "../agentStarts";
import { useWorldColleges, worldCollegeHost } from "../colleges";
import { useMediaQuery } from "../deskMediaQuery";
import type { TownUniversityHired } from "./TownUniversityCards";
import {
  TOWN_IN_PLACE_PHONE,
  type TownInPlaceControl,
  TownInPlaceContext,
  type TownInPlaceLabel,
  type TownInPlaceLayer,
  type TownInPlacePlace,
  useTownInPlace,
} from "./TownInPlaceLayer";
import { type TownBox, townInPlaceUpper } from "./townInPlace";
import type { TownPoint } from "./townLayout";
import type { TownLook } from "./townSprites";
import {
  TOWN_UNIVERSITY_FULL,
  townUniversityEnrolBox,
  TOWN_UNIVERSITY_SEATS,
  TOWN_UNIVERSITY_SPOTS,
  TOWN_UNIVERSITY_WALKER,
  townUniversityFloors,
  townUniversityGate,
  townUniversityHallBoxes,
  townUniversityPage,
  townUniversitySeats,
  townUniversityShape,
  townUniversityWalk,
} from "./townUniversityInside";
import {
  paintTownUniversityFloors,
  paintTownUniversityHall,
  type TownUniversityFloorPaint,
  type TownUniversityFloorState,
  type TownUniversityHallAgent,
} from "./townUniversityInsidePaint";
import { TOWN_COLLEGE_COLOURS } from "./townCollegeColours";
import type { TownUniversityLot } from "./townUniversityLot";
import { TownSectionStrip, type TownSectionNouns } from "./TownSectionStrip";
import { useTownSection } from "./townSections";
import { TownWorldObjectContext } from "./townWorldObject";
import { useTownWalker } from "./useTownWalker";

/**
 * The University opened in place (openspec agent-university D1, D3, D4,
 * D10): the front wall fades to the Hiring hall, where each saved profile
 * stands with a name tag to hire it; **Set up agents** grows one floor per
 * installed harness, each with its Library, Laboratory and Lecture hall,
 * over one Other harnesses band listing how to install the rest.
 * Colleges come from `world.snapshot`, profiles from World's profile store,
 * and hiring is `world.launch`; the open level, page, host choice and open
 * card are this browser's presentation.
 */

/**
 * The open University's look (townUniversity.css) loads just after Town's
 * first frame, not with it: Town is World's first view, so its stylesheet
 * counts against the startup CSS budget (scripts/check-web-assets.mjs). The
 * University joins Town's places once its look has loaded, so a request
 * from another view waits for it and nothing opens unstyled; a look that
 * fails to load asks for a reload like any lazy part.
 */
let look: Promise<unknown> | null = null;
let lookLoaded = false;
function useTownUniversityLook() {
  const [loaded, setLoaded] = useState(lookLoaded);
  useEffect(() => {
    if (loaded) return;
    let live = true;
    look ??= importWithReload(
      "town-university-look",
      () => import("./townUniversity.css"),
      null,
    ).then(
      () => {
        lookLoaded = true;
      },
      () => {
        look = null;
      },
    );
    void look.then(() => {
      if (live && lookLoaded) setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, [loaded]);
  return loaded;
}

// The cards load when the first opens, not with Town's first frame.
const cards = () => import("./TownUniversityCards");
const HireBody = lazyWithReload("town-university-hire", () =>
  cards().then((module) => ({ default: module.TownUniversityHire })),
);
const NewAgentBody = lazyWithReload("town-university-new", () =>
  cards().then((module) => ({ default: module.TownUniversityNewAgent })),
);
const LibraryBody = lazyWithReload("town-university-library", () =>
  cards().then((module) => ({ default: module.TownUniversityLibrary })),
);
const LaboratoryBody = lazyWithReload("town-university-laboratory", () =>
  cards().then((module) => ({ default: module.TownUniversityLaboratory })),
);
const LectureBody = lazyWithReload("town-university-lecture", () =>
  cards().then((module) => ({ default: module.TownUniversityLecture })),
);
const DiplomaBody = lazyWithReload("town-university-diploma", () =>
  import("../ProfileEditor").then((module) => ({
    default: module.ProfileEditor,
  })),
);
const LoginBody = lazyWithReload("town-university-login", () =>
  cards().then((module) => ({ default: module.TownUniversityLogin })),
);
const OthersBody = lazyWithReload("town-university-others", () =>
  cards().then((module) => ({ default: module.TownUniversityOtherHarnesses })),
);

/**
 * The University's call to action up to the colleges, one name for its
 * button, its accessible name and the location path.
 */
const TOWN_UNIVERSITY_SET_UP = "Set up agents";

const reading = <p className="town-university-note">Reading…</p>;

const label = (harness: string) =>
  HARNESS_ATTACH[harness as AttachHarness]?.label ?? harness;

const short = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

const reducedMotion = () =>
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A college's floor target at the second level: its harness, or none. */
const asHarness = (value: string | null): AttachHarness | null =>
  (ATTACH_HARNESSES as readonly (string | null)[]).includes(value)
    ? (value as AttachHarness)
    : null;

/** A hall tag's trim: its college's colour, when it has a college. */
const collegeColour = (harness: string): CSSProperties | undefined => {
  const college = asHarness(harness);
  return college
    ? ({ "--college": TOWN_COLLEGE_COLOURS[college].main } as CSSProperties)
    : undefined;
};

/**
 * How a college's floor stands on the University's host (D4), from the
 * college state World published: stale when World has no fresh read of it,
 * missing when not installed (no floor: it is listed under Other
 * harnesses), locked when logged out, else open.
 * @internal exported for tests.
 */
export function townUniversityFloorState(
  host: WorldHostHarnesses | null,
  harness: AttachHarness,
): TownUniversityFloorState {
  const college = host?.harnesses.find((c) => c.harness === harness);
  if (college?.state === "not-installed") return "missing";
  if (!host || host.stale || !college || college.state === "unknown")
    return "stale";
  if (college.state === "logged-out") return "locked";
  return "open";
}

/**
 * Other harnesses: the ones World published as not installed on the
 * University's host, in ATTACH_HARNESSES order. They get no floor; one
 * band below the floors lists them with how to install each.
 * @internal exported for tests.
 */
export function townUniversityOthers(
  host: WorldHostHarnesses | null,
): AttachHarness[] {
  return ATTACH_HARNESSES.filter(
    (harness) => townUniversityFloorState(host, harness) === "missing",
  );
}

type Leaving = {
  id: string;
  look: TownLook;
  /** Where it starts: its spot in the hall, or the lift. */
  from: TownBox;
  started: TownUniversityHired;
};

/**
 * A hired agent's way out: from its spot, already at Town's size, it walks
 * to the doors and down the forecourt with a cap on, and throws the cap at
 * the gate; Town's own walk takes it on from there. Leaving early hands
 * over at once.
 */
function TownUniversityWalker({
  leaving,
  doors,
  gate,
  onDone,
}: {
  leaving: Leaving;
  doors: TownPoint;
  gate: TownPoint;
  onDone(): void;
}) {
  const look = useMemo<TownLook>(
    () => ({ ...leaving.look, style: 2 }),
    [leaving.look],
  );
  const { strip, hand } = useTownWalker(look, onDone);
  const [tossed, setTossed] = useState(false);
  const walk = townUniversityWalk(leaving.from, doors, gate);
  const legs =
    Math.abs(walk.turn.x - walk.from.x) + Math.abs(walk.to.y - walk.from.y);
  return (
    <>
      {tossed ? null : (
        <span
          className="town-university-walker"
          data-walking=""
          style={
            {
              width: TOWN_UNIVERSITY_WALKER.w,
              height: TOWN_UNIVERSITY_WALKER.h,
              backgroundImage: `url(${strip})`,
              "--from-x": `${walk.from.x}px`,
              "--from-y": `${walk.from.y}px`,
              "--turn-x": `${walk.turn.x}px`,
              "--to-y": `${walk.to.y}px`,
              "--walk-ms": `${Math.round(Math.min(3200, Math.max(1400, legs * 22)))}ms`,
            } as CSSProperties
          }
          onAnimationEnd={(event) => {
            if (event.animationName === "town-university-walk") setTossed(true);
          }}
        />
      )}
      {tossed ? (
        <span
          className="town-university-cap"
          style={
            {
              "--cap-x": `${gate.x - 3}px`,
              "--cap-y": `${gate.y - TOWN_UNIVERSITY_WALKER.h}px`,
            } as CSSProperties
          }
          onAnimationEnd={(event) => {
            if (event.animationName === "town-university-toss") hand();
          }}
        />
      ) : null}
    </>
  );
}

type Spot = { kind: "profile"; profile: AgentProfile } | { kind: "new" };

/**
 * The University opened in place over its lot. Returns how its sign opens
 * it, or null outside Town.
 */
export function useTownUniversityInPlace(lot: TownUniversityLot) {
  const styled = useTownUniversityLook();
  const controller = useContext(TownInPlaceContext);
  const world = useContext(TownWorldObjectContext);
  const subscribe = controller?.state.subscribe ?? noSubscribe;
  const snapshot = controller?.state.snapshot ?? noSnapshot;
  useSyncExternalStore(subscribe, snapshot, snapshot);
  const state = controller?.state;
  const open = state?.open?.place.key === "university" ? state.open : null;
  const phone = useMediaQuery(TOWN_IN_PLACE_PHONE);
  const profiles = useAgentProfiles().document?.profiles ?? NO_PROFILES;
  const colleges = useWorldColleges();
  // The host's section World published (towns-per-host D2): its colleges
  // are that host's; before World publishes sections, the town's host.
  const sections = useTownSection("university");
  const section = sections.open;
  const host = sections.sections.length
    ? (colleges.find((each) => each.connection_id === section?.connection_id) ??
      null)
    : worldCollegeHost(colleges, world, null);
  const [page, setPage] = useState(0);
  const [leaving, setLeaving] = useState<readonly Leaving[]>([]);

  const states = ATTACH_HARNESSES.map((h) => townUniversityFloorState(host, h));
  const missingKey = townUniversityOthers(host).join(",");
  const shape = useMemo(
    () =>
      townUniversityShape(
        lot,
        new Set(missingKey.split(",").filter(Boolean) as AttachHarness[]),
        phone,
      ),
    [lot, missingKey, phone],
  );
  const gate = useMemo(() => townUniversityGate(lot), [lot]);

  /**
   * A confirmed hire walks out from its spot (or, from a college floor, the
   * lift) to the gate, where Town's arrival takes it on; with reduced motion,
   * or the University already left, Town's still highlight shows it at once.
   */
  const walkOut = useCallback(
    (profile: AgentProfile, started: TownUniversityHired, from: TownBox) => {
      controller?.showCard(null);
      if (
        reducedMotion() ||
        controller?.state.open?.place.key !== "university"
      ) {
        noteAgentStarted({ ...started, from: "elsewhere", door: gate });
        return;
      }
      if (controller.state.open.level === 2) controller.stepTo(1, null);
      setLeaving((before) => [
        ...before,
        {
          id: started.terminalId,
          look: townLookOf(profile.look),
          from,
          started,
        },
      ]);
    },
    [controller, gate],
  );

  // Opened on a college (Open the college, Change this agent): its floor
  // is framed with its students seated; a floor without rooms opens its
  // plaque's card (Log in, stale), and a harness that is not installed
  // opens Other harnesses, where it is listed with how to install it.
  const openedOn = open?.level === 2 ? (open.target ?? "") : "";
  useEffect(() => {
    const harness = asHarness(openedOn || null);
    if (!controller || !harness) return;
    if (controller.state.open?.card) return;
    const state = states[ATTACH_HARNESSES.indexOf(harness)];
    if (state === "missing") controller.showCard("others");
    else if (state !== "open") controller.showCard(`plaque:${harness}`);
    // Only when the target changes, not on every read of the colleges.
    // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  }, [controller, openedOn]);

  // In Town, a diploma opens here, in place, from every entry point (D8):
  // the Lecture hall's Diploma, Edit agent, an agent's profile link.
  const opener = useRef({ controller, profiles });
  opener.current = { controller, profiles };
  useEffect(() => {
    if (!controller) return;
    return takeProfileEditorInTown((profileId) => {
      const { controller: at, profiles: known } = opener.current;
      if (!at?.place("university")) return false;
      const profile = known.find((each) => each.id === profileId);
      at.enter(
        "university",
        profile
          ? {
              from: "view",
              level: 2,
              target: profile.harness,
              card: `diploma:${profile.id}`,
            }
          : { from: "view" },
      );
      return true;
    });
  }, [controller]);

  const statesKey = states.join(",");
  const place = useMemo<TownInPlacePlace>(() => {
    const hall = shape.wall!;
    const per = phone
      ? TOWN_UNIVERSITY_SPOTS.phone
      : TOWN_UNIVERSITY_SPOTS.wide;
    const spots: Spot[] = [
      ...profiles.map((profile) => ({ kind: "profile" as const, profile })),
      { kind: "new" },
    ];
    const paged = townUniversityPage(spots, page, per);
    const geometry = townUniversityHallBoxes(hall, per);
    const full = profiles.length >= PROFILE_LIMITS.profiles;
    const agents: TownUniversityHallAgent[] = paged.shown.map((spot) =>
      spot.kind === "new"
        ? "new"
        : {
            look: townLookOf(spot.profile.look),
            harness: spot.profile.harness,
          },
    );
    const upper = townInPlaceUpper(shape)!;
    const floors = townUniversityFloors(
      upper,
      new Set(missingKey.split(",").filter(Boolean) as AttachHarness[]),
    );
    const stateOf = (harness: AttachHarness) =>
      states[ATTACH_HARNESSES.indexOf(harness)]!;
    const floorPaint: TownUniversityFloorPaint[] = floors.floors.map(
      ({ harness }) => {
        const college = host?.harnesses.find((c) => c.harness === harness);
        const attach = HARNESS_ATTACH[harness];
        return {
          harness,
          state: stateOf(harness),
          rooms: [
            attach.skills.state === "supported" ||
              (college?.skills.length ?? 0) > 0,
            attach.mcp.state === "supported",
            true,
          ],
          skills: (college?.skills ?? []).map((skill) => skill.name),
          servers: (college?.servers ?? []).map((server) => server.name),
          students: profiles
            .filter((p) => p.harness === harness)
            .slice(0, TOWN_UNIVERSITY_SEATS)
            .map((p) => townLookOf(p.look)),
        };
      },
    );
    const layers: TownInPlaceLayer[] = [
      {
        id: "hall",
        level: 1,
        box: hall,
        facts: `${per}|${agents
          .map((a) =>
            a === "new" || !a
              ? String(a)
              : `${a.harness}:${JSON.stringify(a.look)}`,
          )
          .join(",")}`,
        paint(context) {
          paintTownUniversityHall(context, geometry, agents);
        },
      },
      {
        id: "colleges",
        level: 2,
        box: upper,
        facts: JSON.stringify(floorPaint),
        paint(context) {
          paintTownUniversityFloors(context, floors, floorPaint);
        },
      },
    ];

    const hire = (profile: AgentProfile, from: TownBox) => ({
      title: `Hire ${profile.name}`,
      body: world ? (
        <Suspense key={profile.id} fallback={reading}>
          <HireBody
            profile={profile}
            world={world}
            host={host}
            section={section}
            onHired={(hired) => walkOut(profile, hired, from)}
            onCollege={(harness) => {
              controller?.showCard(null);
              controller?.stepTo(2, harness);
            }}
          />
        </Suspense>
      ) : (
        reading
      ),
    });
    const hallControls: TownInPlaceControl[] = paged.shown.map((spot, i) => {
      const box = geometry.spots[i]!;
      if (spot.kind === "new")
        return {
          id: "new",
          label: full ? `New agent: ${TOWN_UNIVERSITY_FULL}` : "New agent",
          box: box.agent,
          hit: box.cell,
          look: full ? "disabled" : "new",
          content: (
            <span className="town-university-tag" data-new="">
              <b>+ New agent</b>
              {full ? <small>{TOWN_UNIVERSITY_FULL}</small> : null}
            </span>
          ),
          card: full
            ? { title: "New agent", body: <p>{TOWN_UNIVERSITY_FULL}.</p> }
            : {
                title: "New agent",
                body: (
                  <Suspense fallback={reading}>
                    <NewAgentBody profiles={profiles} host={host} />
                  </Suspense>
                ),
              },
        };
      const profile = spot.profile;
      const warning =
        townSectionRefusal(section, "hire") ?? hireWarning(profile, host);
      const model = profile.model || profile.effort || "default";
      return {
        id: `tag:${profile.id}`,
        label: `${profile.name}, ${label(profile.harness)} · ${model}${warning ? `. Can't hire: ${warning}` : ""}. Hire`,
        box: box.agent,
        hit: box.cell,
        look: warning ? "warning" : "agent",
        content: (
          <span
            className="town-university-tag"
            style={collegeColour(profile.harness)}
          >
            <b>{short(profile.name, 18)}</b>
            {phone ? null : (
              <small>
                {warning
                  ? short(warning, 40)
                  : `${label(profile.harness)} · ${model}`}
              </small>
            )}
            <em>{warning ? "Can't hire" : "Hire"}</em>
          </span>
        ),
        card: hire(profile, box.agent),
      };
    });
    const arrows: TownInPlaceControl[] = [
      ...(paged.previous
        ? [
            {
              id: "previous",
              label: "Previous agents",
              box: geometry.previous,
              text: "‹",
              run: () => setPage(paged.page - 1),
            },
          ]
        : []),
      ...(paged.next
        ? [
            {
              id: "next",
              label: "More agents",
              box: geometry.next,
              text: "›",
              run: () => setPage(paged.page + 1),
            },
          ]
        : []),
    ];
    // Keyboard order (D10): the tags left to right with + New agent last,
    // the row's arrows, then Set up agents, the hall's primary action.
    const first: TownInPlaceControl[] = [
      ...hallControls,
      ...arrows,
      {
        id: "up",
        label: TOWN_UNIVERSITY_SET_UP,
        box: geometry.lift,
        look: "primary",
        text: phone ? "Set up" : TOWN_UNIVERSITY_SET_UP,
        up: { target: null },
      },
    ];
    const firstLabels: TownInPlaceLabel[] = profiles.length
      ? []
      : [
          {
            id: "empty",
            box: {
              x0: hall.x0 + 12,
              y0: hall.y0 + 4,
              x1: geometry.lift.x0 - 12,
              y1: hall.y0 + 14,
            },
            content: (
              <span className="town-university-empty">No saved agents yet</span>
            ),
          },
        ];

    // The second level: on the colleges, each floor is a button with its
    // college's tag beside the tower; on one college, its plaque, rooms,
    // seated students and the lectern's Enrol, the other floors still a
    // press away.
    const summaryOf = (harness: AttachHarness, floorState: string) => {
      const college = host?.harnesses.find((c) => c.harness === harness);
      const students = profiles.filter((p) => p.harness === harness).length;
      if (floorState === "locked") return "logged out · Log in";
      if (floorState === "stale") return "stale";
      const attach = HARNESS_ATTACH[harness];
      const count = (n: number, one: string, many = `${one}s`) =>
        `${n} ${n === 1 ? one : many}`;
      return [
        attach.skills.state === "supported" || college?.skills.length
          ? count(college?.skills.length ?? 0, "skill")
          : "skills planned",
        attach.mcp.state === "supported"
          ? `${college?.servers.length ?? 0} MCP`
          : "MCP planned",
        count(students, "agent"),
      ].join(" · ");
    };
    // Beside the tower on the colleges; on its own floor's band once that
    // floor is chosen, where the camera keeps it in view.
    const collegeTag = (
      harness: AttachHarness,
      floorState: string,
      on: "beside" | "band" = "beside",
    ) =>
      phone ? undefined : (
        <span
          className="town-university-college"
          data-on={on}
          style={
            {
              "--college": TOWN_COLLEGE_COLOURS[harness].main,
            } as CSSProperties
          }
        >
          <span className="town-university-college-tag">
            <i aria-hidden="true" />
            <b>{label(harness)}</b>
            <small>{summaryOf(harness, floorState)}</small>
          </span>
        </span>
      );
    // Other harnesses: the harnesses World published as not installed on
    // this host, in one band below the floors; its card lists each with how
    // to install it. No band when every harness is installed.
    const missing = missingKey.split(",").filter(Boolean) as AttachHarness[];
    const othersNames = missing.map(label).join(", ");
    const others: TownInPlaceControl[] = floors.others
      ? [
          {
            id: "others",
            label: `Other harnesses, not installed: ${othersNames}`,
            box: floors.others.plaque,
            look: "missing",
            text: phone ? "Other harnesses" : undefined,
            content: phone ? undefined : (
              <span className="town-university-college" data-on="beside">
                <span className="town-university-college-tag">
                  <i aria-hidden="true" />
                  <b>Other harnesses</b>
                  <small>{short(othersNames, 48)} · how to install</small>
                </span>
              </span>
            ),
            card: {
              title: "Other harnesses",
              body: (
                <Suspense fallback={reading}>
                  <OthersBody harnesses={missing} />
                </Suspense>
              ),
            },
          },
        ]
      : [];
    const second = (target: string | null): TownInPlaceControl[] => {
      const focused = asHarness(target);
      const shown = floors.floors.flatMap((floor): TownInPlaceControl[] => {
        const harness = floor.harness;
        const name = label(harness);
        const floorState = stateOf(harness);
        if (harness !== focused)
          return [
            {
              id: `college:${harness}`,
              label: `${name}: ${summaryOf(harness, floorState)}`,
              box: { ...floor.box, x1: floors.lift.x0 },
              look: floorState,
              text: phone && !focused ? name : undefined,
              content: focused ? undefined : collegeTag(harness, floorState),
              up: { target: harness },
            },
          ];
        const attach = HARNESS_ATTACH[harness];
        const college = host?.harnesses.find((c) => c.harness === harness);
        const plaque: TownInPlaceControl = {
          id: `plaque:${harness}`,
          label: `${name}: ${summaryOf(harness, floorState)}`,
          box: floor.plaque,
          look: floorState,
          text: phone ? name : undefined,
          content: collegeTag(harness, floorState, "band"),
          card: {
            title: name,
            body:
              floorState === "locked" && world && host ? (
                <Suspense fallback={reading}>
                  <LoginBody harness={harness} world={world} host={host} />
                </Suspense>
              ) : floorState === "stale" ? (
                <p>
                  {host?.stale?.message ??
                    "World has no fresh read of this college on this host."}{" "}
                  It shows its last result and offers no actions.
                </p>
              ) : (
                <p>
                  {college?.skills.length ?? 0} skills ·{" "}
                  {college?.servers.length ?? 0} MCP servers ·{" "}
                  {profiles.filter((p) => p.harness === harness).length}{" "}
                  students
                </p>
              ),
          },
        };
        if (floorState !== "open" || !college || !host) return [plaque];
        const [libraryBox, laboratoryBox, lectureBox] = floor.rooms;
        const students = profiles.filter((p) => p.harness === harness);
        const seats = townUniversitySeats(floor.box);
        const seated: TownInPlaceControl[] = students
          .slice(0, TOWN_UNIVERSITY_SEATS)
          .map((student, seat) => ({
            id: `seat:${student.id}`,
            label: `${student.name}'s diploma`,
            box: seats[seat]!,
            // The front bench's names hang below, clear of the back row.
            look: seat < TOWN_UNIVERSITY_SEATS / 2 ? "student" : "front",
            text: short(student.name, 12),
            run: () => controller?.showCard(`diploma:${student.id}`),
          }));
        // Enrol is always there, in one place: the lectern beside the benches.
        // At the saved-agent limit it says the limit and what to do.
        const full = profiles.length >= PROFILE_LIMITS.profiles;
        const enrol: TownInPlaceControl = {
          id: `enrol:${harness}`,
          label: full
            ? `Enrol a new agent in ${name}: ${TOWN_UNIVERSITY_FULL}`
            : `Enrol a new agent in ${name}`,
          box: townUniversityEnrolBox(floor.box),
          look: "enrol",
          text: "+ Enrol",
          ...(full
            ? {
                card: {
                  title: `Enrol in ${name}`,
                  body: <p>{TOWN_UNIVERSITY_FULL}.</p>,
                },
              }
            : {
                run: () =>
                  void cards().then((module) =>
                    module.enrolNewAgent(harness, profiles),
                  ),
              }),
        };
        const seatedNote =
          students.length > TOWN_UNIVERSITY_SEATS
            ? `${TOWN_UNIVERSITY_SEATS} of ${students.length} students seated`
            : null;
        return [
          plaque,
          {
            id: `library:${harness}`,
            label: `${name} Library: ${college.skills.length} skills`,
            box: libraryBox,
            look:
              attach.skills.state === "supported" || college.skills.length
                ? "room"
                : "planned",
            text: phone
              ? "Library"
              : `Library · ${college.skills.length} skills`,
            card: {
              title: `${name} Library`,
              body: (
                <Suspense fallback={reading}>
                  <LibraryBody
                    host={host}
                    college={college}
                    profiles={profiles}
                  />
                </Suspense>
              ),
            },
          },
          {
            id: `laboratory:${harness}`,
            label: `${name} Laboratory: ${college.servers.length} MCP servers`,
            box: laboratoryBox,
            look: attach.mcp.state === "supported" ? "room" : "planned",
            text: phone ? "Laboratory" : "Laboratory · MCP",
            card: {
              title: `${name} Laboratory`,
              body: (
                <Suspense fallback={reading}>
                  <LaboratoryBody
                    host={host}
                    college={college}
                    profiles={profiles}
                  />
                </Suspense>
              ),
            },
          },
          {
            id: `lecture:${harness}`,
            label: seatedNote
              ? `${name} Lecture hall: ${seatedNote}, every student listed here`
              : `${name} Lecture hall`,
            box: lectureBox,
            look: "room",
            text: phone
              ? "Lecture hall"
              : `Lecture hall · ${seatedNote ?? "intelligence"}`,
            card: {
              title: `${name} Lecture hall`,
              body: world ? (
                <Suspense fallback={reading}>
                  <LectureBody
                    harness={harness}
                    profiles={profiles}
                    world={world}
                    host={host}
                    section={section}
                    onHired={(profile, hired) =>
                      walkOut(profile, hired, geometry.lift)
                    }
                    onCollege={(next) => {
                      controller?.showCard(null);
                      controller?.stepTo(2, next);
                    }}
                  />
                </Suspense>
              ) : (
                reading
              ),
            },
          },
          ...seated,
          enrol,
        ];
      });
      // Bottom up, like the floors: the band first; with a college chosen,
      // its tag gives way as the other floors' tags do.
      const band = focused
        ? others.map((each) => ({
            ...each,
            text: undefined,
            content: undefined,
          }))
        : others;
      return [...band, ...shown];
    };
    // Each profile's diploma: opened by its seat (or any entry point),
    // docked beside its college's floor, right of the lift.
    const diplomas: TownInPlaceControl[] = profiles.map((profile) => {
      const floor = floors.floors.find((f) => f.harness === profile.harness);
      const box = floor ? { ...floor.box, x0: floors.lift.x0 } : floors.lift;
      return {
        id: `diploma:${profile.id}`,
        label: `${profile.name}'s diploma`,
        box,
        pinned: true,
        card: {
          title: `${profile.name}'s diploma`,
          body: world ? (
            <Suspense key={profile.id} fallback={reading}>
              <DiplomaBody
                world={world}
                initialId={profile.id}
                host={host?.connection_id ?? null}
                inPlace
                onLaunch={() => {
                  controller?.stepTo(2, profile.harness);
                  controller?.showCard(`lecture:${profile.harness}`);
                }}
                onClose={() => controller?.showCard(null)}
              />
            </Suspense>
          ) : (
            reading
          ),
        },
      };
    });
    const lift: TownInPlaceControl = {
      id: "lift",
      label: "Lift: down to the hall",
      box: floors.lift,
      run: () => controller?.stepTo(1, null),
    };
    return {
      key: "university",
      name: "University",
      shape,
      layers,
      controls: (at, target) =>
        at === 2 ? [...second(target), ...diplomas, lift] : first,
      labels: (at) => (at === 1 ? firstLabels : []),
      steps: (at, value) => {
        if (at === 1) return [];
        const chosen = asHarness(value);
        // A harness that is not installed has no floor to step to.
        const harness = chosen && stateOf(chosen) !== "missing" ? chosen : null;
        return [
          { label: TOWN_UNIVERSITY_SET_UP, level: 2, target: null },
          ...(harness
            ? [
                {
                  label: label(harness),
                  level: 2 as const,
                  target: harness,
                },
              ]
            : []),
        ];
      },
      // The shared section strip: one tab per host (towns-per-host D2).
      slot: <TownSectionStrip model={sections} nouns={UNIVERSITY_NOUNS} />,
      overlay: leaving.length
        ? leaving.map((each) => (
            <TownUniversityWalker
              key={each.id}
              leaving={each}
              doors={geometry.doors}
              gate={gate}
              onDone={() => {
                noteAgentStarted({
                  ...each.started,
                  from: "elsewhere",
                  door: gate,
                });
                setLeaving((before) => before.filter((one) => one !== each));
              }}
            />
          ))
        : undefined,
    };
    // `states` is read through its key.
    // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  }, [
    shape,
    phone,
    profiles,
    page,
    host,
    section,
    sections,
    world,
    controller,
    walkOut,
    leaving,
    gate,
    missingKey,
    statesKey,
  ]);
  return useTownInPlace(styled ? place : null);
}

const NO_PROFILES: readonly AgentProfile[] = [];

/** The University's counts: ready harnesses, and those that need sign-in. */
const UNIVERSITY_NOUNS: TownSectionNouns = {
  count: (n) => `${n} ready harness${n === 1 ? "" : "es"}`,
  needs: (n) => `${n} need${n === 1 ? "s" : ""} sign-in`,
};
const noop = () => undefined;
const noSubscribe = () => noop;
const noSnapshot = () => 0;
