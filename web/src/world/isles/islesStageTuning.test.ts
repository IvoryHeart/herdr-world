import { expect, test } from "bun:test";
import { islesHousePose, islesPoseInBand } from "./islesCamera";
import { TOWER_STOREY } from "./islesPlaces";
import { islesOpensWithin, ROOF_LIFT } from "./islesStageTuning";

/*
 * A room's close-up opens its house on a phone too (port-54): search or a
 * press flies to the open tower, its desks named, never to it shut.
 */

test("a tower's close-up on a phone, set back for its free band, stands open; the overview does not", () => {
  const [width, height] = [390, 844];
  const tower = 5 * TOWER_STOREY;
  // The phone's free band: the top bar and card above, the tray below.
  const band = { top: 150, bottom: 640, right: 320 };
  const close = islesPoseInBand(
    islesHousePose(0, 0, tower, 0, width / height),
    width,
    height,
    band,
  );
  // The band sets the camera back past where roofs lift on their own.
  expect(close.distance).toBeGreaterThan(ROOF_LIFT);
  expect(close.distance).toBeLessThan(islesOpensWithin(close, true));
  // The same distance reached any other way keeps the roofs on.
  expect(close.distance).toBeGreaterThan(islesOpensWithin(close, false));
  // A desktop close-up opens at the ordinary distance.
  const wide = islesHousePose(0, 0, tower, 0, 1440 / 900);
  expect(islesOpensWithin(wide, true)).toBe(ROOF_LIFT);
});
