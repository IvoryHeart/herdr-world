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
  // Keep this watch bounded on hosts that limit concurrent machine.exec
  // requests. A batch still uses separate, quoted standard commands.
  async function batch(
    items: string[],
    probe: (value: string) => Promise<void>,
  ) {
    for (let i = 0; i < items.length; i += 4)
      await Promise.all(items.slice(i, i + 4).map(probe));
  }
  await batch(["HOME", ...folderVariables(ids)], async (name) => {
    const value = await runner.exec(["printenv", name], timeout);
    if (value.code === 0) env[name] = value.stdout.replace(/\n$/, "");
  });
  const home = env.HOME;
  if (!home?.startsWith("/") || /\p{Cc}/u.test(home))
    throw new HarnessHostError(
      "World could not read this host's harness files.",
    );
  const found = new Map<string, HarnessFolder[]>();
  await batch(ids, async (id) => {
    const rows = await hostFoldersFor(runner, id, { home, env, hostId });
    if (rows.length) found.set(id, rows);
  });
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
    const common = new Set<string>();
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
      for (const skill of listed.skills) {
        if (skill.source === "user" || skill.source === "plugin")
          skills.push({ ...skill, ...extra });
        else if (!common.has("skill/" + skill.name)) {
          common.add("skill/" + skill.name);
          skills.push(skill);
        }
      }
      for (const server of listed.servers) {
        if (server.scope === "project") {
          if (common.has("server/" + server.name)) continue;
          common.add("server/" + server.name);
          servers.push(server);
        } else servers.push({ ...server, ...extra });
      }
    }
    output[id] = {
      ...raw,
      folders,
      ...(rows.length > 1 || !rows[0]!.default ? { skills, servers } : {}),
    };
  }
  return output;
}
