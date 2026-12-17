import { expect, test } from "bun:test";
import { IslesHoverMark } from "./islesHoverMark";

test("the hover ring lies on the floor under what it marks, sized to it, never to the box a press takes", () => {
  const mark = new IslesHoverMark();
  // A seat's press box: 0.6 m wide, 0.6 m deep, from the floor up 1.1 m.
  expect(mark.set({ x0: 1.7, y0: 2, z0: 4.7, x1: 2.3, y1: 3.1, z1: 5.3 })).toBe(
    true,
  );
  expect(mark.group.visible).toBe(true);
  expect(mark.group.position.x).toBeCloseTo(2, 9);
  expect(mark.group.position.z).toBeCloseTo(5, 9);
  // On the floor, a hair above it; not halfway up the box.
  expect(mark.group.position.y).toBeGreaterThan(2);
  expect(mark.group.position.y).toBeLessThan(2.05);
  expect(mark.group.scale.x).toBeCloseTo(0.3, 9);
  expect(mark.group.scale.z).toBeCloseTo(0.3, 9);
  // A shared desk's long stretch: the ring keeps to about a desk's size.
  mark.set({ x0: 0, y0: 0, z0: 0, x1: 3, y1: 1.1, z1: 1.05 });
  expect(mark.group.scale.x).toBeLessThanOrEqual(0.5);
  expect(mark.group.scale.z).toBeLessThanOrEqual(0.55);
  // The same again changes nothing; none hides it.
  expect(mark.set({ x0: 0, y0: 0, z0: 0, x1: 3, y1: 1.1, z1: 1.05 })).toBe(
    false,
  );
  expect(mark.set(null)).toBe(true);
  expect(mark.group.visible).toBe(false);
  mark.dispose();
});
