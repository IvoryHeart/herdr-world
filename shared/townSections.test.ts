import { describe, expect, test } from "bun:test";
import type { HostGrouping } from "./hostGrouping";
import type { WorldHostHarnesses } from "./hostHarnesses";
import {
  hireReachNote,
  parseTownSections,
  placeSectionsOf,
  TOWN_SECTION_HOSTS_LIMIT,
  TOWN_SECTION_NAMES_LIMIT,
  townSectionRefusal,
  universitySections,
} from "./townSections";

/*
 * The University's sections as World publishes them (towns-per-host D1, D5):
 * one per host in World's host order, labelled with the host's name and
 * coloured with its colour, counting ready harnesses and the ones needing
 * sign-in, and saying why a host is not live.
 */

const grouping = (
  ...hosts: Array<[key: string, label: string, ids: string[]]>
): Pick<HostGrouping, "hosts"> => ({
  hosts: hosts.map(([key, label, ids]) => ({
    key,
    label,
    members: ids.map((connection_id) => ({
      connection_id,
      runtime: "herdr" as const,
      label,
    })),
  })),
});
const read = (
  connection_id: string,
  states: string[],
  over: Partial<WorldHostHarnesses> = {},
): WorldHostHarnesses =>
  ({
    connection_id,
    generation: 4,
    read_at: 1_000,
    harnesses: states.map((state, at) => ({
      harness: `h${at}`,
      state,
      skills: [],
      servers: [],
    })),
    ...over,
  }) as unknown as WorldHostHarnesses;
const live = (...ids: string[]) =>
  ids.map((connection_id) => ({ connection_id }));

describe("the University's sections", () => {
  test("one per host in World's order, named and coloured as the host, counting ready and needs-you", () => {
    const sections = universitySections(
      grouping(
        ["local", "This computer", ["startup-default"]],
        ["ssh:buildbox", "buildbox", ["tui-b", "core-b"]],
      ),
      [
        read("startup-default", ["ready", "ready", "logged-out"]),
        read("core-b", ["ready", "not-installed"]),
      ],
      live("startup-default", "tui-b", "core-b"),
      { "@host:core-b": "teal" },
    );
    expect(sections.map((each) => each.id)).toEqual([
      "university/local",
      "university/ssh:buildbox",
    ]);
    expect(sections[0]).toMatchObject({
      label: "This computer",
      this_computer: true,
      colour: null,
      state: "live",
      count: 2,
      needs_you: 1,
      actions: ["hire", "teach"],
      as_of: 1_000,
      connection_id: "startup-default",
      generation: 4,
    });
    // A host's facts come from whichever of its runtimes World has read.
    expect(sections[1]).toMatchObject({
      label: "buildbox",
      this_computer: false,
      colour: "teal",
      count: 1,
      needs_you: 0,
      connection_id: "core-b",
    });
  });

  test("an offline host keeps its last facts as of their read, with its reason and no actions", () => {
    const [offline] = universitySections(
      grouping(["ssh:far", "far", ["far-1"]]),
      [read("far-1", ["ready"], { read_at: 5_000 })],
      [{ connection_id: "far-1", stale: true }],
      {},
    );
    expect(offline).toMatchObject({
      state: "offline",
      reason: "This host is offline.",
      fix: expect.stringContaining("Settings › Connections"),
      as_of: 5_000,
      count: 1,
      actions: [],
    });
    expect(townSectionRefusal(offline, "hire")).toBe(
      "far is offline: This host is offline.",
    );
  });

  test("a host not read yet is reading, never zero; one World cannot read is unavailable with why", () => {
    const [reading, unread, unavailable] = universitySections(
      grouping(
        ["ssh:a", "a", ["a"]],
        ["ssh:b", "b", ["b"]],
        ["ssh:c", "c", ["c"]],
      ),
      [
        read("b", [], { read_at: null as unknown as number }),
        read("c", ["ready"], { stale: { message: "hc needs an update." } }),
      ],
      live("a", "b", "c"),
      {},
    );
    for (const section of [reading, unread]) {
      expect(section).toMatchObject({ state: "reading", count: null });
      expect(townSectionRefusal(section, "hire")).toBe(
        `Still reading ${section!.label}.`,
      );
    }
    expect(unavailable).toMatchObject({
      state: "unavailable",
      reason: "hc needs an update.",
      actions: [],
    });
  });

  test("at most the hosts limit is published, and every published section parses back", () => {
    const many = Array.from(
      { length: TOWN_SECTION_HOSTS_LIMIT + 5 },
      (_, at): [string, string, string[]] => [
        `ssh:h${at}`,
        `h${at}`,
        [`c${at}`],
      ],
    );
    const sections = universitySections(
      grouping(...many),
      many.map(([, , [id]]) => read(id!, ["ready"])),
      many.map(([, , [id]]) => ({ connection_id: id! })),
      {},
    );
    expect(sections).toHaveLength(TOWN_SECTION_HOSTS_LIMIT);
    expect(parseTownSections(JSON.parse(JSON.stringify(sections)))).toEqual(
      sections,
    );
  });
});

