/**
 * The pair-box image's recipe, carried inside World (openspec share-world,
 * D11): the files `containers/pair-box/Containerfile` is built from, embedded as text the way World embeds herdr-core's install script, so an
 * installed release can build the image without a source checkout. Every pin
 * (base image, herdr-core, agents) is the recipe's own; nothing here repeats
 * or overrides one.
 */
// Root tsc reaches this file from scripts/ and needs the text declarations.
// oxlint-disable-next-line triple-slash-reference
/// <reference path="../herdr-core/text-imports.d.ts" />
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import containerfile from "../../../containers/pair-box/Containerfile" with {
  type: "text",
};
import entrypoint from "../../../containers/pair-box/entrypoint.sh" with {
  type: "text",
};
import exec from "../../../containers/pair-box/exec.sh" with { type: "text" };
import login from "../../../containers/pair-box/login.sh" with { type: "text" };
// Named as text: a bundler that looks only at `.mjs` would read it as code.
import modelRelay from "../../../containers/pair-box/model-relay.mjs.txt" with {
  type: "text",
};
import runView from "../../../containers/pair-box/run-view.mjs.txt" with {
  type: "text",
};
import sshdConfig from "../../../containers/pair-box/sshd_config" with {
  type: "text",
};
import coreInstall from "../../../scripts/herdr-core-install.sh" with {
  type: "text",
};
import type { ContainerEngineId } from "../../../shared/containerEngine";

const CONTAINERFILE = "containers/pair-box/Containerfile";

/**
 * The build context: each file where the recipe's own paths name it.
 * @internal exported for its test
 */
export const RECIPE_FILES: Readonly<Record<string, string>> = {
  [CONTAINERFILE]: containerfile,
  "containers/pair-box/entrypoint.sh": entrypoint,
  "containers/pair-box/exec.sh": exec,
  "containers/pair-box/login.sh": login,
  "containers/pair-box/model-relay.mjs.txt": modelRelay,
  "containers/pair-box/run-view.mjs.txt": runView,
  "containers/pair-box/sshd_config": sshdConfig,
  "scripts/herdr-core-install.sh": coreInstall,
};

/** Writes the recipe into the empty folder `dir`, as a build context. */
export async function writeRecipe(dir: string): Promise<void> {
  for (const [path, text] of Object.entries(RECIPE_FILES)) {
    const file = join(dir, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text, { flag: "wx" });
  }
}

/** The engine's build command over a context holding the recipe. */
export function imageBuildArgv(
  engine: ContainerEngineId,
  context: string,
  tag: string,
): string[] {
  return [
    engine,
    "build",
    "--file",
    join(context, CONTAINERFILE),
    "--tag",
    tag,
    context,
  ];
}

/** One `ARG` pin of the recipe. */
function pin(name: string): string {
  const value = new RegExp(`^ARG ${name}=(\\S+)$`, "m").exec(containerfile);
  if (!value?.[1]) throw new Error(`the recipe has no pin ${name}`);
  return value[1];
}

/** The npm packages the recipe installs, each with its pin. */
const npmPackages = () =>
  [...containerfile.matchAll(/"([@\w./-]+)@\$\{(\w+)\}"/g)]
    .map(([, name = "", version = ""]) => `${name} ${pin(version)}`)
    .join(", ");

/** What a build downloads, in one sentence a person reads before pressing Build. */
export function describeImageBuild(): string {
  return `Building downloads the base image ${pin("BASE_IMAGE")}, Debian packages (git, curl and an SSH server), ${npmPackages()} from npm and herdr-core ${pin("HERDR_CORE_VERSION")} from releases.herdr.dev, several hundred megabytes in all, and can take several minutes.`;
}
