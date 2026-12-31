import { expect, test } from "bun:test";
import { setMakeRoom } from "../spatial/play/shownAt";
import { islesNameEnd, islesNameLimit, islesRowsBelow } from "./islesDeskNames";
import type { IslesTarget } from "./islesTargets";

test("from straight above a name stands under its chair, and stops short of the next row's screens in a shut office of smaller, closer desks", () => {
  // Forty pixels a metre, south down the screen.
  const project = (_x: number, _y: number, z: number) => ({ y: z * 40 });
  const seat = (key: string, z: number, size?: number) =>
    ({
      key,
      kind: "desk",
      plot: "room",
      x: 4,
      z,
      shape: {
        at: { x: 4, z },
        ...(size ? { size, floor: 0 } : {}),
        x0: 3.4,
        x1: 4.6,
        y0: 0,
        y1: 1.1,
        z0: z - 0.6,
        z1: z + 0.25,
      },
    }) as unknown as IslesTarget;
  const end = (targets: IslesTarget[], at = project) =>
    islesNameEnd(targets[0]!, islesRowsBelow(targets).get("a"), at);
  // The last row, and one with room to spare: whole under the chair.
  expect(end([seat("a", 6)])).toBeCloseTo(6.65 * 40 + 22, 6);
  expect(end([seat("a", 6), seat("b", 9)])).toBeCloseTo(6.65 * 40 + 22, 6);
  // Beside it is no next row.
  expect(islesRowsBelow([seat("a", 6), seat("b", 6)]).size).toBe(0);
  // Closer rows: down to the next one's desk, as large as it is drawn.
  const shut = [seat("a", 6, 0.6), seat("b", 7.2, 0.6)];
  expect(end(shut)).toBeCloseTo((7.2 - 0.36) * 40, 6);
  // So close, as in a real office, that the next desk reaches past the chair.
  expect(end([seat("a", 6, 0.96), seat("b", 6.77, 0.96)])).toBeCloseTo(
    (6.77 - 0.576) * 40,
    6,
  );
  // At the usual angle its screens stand up over the floor: to their top.
  const tilted = (_x: number, y: number, z: number) => ({ y: z * 30 - y * 25 });
  const [front, behind] = [seat("a", 6, 0.96), seat("b", 6.77, 0.96)];
  expect(islesNameLimit(front, behind.shape, tilted)).toBeCloseTo(
    (6.77 - 0.576) * 30 - 1.1 * 25,
    6,
  );
  expect(islesNameLimit(front, undefined, tilted)).toBe(Infinity);
  // Turned half round, the next row is up the screen.
  const turned = (_x: number, _y: number, z: number) => ({ y: -z * 40 });
  expect(end(shut, turned)).toBeCloseTo(-6.39 * 40 + 22, 6);
  // Open, its desks are whole and its rows stand apart: each spot goes with
  // the desk it is nearest to, so no name stops short, on its own screen.
  const apart = ({ x, z }: { x: number; z: number }) => ({
    x,
    z: z < 6.385 ? z : z + 2,
  });
  setMakeRoom(
    Object.assign(apart, { floor: () => ({ x0: 0, x1: 9, z0: 0, z1: 12 }) }),
  );
  try {
    const drawn = (at: typeof tilted) => (x: number, y: number, z: number) =>
      at(x, y, apart({ x, z }).z);
    expect(islesNameLimit(front, behind.shape, drawn(tilted))).toBe(Infinity);
    expect(islesNameLimit(front, behind.shape, drawn(project))).toBe(Infinity);
    expect(end([{ ...front, kind: "agent" }, behind], drawn(project))).toBe(
      end([{ ...front, kind: "agent" }], drawn(project)),
    );
    expect(end([front])).toBeCloseTo(6.65 * 40 + 22, 6);
  } finally {
    setMakeRoom(null);
  }
});
