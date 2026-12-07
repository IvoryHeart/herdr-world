import { describe, expect, test } from "bun:test";
import type { TownSection } from "../../../../shared/townSections";
import {
  TOWN_SECTION_TABS,
  townSectionOpen,
  townSectionStatus,
  townSectionStep,
  townSectionTabs,
  townSectionsShown,
} from "./townSections";

/*
 * Which of a building's published sections Town shows (towns-per-host D2):
 * the Hosts filter, the first section, the tabs a strip has room for and
 * `[`/`]`.
 */

const section = (
  host: string,
  over: Partial<TownSection> = {},
): TownSection => ({
  id: `university/${host}`,
  place: "university",
  host,
  label: host,
  this_computer: host === "local",
  colour: null,
  state: "live",
  reason: null,
  fix: null,
  as_of: 1,
  count: 1,
  needs_you: 0,
  actions: ["hire", "teach"],
  connection_id: `conn-${host}`,
  generation: 1,
  connections: [`conn-${host}`],
  ...over,
});
const hosts = (count: number) =>
  Array.from({ length: count }, (_, at) =>
    section(at === 1 ? "local" : `ssh:h${at}`),
  );

describe("the sections a building shows", () => {
  test("the Hosts filter hides a host's tab; All hosts shows every one in order", () => {
    const all = hosts(3);
    expect(townSectionsShown(all, null)).toEqual(all);
    expect(
      townSectionsShown(all, ["conn-ssh:h0", "conn-ssh:h2"]).map((s) => s.host),
    ).toEqual(["ssh:h0", "ssh:h2"]);
    expect(townSectionsShown(all, [])).toEqual([]);
  });

  test("first section: the named host, then the last used, then this computer, then the first shown", () => {
    const shown = hosts(3);
    expect(townSectionOpen(shown, "ssh:h2", "ssh:h0")?.host).toBe("ssh:h2");
    expect(townSectionOpen(shown, null, "ssh:h0")?.host).toBe("ssh:h0");
    expect(townSectionOpen(shown, null, null)?.host).toBe("local");
    // An unknown or hidden host counts as none named.
    expect(townSectionOpen(shown, "ssh:gone", "ssh:gone")?.host).toBe("local");
    const hidden = shown.filter((each) => each.host !== "local");
    expect(townSectionOpen(hidden, "local", null)?.host).toBe("ssh:h0");
    expect(townSectionOpen([], "local", null)).toBeNull();
  });

  test("1, 3 and 10 hosts: six tabs on a laptop and three on a phone, the rest in the list", () => {
    for (const [count, phone, tabs, listed] of [
      [1, false, 1, false],
      [3, false, 3, false],
      [3, true, 3, false],
      [10, false, TOWN_SECTION_TABS.wide, true],
      [10, true, TOWN_SECTION_TABS.phone, true],
    ] as const) {
      const result = townSectionTabs(hosts(count), phone);
      expect([result.tabs.length, result.listed]).toEqual([tabs, listed]);
    }
  });

  test("`[` and `]` step through the shown sections and stop at either end", () => {
    const shown = hosts(3);
    expect(townSectionStep(shown, shown[0]!, 1)?.host).toBe("local");
    expect(townSectionStep(shown, shown[1]!, -1)?.host).toBe("ssh:h0");
    expect(townSectionStep(shown, shown[2]!, 1)).toBeNull();
    expect(townSectionStep(shown, shown[0]!, -1)).toBeNull();
    expect(townSectionStep(shown, null, 1)).toBeNull();
  });

  test("a section's status words: reading is never zero, offline says as of when", () => {
    expect(townSectionStatus(section("a"))).toBe("");
    expect(
      townSectionStatus(section("a", { state: "reading", count: null })),
    ).toBe("Still reading");
    expect(
      townSectionStatus(section("a", { state: "offline", as_of: null })),
    ).toBe("offline");
    expect(
      townSectionStatus(section("a", { state: "offline", as_of: 0 })),
    ).toMatch(/^offline · as of /);
    expect(townSectionStatus(section("a", { state: "unavailable" }))).toBe(
      "unavailable",
    );
  });
});