describe("a published section, as views read it", () => {
  const section = {
    id: "university/ssh:a",
    place: "university",
    host: "ssh:a",
    label: "a",
    this_computer: false,
    colour: "teal",
    state: "live",
    reason: null,
    fix: null,
    as_of: 1,
    count: 2,
    needs_you: 0,
    actions: ["hire", "teach"],
    connection_id: "c",
    generation: 1,
    connections: ["c"],
  };

  test("a malformed or repeated section is dropped, never guessed", () => {
    expect(parseTownSections(undefined)).toBeNull();
    expect(
      parseTownSections([
        section,
        section,
        { ...section, id: "university/other" },
        { ...section, host: "ssh:b", id: "university/ssh:b", state: "??" },
        { ...section, host: "ssh:c", id: "university/ssh:c", place: "moon" },
        "junk",
      ]),
    ).toEqual([section as never]);
  });

  test("only a live section has actions, and a reading one has no count", () => {
    expect(
      parseTownSections([
        { ...section, state: "offline" },
        {
          ...section,
          host: "ssh:b",
          id: "university/ssh:b",
          state: "reading",
        },
      ]),
    ).toMatchObject([
      { state: "offline", actions: [] },
      { state: "reading", actions: [], count: null },
    ]);
  });
});

describe("the hire card's note for another host", () => {
  test("says what the agent can reach without the herdr-world CLI, by runtime", () => {
    expect(hireReachNote({ label: "box", this_computer: true }, "herdr")).toBe(
      null,
    );
    expect(
      hireReachNote({ label: "box", this_computer: false }, "herdr-core"),
    ).toBe(
      "Without the herdr-world CLI on box, this agent can report only to its parent.",
    );
    expect(hireReachNote({ label: "box", this_computer: false }, "herdr")).toBe(
      "Without the herdr-world CLI on box, this agent's asks and results can't reach World.",
    );
  });
});

