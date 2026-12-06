import { expect, test } from "bun:test";
import {
  HARNESS_REGISTRY,
  harnessEntry,
  harnessId,
  knownHarness,
} from "../../../shared/harnessRegistry";
import {
  harnessState,
  harnessStatusText,
  type HarnessSupports,
  harnessSupports,
  HOST_HARNESS_LIMIT,
  parseWorldHarnesses,
} from "../../../shared/hostHarnesses";
import type { HarnessReadiness } from "../../../shared/harnessReadiness";
import { MEMORY_ADAPTERS } from "../memory/adapters";
import { SESSION_AGENTS } from "./chat-harnesses";
import { harnessSpec } from "./harness-readiness";
import { hostHarnessKinds, withHerdrIntegrations } from "./host-harnesses";

/*
 * World's one harness registry (shared/harnessRegistry.ts): every harness's
 * identity, name and capabilities as data. These checks keep its flags in
 * step with the readers that exist, so no view keeps a list of its own.
 */

test("the registry names each harness once, by Herdr's id, and its aliases lead there", () => {
  const ids = HARNESS_REGISTRY.map((each) => each.id);
  expect(new Set(ids).size).toBe(ids.length);
  const aliases = HARNESS_REGISTRY.flatMap((each) => each.aliases);
  for (const alias of aliases) expect(ids).not.toContain(alias);
  expect(harnessId("agy")).toBe("antigravity-cli");
  expect(harnessId("antigravity")).toBe("antigravity-cli");
  expect(harnessEntry("agy").name).toBe("Antigravity");
  expect(ids.length).toBeLessThanOrEqual(HOST_HARNESS_LIMIT);
  for (const each of HARNESS_REGISTRY) {
    expect(each.name.length).toBeGreaterThan(0);
    expect(each.colour).toMatch(/^#[0-9a-f]{6}$/);
    // Every harness has an install and login probe (harness-readiness.ts).
    expect(harnessSpec(each.id).binary.length).toBeGreaterThan(0);
  }
});

test("the registry's transcript and memory flags match World's readers", () => {
  // A transcript reader exists exactly for the harnesses that name one.
  const readers = HARNESS_REGISTRY.flatMap((each) =>
    each.transcript ? [each.transcript] : [],
  );
  expect(new Set(readers)).toEqual(new Set(SESSION_AGENTS));
  // A memory adapter exists exactly for the harnesses marked memory.
  expect(
    new Set(HARNESS_REGISTRY.filter((each) => each.memory).map((e) => e.id)),
  ).toEqual(new Set(MEMORY_ADAPTERS.map((adapter) => adapter.harness)));
});

test("a skill folder, an MCP add command and per-launch options are data, with reasons where missing", () => {
  for (const each of HARNESS_REGISTRY) {
    const { folder } = each.skills;
    if (folder.path === null) expect(folder.reason.length).toBeGreaterThan(0);
    else expect(folder.path).toMatch(/^~\//);
    const { add } = each.mcp;
    if (add.command === null) expect(add.reason.length).toBeGreaterThan(0);
    for (const support of [each.skills.attach, each.mcp.attach])
      if (support.state !== "supported")
        expect(support.reason.length).toBeGreaterThan(0);
  }
  expect(harnessEntry("claude").mcp.add.command).toStartWith("claude mcp add ");
  expect(harnessEntry("codex").mcp.add.command).toStartWith("codex mcp add ");
  expect(harnessEntry("claude").launch?.models).toContain("opus");
  expect(harnessEntry("codex").launch?.efforts).toContain("high");
});

test("a harness only a runtime reports gets a plain entry and is still listed", () => {
  expect(knownHarness("zephyr")).toBe(false);
  const zephyr = harnessEntry("zephyr");
  expect(zephyr.name).toBe("Zephyr");
  expect(zephyr.skills.folder.path).toBeNull();
  expect(zephyr.mcp.add.command).toBeNull();
  expect(zephyr.launch).toBeNull();
  expect(harnessSupports("zephyr").skills.state).not.toBe("supported");
  // World lists the registry's harnesses and the runtime's own, once each.
  const kinds = hostHarnessKinds(["claude", "agy", "zephyr", "Bad Kind!"]);
  expect(kinds).toContain("zephyr");
  expect(kinds).toContain("gemini");
  expect(kinds).not.toContain("agy");
  expect(kinds).not.toContain("Bad Kind!");
  expect(new Set(kinds).size).toBe(kinds.length);
  expect(
    hostHarnessKinds(Array.from({ length: 80 }, (_, i) => `made-up-${i}`)),
  ).toHaveLength(HOST_HARNESS_LIMIT);
});

const readiness = (
  kind: string,
  installed: boolean | null,
  logged_in: boolean | null = installed ? true : null,
): HarnessReadiness => ({
  kind,
  installed,
  logged_in,
  can_log_in: false,
  probe: {
    source: "world-harness-probe",
    state: installed === null ? "unknown" : "ok",
    reason: "complete",
    observed_at: 1,
  },
});

test("a harness's state and status: installed without a sign-in check is installed, not unknown", () => {
  const row = (ready: HarnessReadiness) => ({
    readiness: ready,
    state: harnessState(ready),
  });
  expect(harnessStatusText(row(readiness("claude", true, true)))).toBe(
    "Installed · signed in",
  );
  // No login probe (a harness World can't check sign-in for).
  const unchecked = row(readiness("pi", true, null));
  expect(unchecked.state).toBe("ready");
  expect(harnessStatusText(unchecked)).toBe("Installed · sign-in not checked");
  const out = row(readiness("codex", true, false));
  expect(out.state).toBe("logged-out");
  expect(harnessStatusText(out)).toBe("Installed · signed out");
  expect(harnessStatusText(row(readiness("kimi", false)))).toBe(
    "Not installed",
  );
  expect(harnessStatusText(row(readiness("grok", null)))).toBe(
    "Not checked yet",
  );
});

test("Herdr fills in only what the probe could not tell, and never hides a found program", async () => {
  const integrations = {
    integrations: [
      { target: "pi", available: false },
      { target: "claude", available: true },
      { target: "codex", available: false },
      { target: "agy", available: true },
    ],
  };
  const merged = await withHerdrIntegrations(
    async () => integrations,
    async () => [
      // Found by the probe; Herdr's hook integration is off.
      readiness("pi", true),
      // On the login shell's PATH only: the probe missed it.
      readiness("claude", false),
      // The probe could not tell.
      readiness("codex", null),
      readiness("antigravity-cli", null),
      readiness("kimi", null),
    ],
  );
  expect(merged.map((row) => [row.kind, row.installed])).toEqual([
    ["pi", true],
    ["claude", true],
    ["codex", false],
    ["antigravity-cli", true],
    ["kimi", null],
  ]);
  // A Herdr without the list keeps the probe's answer.
  const without = await withHerdrIntegrations(
    async () => {
      throw new Error("unknown method");
    },
    async () => [readiness("codex", null)],
  );
  expect(without[0]!.installed).toBeNull();
});

test("the published list parses any Herdr kind, with what it supports or the registry's", () => {
  const parsed = parseWorldHarnesses([
    {
      connection_id: "host-a",
      generation: 2,
      read_at: 1,
      harnesses: [
        { harness: "claude", state: "ready", skills: [], servers: [] },
        { harness: "zephyr", state: "ready", skills: [], servers: [] },
        { harness: "zephyr", state: "ready", skills: [], servers: [] },
        { harness: "Bad Kind!", state: "ready", skills: [], servers: [] },
      ],
    },
  ]);
  const rows = parsed![0]!.harnesses;
  expect(rows.map((row) => row.harness)).toEqual(["claude", "zephyr"]);
  expect(rows[0]!.supports).toEqual(harnessSupports("claude"));
  expect(rows[1]!.supports.mcp_add.command).toBeNull();
});

test("the browser keeps every capability World published, even for a harness its own registry lacks", () => {
  // An updated service knows more about Zephyr than this browser's registry.
  const zephyr: HarnessSupports = {
    skills: { state: "supported", reason: "Zephyr reads a skills list." },
    mcp: { state: "planned", reason: "Zephyr has no per-launch MCP file." },
    skill_folder: { path: "~/.zephyr/skills", shared: false },
    mcp_where: "~/.zephyr/mcp.json",
    mcp_add: {
      command: "zephyr mcp add <name> -- <command>",
      url: "https://zephyr.example/docs/mcp",
    },
    launch_options: false,
    install: { url: "https://zephyr.example/install" },
  };
  const published = [
    ...HARNESS_REGISTRY.map((each) => ({
      harness: each.id,
      supports: harnessSupports(each.id),
    })),
    { harness: "zephyr", supports: zephyr },
  ];
  const parsed = parseWorldHarnesses(
    JSON.parse(
      JSON.stringify([
        {
          connection_id: "host-a",
          generation: 1,
          read_at: 1,
          harnesses: published.map((each) => ({
            ...each,
            state: "ready",
            skills: [],
            servers: [],
          })),
        },
      ]),
    ),
  )![0]!.harnesses;
  // Round trip: every published field, as published.
  expect(parsed.map((row) => [row.harness, row.supports])).toEqual(
    published.map((each) => [each.harness, each.supports]),
  );
  const parse = (supports: unknown) =>
    parseWorldHarnesses([
      {
        connection_id: "host-a",
        generation: 1,
        read_at: 1,
        harnesses: [
          {
            harness: "claude",
            state: "ready",
            supports,
            skills: [],
            servers: [],
          },
        ],
      },
    ])![0]!.harnesses[0]!.supports;
  // An older service that published a field not at all: the registry's.
  const older: Partial<HarnessSupports> = { ...harnessSupports("claude") };
  delete older.mcp_add;
  expect(parse(older).mcp_add).toEqual(harnessSupports("claude").mcp_add);
  // A malformed field is never replaced by a guess.
  const bad = parse({
    ...harnessSupports("claude"),
    mcp_add: { command: 7 },
    install: { url: "javascript:alert(1)" },
  });
  expect(bad.mcp_add.command).toBeNull();
  expect(bad.install).toEqual({});
});
