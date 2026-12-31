import type { Material } from "three";
import type { ArchipelagoLayout } from "../spatial/islands";
import type { IslesCameraPose } from "./islesCamera";
import { IslesCutaway } from "./islesCutaway";
import {
  type IslesInPlaceDrawing,
  IslesInPlaceMeshes,
} from "./islesInPlaceMeshes";

/**
 * The stage's part of a building opened in place (world-view design D7): the
 * meshes drawn instead of its massing, how far it stands open, and what is
 * cut away in front of it.
 */
export class IslesStagePlace {
  readonly meshes: IslesInPlaceMeshes;
  private readonly cutaway = new IslesCutaway();
  /** The front's fade and the dimming, and the growth. */
  motion = { open: 0, rise: 0 };

  constructor(material: Material, glow: Material) {
    this.meshes = new IslesInPlaceMeshes(material, glow);
  }

  /** The plot whose massing the open place replaces, or null. */
  get key() {
    return this.meshes.key;
  }

  /** The buildings cut away in front of it. */
  get cut() {
    return this.cutaway.keys;
  }

  /** Shows `drawing`; whether another building (or none) is open now. */
  set(drawing: IslesInPlaceDrawing | null) {
    const was = this.key;
    this.meshes.set(drawing);
    return this.key !== was;
  }

  /** Judges the cutaway for the camera at `pose`; whether it changed. */
  judge(layout: ArchipelagoLayout | null, pose: IslesCameraPose) {
    return this.cutaway.judge(layout, this.meshes.open, pose);
  }

  frame(night: number, azimuth: number) {
    this.meshes.frame(this.motion.open, this.motion.rise, night, azimuth);
  }

  dispose() {
    this.meshes.dispose();
  }
}
