import { expect, test } from "bun:test";
import { Raycaster, Vector3, Mesh, MeshBasicMaterial, DoubleSide } from "three";
import { islesFlagGeometry } from "./islesFlag";

test("a flag flies from its pole with a notch in its end", () => {
  const flag = islesFlagGeometry(1.6, 0.9, 0.04);
  flag.computeBoundingBox();
  const { min, max } = flag.boundingBox!;
  expect([min.x, max.x, min.y, max.y].map((n) => Number(n.toFixed(3)))).toEqual(
    [0, 1.6, -0.45, 0.45],
  );
  const mesh = new Mesh(flag, new MeshBasicMaterial({ side: DoubleSide }));
  const cloth = (x: number, y: number) =>
    new Raycaster(new Vector3(x, y, 5), new Vector3(0, 0, -1)).intersectObject(
      mesh,
    ).length > 0;
  // Whole at the pole; at its end two tails with a gap between them.
  expect([cloth(0.1, 0), cloth(0.1, 0.4), cloth(0.1, -0.4)]).toEqual([
    true,
    true,
    true,
  ]);
  expect([cloth(1.45, 0), cloth(1.45, 0.4), cloth(1.45, -0.4)]).toEqual([
    false,
    true,
    true,
  ]);
});
