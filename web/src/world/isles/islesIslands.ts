import {
  BufferGeometry,
  type Material,
  Mesh,
  type MeshStandardMaterial,
  type Object3D,
  type Points,
} from "three";
import type { ArchipelagoLayout, IslandLayout } from "../spatial/islands";
import {
  type IslandDress,
  islandGeometry,
  islandSignature,
} from "./islesGeometry";
import { islandGrass } from "./islesGround";
import type { IslesHaloMaterial } from "./islesHalos";
import { createIslesOpenMaterials } from "./islesOpen";
import { createIslesRoom } from "./islesRoom";
import type { RoomOpening } from "../spatial/makeRoom";

type Entry = {
  mesh: Mesh;
  /** Its grass, in the grass material (islesGround.ts). */
  grass: Mesh;
  roof: Mesh | null;
  /** Its windows and lamps (islesGlow.ts), when it has any. */
  glow: Mesh | null;
  /** Its lamps' pools of light (islesHalos.ts). */
  halos: Points;
  signature: string;
};

/**
 * The stage's island meshes (world-view design D2): one merged geometry per
 * island, its grass, one for its roofs and one for its glow (windows and lamps, in
 * the glow material), rebuilt only when that island's dress changes and
 * freed when it leaves the layout. Roofs lift when the camera comes close
 * (D7).
 */
/** Whether any island has a room (a non-civic plot). */
export const hasRooms = (layout: ArchipelagoLayout) =>
  layout.islands.some((island) =>
    island.plots.some((plot) => plot.kind !== "civic"),
  );

export class IslesIslands {
  private readonly entries = new Map<string, Entry>();
  private roofsShown = true;
  /** The lit and glow materials that open houses close up (islesOpen.ts). */
  private readonly opening: ReturnType<
    typeof createIslesOpenMaterials<MeshStandardMaterial>
  >;

  /** Slides everything apart for a building opened in place (islesRoom.ts). */
  private readonly room = createIslesRoom();
  /** How far things stood from their places when bounds were last widened. */
  private widened = 0;

  constructor(
    private readonly parent: Object3D,
    material: MeshStandardMaterial,
    private readonly glowMaterial: Material,
    private readonly grassMaterial: Material,
    /** The roofs' tiles (islesHouses.ts). */
    private readonly roofMaterial: Material,
    /** The lamps' pools of light (islesHalos.ts). */
    private readonly halos: IslesHaloMaterial,
  ) {
    this.opening = createIslesOpenMaterials(
      material,
      glowMaterial,
      roofMaterial,
      this.room,
    );
    this.room.moving(grassMaterial, true);
    this.room.moving(halos.material);
  }

  /** Makes room for the buildings opening; true when a frame must show it. */
  makeRoom(openings: readonly RoomOpening[]) {
    const changed = this.room.set(openings);
    if (this.room.reach !== this.widened)
      for (const entry of this.entries.values()) this.widen(entry);
    this.widened = this.room.reach;
    return changed;
  }

  /** What culls by its bounds may stand this much further out now. */
  private widen(entry: Entry) {
    for (const drawn of [
      entry.mesh,
      entry.grass,
      entry.halos,
      entry.roof,
      entry.glow,
    ]) {
      const sphere = drawn?.geometry.boundingSphere;
      if (!sphere) continue;
      const own = (drawn.geometry.userData.radius ??= sphere.radius) as number;
      sphere.radius = own + this.room.reach;
    }
  }

  /**
   * Draws the buildings `ids` (islesSight.ts `islesGhostId`) see-through;
   * true when that changed.
   */
  ghost(ids: readonly number[]) {
    const value = this.opening.ghost.value;
    const next = value.map((_, n) => ids[n] ?? 0);
    if (next.every((id, n) => id === value[n])) return false;
    this.opening.ghost.value = next;
    return true;
  }

  /** The land's tint, as the shared island material's (a lens dims it). */
  tint(scalar: number) {
    this.opening.lit.color.setScalar(scalar);
  }

