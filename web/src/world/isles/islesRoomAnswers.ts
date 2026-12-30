import {
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  type Ray,
} from "three";
import type { ArchipelagoLayout } from "../spatial/islands";
import { shownAt } from "../spatial/play/shownAt";
import { houseSize, ISLES_FLOOR } from "./islesPlaces";

/** Ground lit round a building, in metres. */
const MARGIN = 0.55;
const TAKES = 0x7be08f;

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
      const { w, d } = houseSize(plot);
      const at = shownAt({ x: island.x + plot.x, z: island.z + plot.z });
      if (
        Math.abs(x - at.x) <= w / 2 + MARGIN &&
        Math.abs(z - at.z) <= d / 2 + MARGIN
      )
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
      const { w, d } = houseSize(plot);
      matrix.makeScale(w + 2 * MARGIN, 1, d + 2 * MARGIN);
      const at = shownAt({ x: island.x + plot.x, z: island.z + plot.z });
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
