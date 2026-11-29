import { appendFileSync } from "node:fs";
import type { ValidationSelection } from "./validation-scope";
import { worldBrowserShards } from "./world-browser-suites";
import { createHash } from "node:crypto";

export type ValidationOrigin = { runId: number; attempt: number };
export type ValidationProof = {
  mode: string;
  selection: ValidationSelection;
  origin?: ValidationOrigin;
};
/** @internal Legacy record prefix retained for compatibility regressions. */
export const VALIDATION_PROOF_PREFIX = "[delivery-proof] ";
const PART_PREFIX = "[delivery-proof-part] ";

/** Bounded lines survive Actions logging limits even for a full repository selection. */
export function validationProofLog(proof: ValidationProof): string {
  const json = Buffer.from(JSON.stringify(proof)).toString("base64");
  const hash = createHash("sha256").update(json).digest("hex");
  const parts = json.match(/.{1,4096}/g)!;
  return parts
    .map(
      (data, index) =>
        PART_PREFIX +
        JSON.stringify({
          hash,
          index,
          count: parts.length,
          data,
        }),
    )
    .join("\n");
}

/** Accept exactly one machine-readable record from the successful delivery job. */
export function validationProofFromLog(
  log: string,
): ValidationProof | undefined {
  const lines = log
    .split("\n")
    .map((line) => line.replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z ?/, ""));
  const records = lines.filter((line) =>
    line.startsWith(VALIDATION_PROOF_PREFIX),
  );
  const parts = lines.filter((line) => line.startsWith(PART_PREFIX));
  try {
    let json: string;
    if (parts.length) {
      if (records.length) return undefined;
      const chunks = parts.map((line) =>
        JSON.parse(line.slice(PART_PREFIX.length)),
      );
      const { hash, count } = chunks[0];
      if (!/^[0-9a-f]{64}$/.test(hash) || count !== chunks.length)
        return undefined;
      if (
        chunks.some(
          (part, index) =>
            part.hash !== hash ||
            part.count !== count ||
            part.index !== index ||
            typeof part.data !== "string" ||
            part.data.length > 4096,
        )
      )
        return undefined;
      const encoded = chunks.map((part) => part.data).join("");
      if (createHash("sha256").update(encoded).digest("hex") !== hash)
        return undefined;
      json = Buffer.from(encoded, "base64").toString();
    } else {
      if (records.length !== 1) return undefined;
      json = records[0]!.slice(VALIDATION_PROOF_PREFIX.length);
    }
    const proof = JSON.parse(json) as ValidationProof;
    const scope = proof?.selection;
    if (
      !["full", "scoped", "tooling", "docs", "reuse"].includes(proof?.mode) ||
      !scope ||
      typeof scope.reason !== "string"
    )
      return undefined;
    if (
      proof.origin !== undefined &&
      (!proof.origin ||
        !Number.isSafeInteger(proof.origin.runId) ||
        proof.origin.runId < 1 ||
        !Number.isSafeInteger(proof.origin.attempt) ||
        proof.origin.attempt < 1 ||
        proof.mode !== "reuse")
    )
      return undefined;
    if (
      ![
        scope.full,
        scope.tooling,
        scope.documentation,
        scope.verification,
        scope.packaging,
      ].every((value) => typeof value === "boolean")
    )
      return undefined;
    if (
      ![scope.unit, scope.world, scope.web].every(
        (paths) =>
          Array.isArray(paths) &&
          paths.every((path) => typeof path === "string"),
      )
    )
      return undefined;
    if (
      !Array.isArray(scope.worldShards) ||
      !scope.worldShards.every(
        (index) =>
          Number.isInteger(index) &&
          index >= 1 &&
          index <= worldBrowserShards.length,
      )
    )
      return undefined;
    return proof;
  } catch {
    return undefined;
  }
}

/** Array order determines test sharding, so it is part of the proof. */
export function sameValidationSelection(
  left: ValidationSelection,
  right: ValidationSelection,
): boolean {
  return (
    JSON.stringify(left, Object.keys(left).sort()) ===
    JSON.stringify(right, Object.keys(right).sort())
  );
}

/** Write only the lanes that this run must execute; release sealing is independent. */
export function writeValidationOutputs(
  output: string,
  mode: string,
  selection: ValidationSelection,
  origin?: ValidationOrigin,
) {
  const active = mode !== "reuse" && mode !== "hold";
  appendFileSync(
    output,
    [
      `mode=${mode}`,
      `origin=${origin ? JSON.stringify(origin) : ""}`,
      `selection=${JSON.stringify(selection)}`,
      `world=${active && !!(selection.world.length + selection.web.length)}`,
      `verification=${active && selection.verification}`,
      `packaging=${active && selection.packaging}`,
    ].join("\n") + "\n",
  );
}

/** Report the immutable origin without changing the proof. */
export function reportReuse(repo: string, runId: number, tree: string) {
  const url = `${process.env.GITHUB_SERVER_URL ?? "https://github.com"}/${repo}/actions/runs/${runId}`;
  const line = `Reused from run ${runId}, which tested the same tree ${tree.slice(0, 12)}: ${url}`;
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`);
}
