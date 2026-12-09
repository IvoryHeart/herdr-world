import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  FeatureHosts,
  featuresIn,
  type FeatureSlotProps,
} from "./FeatureHosts";
import {
  WORLD_PHONE_DESTINATIONS,
  WORLD_VIEW_DESTINATIONS,
} from "../world/WorldMobileNav";
import { registryEntry } from "../settings/registry";
import type { SettingsHost } from "../settings/registry";

const Host = () => null;
const slot = "dialogs";

test("the dialogs slot mounts Apartments, then the Memory Library", () => {
  expect(featuresIn(slot).map(({ id }) => id)).toEqual([
    "apartments",
    "memory",
  ]);
});

test("the World view, Desk and appearance are discovered in their shell slots", () => {
  expect(featuresIn("view")).toMatchObject([
    {
      id: "world",
      label: "World",
      spatial: true,
      binOrigin: "world",
    },
    { id: "desk", reveal: true, binOrigin: "desk", greeting: true },
  ]);
  expect(featuresIn("editors").map(({ id }) => id)).toEqual(["appearance"]);
  expect(
    WORLD_VIEW_DESTINATIONS.map(({ view, label }) => `${view}:${label}`),
  ).toEqual([
    "world:World",
    "town:Town",
    "board:Board",
    "desk:Desk",
    "code:Code",
    "spaces:Spaces",
  ]);
  // The phone offers every view too, the World view first.
  expect(WORLD_PHONE_DESTINATIONS.map(({ view }) => view)).toEqual([
    "world",
    "town",
    "board",
    "desk",
    "code",
    "spaces",
  ]);
  const theme = registryEntry("appearance.theme");
  if (theme?.kind !== "setting" || theme.control.type !== "choice")
    throw new Error("The appearance feature must register the theme setting");
  const calls: string[] = [];
  const host = {
    appearance: { setTheme: (value: string) => calls.push(value) },
  };
  theme.control.set(host as unknown as SettingsHost, "light");
  expect(calls).toEqual(["light"]);
});

test("omitted view discovery removes both navigation and canonical routes", async () => {
  const script = `
    import { mock } from "bun:test";
    mock.module(${JSON.stringify(join(import.meta.dir, "index.gen.ts"))}, () => ({}));
    const routing = await import(${JSON.stringify(join(import.meta.dir, "../world/worldViewRouting.ts"))});
    const navigation = await import(${JSON.stringify(join(import.meta.dir, "../world/WorldMobileNav.tsx"))});
    console.log(JSON.stringify([
      navigation.WORLD_VIEW_DESTINATIONS.map(({ view }) => view), routing.WORLD_VIEWS,
      Object.hasOwn(routing.WORLD_VIEW_PATHS, "desk"),
      routing.worldViewFromPath("/desk"), routing.worldPathNeedsCanonical("/desk")
    ]));
  `;
  const output = await Bun.$`${process.execPath} -e ${script}`.quiet().text();
  const native = ["town", "board", "code", "spaces"];
  expect(JSON.parse(output)).toEqual([native, native, false, "town", true]);
});

test("a spatial view feature before Town orders the switcher, stays off the phone bar and gets the spatial capability", async () => {
  const script = `
    import { mock } from "bun:test";
    const Host = () => null;
    const Icon = () => null;
    mock.module(${JSON.stringify(join(import.meta.dir, "index.gen.ts"))}, () => ({
      feature_isles: { id: "isles", slot: "view", order: -10, label: "Isles", Icon, Host, spatial: true, phone: false },
      feature_desk: { id: "desk", slot: "view", order: 10, label: "Desk", Icon, Host },
    }));
    const routing = await import(${JSON.stringify(join(import.meta.dir, "../world/worldViewRouting.ts"))});
    const navigation = await import(${JSON.stringify(join(import.meta.dir, "../world/WorldMobileNav.tsx"))});
    console.log(JSON.stringify([
      routing.WORLD_VIEWS,
      navigation.WORLD_VIEW_DESTINATIONS.map(({ view }) => view),
      navigation.WORLD_PHONE_DESTINATIONS.map(({ view }) => view),
      ["isles", "town", "board", "desk", "code", "spaces"].map(routing.isSpatialView),
      routing.worldViewFromPath("/isles"),
    ]));
  `;
  const output = await Bun.$`${process.execPath} -e ${script}`.quiet().text();
  expect(JSON.parse(output)).toEqual([
    ["isles", "town", "board", "desk", "code", "spaces"],
    ["isles", "town", "board", "desk", "code", "spaces"],
    ["town", "board", "desk", "code", "spaces"],
    [true, true, false, false, false, false],
    "isles",
  ]);
});

