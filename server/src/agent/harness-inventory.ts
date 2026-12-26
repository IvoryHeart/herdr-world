import { folderSignIn } from "./harness-readiness";
import { HARNESS_REGISTRY } from "../../../shared/harnessRegistry";
import {
  sanitizeHostHarness,
  type PublishedHarnessFolder,
} from "../../../shared/hostHarnesses";
import { type HarnessRunner, HarnessHostError } from "./harness-access";
import {
  folderVariables,
  hostFoldersFor,
  type HarnessFolder,
} from "./harness-folders";

/** Only the watch inventories additional configurations. Launches stay on the caller's login. */
export async function readInventory(
  runner: HarnessRunner,
  hostId: string | undefined,
  timeout: number,
  read: (
    roots: Record<string, string>,
    first: boolean,
  ) => Promise<Record<string, unknown>>,
) {
  if (runner.windows) return read({}, true);
  const env: Record<string, string> = {};
  const ids = HARNESS_REGISTRY.filter((entry) => entry.folders).map(
    (entry) => entry.id,
  );
  for (const name of ["HOME", ...folderVariables(ids)]) {
    const value = await runner.exec(["printenv", name], timeout);
    if (value.code === 0) env[name] = value.stdout.replace(/\n$/, "");
  }
  const home = env.HOME;
  if (!home?.startsWith("/") || /\p{Cc}/u.test(home))
    throw new HarnessHostError(
      "World could not read this host's harness files.",
    );
  const found = new Map<string, HarnessFolder[]>();
  for (const id of ids) {
    const rows = await hostFoldersFor(runner, id, { home, env, hostId });
    if (rows.length) found.set(id, rows);
  }
  const results: Record<string, unknown>[] = [];
  for (
    let index = 0;
    index < Math.max(1, ...[...found.values()].map((rows) => rows.length));
    index++
  ) {
    const roots: Record<string, string> = {};
    for (const [id, rows] of found) roots[id] = (rows[index] ?? rows[0]!).path;
    results.push(await read(roots, index === 0));
  }
  const output = { ...results[0] };
  for (const [id, rows] of found) {
    const raw = output[id] as Record<string, unknown> | undefined;
    const parts = HARNESS_REGISTRY.find((entry) => entry.id === id)?.folders
      ?.parts;
    const folders: PublishedHarnessFolder[] = [];
    const skills = [],
      servers = [];
    for (const [
      index,
      { key, label, display, default: standard, found_by },
    ] of rows.entries()) {
      const listed = sanitizeHostHarness(results[index]![id]);
      const extra =
        rows.length > 1 || !standard ? { folder: { key, label } } : {};
      folders.push({
        key,
        label,
        display,
        default: standard,
        found_by,
        signed_in: await folderSignIn(runner, id, rows[index]!.path),
        skill: !parts?.skills
          ? "n/a"
          : listed.skills.some((skill) => skill.name === "herdr-world")
            ? "installed"
            : "missing",
      });
      for (const skill of listed.skills) skills.push({ ...skill, ...extra });
      for (const server of listed.servers)
        servers.push({ ...server, ...extra });
    }
    output[id] = {
      ...raw,
      folders,
      ...(rows.length > 1 || !rows[0]!.default ? { skills, servers } : {}),
    };
  }
  return output;
}