  /** Puts `island` on the stage in `dress`; `shown` while it is drawn. */
  set(island: IslandLayout, dress: IslandDress, shown: boolean) {
    const signature = islandSignature(island, dress);
    let entry = this.entries.get(island.key);
    if (!entry) {
      const { lit, glow, roof, halos } = islandGeometry(island, dress);
      const mesh = new Mesh(lit, this.opening.lit);
      mesh.name = `isles-island:${island.key}`;
      mesh.customDepthMaterial = this.opening.depth;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const grass = new Mesh(
        islandGrass(island, dress.grey),
        this.grassMaterial,
      );
      grass.name = `isles-grass:${island.key}`;
      grass.receiveShadow = true;
      entry = {
        mesh,
        grass,
        roof: null,
        glow: null,
        halos: this.halos.points(halos, `isles-halos:${island.key}`),
        signature,
      };
      this.entries.set(island.key, entry);
      this.parent.add(mesh, grass, entry.halos);
      this.setRoof(entry, island, roof);
      this.setGlow(entry, island, glow);
    } else if (entry.signature !== signature) {
      const { lit, glow, roof, halos } = islandGeometry(island, dress);
      entry.halos.geometry.dispose();
      entry.halos.geometry = halos ?? new BufferGeometry();
      entry.halos.frustumCulled = halos !== null;
      entry.mesh.geometry.dispose();
      entry.mesh.geometry = lit;
      entry.grass.geometry.dispose();
      entry.grass.geometry = islandGrass(island, dress.grey);
      entry.signature = signature;
      this.setRoof(entry, island, roof);
      this.setGlow(entry, island, glow);
    }
    if (this.widened) this.widen(entry);
    entry.mesh.position.set(island.x, 0, island.z);
    entry.mesh.visible = shown;
    entry.grass.position.copy(entry.mesh.position);
    entry.grass.visible = shown;
    entry.halos.position.copy(entry.mesh.position);
    entry.halos.visible = shown;
    if (entry.glow) {
      entry.glow.position.copy(entry.mesh.position);
      entry.glow.visible = shown;
    }
    if (entry.roof) {
      entry.roof.position.copy(entry.mesh.position);
      entry.roof.visible = shown && this.roofsShown;
    }
  }

  /** Frees every island not in `keep`. */
  keepOnly(keep: ReadonlySet<string>) {
    for (const [key, entry] of this.entries)
      if (!keep.has(key)) {
        this.free(entry);
        this.entries.delete(key);
      }
  }

  shown(key: string) {
    return this.entries.get(key)?.mesh.visible ?? false;
  }

  /** Roofs show from afar and lift close up, and the houses open. */
  showRoofs(roofs: boolean) {
    if (roofs === this.roofsShown) return;
    this.roofsShown = roofs;
    this.opening.open.value = roofs ? 0 : 1;
    for (const entry of this.entries.values())
      if (entry.roof) entry.roof.visible = entry.mesh.visible && roofs;
  }

  dispose() {
    for (const entry of this.entries.values()) this.free(entry);
    this.entries.clear();
    this.opening.dispose();
    this.room.dispose();
  }

  private free(entry: Entry) {
    this.parent.remove(entry.mesh, entry.grass, entry.halos);
    entry.halos.geometry.dispose();
    entry.mesh.geometry.dispose();
    entry.grass.geometry.dispose();
    if (entry.glow) {
      this.parent.remove(entry.glow);
      entry.glow.geometry.dispose();
    }
    if (entry.roof) {
      this.parent.remove(entry.roof);
      entry.roof.geometry.dispose();
    }
  }

  private setGlow(
    entry: Entry,
    island: IslandLayout,
    geometry: BufferGeometry | null,
  ) {
    if (entry.glow) {
      entry.glow.geometry.dispose();
      if (geometry) entry.glow.geometry = geometry;
      else {
        this.parent.remove(entry.glow);
        entry.glow = null;
      }
    } else if (geometry) {
      entry.glow = new Mesh(geometry, this.glowMaterial);
      entry.glow.name = `isles-glow:${island.key}`;
      this.parent.add(entry.glow);
    }
  }

  private setRoof(
    entry: Entry,
    island: IslandLayout,
    geometry: BufferGeometry | null,
  ) {
    if (entry.roof) {
      entry.roof.geometry.dispose();
      if (geometry) entry.roof.geometry = geometry;
      else {
        this.parent.remove(entry.roof);
        entry.roof = null;
      }
    } else if (geometry) {
      entry.roof = new Mesh(geometry, this.roofMaterial);
      entry.roof.name = `isles-roofs:${island.key}`;
      entry.roof.castShadow = true;
      entry.roof.customDepthMaterial = this.room.depth;
      this.parent.add(entry.roof);
    }
  }
}
