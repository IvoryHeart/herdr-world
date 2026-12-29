import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { type CliRuntime, displayPath } from "./command";
import {
  integrationDisabled,
  setIntegrationDisabled,
} from "./integration-preferences";

/**
 * World's view for the Herdr desktop app: a layout and its mod
 * (herdr/herdr-world), kept in the app's own folder. World owns only the files
 * its marker lists and replaces them as a whole; anything else there is the
 * person's.
 */
export const HERDR_APP = "herdr-app";
const PREFERENCE = {
  id: HERDR_APP,
  preference: HERDR_APP,
  source: undefined,
};
const MARKER = "mods/world/herdr-world.json";
const LAYOUT = "layouts/world.json";

type Marker = {
  managed_by: "herdr-world";
  /** The release's layout it came from: the app then saves its state in it. */
  layout: string;
  files: string[];
};
type Files = Readonly<Record<string, string>>;

/** Read only when asked for: nothing else in World needs them. */
const embedded = async (): Promise<Files> =>
  (await import("./herdr-app-files.gen")).HERDR_APP_FILES;

function herdrAppHome(runtime: CliRuntime) {
  const home = runtime.env.HOME || runtime.homeDir;
  const set = runtime.env.HERDR_APP_HOME;
  if (!set) return join(home, ".config/herdr-app");
  return set.startsWith("~") ? join(home, set.slice(1)) : set;
}

const markerOf = (files: Files): Marker => ({
  managed_by: "herdr-world",
  layout: createHash("sha256").update(files[LAYOUT]!).digest("hex"),
  files: Object.keys(files),
});
const markerText = (files: Files) =>
  `${JSON.stringify(markerOf(files), null, 2)}\n`;

/** Every folder and file on the way must be a plain one inside the app's. */
function requirePlain(root: string, file: string) {
  const parts = file.split("/");
  for (let depth = 1; depth <= parts.length; depth += 1) {
    const path = join(root, ...parts.slice(0, depth));
    const info = lstatSync(path, { throwIfNoEntry: false });
    if (!info) return;
    if (depth < parts.length ? !info.isDirectory() : !info.isFile())
      throw new Error(
        `refusing ${depth < parts.length ? "non-directory" : "non-regular file"}: ${path}`,
      );
  }
}

/** What World put there before; null when it has not. */
function installed(root: string): Marker | null {
  requirePlain(root, MARKER);
  const path = join(root, MARKER);
  if (!existsSync(path)) return null;
  try {
    const marker = JSON.parse(readFileSync(path, "utf8")) as Marker;
    if (marker.managed_by === "herdr-world" && Array.isArray(marker.files))
      return {
        ...marker,
        files: marker.files.filter(
          (file) =>
            /^(?:layouts\/world\.|mods\/world\/)[\w./-]+$/.test(file) &&
            !file.split("/").includes(".."),
        ),
      };
  } catch {
    // Not World's marker.
  }
  throw new Error(`refusing a layout not managed by World: ${path}`);
}

const sameLayout = (root: string, before: Marker | null, files: Files) =>
  before?.layout === markerOf(files).layout && existsSync(join(root, LAYOUT));

type Sign = { id?: string; content?: { props?: Record<string, unknown> } };
const signOf = (layout: { children?: Sign[] }) =>
  layout.children?.find((one) => one.id === "sign")?.content;

/** The release's layout, with the World the person chose in the old one. */
function layoutFor(root: string, text: string) {
  try {
    const old = signOf(JSON.parse(readFileSync(join(root, LAYOUT), "utf8")));
    const next = JSON.parse(text);
    const sign = signOf(next)!;
    const kept = ["world", "program"].filter(
      (prop) => typeof old?.props?.[prop] === "string",
    );
    if (!kept.length) return text;
    for (const prop of kept)
      sign.props = { ...sign.props, [prop]: old!.props![prop] };
    return `${JSON.stringify(next, null, 2)}\n`;
  } catch {
    return text;
  }
}

export async function herdrAppStatus(runtime: CliRuntime) {
  const root = herdrAppHome(runtime);
  const path = displayPath(join(root, LAYOUT), runtime);
  const before = installed(root);
  if (!before) return { state: "not_installed" as const, path };
  const files = await embedded();
  const current =
    sameLayout(root, before, files) &&
    Object.entries(files).every(([file, text]) => {
      const at = join(root, file);
      return (
        file === LAYOUT || (existsSync(at) && readFileSync(at, "utf8") === text)
      );
    });
  return {
    state: current ? ("current" as const) : ("outdated" as const),
    path,
  };
}

function write(root: string, file: string, text: string) {
  const path = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, text, { flag: "wx", mode: 0o644 });
    renameSync(temporary, path);
  } finally {
    if (existsSync(temporary)) unlinkSync(temporary);
  }
}

