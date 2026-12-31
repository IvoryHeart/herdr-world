import { apartmentBlockName } from "../../../../shared/apartmentBlocks";
import type { ApartmentResident } from "../../../../shared/apartments";
import { harnessColour } from "../../../../shared/harnessLabels";
import type {
  ApartmentsControl,
  ApartmentsInPlace,
  ApartmentsSpot,
} from "../places/apartments/useApartmentsInPlace";
import { residentLook } from "../places/apartments/residentLook";
import {
  APARTMENT_FLATS,
  apartmentsCampus,
  zoneOf,
} from "../spatial/civicCampus";
import type { RoomOpening } from "../spatial/makeRoom";
import { TERMINAL_COLOR_HEX } from "../terminalColor";
import {
  islesDrawApartments,
  type IslesSleeper,
} from "./islesApartmentsCampus";
import { ISLES_CAMPUS_WALL, islesCampusPlates } from "./islesCampus";
import type {
  IslesCampusPlace,
  IslesInPlaceControl,
  IslesInPlaceLabel,
} from "./islesPlaceController";
import "./islesCivicInside.css";

/**
 * Apartments opened in place in the World view (task 6.2, world-view design
 * D7): the shared place (places/apartments/useApartmentsInPlace.tsx) on one
 * floor (spatial/civicCampus.ts `apartmentsCampus`, drawn by
 * islesApartmentsCampus.ts): the lobby with the residents' board and the
 * concierge at the gate, a lane per harness in the order World publishes
 * them with its two newest days, and behind them, once a harness's name is
 * pressed, a room for each of its older days on the directory's page.
 */

/** Lanes side by side on the first level (Town's TOWN_APARTMENTS_BLOCKS_WIDE). */
export const ISLES_APARTMENTS_WIDE = 4;

const blockColour = (harness: string | null) =>
  harness ? harnessColour(harness) : "#9aa0a6";

const asleep = (count: number) => `${count.toLocaleString("en-US")} asleep`;

/** Who sleeps in a row's flats, each under a blanket in its own colour. */
const sleepers = (row: readonly ApartmentResident[]): IslesSleeper[] =>
  row.slice(0, APARTMENT_FLATS).map((resident) => {
    const look = residentLook(resident);
    return {
      look,
      blanket:
        (resident.appearance?.color &&
          TERMINAL_COLOR_HEX[resident.appearance.color]) ||
        look.shirt,
    };
  });

/** A resident's tag, in the prototype's two lines: its name, then when. */
function tagged(
  shared: ApartmentsInPlace,
  control: ApartmentsControl,
): ApartmentsControl {
  const { spot } = control;
  if (spot.at === "flat") {
    const resident =
      spot.level === 1
        ? shared.lobby.floors[spot.block]?.[spot.floor]?.[spot.flat]
        : shared.older.floors[spot.floor]?.[spot.flat];
    const text = typeof control.text === "string" ? control.text : "";
    const when = text.slice(text.lastIndexOf(" · ") + 3);
    if (!resident) return control;
    const colour = blockColour(resident.harness);
    return {
      ...control,
      text: undefined,
      look: "apt-tag",
      content: (
        <span
          className="isles-apt-tag"
          data-away={resident.away_agent_id ? "" : undefined}
          style={{ "--c": colour } as React.CSSProperties}
        >
          <b>{resident.name}</b>
          <small>{when}</small>
        </span>
      ),
    };
  }
  if (spot.at === "plate") {
    const block = shared.lobby.blocks[spot.block];
    if (!block) return control;
    return {
      ...control,
      text: undefined,
      look: "apt-plate",
      content: (
        <span
          className="isles-apt-plate"
          style={{ "--c": blockColour(block.harness) } as React.CSSProperties}
        >
          <b>{apartmentBlockName(block.harness)}</b>
          <small>{asleep(block.count)} · older days ›</small>
        </span>
      ),
    };
  }
  if (spot.at === "day")
    return {
      ...control,
      // The older floors' days are the prototype's gold side plates.
      look: spot.level === 2 ? "apt-older-day" : "apt-day",
    };
  if (spot.at === "concierge")
    return {
      ...control,
      text: undefined,
      look: "apt-desk",
      content: (
        <span className="isles-apt-desk">
          Concierge <small>Search everyone</small>
        </span>
      ),
    };
  if (spot.at === "board")
    return {
      ...control,
      text: undefined,
      look: "apt-board",
      content: (
        <span className="isles-apt-board">
          <b>Residents</b>
          {shared.lobby.blocks.map((block) => (
            <span key={block.harness ?? ""}>
              <i style={{ background: blockColour(block.harness) }} />
              <span>{apartmentBlockName(block.harness)}</span>
              <em>{block.count.toLocaleString("en-US")}</em>
            </span>
          ))}
        </span>
      ),
    };
  if (spot.at === "directory") return { ...control, look: "library-bar" };
  return control;
}