test("the view host forwards the exact World and reading-pane callbacks", () => {
  const props: FeatureSlotProps["view"] = {
    world: {} as FeatureSlotProps["view"]["world"],
    aggregate: {} as FeatureSlotProps["view"]["aggregate"],
    onOpen: async () => {},
    onReveal: async () => "superseded",
    reading: "agent-a",
    onPreview: async () => {},
    onCloseReading: () => {},
  };
  const [element] = FeatureHosts({ slot: "view", ...props });
  expect(element!.type).toBe(featuresIn("view")[0]!.Host);
  for (const key of Object.keys(props) as (keyof typeof props)[])
    expect(element!.props[key]).toBe(props[key]);
});

test("a slot orders by order then id, ignores modules without a Host and refuses a duplicate id", () => {
  const probe = { mount: () => null };
  expect(
    featuresIn(slot, [
      { id: "b", slot, order: 1, Host },
      probe,
      { id: "a", slot, order: 1, Host },
      { id: "c", slot, order: 0, Host },
    ]).map(({ id }) => id),
  ).toEqual(["c", "a", "b"]);
  expect(() =>
    featuresIn(slot, [
      { id: "a", slot, order: 1, Host },
      { id: "a", slot, order: 2, Host },
    ]),
  ).toThrow("Duplicate web feature: a");
});

test("the control plane imports no per-feature host for a mounted feature", () => {
  const read = (path: string) =>
    readFileSync(join(import.meta.dir, path), "utf8");
  const source = read("../world/WorldControlPlane.tsx");
  expect(source).toMatch(/<FeatureHosts\s+slot="dialogs"/);
  expect(
    /\b(?:ApartmentsHost|MemoryLibraryHost|LazyDeskView|ProfileEditor|WORLD_AGENT_PROFILES_EVENT)\b|"desk"/.test(
      source,
    ),
  ).toBe(false);
  expect(read("../world/worldViewRouting.ts").includes('"desk"')).toBe(false);
  expect(read("../world/WorldMobileNav.tsx")).not.toContain('label: "Desk"');
  expect(read("../settings/catalog.ts")).not.toContain("appearance.settings");
});

test("Town hosts the stage slot at the original scene position and forwards World unchanged", () => {
  expect(featuresIn("stage").map(({ id }) => id)).toEqual([
    "runtime-setup",
    "town-master",
  ]);
  const world = {} as FeatureSlotProps["stage"]["world"];
  const aggregate = {} as FeatureSlotProps["stage"]["aggregate"];
  const [element] = FeatureHosts({ slot: "stage", world, aggregate });
  expect(element!.type).toBe(featuresIn("stage")[0]!.Host);
  expect(element!.props.world).toBe(world);
  expect(element!.props.aggregate).toBe(aggregate);
  const source = readFileSync(
    join(import.meta.dir, "../world/TownView.tsx"),
    "utf8",
  );
  expect(source).toMatch(/<FeatureHosts slot="stage"[^>]+\/>\s*<TownCanvas/);
  expect(source).not.toContain("TownMasterFigure");
  expect(source).not.toContain("TownHerdrSetupOffer");
});