describe("the Library's, Observatory's and Apartments' sections", () => {
  const hosts = grouping(
    ["local", "atlas", ["startup-default"]],
    ["ssh:buildbox", "buildbox", ["tui-b", "core-b"]],
    ["ssh:pi-lab", "pi-lab", ["tui-p"]],
  );
  const connections = [
    { connection_id: "startup-default", generation: 2 },
    { connection_id: "tui-b", generation: 3 },
    { connection_id: "core-b", generation: 5 },
    { connection_id: "tui-p", generation: 1, stale: true },
  ];

  test("each host's counts from its own connections, with its host's connections named", () => {
    const sections = placeSectionsOf(
      "apartments",
      hosts,
      connections,
      {},
      new Map([
        ["core-b", { generation: 5, as_of: 9, count: 4 }],
        ["tui-p", { generation: 1, as_of: 7, count: 2 }],
      ]),
    );
    expect(sections.map((each) => each.id)).toEqual([
      "apartments/local",
      "apartments/ssh:buildbox",
      "apartments/ssh:pi-lab",
    ]);
    // Nothing counted yet for atlas: live, no count, never zero.
    expect(sections[0]).toMatchObject({
      state: "live",
      count: null,
      actions: ["resume"],
      connection_id: "startup-default",
      generation: 2,
      connections: ["startup-default"],
    });
    expect(sections[1]).toMatchObject({
      state: "live",
      count: 4,
      as_of: 9,
      connection_id: "core-b",
      connections: ["tui-b", "core-b"],
    });
    // Offline keeps its last count as of its read, with no action.
    expect(sections[2]).toMatchObject({
      state: "offline",
      count: 2,
      as_of: 7,
      actions: [],
    });
  });

  test("the Library counts every file a machine's runtimes found, a shared one once (#1919)", () => {
    const file = (path: string) => `/work/${path}`;
    const counts = new Map([
      // Agents in different projects on each runtime of one machine.
      [
        "tui-b",
        {
          generation: 3,
          as_of: 8,
          count: 2,
          names: ["CLAUDE.md", "AGENTS.md"],
          files: [file("web/CLAUDE.md"), file("web/AGENTS.md")],
        },
      ],
      [
        "core-b",
        {
          generation: 5,
          as_of: 9,
          count: 3,
          names: ["CLAUDE.md", "notes.md"],
          files: [
            file("api/CLAUDE.md"),
            file("api/notes.md"),
            file("lab/CLAUDE.md"),
          ],
        },
      ],
    ]);
    const library = placeSectionsOf(
      "library",
      hosts,
      connections,
      {},
      counts,
    )[1];
    expect(library).toMatchObject({
      state: "live",
      count: 5,
      as_of: 8,
      connection_id: "core-b",
      names: ["CLAUDE.md", "notes.md", "AGENTS.md"],
    });
    // A file both runtimes found is one file.
    const shared = new Map(counts);
    shared.set("tui-b", {
      ...counts.get("tui-b")!,
      count: 3,
      files: [...counts.get("tui-b")!.files, file("api/CLAUDE.md")],
    });
    expect(
      placeSectionsOf("library", hosts, connections, {}, shared)[1],
    ).toMatchObject({ count: 5 });
    // The other places keep the host's first current runtime.
    expect(
      placeSectionsOf("observatory", hosts, connections, {}, counts)[1],
    ).toMatchObject({ count: 2, connection_id: "tui-b" });
  });

  test("a first read under way is reading; one World cannot read is unavailable; needs-you comes with the count", () => {
    const [reading, unavailable, counted] = placeSectionsOf(
      "observatory",
      hosts,
      connections.map((each) => ({ ...each, stale: false })),
      {},
      new Map([
        ["startup-default", { generation: 2, as_of: null, count: null }],
        [
          "tui-b",
          {
            generation: 3,
            as_of: 4,
            count: 0,
            unavailable: "Needs a Unix shell",
          },
        ],
        ["tui-p", { generation: 1, as_of: 6, count: 2, needs_you: 1 }],
      ]),
    );
    expect(reading).toMatchObject({ state: "reading", count: null });
    expect(unavailable).toMatchObject({
      state: "unavailable",
      reason: "Needs a Unix shell",
      actions: [],
    });
    expect(counted).toMatchObject({ state: "live", count: 2, needs_you: 1 });
    expect(parseTownSections(JSON.parse(JSON.stringify([counted])))).toEqual([
      counted!,
    ]);
  });

  test("a count read on an earlier generation is not published as this generation's", () => {
    const [atlas, buildbox] = placeSectionsOf(
      "observatory",
      hosts,
      connections,
      {},
      new Map([
        // Read on generation 1; the connection is now on generation 2.
        [
          "startup-default",
          { generation: 1, as_of: 3, count: 1, names: ["Codex"] },
        ],
        // buildbox's TUI read is old, its core read is current.
        ["tui-b", { generation: 2, as_of: 3, count: 9 }],
        ["core-b", { generation: 5, as_of: 8, count: 4 }],
      ]),
    );
    expect(atlas).toMatchObject({
      state: "live",
      count: null,
      generation: 2,
      as_of: null,
    });
    expect(atlas).not.toHaveProperty("names");
    expect(buildbox).toMatchObject({
      count: 4,
      connection_id: "core-b",
      generation: 5,
    });
  });

  test("a section carries its host's names for search, bounded; a reading one carries none", () => {
    const many = Array.from({ length: 150 }, (_, i) => `note ${i}`);
    const [reading, named] = placeSectionsOf(
      "library",
      hosts,
      connections.map((each) => ({ ...each, stale: false })),
      {},
      new Map([
        [
          "startup-default",
          { generation: 2, as_of: null, count: null, names: ["early"] },
        ],
        [
          "tui-b",
          {
            generation: 3,
            as_of: 4,
            count: 150,
            names: [" deploy notes ", "deploy notes", "", ...many],
          },
        ],
      ]),
    );
    expect(reading).not.toHaveProperty("names");
    expect(named!.names?.[0]).toBe("deploy notes");
    expect(named!.names).toHaveLength(TOWN_SECTION_NAMES_LIMIT);
    const parsed = parseTownSections(
      JSON.parse(
        JSON.stringify([
          { ...named, names: [...many, "x".repeat(500), 7] },
          { ...reading, names: ["early"] },
        ]),
      ),
    )!;
    expect(parsed[0]!.names).toHaveLength(TOWN_SECTION_NAMES_LIMIT);
    expect(parsed[0]!.names!.every((name) => typeof name === "string")).toBe(
      true,
    );
    expect(parsed[1]).not.toHaveProperty("names");
  });

  test("a live section carries what it could not read, and why; a reading one never does", () => {
    const why =
      "Codex limits not read: Codex keeps its sign-in in the system keyring (or in memory only) on this host, which World does not read; its limits come from Codex's session logs.";
    const [reading, keyring, nothing] = placeSectionsOf(
      "observatory",
      hosts,
      connections.map((each) => ({ ...each, stale: false })),
      {},
      new Map([
        [
          "startup-default",
          { generation: 2, as_of: null, count: null, not_read: why },
        ],
        ["tui-b", { generation: 3, as_of: 4, count: 1, not_read: why }],
        ["tui-p", { generation: 1, as_of: 6, count: 1 }],
      ]),
    );
    expect(reading).toMatchObject({ state: "reading", reason: null });
    // Still live, with its count and the reason for what it could not read.
    expect(keyring).toMatchObject({
      state: "live",
      count: 1,
      reason: why,
      fix: null,
    });
    expect(nothing).toMatchObject({ state: "live", reason: null });
    // Two harnesses' reasons stay whole in every view and the CLI.
    const both = `${why} ${why}`;
    expect(
      parseTownSections(
        JSON.parse(JSON.stringify([{ ...keyring, reason: both }])),
      )![0]!.reason,
    ).toBe(both);
  });
});