function remove(root: string, files: readonly string[]) {
  for (const file of files) {
    requirePlain(root, file);
    const path = join(root, file);
    if (existsSync(path)) unlinkSync(path);
  }
  // Deepest first; a folder with something of the person's stays.
  for (const folder of ["mods/world/art", "mods/world"])
    try {
      rmdirSync(join(root, folder));
    } catch (error) {
      if (
        !["ENOENT", "ENOTEMPTY", "EEXIST"].includes(
          (error as NodeJS.ErrnoException).code ?? "",
        )
      )
        throw error;
    }
}

export async function installHerdrApp(
  runtime: CliRuntime,
): Promise<"installed" | "updated" | "current"> {
  const root = herdrAppHome(runtime);
  if (!existsSync(root))
    throw new Error(
      `${displayPath(root, runtime)} does not exist. Open the Herdr app once to create its folder.`,
    );
  const files = await embedded();
  const before = installed(root);
  for (const file of Object.keys(files)) requirePlain(root, file);
  if (!before) {
    const taken = Object.keys(files).find((file) =>
      existsSync(join(root, file)),
    );
    if (taken)
      throw new Error(
        `${displayPath(join(root, taken), runtime)} is already there and not World's. Rename it first.`,
      );
  }
  const { state } = await herdrAppStatus(runtime);
  if (state !== "current") {
    const keepLayout = sameLayout(root, before, files);
    // The marker first: an install cut short is still World's to finish.
    write(
      root,
      MARKER,
      `${JSON.stringify(
        {
          ...markerOf(files),
          layout: before?.layout ?? "",
          files: [
            ...new Set([...(before?.files ?? []), ...Object.keys(files)]),
          ],
        },
        null,
        2,
      )}\n`,
    );
    // The mod before the layout that shows it.
    for (const file of Object.keys(files).sort().reverse())
      if (file !== LAYOUT) write(root, file, files[file]!);
      else if (!keepLayout) write(root, file, layoutFor(root, files[file]!));
    remove(
      root,
      (before?.files ?? []).filter((file) => !(file in files)),
    );
    write(root, MARKER, markerText(files));
  }
  setIntegrationDisabled(PREFERENCE, runtime, false, false);
  return state === "current" ? "current" : before ? "updated" : "installed";
}

export async function uninstallHerdrApp(runtime: CliRuntime) {
  const root = herdrAppHome(runtime);
  const before = installed(root);
  setIntegrationDisabled(PREFERENCE, runtime, true, false);
  if (before) remove(root, [...before.files, MARKER]);
}

/** An update refreshes the view where it is installed, and never adds it. */
export async function syncHerdrApp(runtime: CliRuntime) {
  return installed(herdrAppHome(runtime)) &&
    !integrationDisabled(PREFERENCE, runtime)
    ? installHerdrApp(runtime)
    : null;
}

const END = "END_OF_HERDR_WORLD_FILE";
/**
 * The same install as a shell script, for a computer whose Herdr app is
 * connected to this one and has no World: it runs there, over Herdr's own
 * connection, and writes only World's files.
 */
export async function herdrAppScript() {
  const files = await embedded();
  const all = { ...files, [MARKER]: markerText(files) };
  return `#!/bin/sh
# Herdr World's view for the Herdr app. Writes layouts/world.* and mods/world
# into the app's folder, and nothing else.
set -eu
cd "\${HERDR_APP_HOME:-$HOME/.config/herdr-app}" || {
  echo "Open the Herdr app once to create its folder." >&2
  exit 1
}
if [ -L mods ] || [ -L layouts ] || [ -L mods/world ] || [ -L mods/world/art ]; then
  echo "Refusing to write through a link." >&2
  exit 1
fi
if [ ! -f ${MARKER} ] && { [ -e mods/world ] || [ -e ${LAYOUT} ]; }; then
  echo "A layout or mod named world is already there and not World's. Rename it first." >&2
  exit 1
fi
mkdir -p layouts mods/world/art
# The app saves its state in the layout: an unchanged one stays as it is.
layout=${LAYOUT}
if [ -f ${LAYOUT} ] && grep -q '${markerOf(files).layout}' ${MARKER} 2>/dev/null; then
  layout=/dev/null
fi
${Object.entries(all)
  .sort(([a], [b]) => (a < b ? 1 : -1))
  .map(
    ([file, text]) =>
      `cat > ${file === LAYOUT ? '"$layout"' : `'${file}'`} <<'${END}'\n${text}${END}`,
  )
  .join("\n")}
echo "Installed. In the Herdr app, press ctrl-shift-l until World shows."`;
}