/** Apartments opened in place from `building` (islesCampusBase). */
export function islesApartmentsPlace(
  shared: ApartmentsInPlace,
  building: Pick<RoomOpening, "key" | "island" | "base">,
  phone: boolean,
): IslesCampusPlace {
  const { blocks } = shared.lobby;
  const plan = apartmentsCampus(blocks.length, phone);
  const { opening, plate } = islesCampusPlates(building, plan);
  const { size, hall, front } = plan;
  const lobby = zoneOf(plan, "lobby");
  const wide = size.w * APARTMENT_FLATS;
  const board = { w: 2.7, h: Math.min(1.6, 0.42 + 0.27 * blocks.length) };
  /** The walk between the lanes and their older days. */
  const walk = hall.z + hall.d / 2 + 0.75;
  const wall = ISLES_CAMPUS_WALL;

  /** Where a shared spot stands. */
  const spotOf = (spot: ApartmentsSpot) => {
    switch (spot.at) {
      case "concierge":
        return plate(lobby.x + lobby.w / 4, 0.22, lobby.z + 0.35, 2.7, 0.42);
      case "board":
        return plate(
          lobby.x - lobby.w / 4,
          0.1 + board.h / 2,
          lobby.z - 0.28,
          board.w,
          board.h,
        );
      case "blocks":
        return plate(0, 0.9, front.z, 5, 0.6);
      case "directory":
        // Over the far end; at a phone's gate end, where it arrives.
        return phone
          ? plate(0, 0.05, walk, 5, 0.5)
          : plate(0, wall + 0.95, hall.z - hall.d / 2, 4.4, 0.5);
      case "plate": {
        const lane = zoneOf(plan, `lane:${spot.block}`);
        return plate(
          lane.x,
          wall + 0.25,
          lane.z - lane.d / 2,
          Math.min(3.4, wide),
          0.66,
        );
      }
      case "day":
      case "floor": {
        const middle =
          spot.level === 1
            ? plan.flat(spot.block, spot.floor, 1)
            : plan.older(spot.floor, 1);
        if (spot.at === "floor")
          return plate(middle.x, 0.4, middle.z, wide, size.d * 0.8);
        if (spot.level === 1)
          return plate(
            middle.x,
            0.06,
            middle.z + size.d / 2 - 0.18,
            wide,
            0.32,
          );
        const room = zoneOf(plan, `older:${spot.floor}`);
        return plate(room.x, wall + 0.12, room.z - room.d / 2, wide, 0.42);
      }
      case "flat": {
        const at =
          spot.level === 1
            ? plan.flat(spot.block, spot.floor, spot.flat)
            : plan.older(spot.floor, spot.flat);
        // Just behind its bed, so its sleeper shows.
        return plate(at.x, 0.5, at.z - 0.35, size.w - 0.06, 0.46);
      }
    }
  };
  const pin = (controls: readonly ApartmentsControl[]): IslesInPlaceControl[] =>
    controls.map((control) => {
      const { spot, ...rest } = tagged(shared, control);
      return { ...rest, rect: spotOf(spot) };
    });
  const first = pin(shared.controls(1));
  const second = pin(shared.controls(2));
  // Beside the older days on a desktop (a phone's path keeps its Back): the
  // concierge's search, and the way back.
  const search = first.find((control) => control.id === "concierge")?.card;
  if (second.length && search && !phone)
    second.push(
      {
        id: "search",
        label: "Search everyone",
        text: "Search everyone",
        look: "library-bar",
        card: search,
        rect: plate(-1.6, 0.05, walk, 2.8, 0.5),
      },
      {
        id: "complex",
        label: "Back to the lobby",
        text: "Back to the lobby",
        look: "library-bar",
        down: true,
        rect: plate(1.6, 0.05, walk, 2.8, 0.5),
      },
    );
  // The opened harness's own lane keeps its name.
  const own = blocks.findIndex(
    (block) =>
      shared.older.block && block.harness === shared.older.block.harness,
  );
  const secondLabels: IslesInPlaceLabel[] =
    own < 0
      ? []
      : [
          {
            id: "grown",
            look: "apt-plate",
            rect: spotOf({ at: "plate", block: own }),
            content: (
              <span
                className="isles-apt-plate"
                style={
                  {
                    "--c": blockColour(blocks[own]!.harness),
                  } as React.CSSProperties
                }
              >
                <b>{apartmentBlockName(blocks[own]!.harness)}</b>
                <small>{asleep(blocks[own]!.count)}</small>
              </span>
            ),
          },
        ];
  const drawing = {
    lanes: blocks.map((block, i) => ({
      colour: blockColour(block.harness),
      rows: (shared.lobby.floors[i] ?? []).map(sleepers),
    })),
    older: shared.older.block
      ? {
          colour: blockColour(shared.older.block.harness),
          days: shared.older.floors.map(sleepers),
        }
      : null,
    board,
  };
  return {
    key: "apartments",
    name: shared.name,
    // The prototype's search field under the path (InPlaceSearch.tsx).
    search: { placeholder: "Search residents: name, project, day" },
    hasUpper: true,
    steps: shared.steps,
    slot: shared.slot,
    controls: (level) => (level === 2 ? second : first),
    labels: (level) => (level === 2 ? secondLabels : []),
    campus: {
      opening,
      facts: JSON.stringify([phone, drawing]),
      draw: () => islesDrawApartments(plan, drawing),
    },
    ground: (level) => {
      const at = level === 2 ? hall : front;
      return { ...at, w: at.w + 0.4, d: at.d + (level === 2 ? 2.2 : 1) };
    },
  };
}

/** How many flats each level asks the service for: a row's. */
export function islesApartmentsFlatsAsked() {
  return { lobby: () => APARTMENT_FLATS, upper: APARTMENT_FLATS };
}
