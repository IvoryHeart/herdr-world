import { describe, expect, test } from "bun:test";
import {
  parseTownSections,
  placeSections,
  TOWN_SECTION_PLACES,
} from "../../../../shared/townSections";
import { townHostsParam, townSectionsTrial } from "./townSectionsTrial";

describe("the ?townHosts testing switch", () => {
  test("asks for 2 to 20 hosts, and nothing else", () => {
    expect(townHostsParam("?townHosts=10")).toBe(10);
    expect(townHostsParam("?townHosts=3&x=1")).toBe(3);
    for (const search of [
      "",
      "?townHosts",
      "?townHosts=1",
      "?townHosts=21",
      "?townHosts=ten",
    ])
      expect(townHostsParam(search)).toBeNull();
  });

  test("adds stand-ins after World's hosts up to the number asked, one offline and one unavailable, none acting", () => {
    const now = 1_800_000_000_000;
    const all = townSectionsTrial([], 10, now);
    expect(all).toHaveLength(40);
    expect(parseTownSections(all)).toHaveLength(40);
    for (const place of TOWN_SECTION_PLACES)
      expect(placeSections(all, place).map((each) => each.label)).toEqual(
        placeSections(all, "university").map((each) => each.label),
      );
    const sections = placeSections(all, "university");
    expect(sections).toHaveLength(10);
    expect(sections.map((each) => each.state).slice(0, 4)).toEqual([
      "live",
      "offline",
      "unavailable",
      "live",
    ]);
    expect(sections[1]!.as_of).toBe(now - 15 * 60_000);
    expect(sections[1]!.fix).toBeTruthy();
    expect(sections.every((each) => each.actions.length === 0)).toBe(true);
    expect(sections.every((each) => each.label.endsWith(".example"))).toBe(
      true,
    );
    // A live Observatory stand-in stays live and says whose limits were not read.
    const [observatory] = placeSections(all, "observatory");
    expect(observatory).toMatchObject({ state: "live" });
    expect(observatory!.reason).toStartWith("Codex limits not read: ");
  });

  test("keeps World's published sections first and never adds past the number asked", () => {
    const [real] = placeSections(townSectionsTrial([], 2, 0), "university");
    const published = [
      {
        ...real!,
        id: "university/local",
        host: "local",
        label: "This computer",
      },
    ];
    const sections = placeSections(
      townSectionsTrial(published, 3, 0),
      "university",
    );
    expect(sections.map((each) => each.host)).toEqual([
      "local",
      "trial:host-1.example",
      "trial:host-2.example",
    ]);
    expect(
      placeSections(townSectionsTrial(sections, 2, 0), "university"),
    ).toHaveLength(3);
  });
});
