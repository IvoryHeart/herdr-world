/**
 * Builds the pair-box image (openspec share-world, D1). Run by hand:
 *   bun run containers:build-pair-box -- --engine docker|podman
 * Never run in CI. The engine gets a fixed argv (no shell string); the build
 * context is the repository root so the image reuses World's reviewed
 * herdr-core install script. An installed World builds the same recipe from the
 * files it carries (Build image, `server/src/containers/image-build.ts`).
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { imageBuildArgv } from "../../server/src/containers/image-recipe";
import { PAIR_BOX_IMAGE as PAIR_BOX_TAG } from "../../server/src/containers/placement";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));

type PairBoxEngine = "docker" | "podman";

function parseEngine(argv: string[]): PairBoxEngine {
  const at = argv.indexOf("--engine");
  const value = at >= 0 ? argv[at + 1] : undefined;
  if (value !== "docker" && value !== "podman")
    throw new Error("usage: build-pair-box --engine docker|podman");
  return value;
}

if (import.meta.main) {
  try {
    const [command, ...args] = imageBuildArgv(
      parseEngine(process.argv.slice(2)),
      ROOT,
      PAIR_BOX_TAG,
    );
    const result = spawnSync(command, args, { cwd: ROOT, stdio: "inherit" });
    process.exit(result.status ?? 1);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(2);
  }
}
