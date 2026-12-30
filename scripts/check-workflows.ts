/**
 * Validates every workflow file against GitHub's workflow schema with
 * actionlint: unknown keys, permission scopes and levels, jobs without steps,
 * expressions, `needs`, matrices and reusable-workflow inputs. A file GitHub
 * refuses ends its run in startup_failure before any step, often on an event a
 * PR never fires, so this static check is what makes such a file fail the PR
 * that changes it.
 *
 * The pinned release is downloaded once into node_modules/.cache and its
 * SHA-256 checked before use. Before linting the repository, the check proves
 * the validator refuses known-invalid workflows (negative controls), so a
 * validator that accepts everything cannot pass. Shell and Python linting are
 * off: this checks whether a workflow can start, not its scripts' style.
 * Repository settings for actionlint live in .github/actionlint.yaml.
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const VERSION = "1.7.12";
/** From actionlint_1.7.12_checksums.txt of the v1.7.12 release. */
const SHA256: Record<string, string> = {
  darwin_amd64:
    "5b44c3bc2255115c9b69e30efc0fecdf498fdb63c5d58e17084fd5f16324c644",
  darwin_arm64:
    "aba9ced2dee8d27fecca3dc7feb1a7f9a52caefa1eb46f3271ea66b6e0e6953f",
  linux_amd64:
    "8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8",
  linux_arm64:
    "325e971b6ba9bfa504672e29be93c24981eeb1c07576d730e9f7c8805afff0c6",
};

/** @internal The release archive for this machine and its expected digest. */
export function releaseAsset(platform: string, arch: string) {
  const os = { linux: "linux", darwin: "darwin" }[platform];
  const cpu = { x64: "amd64", arm64: "arm64" }[arch];
  const key = `${os}_${cpu}`;
  const sha256 = SHA256[key];
  if (!os || !cpu || !sha256)
    throw new Error(
      `actionlint ${VERSION} is not pinned for ${platform}/${arch}`,
    );
  const name = `actionlint_${VERSION}_${key}.tar.gz`;
  return {
    name,
    sha256,
    url: `https://github.com/rhysd/actionlint/releases/download/v${VERSION}/${name}`,
  };
}

/** @internal Refuses an archive whose digest is not the pinned one. */
export function verifyDigest(bytes: Uint8Array, expected: string) {
  const actual = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
  if (actual !== expected)
    throw new Error(
      `actionlint archive digest ${actual}, expected ${expected}`,
    );
}

async function binary(root: string): Promise<string> {
  const dir = join(root, "node_modules/.cache/actionlint", VERSION);
  const path = join(dir, "actionlint");
  if (existsSync(path)) return path;
  const asset = releaseAsset(process.platform, process.arch);
  const response = await fetch(asset.url);
  if (!response.ok)
    throw new Error(`download ${asset.url}: HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  verifyDigest(bytes, asset.sha256);
  mkdirSync(dir, { recursive: true });
  const archive = join(dir, asset.name);
  writeFileSync(archive, bytes);
  const tar = spawnSync("tar", ["-xzf", archive, "-C", dir, "actionlint"], {
    encoding: "utf8",
  });
  rmSync(archive);
  if (tar.status !== 0) throw new Error(`tar: ${tar.stderr}`);
  return path;
}

/** Workflows GitHub refuses to start, with the finding each must produce. */
const NEGATIVE_CONTROLS: Array<{
  name: string;
  yaml: string;
  finding: RegExp;
}> = [
  {
    name: "invalid-permission.yml",
    yaml: "on: push\npermissions:\n  contents: banana\njobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo ok\n",
    finding: /"banana" is invalid as permission of scope "contents"/,
  },
  {
    name: "no-steps.yml",
    yaml: "on: push\njobs:\n  build:\n    runs-on: ubuntu-latest\n",
    finding: /"steps" section is missing/,
  },
  {
    name: "unknown-need.yml",
    yaml: "on: push\njobs:\n  build:\n    needs: missing\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo ok\n",
    finding: /needs job "missing" which does not exist/,
  },
];

function lint(exe: string, root: string, files: string[]) {
  return spawnSync(
    exe,
    [
      "-no-color",
      "-shellcheck=",
      "-pyflakes=",
      "-config-file",
      join(root, ".github/actionlint.yaml"),
      ...files,
    ],
    { cwd: root, encoding: "utf8" },
  );
}

async function checkWorkflows(root = resolve(".")): Promise<number> {
  const exe = await binary(root);
  const scratch = mkdtempSync(join(tmpdir(), "workflow-controls-"));
  try {
    for (const control of NEGATIVE_CONTROLS) {
      const file = join(scratch, control.name);
      writeFileSync(file, control.yaml);
      const result = lint(exe, root, [file]);
      if (result.status === 0 || !control.finding.test(result.stdout)) {
        console.error(
          `actionlint accepted the invalid workflow ${control.name}:\n${result.stdout}${result.stderr}`,
        );
        return 1;
      }
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  // No file arguments: every workflow under .github/workflows.
  const result = lint(exe, root, []);
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  if (result.status === 0)
    console.log(
      `Workflow files valid (actionlint ${VERSION}; ${NEGATIVE_CONTROLS.length} invalid controls refused).`,
    );
  return result.status ?? 1;
}

if (import.meta.main) process.exit(await checkWorkflows());
