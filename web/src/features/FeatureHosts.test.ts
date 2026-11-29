import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  FeatureHosts,
  featuresIn,
  type FeatureSlotProps,
} from "./FeatureHosts";
import { WORLD_VIEW_DESTINATIONS } from "../world/WorldMobileNav";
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

test("Desk and appearance are discovered in their shell slots", () => {
  expect(featuresIn("view").map(({ id }) => id)).toEqual(["desk"]);
  expect(featuresIn("editors").map(({ id }) => id)).toEqual(["appearance"]);
  expect(
    WORLD_VIEW_DESTINATIONS.map(({ view, label }) => [view, label]),
  ).toEqual([
    ["town", "Town"],
    ["board", "Board"],
    ["desk", "Desk"],
    ["code", "Code"],
    ["spaces", "Spaces"],
  ]);
  const theme = registryEntry("appearance.theme");
  if (theme?.kind !== "setting" || theme.control.type !== "choice")
    throw new Error("The appearance feature must register the theme setting");
  const calls: string[] = [];
  theme.control.set(
    {
      appearance: { setTheme: (value: string) => calls.push(value) },
    } as unknown as SettingsHost,
    "light",
  );
  expect(calls).toEqual(["light"]);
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
  const [element] = FeatureHosts({ slot: "view", feature: "desk", ...props });
  expect(element!.type).toBe(featuresIn("view")[0]!.Host);
  for (const key of Object.keys(props) as (keyof typeof props)[])
    expect(element!.props[key]).toBe(props[key]);
  expect(FeatureHosts({ slot: "view", feature: "town", ...props })).toEqual([]);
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
  const source = readFileSync(
    join(import.meta.dir, "../world/WorldControlPlane.tsx"),
    "utf8",
  );
  expect(source).toMatch(/<FeatureHosts\s+slot="dialogs"/);
  for (const name of [
    "ApartmentsHost",
    "MemoryLibraryHost",
    "LazyDeskView",
    "ProfileEditor",
    "WORLD_AGENT_PROFILES_EVENT",
  ])
    expect(new RegExp(`\\b${name}\\b`).test(source)).toBe(false);
  const navigation = readFileSync(
    join(import.meta.dir, "../world/WorldMobileNav.tsx"),
    "utf8",
  );
  expect(navigation).not.toContain('label: "Desk"');
  expect(
    readFileSync(join(import.meta.dir, "../settings/catalog.ts"), "utf8"),
  ).not.toContain("appearance.settings");
});
