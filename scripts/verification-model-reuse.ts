import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  access,
  cp,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, resolve } from "node:path";
import checker from "../tools/quint/checker.json";
import tooling from "../tools/quint/package.json";
import { prepareModelInputs } from "./ci-model-inputs";
import type {
  InputFingerprint,
  VerificationManifest,
} from "./verification-evidence";
import {
  modelContentKey,
  type ModelToolIdentity,
} from "./verification-model-key";

/**
 * The local gate's last passing result per model. Run directories are pruned to
 * the newest few, so a passing case's evidence directory (manifest and command
 * logs) is copied here, outside the pruned runs. One entry per model; a fresh
 * pass replaces it. Ignored development state under `.agents/`.
 * @internal
 */
export const LOCAL_MODEL_CACHE = ".agents/verification/model-cache";

export type LocalModelKey = {
  hash: string;
  inputs: InputFingerprint[];
  toolIdentity: ModelToolIdentity;
};

type LocalModelEntry = {
  schema: 1;
  model: string;
  hash: string;
  inputs: InputFingerprint[];
  toolIdentity: ModelToolIdentity;
  elapsedMs: number;
  maxRSSBytes?: number;
  sourceRevision: string;
  savedAt: string;
};

export type ReusedModel = {
  model: string;
  path: string;
  manifest: VerificationManifest;
  elapsedMs: number;
  maxRSSBytes?: number;
  reused: {
    hash: string;
    elapsedMs: number;
    savedAt: string;
    sourceRevision: string;
  };
};

const entryPath = (root: string, model: string) =>
  resolve(root, LOCAL_MODEL_CACHE, model, "entry.json");
const evidencePath = (model: string) =>
  `${LOCAL_MODEL_CACHE}/${model}/evidence/manifest.json`;

/**
 * Every local case runs its whole model, so the local key is CI's content key
 * for the model's `full` part: the same input closure, tool configuration and
 * tool identity. A closure that cannot be resolved (an unresolved or untracked
 * import) has no key; that model always runs.
 */
export async function localModelKeys(
  root: string,
  files: string[],
  models: readonly string[],
  toolIdentity: ModelToolIdentity,
) {
  const keys = new Map<string, LocalModelKey>();
  // One immutable input graph for this command, as CI's key preparation does.
  const selectInputs = prepareModelInputs(root, files);
  for (const model of models) {
    try {
      const key = await modelContentKey(
        root,
        selectInputs,
        model,
        "full",
        toolIdentity,
      );
      keys.set(model, { ...key, toolIdentity });
    } catch (error) {
      console.info(
        `${model}: no reuse key (${error instanceof Error ? error.message : "unknown"}); runs in full`,
      );
    }
  }
  return keys;
}

/** The tools a passing manifest must name: the pinned checker and Quint plus this machine's runtimes. @internal */
export function currentModelTools(toolIdentity: ModelToolIdentity) {
  return {
    ...toolIdentity.runtime,
    quint: tooling.dependencies["@informalsystems/quint"],
    checker: checker.version,
    jarSha256: checker.jarSha256,
  };
}

/**
 * Accept a cached pass only when its key, closure fingerprints and tool identity
 * equal today's and its evidence is complete. Anything else throws: a miss.
 * The returned manifest is bound to today's revision and complete inventory,
 * as CI's aggregate does for reused groups; the original revision is reported.
 */
export async function reuseModel(
  root: string,
  model: string,
  key: LocalModelKey,
  current: { sourceRevision: string; sourceInputs: InputFingerprint[] },
): Promise<ReusedModel> {
  const entry = JSON.parse(
    await readFile(entryPath(root, model), "utf8"),
  ) as LocalModelEntry;
  assert.equal(entry.schema, 1, "Unknown local model cache schema");
  assert.equal(entry.model, model, "Wrong cached model");
  assert.equal(entry.hash, key.hash, "Model inputs changed");
  assert.deepEqual(entry.inputs, key.inputs, "Model inputs changed");
  assert.deepEqual(entry.toolIdentity, key.toolIdentity, "Model tools changed");
  const path = evidencePath(model);
  const manifest = JSON.parse(
    await readFile(resolve(root, path), "utf8"),
  ) as VerificationManifest;
  assert(
    manifest.schemaVersion === 1 &&
      manifest.complete &&
      manifest.sourceRevision === entry.sourceRevision &&
      /^[0-9a-f]{40}$/.test(manifest.sourceRevision),
    "Incomplete cached case",
  );
  assert.deepEqual(
    manifest.scope,
    { kind: "focused", models: [model] },
    "Wrong cached case scope",
  );
  assert.deepEqual(
    manifest.results.map((item) => (item as { name: string }).name),
    [model],
    "Wrong cached case result",
  );
  // Deliberate negative controls retain exit 1; any other exit refuses reuse.
  assert(
    manifest.commands.length > 0 &&
      manifest.commands.every(
        (command) =>
          Number.isInteger(command.code) &&
          (command.code === 0 || command.code === 1),
      ),
    "Unexpected cached command termination",
  );
  for (const command of manifest.commands)
    await access(resolve(root, dirname(path), command.log));
  assert.deepEqual(
    manifest.tools,
    currentModelTools(key.toolIdentity),
    "Cached tools differ from admitted tools",
  );
  for (const input of key.inputs)
    assert.deepEqual(
      manifest.sourceInputs.find((item) => item.path === input.path),
      input,
      "Cached case input differs",
    );
  return {
    model,
    path,
    manifest: {
      ...manifest,
      sourceRevision: current.sourceRevision,
      sourceInputs: current.sourceInputs,
    },
    elapsedMs: 0,
    reused: {
      hash: key.hash,
      elapsedMs: entry.elapsedMs,
      savedAt: entry.savedAt,
      sourceRevision: entry.sourceRevision,
    },
  };
}

/**
 * Record a fresh, validated pass. Its manifest must hold the key's exact closure
 * fingerprints; otherwise (an input outside the recorded inventory) the pass
 * is not cached and the model runs again next time.
 */
export async function saveModel(
  root: string,
  record: {
    model: string;
    path: string;
    manifest: VerificationManifest;
    elapsedMs: number;
    maxRSSBytes?: number;
  },
  key: LocalModelKey,
  savedAt: string,
) {
  for (const input of key.inputs)
    if (
      JSON.stringify(
        record.manifest.sourceInputs.find((item) => item.path === input.path),
      ) !== JSON.stringify(input)
    ) {
      console.info(
        `${record.model}: not cached; an input is outside the run inventory`,
      );
      return false;
    }
  const directory = resolve(root, LOCAL_MODEL_CACHE, record.model);
  const staging = `${directory}.staging-${randomUUID()}`;
  try {
    await mkdir(staging, { recursive: true });
    await cp(
      resolve(root, dirname(record.path)),
      resolve(staging, "evidence"),
      {
        recursive: true,
      },
    );
    const entry: LocalModelEntry = {
      schema: 1,
      model: record.model,
      hash: key.hash,
      inputs: key.inputs,
      toolIdentity: key.toolIdentity,
      elapsedMs: record.elapsedMs,
      maxRSSBytes: record.maxRSSBytes,
      sourceRevision: record.manifest.sourceRevision,
      savedAt,
    };
    await writeFile(resolve(staging, "entry.json"), JSON.stringify(entry));
    await rm(directory, { recursive: true, force: true });
    await rename(staging, directory);
    return true;
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
