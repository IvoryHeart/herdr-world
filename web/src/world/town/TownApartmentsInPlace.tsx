import {
  type CSSProperties,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import type { WorldApartmentCounts } from "../../../../shared/apartmentBlocks";
import type { ApartmentResident } from "../../../../shared/apartments";
import { noteAgentStarted } from "../agentStarts";
import { residentLook } from "../places/apartments/residentLook";
import {
  type ApartmentsSpot,
  apartmentsBlockKey,
  useApartmentsInPlace,
} from "../places/apartments/useApartmentsInPlace";
import { useMediaQuery } from "../deskMediaQuery";
import { TERMINAL_COLOR_HEX } from "../terminalColor";
import {
  type TownInPlaceControl,
  TownInPlaceContext,
  type TownInPlaceLayer,
  type TownInPlacePlace,
  useTownInPlace,
} from "./TownInPlaceLayer";
import {
  paintTownApartmentsBlock,
  paintTownApartmentsLobby,
  TOWN_APARTMENTS_BLANKET,
  TOWN_APARTMENTS_BLOCKS_WIDE,
  TOWN_APARTMENTS_WALKER,
  type TownApartmentsSleeper,
  townApartmentsBlocks,
  townApartmentsLobby,
  townApartmentsShape,
  townApartmentsUpper,
  townApartmentsWalk,
} from "./townApartmentsInside";
import { type TownBox, townInPlaceUpper } from "./townInPlaceBox";
import type { TownPoint } from "./townLayout";
import { TownSectionStrip, type TownSectionNouns } from "./TownSectionStrip";
import { useTownSection } from "./townSections";
import { type TownLook, townLookFor } from "../spatial/look";
import { TownWorldObjectContext } from "./townWorldObject";
import { useTownWalker } from "./useTownWalker";
import "./townApartmentsInside.css";

/**
 * Apartments opened in place in Town: the shared place
 * (places/apartments/useApartmentsInPlace.tsx: contents, controls, cards,
 * path) drawn in Town's art. The front wall fades to the lobby and one block
 * per harness; a block's plate grows it upward to its older floors. This
 * file paints the floors and pins each control over its spot.
 */

const sleeper = (resident: ApartmentResident): TownApartmentsSleeper => ({
  look: residentLook(resident),
  blanket:
    (resident.appearance?.color &&
      TERMINAL_COLOR_HEX[resident.appearance.color]) ||
    TOWN_APARTMENTS_BLANKET,
});

/** What a painted floor depends on: its residents' looks and blankets. */
const floorFacts = (residents: readonly ApartmentResident[]) =>
  residents
    .map(
      (r) =>
        `${r.id}:${JSON.stringify(r.shown_look?.look ?? null)}:${r.appearance?.color ?? ""}`,
    )
    .join(",");

const CONCIERGE: TownLook = townLookFor("apartments-concierge");

const reducedMotion = () =>
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

type Started = {
  connectionId: string;
  generation: number;
  terminalId: string;
};

type Leaving = {
  look: TownLook;
  /** Where it wakes: its flat, else its block's ground floor or the lobby. */
  flat: TownBox;
  started: Started;
};

/**
 * A resumed resident walking from its bed to the door, its two close-up
 * walking frames stepping as it goes; Town's own walk takes it on from the
 * door. Leaving early (the place closed) hands over at once.
 */
function TownApartmentsWalker({
  leaving,
  door,
  onDone,
}: {
  leaving: Leaving;
  door: TownPoint;
  onDone(): void;
}) {
  const { strip, hand } = useTownWalker(leaving.look, onDone);
  const walk = townApartmentsWalk(leaving.flat, door);
  const legs =
    Math.abs(walk.turn.x - walk.from.x) + Math.abs(walk.to.y - walk.from.y);
  return (
    <span
      className="town-apartments-walker"
      data-walking=""
      style={
        {
          width: TOWN_APARTMENTS_WALKER.w,
          height: TOWN_APARTMENTS_WALKER.h,
          backgroundImage: `url(${strip})`,
          "--from-x": `${walk.from.x}px`,
          "--from-y": `${walk.from.y}px`,
          "--turn-x": `${walk.turn.x}px`,
          "--to-y": `${walk.to.y}px`,
          "--walk-ms": `${Math.round(Math.min(3200, Math.max(1200, legs * 25)))}ms`,
        } as CSSProperties
      }
      onAnimationEnd={(event) => {
        if (event.animationName === "town-apartments-walk") hand();
      }}
    />
  );
}

/**
 * The Apartments building opened in place, over its box with its door.
 * Returns how its sign opens it, or null outside Town.
 */
/**
 * The counts one host's section shows (towns-per-host 3.3): with more than
 * one section, the open host's own counts World published in
 * `apartments.hosts`, or none yet; with one, the whole census.
 * @internal
 */
export function townApartmentsSectionCounts(
  counts: WorldApartmentCounts | null,
  sections: number,
  host: string | null,
): WorldApartmentCounts | null {
  if (sections <= 1) return counts;
  return host ? (counts?.hosts?.[host] ?? null) : null;
}

/** A section not open yet: no host's residents. */
const NO_CONNECTIONS: readonly string[] = [];

const APARTMENTS_NOUNS: TownSectionNouns = {
  count: (n) => `${n.toLocaleString("en-US")} resident${n === 1 ? "" : "s"}`,
  needs: () => "",
};

export function useTownApartmentsInPlace({
  box,
  door,
  counts: census,
}: {
  box: TownBox;
  door: TownPoint;
  counts: WorldApartmentCounts | null;
}) {
  const controller = useContext(TownInPlaceContext);
  const world = useContext(TownWorldObjectContext);
  const phone = useMediaQuery("(max-width: 640px)");
  // Each host's section holds its own blocks and day floors
  // (towns-per-host 3.3); with one host, the whole census as before.
  const sections = useTownSection("apartments");
  const many = sections.sections.length > 1;
  const section = many ? sections.open : null;
  const counts = townApartmentsSectionCounts(
    census,
    sections.sections.length,
    section?.host ?? null,
  );
  const connections = many ? (section?.connections ?? NO_CONNECTIONS) : null;
  const strip = useMemo(
    () =>
      many ? (
        <TownSectionStrip model={sections} nouns={APARTMENTS_NOUNS} />
      ) : null,
    [many, sections],
  );
  const resume = !section || section.actions.includes("resume");
  const sectionPlace = useMemo(
    () => (connections ? { connections, resume, strip } : null),
    [connections, resume, strip],
  );
  const wide = phone ? 1 : TOWN_APARTMENTS_BLOCKS_WIDE;
  const shape = useMemo(() => townApartmentsShape(box, door), [box, door]);
  const upperBox = useMemo(() => townInPlaceUpper(shape)!, [shape]);
  const [leaving, setLeaving] = useState<readonly Leaving[]>([]);
  /** Where each spot stands on screen now. */
  const boxOf = useRef<(spot: ApartmentsSpot) => TownBox>(() => box);

  /**
   * A confirmed resume: the resident wakes and walks out to the door, where
   * Town's arrival walk takes it on; with reduced motion, or the place
   * already left, it is handed on at once.
   */
  const onResumed = useCallback(
    (resident: ApartmentResident, started: Started, wake: ApartmentsSpot) => {
      if (reducedMotion() || controller?.state.open?.place.key !== "apartments")
        noteAgentStarted({ ...started, from: "elsewhere", door });
      else
        setLeaving((before) => [
          ...before,
          { look: residentLook(resident), flat: boxOf.current(wake), started },
        ]);
    },
    [controller, door],
  );
  const shared = useApartmentsInPlace({
    driver: controller,
    world,
    counts,
    wide,
    flats: {
      lobby: (slots) => townApartmentsBlocks(shape.wall!, slots).flats,
      upper: townApartmentsUpper(upperBox, 0).flats,
    },
    phone,
    section: sectionPlace,
    onResumed,
  });

  const place = useMemo<TownInPlacePlace>(() => {
    const wall = shape.wall!;
    const lobbyBox = townApartmentsLobby(wall, door);
    const { lobby, older, grown } = shared;
    const geometry = townApartmentsBlocks(wall, lobby.blocks.length);
    const olderGeometry = townApartmentsUpper(
      upperBox,
      older.block?.floors.length ?? 0,
    );
    const blocksArea: TownBox = {
      x0: wall.x0,
      y0: wall.y0,
      x1: wall.x1,
      y1: lobbyBox.box.y0,
    };
    const spotBox = (spot: ApartmentsSpot): TownBox => {
      switch (spot.at) {
        case "concierge":
          return lobbyBox.concierge;
        case "board":
          return lobbyBox.board;
        case "blocks":
          return blocksArea;
        case "directory":
          return olderGeometry.directory;
        case "plate":
          return geometry.blocks[spot.block]!.plate;
        default: {
          const floor =
            spot.level === 2
              ? olderGeometry.floors[spot.floor]!
              : geometry.blocks[spot.block]!.floors[spot.floor]!;
          if (spot.at === "day") return floor.plate;
          if (spot.at === "flat") return floor.flats[spot.flat] ?? floor.box;
          return floor.box;
        }
      }
    };
    boxOf.current = spotBox;
    const controls = (level: 1 | 2): TownInPlaceControl[] =>
      shared.controls(level).map(({ spot, ...control }) => ({
        ...control,
        box: spotBox(spot),
      }));

    // The first level: one layer per block, dimmed while another grows.
    const blockLayers: TownInPlaceLayer[] = lobby.blocks.map((block, index) => {
      const boxes = geometry.blocks[index]!;
      const floors = lobby.floors[index]!;
      const dim = grown !== null && grown !== apartmentsBlockKey(block.harness);
      return {
        id: `block-${index}`,
        level: 1,
        box: boxes.box,
        facts: `${apartmentsBlockKey(block.harness)}|${dim}|${floors.map(floorFacts).join("/")}`,
        paint(context) {
          paintTownApartmentsBlock(
            context,
            boxes,
            floors.map((list) => list.map(sleeper)),
            lobby.start + index,
            dim,
          );
        },
      };
    });
    const layers: TownInPlaceLayer[] = [
      {
        id: "lobby",
        level: 1,
        box: lobbyBox.box,
        facts: "lobby",
        paint(context) {
          paintTownApartmentsLobby(context, lobbyBox, door, CONCIERGE);
        },
      },
      ...blockLayers,
      {
        id: "older",
        level: 2,
        box: upperBox,
        facts: `${grown}|${shared.older.block?.count ?? ""}|${older.floors.map(floorFacts).join("/")}`,
        paint(context) {
          if (!older.block) return;
          paintTownApartmentsBlock(
            context,
            olderGeometry,
            older.floors.map((list) => list.map(sleeper)),
            older.index,
            false,
          );
        },
      },
    ];
    const first = controls(1);
    const second = controls(2);
    return {
      key: "apartments",
      name: shared.name,
      shape,
      layers,
      controls: (at) => (at === 2 ? second : first),
      steps: shared.steps,
      slot: shared.slot,
      overlay: leaving.length
        ? leaving.map((each) => (
            <TownApartmentsWalker
              key={each.started.terminalId}
              leaving={each}
              door={door}
              onDone={() => {
                noteAgentStarted({ ...each.started, from: "elsewhere", door });
                setLeaving((before) => before.filter((one) => one !== each));
              }}
            />
          ))
        : undefined,
    };
  }, [shape, door, upperBox, shared, leaving]);
  return useTownInPlace(place);
}
