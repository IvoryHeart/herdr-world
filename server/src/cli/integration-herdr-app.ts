import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { basename, dirname, join, resolve } from "node:path";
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
/**
 * What the app itself writes into every mod folder it runs. They are the
 * app's, never the person's: uninstall takes them with World's files, and a
 * folder holding only them is one World's view left behind.
 */
const APP_WRITES = ["mods/world/gpui-kit.d.ts", "mods/world/jsconfig.json"];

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
  return set === "~" || set.startsWith("~/")
    ? join(home, set.slice(1))
    : resolve(set);
}

const markerOf = (files: Files): Marker => ({
  managed_by: "herdr-world",
  layout: createHash("sha256").update(files[LAYOUT]!).digest("hex"),
  files: Object.keys(files),
});
const markerText = (files: Files) =>
  `${JSON.stringify(markerOf(files), null, 2)}\n`;

/** Whether `file` is there as an ordinary one, with this text when given. */
function holds(root: string, file: string, text?: string) {
  try {
    requirePlain(root, file);
  } catch {
    return false;
  }
  const path = join(root, file);
  if (text === undefined) return existsSync(path);
  return existsSync(path) && readFileSync(path, "utf8") === text;
}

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
  before?.layout === markerOf(files).layout && holds(root, LAYOUT);

type Sign = { id?: string; content?: { props?: Record<string, unknown> } };
const signOf = (layout: { children?: Sign[] }) =>
  layout.children?.find((one) => one.id === "sign")?.content;

/** The release's layout, with the World the person chose in the old one. */
function layoutFor(root: string, text: string) {
  try {
    const old = signOf(JSON.parse(readFileSync(join(root, LAYOUT), "utf8")));
    const next = JSON.parse(text);
    const sign = signOf(next)!;
    const kept = ["world", "program", "start"].filter(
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
    // The app saves its state in the layout, so its text is its own.
    Object.entries(files).every(([file, text]) =>
      holds(root, file, file === LAYOUT ? undefined : text),
    );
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

/** The first marker brings its folder: never one that looks like the person's. */
function claim(root: string, text: string) {
  const folder = join(root, dirname(MARKER));
  const stage = join(root, `.herdr-world.${randomUUID()}`);
  mkdirSync(dirname(folder), { recursive: true });
  mkdirSync(stage);
  try {
    writeFileSync(join(stage, basename(MARKER)), text, { mode: 0o644 });
    renameSync(stage, folder);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

/**
 * A `mods/world` without a marker that holds only what the app writes: an
 * uninstalled view the app ran once. The caller has read no marker there
 * (`installed`), so the folders on the way are plain ones.
 */
function leftover(root: string) {
  const folder = join(root, dirname(MARKER));
  if (!lstatSync(folder, { throwIfNoEntry: false })?.isDirectory())
    return false;
  const names = new Set(APP_WRITES.map((file) => basename(file)));
  return readdirSync(folder).every(
    (name) => names.has(name) && holds(root, `${dirname(MARKER)}/${name}`),
  );
}

/** The folders inside `mods/world` that hold these files, and itself, deepest first. */
function foldersOf(files: readonly string[]) {
  const folders = new Set(["mods/world"]);
  for (const file of files)
    for (let at = dirname(file); at.startsWith("mods/world/"); at = dirname(at))
      folders.add(at);
  return [...folders].sort((a, b) => b.split("/").length - a.split("/").length);
}

/** The caller has checked every file (`requirePlain`) before the first goes. */
function remove(root: string, files: readonly string[]) {
  for (const file of files) {
    const path = join(root, file);
    if (existsSync(path)) unlinkSync(path);
  }
  // Deepest first; a folder with something of the person's stays.
  for (const folder of foldersOf(files))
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
  for (const file of [...Object.keys(files), ...(before?.files ?? [])])
    requirePlain(root, file);
  const left = !before && leftover(root);
  // A release may bring a file the person already has under that name.
  const free = before || left;
  const taken = [...(free ? [] : ["mods/world"]), ...Object.keys(files)].find(
    (file) => !before?.files.includes(file) && existsSync(join(root, file)),
  );
  if (taken)
    throw new Error(
      `${displayPath(join(root, taken), runtime)} is already there and not World's. Rename it first.`,
    );
  // The app's own files of a view removed before go with their folder.
  if (left) remove(root, APP_WRITES);
  const { state } = await herdrAppStatus(runtime);
  if (state !== "current") {
    const keepLayout = sameLayout(root, before, files);
    // The marker first: an install cut short is still World's to finish.
    const unfinished = `${JSON.stringify(
      {
        ...markerOf(files),
        layout: before?.layout ?? "",
        files: [...new Set([...(before?.files ?? []), ...Object.keys(files)])],
      },
      null,
      2,
    )}\n`;
    if (before) write(root, MARKER, unfinished);
    else claim(root, unfinished);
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
  for (const file of before?.files ?? []) requirePlain(root, file);
  setIntegrationDisabled(PREFERENCE, runtime, true, false);
  if (!before) return;
  remove(root, [
    ...before.files,
    // The app's own, when they are plain files; a link there stays.
    ...APP_WRITES.filter((file) => holds(root, file)),
    MARKER,
  ]);
}

/** An update refreshes the view where it is installed, and never adds it. */
export async function syncHerdrApp(runtime: CliRuntime) {
  return installed(herdrAppHome(runtime)) &&
    !integrationDisabled(PREFERENCE, runtime)
    ? installHerdrApp(runtime)
    : null;
}

/** `text` as one single-quoted shell word. */
const quoted = (text: string) => `'${text.replaceAll("'", "'\\''")}'`;
/**
 * The same install as a shell script (herdr-app-install.sh), for a computer
 * whose Herdr app is connected to this one and has no World: it runs there,
 * over Herdr's own connection, and writes only World's files.
 */
export async function herdrAppScript() {
  const files = await embedded();
  const { default: script } = await import("./herdr-app-install.sh", {
    with: { type: "text" },
  });
  const all = { ...files, [MARKER]: markerText(files) };
  const parts: Record<string, string> = {
    HASH: markerOf(files).layout,
    FILES: Object.keys(files).join("\n"),
    WRITE: Object.entries(all)
      // The shell's own printf: no process for each file.
      .map(([file, text]) => `printf '%s' ${quoted(text)} >"$stage/${file}"\n`)
      .join(""),
  };
  return script
    .trimEnd()
    .replace(/@(HASH|FILES|WRITE)@/g, (_, part) => parts[part]!);
}
