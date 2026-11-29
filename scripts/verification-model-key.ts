import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { prepareModelInputs } from "./ci-model-inputs";
import { fingerprintInputs } from "./verification-evidence";

export type ModelToolIdentity = {
  runtime: { node: string; java: string; bun: string };
  java: string;
  platform: string;
  arch: string;
};

/** The actual Node/Java/Bun identity of this machine; it enters every model key. */
export function modelToolIdentity(): ModelToolIdentity {
  const node = Bun.spawnSync(["node", "--version"]);
  const java = Bun.spawnSync(["java", "-version"]);
  assert(
    node.exitCode === 0 && java.exitCode === 0,
    "Cannot identify model tools",
  );
  return {
    runtime: {
      bun: Bun.version,
      node: node.stdout.toString().trim(),
      java: java.stderr.toString().trim().split("\n")[0]!,
    },
    java: java.stderr.toString().trim(),
    platform: process.platform,
    arch: process.arch,
  };
}

/**
 * One model's content key, shared by CI's model cache and the local gate: the
 * model, its adapter and the production code it covers (selected from one
 * command's prepared input graph, `prepareModelInputs`), plus the pinned tool
 * configuration and the actual tool identity. Any changed byte in that closure
 * changes the key, so the model runs again in full.
 */
export async function modelContentKey(
  root: string,
  selectInputs: ReturnType<typeof prepareModelInputs>,
  model: string,
  part: string,
  toolIdentity: ModelToolIdentity,
) {
  const tools = [
    JSON.stringify(toolIdentity.runtime),
    toolIdentity.java,
    toolIdentity.platform,
    toolIdentity.arch,
  ].join("\n");
  const inputs = await fingerprintInputs(root, selectInputs(model));
  const hash = createHash("sha256")
    .update(JSON.stringify({ schema: 2, model, part, tools, inputs }))
    .digest("hex");
  return { hash, inputs };
}
