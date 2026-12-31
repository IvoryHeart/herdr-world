import {
  type BufferGeometry,
  CanvasTexture,
  ExtrudeGeometry,
  Float32BufferAttribute,
  MeshStandardMaterial,
  RepeatWrapping,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
} from "three";
import type { IslandLayout } from "../spatial/islands";
import { part } from "./islesParts";
import { withAnchors } from "./islesRoom";
import { ISLES_BEACH, ISLES_GROUND, shoreWobble } from "./islesPlaces";

/**
 * An island's land as the prototype draws it (docs/design/world-view/
 * prototype.html, "islands"): two bevelled slabs cut to its coastline, a
 * sand slab reaching past the grass and the grass slab on it with soil for
 * its sides, both sinking under the sea. The grass's top is its own
 * geometry, textured with the prototype's mottled grass; the slabs' sides
 * and the sand merge into the island's lit geometry.
 */

/** Points round the coastline. */
const SEGMENTS = 120;
/**
 * How far the sand reaches past the grass, in metres: the beach band the
 * reception and its queue stand on (islesPlaces.ts).
 */
const SAND = 1.2;

/** The prototype's colours for land. */
const SAND_TOP = 0xe6d7b2;
const SAND_SIDE = 0xc9b38a;
const SOIL = 0x8c6a4d;
const STALE_GRASS = 0xc9ccc4;

/** The coastline grown by `grow` metres, in the island's own frame (x, -z). */
function coast(island: IslandLayout, grow: number) {
  const shore = shoreWobble(island);
  const shape = new Shape();
  for (let i = 0; i < SEGMENTS; i++) {
    const angle = (i / SEGMENTS) * Math.PI * 2;
    const r = island.radius + shore(angle) + grow;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    if (i) shape.lineTo(x, -z);
    else shape.moveTo(x, -z);
  }
  shape.closePath();
  return shape;
}

/** A bevelled slab of the coastline grown by `grow`, its top at `top`. */
function slab(
  island: IslandLayout,
  grow: number,
  depth: number,
  top: number,
  bevel: number,
) {
  const geometry = new ExtrudeGeometry(coast(island, grow), {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 4,
  });
  geometry.rotateX(-Math.PI / 2);
  geometry.computeBoundingBox();
  geometry.translate(0, top - geometry.boundingBox!.max.y, 0);
  return geometry;
}

/** The land's sides and its sand, for the island's merged lit geometry. */
export function islandLand(island: IslandLayout, grey: boolean) {
  return [
    part(
      slab(island, -SAND, 2.2, ISLES_GROUND - 0.01, 0.15),
      SOIL,
      0,
      0,
      0,
      grey,
    ),
    part(slab(island, 0, 2.6, ISLES_BEACH, 0.25), SAND_SIDE, 0, 0, 0, grey),
    part(
      new ShapeGeometry(coast(island, -0.25), 1).rotateX(-Math.PI / 2),
      SAND_TOP,
      0,
      ISLES_BEACH + 0.005,
      0,
      grey,
    ),
  ];
}

/** The grass's top, its texture coordinates in metres. */
export function islandGrass(
  island: IslandLayout,
  grey: boolean,
): BufferGeometry {
  const geometry = new ShapeGeometry(coast(island, -SAND - 0.15), 1);
  geometry.rotateX(-Math.PI / 2);
  const top = part(
    geometry.clone(),
    grey ? STALE_GRASS : 0xffffff,
    0,
    ISLES_GROUND,
    0,
  );
  // part() drops texture coordinates: give the grass its own, in metres.
  const position = top.getAttribute("position");
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    uv[i * 2] = position.getX(i) + island.x;
    uv[i * 2 + 1] = position.getZ(i) + island.z;
  }
  geometry.dispose();
  top.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  top.computeVertexNormals();
  top.computeBoundingSphere();
  withAnchors([top]);
  return top;
}

/** A small deterministic random, so the texture is the same every time. */
function random(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * The prototype's grass (`grassTex`): mottled greens with fine light and dark
 * flecks, tiling every 11 m. Built once per stage; its material lights the
 * grass of every island.
 */
export function createIslesGrass() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const g = canvas.getContext("2d");
  const rnd = random(11);
  const w = 512;
  if (g) {
    g.fillStyle = "#a3bd7c";
    g.fillRect(0, 0, w, w);
    const colours = ["#9bb774", "#a9c383", "#96b06e", "#adc689", "#a0ba77"];
    for (let i = 0; i < 260; i++) {
      const x = rnd() * w;
      const y = rnd() * w;
      const r = 10 + rnd() * 46;
      const c = colours[Math.floor(rnd() * colours.length)]!;
      const gradient = g.createRadialGradient(x, y, 0, x, y, r);
      gradient.addColorStop(0, c);
      gradient.addColorStop(1, `${c}00`);
      g.fillStyle = gradient;
      for (const ox of [-w, 0, w])
        for (const oy of [-w, 0, w]) {
          g.beginPath();
          g.arc(x + ox, y + oy, r, 0, 7);
          g.fill();
        }
    }
    for (let i = 0; i < 2200; i++) {
      g.fillStyle =
        rnd() < 0.5 ? "rgba(70,100,50,.18)" : "rgba(230,240,200,.16)";
      g.fillRect(rnd() * w, rnd() * w, 2, 2);
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(1 / 11, 1 / 11);
  texture.anisotropy = 4;
  const material = new MeshStandardMaterial({
    map: texture,
    vertexColors: true,
    roughness: 0.95,
    metalness: 0,
  });
  return {
    material,
    dispose() {
      texture.dispose();
      material.dispose();
    },
  };
}
