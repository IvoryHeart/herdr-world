import {
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  type Ray,
} from "three";
import type {
  ArchipelagoLayout,
  IslandLayout,
  IslandPlot,
} from "../spatial/islands";
import { shownAt, shownFloor } from "../spatial/play/shownAt";
import { ISLES_FLOOR, islesRoomSize } from "./islesPlaces";

/** Ground lit round a building, in metres. */
const MARGIN = 0.55;
const TAKES = 0x7be08f;

/** A room's lit ground, where it is drawn: round its walls, or its floor while it stands open. */
function litGround(island: IslandLayout, plot: IslandPlot) {
  const spot = { x: island.x + plot.x, z: island.z + plot.z };
  const floor = shownFloor(spot);
  if (floor)
    return {
      x: (floor.x0 + floor.x1) / 2,
      z: (floor.z0 + floor.z1) / 2,
      w: floor.x1 - floor.x0,
      d: floor.z1 - floor.z0,
    };
  const { w, d } = islesRoomSize(plot);
  return { ...shownAt(spot), w: w + 2 * MARGIN, d: d + 2 * MARGIN };
}

/** The room whose lit ground a ray lands on: letting go there is letting go on it. */
export function islesRoomOnGround(
  layout: ArchipelagoLayout,
  { origin, direction }: Ray,
): string | null {
  if (direction.y >= 0) return null;
  const far = (ISLES_FLOOR - origin.y) / direction.y;
  const x = origin.x + direction.x * far;
  const z = origin.z + direction.z * far;
  for (const island of layout.islands)
    for (const plot of island.plots) {
      if (plot.kind === "civic") continue;
      const at = litGround(island, plot);
      if (Math.abs(x - at.x) <= at.w / 2 && Math.abs(z - at.z) <= at.d / 2)
        return plot.key;
    }
  return null;
}

/**
 * The rooms that can take what is carried, lit on the ground round their
 * buildings while it is off the ground (spatial/move/carryRooms.ts). A room
 * that can't take it stays dark, and the carry's label says why over it.
 * One draw, none at rest.
 */
export class IslesRoomAnswers {
  readonly group = new Group();
  private readonly plane = new PlaneGeometry(1, 1);
  private readonly material = new MeshBasicMaterial({
    color: TAKES,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
    toneMapped: false,
  });
  private mesh: InstancedMesh | null = null;

  constructor() {
    this.group.name = "isles-room-answers";
    this.plane.rotateX(-Math.PI / 2);
  }

  /** Lights each room whose answer is null; none for null. */
  set(
    layout: ArchipelagoLayout,
    answers: ReadonlyMap<string, string | null> | null,
  ) {
    this.clear();
    if (!answers) return;
    const plots = layout.islands.flatMap((island) =>
      island.plots.flatMap((plot) =>
        plot.kind !== "civic" && answers.get(plot.key) === null
          ? [{ island, plot }]
          : [],
      ),
    );
    if (!plots.length) return;
    const mesh = new InstancedMesh(this.plane, this.material, plots.length);
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    const matrix = new Matrix4();
    plots.forEach(({ island, plot }, n) => {
      const at = litGround(island, plot);
      matrix.makeScale(at.w, 1, at.d);
      matrix.setPosition(at.x, ISLES_FLOOR + 0.03, at.z);
      mesh.setMatrixAt(n, matrix);
    });
    this.mesh = mesh;
    this.group.add(mesh);
  }

  dispose() {
    this.clear();
    this.plane.dispose();
    this.material.dispose();
  }

  private clear() {
    if (!this.mesh) return;
    this.group.remove(this.mesh);
    this.mesh.dispose();
    this.mesh = null;
  }
}
