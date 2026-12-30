import type { Material } from "three";
import type { ArchipelagoLayout } from "../spatial/islands";
import type { RoomOpening, RoomRect } from "../spatial/makeRoom";
import type { islesDeskLights, PlacedFigure } from "./islesActors";
import { type IslesCampusDrawing, IslesCampusMeshes } from "./islesCampus";
import { islesRoomRule } from "./islesRoomRule";

type Spot = { x: number; z: number };
type IslesDeskLight = ReturnType<typeof islesDeskLights>[number];

/**
 * The stage's part of buildings opened on one floor (world-view design D7):
 * their campuses' meshes, how far each stands open, and the rule by which
 * everything placed on the stage makes room for them
 * (spatial/play/shownAt.ts). The islands' own meshes make the same room on
 * the graphics card (islesRoom.ts).
 */
export class IslesStageRoom {
  readonly campuses: IslesCampusMeshes;
  private drawings: readonly IslesCampusDrawing[] = [];
  openings: readonly RoomOpening[] = [];
  /** Counts the movement's steps, so labels know the world moved. */
  version = 0;

  constructor(lit: Material, glow: Material) {
    this.campuses = new IslesCampusMeshes(lit, glow);
  }

  /** The campuses on screen, opening, open or closing. */
  set(drawings: readonly IslesCampusDrawing[]) {
    this.drawings = drawings;
    this.campuses.set(drawings);
    this.campuses.frame(this.openings);
  }

  /** How far each stands open now; whether that moved anything. */
  move(openings: readonly RoomOpening[]) {
    const open = openings.filter((one) => one.open > 0);
    if (!open.length && !this.openings.length) return false;
    this.openings = open;
    this.version++;
    this.campuses.frame(open);
    return true;
  }

  /** Where a spot of the layout is drawn now; null: where the layout has it. */
  rule(
    layout: ArchipelagoLayout | null,
    roads: Parameters<typeof islesRoomRule>[1],
  ) {
    if (!layout || !this.openings.length) return null;
    return islesRoomRule(
      layout,
      roads,
      this.openings,
      (key, spot, open) =>
        this.drawings
          .find((one) => one.opening.key === key)
          ?.within?.(spot, open) ?? null,
    );
  }

  /** Whether `at` lies on a building that stands open, its walls included. */
  private holds(at: Spot) {
    const near = (base: RoomRect) =>
      Math.abs(at.x - base.x) <= base.w / 2 + 0.1 &&
      Math.abs(at.z - base.z) <= base.d / 2 + 0.1;
    return this.openings.some((one) => near(one.base));
  }

  /** An opened building's walls are gone: its windows' panes go with them. */
  lights(lights: IslesDeskLight[]): IslesDeskLight[] {
    if (!this.openings.length) return lights;
    return lights.map((light) =>
      this.holds(light.window)
        ? { ...light, window: { ...light.window, y: SUNK } }
        : light,
    );
  }

  /** No roof stands over an opened building's agents. */
  figures(figures: PlacedFigure[]): PlacedFigure[] {
    if (!this.openings.length) return figures;
    return figures.map((figure) =>
      figure.enclosed && this.holds(figure.spot)
        ? { ...figure, enclosed: false }
        : figure,
    );
  }

  dispose() {
    this.campuses.dispose();
  }
}

/** Under the sea floor, where nothing shows. */
const SUNK = -40;
