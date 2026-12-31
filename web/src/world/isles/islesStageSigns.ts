import { type Camera, Group } from "three";
import type { ArchipelagoLayout } from "../spatial/islands";
import { IslesRoofSignMeshes } from "./islesRoofSignMeshes";
import type { IslesRoofSign, IslesRoomLight } from "./islesRoofSigns";
import { IslesRoomAnswers } from "./islesRoomAnswers";
import { IslesRoomLightMeshes } from "./islesRoomLightMeshes";
import { IslesSelectMarks } from "./islesSelectMarks";
import type { IslesShape } from "./islesTargets";

/** What the stage tells you of the rooms and the selection, beside the town itself. */
export type IslesSigns = {
  /** Every room's name on its roof. */
  names: readonly IslesRoofSign[];
  /** The rooms that need you. */
  lights: readonly IslesRoomLight[];
  /** The selected agents, where they stand. */
  selected: readonly IslesShape[];
  /** While something is carried: each room, null when it takes it. */
  answers: ReadonlyMap<string, string | null> | null;
};

const NONE: IslesSigns = {
  names: [],
  lights: [],
  selected: [],
  answers: null,
};

/**
 * The stage's part of the World view's signs: the names on the roofs, the
 * lights over rooms that need you, the rings under the selected agents and
 * the rooms lit while something is carried. Each is drawn again only when
 * what it says changes, or when the buildings under it moved (`lay`).
 */
export class IslesStageSigns {
  readonly group = new Group();
  private readonly names = new IslesRoofSignMeshes();
  private readonly lights = new IslesRoomLightMeshes();
  private readonly marks = new IslesSelectMarks();
  private readonly answers = new IslesRoomAnswers();
  private shown = NONE;

  constructor() {
    this.group.add(
      this.answers.group,
      this.names.group,
      this.marks.group,
      this.lights.group,
    );
  }

  /** Changes what is given; whether anything did change. */
  set(next: Partial<IslesSigns>, layout: ArchipelagoLayout | null) {
    const was = this.shown;
    this.shown = { ...was, ...next };
    const { names, lights, selected, answers } = this.shown;
    if (names !== was.names) this.names.set(names);
    if (lights !== was.lights) this.lights.set(lights);
    if (selected !== was.selected) this.marks.set(selected);
    if (answers !== was.answers && layout) this.answers.set(layout, answers);
    return (
      names !== was.names ||
      lights !== was.lights ||
      selected !== was.selected ||
      answers !== was.answers
    );
  }

  /** The buildings may stand elsewhere now: everything goes with them. */
  lay(layout: ArchipelagoLayout) {
    const { lights, selected, answers } = this.shown;
    this.names.lay();
    this.lights.set(lights);
    this.marks.set(selected);
    this.answers.set(layout, answers);
  }

  /** The buildings whose roofs carry no name now: cut away or see-through. */
  hide(keys: ReadonlySet<string>) {
    this.names.hide(keys);
  }

  /**
   * One frame: names face the camera's side, lamps the camera; `roofs`: while
   * they are on, `none`: every one is off; `down`: the turn of a camera
   * looking straight down.
   */
  frame(
    camera: Camera,
    height: number,
    roofs: boolean,
    none = false,
    down: number | null = null,
  ) {
    this.names.frame(camera, roofs, down);
    this.lights.frame(camera, height, !roofs, none);
  }

  dispose() {
    this.names.dispose();
    this.lights.dispose();
    this.marks.dispose();
    this.answers.dispose();
  }
}
