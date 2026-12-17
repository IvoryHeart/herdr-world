import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  type HostHarness,
  harnessSupports,
  type WorldHostHarnesses,
} from "../../../../shared/hostHarnesses";
import type { WorldObject } from "../worldObject";
import {
  type IslesUniversityFacts,
  islesUniversityPlace,
} from "./islesUniversity";

/*
 * The colleges' floor plates, as the prototype's: a signed-out floor carries
 * a "Log in" plate across its front that opens its panel, and while World's
 * read of the host is stale every floor carries a "Stale" plate with the
 * read's age and no actions. Synthetic facts on a synthetic host.
 */

const HOUR = 60 * 60 * 1000;
const NOW = 10 * 24 * HOUR;

const row = (harness: string, state: HostHarness["state"]): HostHarness => ({
  harness,
  readiness: null,
  state,
  supports: harnessSupports(harness),
  skills: [],
  servers: [],
});

const colleges = (stale: boolean): WorldHostHarnesses => ({
  connection_id: "c1",
  generation: 1,
  read_at: NOW - 3 * HOUR,
  ...(stale ? { stale: { message: "The host is offline." } } : {}),
  harnesses: [row("claude", "ready"), row("codex", "logged-out")],
});

const place = (stale: boolean, phone = false) => {
  const facts: IslesUniversityFacts = {
    profiles: [],
    colleges: colleges(stale),
    host: "studio",
    note: null,
    now: NOW,
    world: {} as WorldObject,
  };
  const act = {
    hire() {},
    edit() {},
    enrol() {},
    hired() {},
    college() {},
  };
  return islesUniversityPlace(
    facts,
    { x: 0, y: 0, z: 0 },
    { w: 8, h: 4, d: 6 },
    0,
    phone,
    act,
  );
};

test("a signed-out college's floor carries a Log in plate across its front, opening its panel", () => {
  const controls = place(false).controls(2, null);
  const plate = controls.find((one) => one.id === "login:codex");
  expect(plate?.label).toBe("Log in to Codex");
  expect(plate?.card?.title).toBe("College of Codex");
  expect(plate?.up).toEqual({ target: "codex" });
  const words = renderToStaticMarkup(<>{plate!.content}</>);
  expect(words).toContain("Log in");
  expect(words).toContain("Codex is logged out on studio");
  // Its plaque stands beside it; an open floor has none.
  expect(controls.some((one) => one.id === "college:codex")).toBe(true);
  expect(controls.some((one) => one.id === "login:claude")).toBe(false);
  // Across the floor's front, centred on the tower.
  expect(plate!.rect.x).toBe(0);
});

test("while World's read is stale every floor carries a Stale plate with its age and no actions", () => {
  const university = place(true);
  const plates = university.labels!(2, null).filter((one) =>
    one.id.startsWith("stale:"),
  );
  expect(plates.map((one) => one.id)).toEqual(["stale:claude", "stale:codex"]);
  const words = renderToStaticMarkup(<>{plates[0]!.content}</>);
  expect(words).toContain("Stale");
  expect(words).toContain("last checked 3 h ago · no actions");
  // Nothing to press on a stale floor.
  expect(
    university.controls(2, null).some((one) => one.id.startsWith("login:")),
  ).toBe(false);
  // A fresh read has none.
  expect(
    place(false).labels!(2, null).some((one) => one.id.startsWith("stale:")),
  ).toBe(false);
});

test("a phone shows the plaques alone: no floor plates", () => {
  const university = place(true, true);
  expect(
    university.labels!(2, null).some((one) => one.id.startsWith("stale:")),
  ).toBe(false);
  expect(
    place(false, true)
      .controls(2, null)
      .some((one) => one.id.startsWith("login:")),
  ).toBe(false);
});
