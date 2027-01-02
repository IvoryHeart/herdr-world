/** Native CI baselines come from source, never the public download counters. */
import {
  existsSync,
  mkdirSync,
  copyFileSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { resolve, join } from "node:path";
const platforms = [
  "linux-x64",
  "linux-arm64",
  "darwin-x64",
  "darwin-arm64",
  "windows-x64",
  "windows-arm64",
];

/** @internal Exported for native acceptance and transport regression tests. */
export async function sourcePackage(
  tag: string,
  platform: string,
  destination: string,
  run = execute,
) {
  if (
    !/^v\d+\.\d+\.\d+(?:-rc\.[1-9]\d*)?$/.test(tag) ||
    !platforms.includes(platform)
  )
    throw new Error("Expected an exact release tag and supported platform");
  const root = resolve(destination);
  const source = join(root, "source");
  const archive = `herdr-world-${tag}-${platform}.tar.xz`;
  if (existsSync(join(root, "complete"))) return source;
  mkdirSync(source, { recursive: true });
  // Export the exact tag without a second checkout/worktree or tap clone.
  await run(["git", "fetch", "--no-tags", "origin", "tag", tag, "--depth=1"]);
  await run(["git", "archive", tag, "--output", join(root, "source.tar")]);
  await run(["tar", "-xf", join(root, "source.tar"), "-C", source]);
  await run(["bun", "install", "--frozen-lockfile"], source);
  await run(["bash", "scripts/package-release.sh", platform], source, {
    ...process.env,
    HERDR_WORLD_BUILD_VERSION: tag.slice(1),
  });
  for (const name of [archive, `${archive}.sha256`])
    copyFileSync(join(source, "dist", name), join(root, name));
  const digest = readFileSync(join(root, `${archive}.sha256`), "utf8").split(
    /\s/,
  )[0]!;
  // Use the tag's own launcher/Formula. Only this native platform is installed;
  // the unused architecture arms retain the shape of the original Formula.
  await run(
    [
      "bun",
      "-e",
      `import { renderHomebrewFormula } from './scripts/generate-homebrew-formula'; console.log(renderHomebrewFormula(${JSON.stringify(tag.slice(1))}, ${JSON.stringify(Object.fromEntries(platforms.map((p) => [p, digest])))}))`,
    ],
    source,
    process.env,
    join(root, "formula.rb"),
  );
  const formula = join(root, "formula.rb");
  writeFileSync(
    formula,
    readFileSync(formula, "utf8").replaceAll(
      `https://github.com/IvoryHeart/herdr-world/releases/download/${tag}/`,
      `file://${root}/`,
    ),
  );
  writeFileSync(join(root, "complete"), `${tag} ${platform}\n`);
  return source;
}

async function execute(
  argv: string[],
  cwd?: string,
  env = process.env,
  output?: string,
) {
  const child = Bun.spawn(argv, {
    cwd,
    env,
    stdout: output ? Bun.file(output) : "inherit",
    stderr: "inherit",
  });
  if (await child.exited)
    throw new Error(`${argv[0]} failed while preparing source baseline`);
}
if (import.meta.main)
  await sourcePackage(process.argv[2]!, process.argv[3]!, process.argv[4]!);
