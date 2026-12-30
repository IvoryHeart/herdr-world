import {
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
} from "three";
import type { ArchipelagoLayout } from "../spatial/islands";
import { houseSize, ISLES_FLOOR } from "./islesPlaces";

/** Ground lit round a building, in metres. */
const MARGIN = 0.55;
const TAKES = 0x7be08f;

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
      matrix.setPosition(
        island.x + plot.x,
        ISLES_FLOOR + 0.03,
        island.z + plot.z,
      );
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
