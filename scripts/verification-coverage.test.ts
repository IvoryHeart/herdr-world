import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { verificationModels } from "../quint/models";
import { type Coverage, readCoverage } from "./coverage";

const root = resolve(import.meta.dir, "..");
const coverage = readCoverage(root);

test("all reviewed inventory areas have explicit existing evidence and coverage decisions", () => {
  expect(coverage.schemaVersion).toBe(1);
  expect(coverage.areas.length).toBeGreaterThanOrEqual(43);
  expect(new Set(coverage.areas.map((area) => area.id)).size).toBe(
    coverage.areas.length,
  );
  for (const area of coverage.areas) {
    expect([
      "pending",
      "modeled",
      "shared-model",
      "alternative-evidence",
    ]).toContain(area.status);
    expect(area.area.length).toBeGreaterThan(0);
    expect(area.properties.length).toBeGreaterThan(0);
    expect(area.assessment.length).toBeGreaterThan(0);
    expect(area.existingTests.length).toBeGreaterThan(0);
    expect(area.acceptedDelivery).toMatch(
      /^https:\/\/github\.com\/IvoryHeart\/herdr-world\/pull\/\d+$/,
    );
    for (const path of [
      area.owner,
      area.requirement,
      ...area.existingTests,
      ...(area.supplementalContracts ?? []).flatMap((contract) => [
        contract.requirement,
        contract.contract,
        ...contract.owners,
        ...contract.tests,
      ]),
    ]) {
      expect(path.startsWith("/") || path.split("/").includes("..")).toBe(
        false,
      );
      expect(existsSync(resolve(root, path))).toBe(true);
    }
    expect(area.requiredChecks).toContain("bun run check");
    if (area.status !== "pending") {
      expect("partialEvidence" in area).toBe(true);
      if ("partialEvidence" in area) {
        const evidence = area.partialEvidence as {
          models: string[];
          contracts: string[];
          tests?: string[];
          checks: string[];
          review: string;
        };
        expect(evidence.contracts.length).toBeGreaterThan(0);
        expect(evidence.checks.length).toBeGreaterThan(0);
        expect(evidence.review.length).toBeGreaterThan(0);
        if (area.status === "modeled" || area.status === "shared-model")
          expect(evidence.models.length).toBeGreaterThan(0);
        for (const path of [
          ...evidence.models,
          ...evidence.contracts,
          ...(evidence.tests ?? []),
        ]) {
          expect(path.startsWith("/") || path.split("/").includes("..")).toBe(
            false,
          );
          expect(existsSync(resolve(root, path))).toBe(true);
        }
      }
    }
    if (area.status === "pending")
      expect(area.remaining.length).toBeGreaterThan(0);
  }
});

/**
 * Every case the behavioral gate runs has an area that maps its model and
 * contract to production owners and consumers and requires the full gate:
 * a case with no entry fails here, not silently.
 */
function unmappedModels(inventory: Coverage): string[] {
  return verificationModels.filter(
    (model) =>
      !inventory.areas.some(
        (area) =>
          area.partialEvidence?.models.includes(`quint/${model}.qnt`) &&
          area.partialEvidence.contracts.length > 0 &&
          area.requiredChecks.includes("bun run verification:gate"),
      ),
  );
}

test("every registered verification case is mapped to its model, contract and the full gate", () => {
  expect(unmappedModels(coverage)).toEqual([]);
});

test("removing a share model's entry fails the inventory check", () => {
  for (const id of ["share-task-ownership", "share-driver-lock"])
    expect(
      unmappedModels({
        ...coverage,
        areas: coverage.areas.filter((area) => area.id !== id),
      }),
    ).toEqual([id]);
});

/** The production owners and consumers each share case must name. */
const shareMappings = {
  "share-task-ownership": {
    owners: [
      "shared/shareTaskRules.ts",
      "server/src/share/state-file.ts",
      "server/src/share/tasks/runs.ts",
      "server/src/share/tasks/watch.ts",
      "server/src/rpc/core.ts",
      "server/src/herdr-core/launch-file.ts",
      "quint/share-task-ownership.ts",
    ],
    tests: [
      "quint/share-task-ownership.test.ts",
      "server/src/share/tasks/runs.test.ts",
      "server/src/share/tasks/watch.test.ts",
      "server/src/share/tasks/file.test.ts",
      "server/src/rpc/core.test.ts",
    ],
  },
  "share-driver-lock": {
    owners: [
      "shared/shareDriverRules.ts",
      "server/src/share/state-file.ts",
      "server/src/share/drivers/holds.ts",
      "server/src/share/drivers/gate.ts",
      "server/src/share/drivers/watch.ts",
      "server/src/share/first-seen.ts",
      "server/src/herdr-core/connections.ts",
      "quint/share-driver-lock.ts",
    ],
    tests: [
      "quint/share-driver-lock.test.ts",
      "server/src/share/drivers/drivers.test.ts",
    ],
  },
} as const;

test("each share case maps its active spec, contract, production owners and consumers", () => {
  for (const [id, want] of Object.entries(shareMappings)) {
    const area = coverage.areas.find((each) => each.id === id);
    expect(area?.requirement).toBe(
      "openspec/changes/share-world/specs/world-sharing/spec.md",
    );
    expect(area?.partialEvidence?.models).toEqual([`quint/${id}.qnt`]);
    expect(area?.partialEvidence?.contracts).toEqual([
      `verification/contracts/${id}.md`,
    ]);
    expect(area?.requiredChecks).toContain("bun run verification:gate");
    const owners = new Set(
      (area?.supplementalContracts ?? []).flatMap((each) => each.owners),
    );
    const tests = new Set([
      ...(area?.existingTests ?? []),
      ...(area?.supplementalContracts ?? []).flatMap((each) => each.tests),
    ]);
    for (const owner of want.owners) expect(owners).toContain(owner);
    for (const consumer of want.tests) expect(tests).toContain(consumer);
  }
});

// Opt-in migration proof against an immutable pre-split blob, without a second
// inventory or shared checksum that future area PRs would have to update.
const baseline = process.env.COVERAGE_MIGRATION_BASELINE;
test.skipIf(!baseline)(
  "merged folder equals the pre-split coverage.json content",
  () => {
    expect(coverage).toEqual(JSON.parse(readFileSync(baseline!, "utf8")));
  },
);
