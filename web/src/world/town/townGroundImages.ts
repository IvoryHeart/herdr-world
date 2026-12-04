import url from "./art/ground.webp";
import atlas from "./art/ground.json";
import { townCanvas, type TownCanvas } from "./townSprites";

export type TownGroundImage = keyof typeof atlas.images;
let loading: Promise<void> | undefined;
const canvases = new Map<TownGroundImage, TownCanvas>();

/** Decode one lossless atlas and expand each fixed period once per page. */
export function prepareTownGroundImages() {
  return (loading ??= (async () => {
    const image = new Image();
    image.src = url;
    await image.decode();
    const [source, g] = townCanvas(image.naturalWidth, image.naturalHeight);
    g.drawImage(image, 0, 0);
    const rgba = g.getImageData(0, 0, source.width, source.height).data;
    const pixels = new Uint32Array(
      rgba.buffer,
      rgba.byteOffset,
      rgba.byteLength / 4,
    );
    const { tile, columns } = atlas;
    for (const [kind, plan] of Object.entries(atlas.images)) {
      const [canvas, context] = townCanvas(plan.width, plan.height);
      const frame = context.createImageData(plan.width, plan.height);
      const output = new Uint32Array(
        frame.data.buffer,
        frame.data.byteOffset,
        frame.data.byteLength / 4,
      );
      // The atlas's bottom rows encode tile indexes in R/G. Copy whole RGBA
      // pixels directly: no repeated canvas calls, procedural painting or
      // colour changes. Canvas and typed-array byte order are the same here.
      for (let y = 0; y < plan.height; y++)
        for (let x = 0; x < plan.width; x += tile) {
          const map =
            ((plan.mapY + Math.floor(y / tile)) * source.width + x / tile) * 4;
          const index = rgba[map]! + (rgba[map + 1]! << 8);
          const start =
            (Math.floor(index / columns) * tile + (y % tile)) * source.width +
            (index % columns) * tile;
          const target = y * plan.width + x;
          for (let dx = 0; dx < tile; dx++)
            output[target + dx] = pixels[start + dx]!;
        }
      context.putImageData(frame, 0, 0);
      canvases.set(kind as TownGroundImage, canvas);
    }
  })().catch((error) => {
    loading = undefined;
    throw error;
  }));
}

export function townGroundImage(kind: TownGroundImage): TownCanvas {
  const canvas = canvases.get(kind);
  if (!canvas) throw new Error("Town ground images were not prepared");
  return canvas;
}
