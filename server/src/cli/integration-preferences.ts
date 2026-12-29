import {
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import type { IntegrationPath } from "./integration-paths";
import { dirname, join } from "node:path";
import type { CliRuntime } from "./command";

/** What a preference is kept by; the Herdr app has one without any folder. */
type PreferenceOf = Pick<IntegrationPath, "id" | "source" | "preference">;

function disabledPath(id: string, runtime: CliRuntime) {
  const home = runtime.env.HOME || runtime.homeDir;
  const root =
    runtime.platform === "win32"
      ? runtime.env.APPDATA ||
        runtime.appDataDir ||
        join(home, "AppData/Roaming")
      : join(home, ".config");
  return join(root, "herdr-world/integrations", `${id}.disabled`);
}

// A pre-folder marker has no exceptions. A selected install records a key
// in that same marker so future folders still inherit the opt-out.
const message =
  "Removed with herdr-world integration uninstall. Explicit install reenables automatic updates.\n";
function marker(id: string, runtime: CliRuntime) {
  const file = disabledPath(id, runtime);
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > 64 * 1024)
    throw new Error("refusing non-regular integration preference: " + file);
  return file;
}
function exceptions(file: string) {
  return new Set(
    readFileSync(file, "utf8")
      .split("\n")
      .flatMap((line) => {
        const match = /^installed ([a-f0-9]{12})$/.exec(line);
        return match ? [match[1]!] : [];
      }),
  );
}
function save(file: string, keys = new Set<string>()) {
  const value =
    message + [...keys].map((key) => "installed " + key + "\n").join("");
  if (value.length > 64 * 1024)
    throw new Error("integration preference is full");
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const temporary = file + "." + randomUUID() + ".tmp";
  writeFileSync(temporary, value, { flag: "wx", mode: 0o600 });
  try {
    renameSync(temporary, file);
  } catch (error) {
    unlinkSync(temporary);
    throw error;
  }
}
export function integrationDisabled(paths: PreferenceOf, runtime: CliRuntime) {
  const all = marker(paths.id, runtime);
  if (
    all &&
    (!paths.source ||
      paths.id === "shared" ||
      !exceptions(all).has(paths.source.key))
  )
    return true;
  return paths.preference !== paths.id && !!marker(paths.preference, runtime);
}
export function setIntegrationDisabled(
  paths: PreferenceOf,
  runtime: CliRuntime,
  disabled: boolean,
  selected: boolean,
) {
  const all = marker(paths.id, runtime);
  if (!selected || !paths.source || paths.id === "shared") {
    if (disabled) save(disabledPath(paths.id, runtime));
    else if (all) unlinkSync(all);
  } else if (all) {
    const enabled = exceptions(all);
    if (disabled) enabled.delete(paths.source.key);
    else enabled.add(paths.source.key);
    save(all, enabled);
  }
  if (paths.preference === paths.id) return;
  const local = marker(paths.preference, runtime);
  if (disabled && selected && !local)
    save(disabledPath(paths.preference, runtime));
  else if (!disabled && local) unlinkSync(local);
}
