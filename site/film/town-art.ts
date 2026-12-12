/**
 * The film's Town art: the application's own layout, painting, sprite and
 * routing code, bundled by `bun run build:site` into `film/town-art.js`. The
 * film draws its Town scenes with these functions, so its rooms, desks,
 * people, town center, civic buildings, harbour, bus stops, thought bubbles
 * and walks are the ones the app draws rather than an approximation of them.
 */

import { TERMINAL_COLOR_HEX } from "../../web/src/world/terminalColor";
import {
  TownNavigation,
  townCrowdSpots,
} from "../../web/src/world/town/townActors";
import { townApartmentsLot } from "../../web/src/world/town/townApartmentsLot";
import { paintTownApartments } from "../../web/src/world/town/townApartmentsPaint";
import { townArrivalPath } from "../../web/src/world/town/townArrivals";
import {
  townBusRoute,
  townNearestStop,
  townQueueSpot,
} from "../../web/src/world/town/townBus";
import { TOWN_AGENT_SCALE } from "../../web/src/world/town/townSprites";
import { townCenterEmblem } from "../../web/src/world/town/townCenter";
import { paintTownCenter } from "../../web/src/world/town/townCenterPaint";
import {
  TOWN_PIER_BOLLARDS,
  TOWN_PIER_SLIPWAY,
  townBerthAt,
  townHarbourLot,
  townHarbourPlaced,
  townLanePierAt,
  townLighthouseAt,
} from "../../web/src/world/town/townHarbour";
import { projectColor as townProjectColor } from "../../web/src/world/shipyard/shipyardLanes";
import {
  TOWN_PIER_ART,
  paintTownLighthouse,
  paintTownPier,
  paintTownWarehouseHouse,
  paintTownWarehouseYard,
  townCrateUrl,
  townShipUrl,
} from "../../web/src/world/town/townHarbourArt";
import {
  TOWN_FACADE,
  TOWN_TILE,
  layoutTown,
  townDeskSlots,
  townDeskTable,
  townSeat,
} from "../../web/src/world/town/townLayout";
import { townLibraryLot } from "../../web/src/world/town/townLibraryLot";
import {
  paintTownLibraryHouse,
  paintTownLibraryYard,
} from "../../web/src/world/town/townLibraryPaint";
import { townObservatoryLot } from "../../web/src/world/town/townObservatoryLot";
import { paintTownObservatory } from "../../web/src/world/town/townObservatoryPaint";
import {
  TOWN_POST_YARD_ROWS,
  townPostLotBeside,
} from "../../web/src/world/town/townPostLot";
import { townPostSlot } from "../../web/src/world/town/townPostYard";
import { townWarehouseSlot } from "../../web/src/world/town/townWarehouseYard";
import {
  paintTownPostHouse,
  paintTownPostYard,
  townLetterUrl,
} from "../../web/src/world/town/townPostPaint";
import { townStepGlyphUrl } from "../../web/src/world/town/townStepArt";
import { townUniversityLot } from "../../web/src/world/town/townUniversityLot";
import {
  paintTownUniversityHouse,
  paintTownUniversityYard,
} from "../../web/src/world/town/townUniversityPaint";
import { TOWN_STEP_WORDS } from "../../web/src/world/spatial/steps";
import { townUniversityGate } from "../../web/src/world/town/townUniversityInside";
import {
  TOWN_HOST_THEMES,
  paintTownFacade,
  paintTownGround,
  paintTownInterior,
  paintTownRoof,
  townCarpetFor,
} from "../../web/src/world/town/townPaint";
import {
  TOWN_DESK_COLORS,
  buildTownSprites,
  townCharacter,
  townScreen,
} from "../../web/src/world/town/townSprites";
import { townLookFor } from "../../web/src/world/spatial/look";

/** The post office's lot, left of the town center, on a wide town. */
const townPostLot = (layout: ReturnType<typeof layoutTown>["layout"]) =>
  layout.formFactor === "narrow" ? null : townPostLotBeside(layout.center);

Object.assign(window, {
  HerdrTownArt: {
    TERMINAL_COLOR_HEX,
    TOWN_AGENT_SCALE,
    TOWN_DESK_COLORS,
    TOWN_FACADE,
    TOWN_HOST_THEMES,
    TOWN_PIER_ART,
    TOWN_PIER_BOLLARDS,
    TOWN_PIER_SLIPWAY,
    TOWN_POST_YARD_ROWS,
    TOWN_STEP_WORDS,
    TOWN_TILE,
    TownNavigation,
    buildTownSprites,
    layoutTown,
    paintTownApartments,
    paintTownCenter,
    paintTownFacade,
    paintTownGround,
    paintTownInterior,
    paintTownLibraryHouse,
    paintTownLibraryYard,
    paintTownLighthouse,
    paintTownObservatory,
    paintTownPier,
    paintTownPostHouse,
    paintTownPostYard,
    paintTownRoof,
    paintTownUniversityHouse,
    paintTownUniversityYard,
    paintTownWarehouseHouse,
    paintTownWarehouseYard,
    townApartmentsLot,
    townArrivalPath,
    townBerthAt,
    townBusRoute,
    townCarpetFor,
    townCenterEmblem,
    townCharacter,
    townCrateUrl,
    townCrowdSpots,
    townDeskSlots,
    townDeskTable,
    townHarbourLot,
    townHarbourPlaced,
    townLanePierAt,
    townLetterUrl,
    townLibraryLot,
    townLighthouseAt,
    townLookFor,
    townNearestStop,
    townObservatoryLot,
    townPostLot,
    townPostSlot,
    townProjectColor,
    townQueueSpot,
    townScreen,
    townSeat,
    townShipUrl,
    townStepGlyphUrl,
    townUniversityGate,
    townUniversityLot,
    townWarehouseSlot,
  },
});
