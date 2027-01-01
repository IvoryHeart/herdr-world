import { AsyncLocalStorage } from "node:async_hooks";
import type { HarnessFolderCache } from "../world/harness-folders";
import * as fs from "node:fs";
import * as path from "node:path";
import { homedir } from "node:os";
import { createHash } from "node:crypto";
import type { Clock } from "../service/clock";
import { NOT_WHOLE, rememberHostFact } from "../host-access/remembered";
import {
  harnessEntry,
  type HarnessFolders,
  type FolderHome,
} from "../../../shared/harnessRegistry";

type Env = Record<string, string | undefined>;
export type FolderContext = {
  home: string;
  env: Env;
  platform?: string;
  hostId?: string;
  agents?: readonly string[];
};
export type HarnessFolder = {
  path: string;
  key: string;
  label: string;
  default: boolean;
  display: string;
  found_by: ("service" | "default" | "profile" | "marker" | "agent")[];
};
type Query =
  | { list: string; prefix?: string }
  | { directory: string; markers?: HarnessFolders["siblings"]; home: string };
type Answer = string[];
export type FolderShell = {
  exec(
    argv: string[],
    timeout: number,
  ): Promise<{ code: number; stdout: Buffer | string }>;
};

export function folderVariables(ids: readonly string[]) {
  return [
    ...new Set(
      ids.flatMap((id) => {
        const facts = harnessEntry(id).folders;
        if (!facts) return [];
        return [
          ...facts.home.variables,
          ...(facts.data?.variables ?? []),
          ...(facts.home.default.startsWith("$XDG_CONFIG")
            ? ["XDG_CONFIG_HOME"]
            : []),
          ...(facts.profiles || facts.home.default.startsWith("$XDG_DATA")
            ? ["XDG_DATA_HOME"]
            : []),
        ];
      }),
    ),
  ];
}

/** Self-contained so the usage worker can run exactly the same discovery with its own HOME. */
export function folderResolver(
  p: typeof path.posix,
  hash: typeof createHash,
  local: typeof fs,
) {
  function absolute(raw: string | undefined, home: string) {
    const value = raw?.trim();
    if (!value || /[\0\r\n]/.test(value)) return;
    if (value === "~") return home;
    if (value.startsWith("~/") || value.startsWith("~\\"))
      return p.join(home, value.slice(2));
    return p.isAbsolute(value) ? p.normalize(value) : undefined;
  }
  function homeOf(rule: FolderHome, ctx: FolderContext, defaults = false) {
    const { home, env } = ctx;
    if (!defaults)
      for (const name of rule.variables) {
        const raw = env[name]?.trim();
        if (!raw) continue;
        if (name === rule.nameUnderHome) {
          if (
            raw.split(/[/\\]/).some((part) => part === "..") ||
            /[\0\r\n]/.test(raw)
          )
            break;
          return p.join(home, raw, "agent");
        }
        const expanded = absolute(raw, home);
        if (expanded) return expanded;
        break;
      }
    if (
      ctx.platform === "win32" &&
      rule.windows === "local" &&
      env.LOCALAPPDATA &&
      !(env.HOME && env.HOME !== env.USERPROFILE)
    )
      return p.join(
        env.LOCALAPPDATA,
        p.basename(rule.default).replace(/^\./, ""),
      );
    const config =
      absolute(env.XDG_CONFIG_HOME, home) ??
      ((ctx.platform === "win32" &&
        rule.windows === "roaming" &&
        env.APPDATA) ||
        p.join(home, ".config"));
    const data =
      absolute(env.XDG_DATA_HOME, home) ?? p.join(home, ".local/share");
    return absolute(
      rule.default
        .replace("$XDG_CONFIG_HOME", () => config)
        .replace("$XDG_DATA_HOME", () => data),
      home,
    )!;
  }
  function* candidates(
    facts: HarnessFolders,
    ctx: FolderContext,
    data = false,
  ): Generator<Query, HarnessFolder[], Answer> {
    const { home, env, platform } = ctx;
    const rule = (data && facts.data) || facts.home;
    const primary = homeOf(rule, ctx),
      standard = homeOf(rule, ctx, true);
    const result = new Map<string, HarnessFolder>();
    const seen = new Map<string, string | undefined>();
    function* add(
      candidate: string,
      reason: HarnessFolder["found_by"][number],
      label?: string,
    ): Generator<Query, void, Answer> {
      if (!seen.has(candidate)) {
        const [real] = yield {
          directory: candidate,
          home,
          markers: reason === "marker" ? facts.siblings : undefined,
        };
        seen.set(candidate, real);
      }
      const real = seen.get(candidate);
      if (!real) return;
      const current = result.get(real);
      if (current) {
        if (!current.found_by.includes(reason)) current.found_by.push(reason);
        if (reason === "default") {
          current.default = true;
          current.label = "default";
        }
        return;
      }
      if (result.size >= 8) return;
      const relative = p.relative(home, candidate);
      const inside =
        !relative.startsWith(".." + p.sep) &&
        relative !== ".." &&
        !p.isAbsolute(relative);
      const prefix = facts.siblings?.prefix;
      const name = p.basename(candidate);
      const suffix =
        inside &&
        prefix &&
        name.startsWith(prefix) &&
        /^[_-][a-zA-Z0-9]+$/.test(name.slice(prefix.length))
          ? name.slice(prefix.length + 1)
          : name;
      result.set(real, {
        path: real,
        key: hash("sha256")
          .update((ctx.hostId ?? "local") + real)
          .digest("hex")
          .slice(0, 12),
        label:
          candidate === standard
            ? "default"
            : !inside
              ? "custom"
              : label || suffix || "custom",
        default: candidate === standard,
        display: inside ? (relative ? "~/" + relative : "~") : "",
        found_by: [reason],
      });
    }
    if (platform !== "win32")
      for (const root of ctx.agents ?? []) yield* add(root, "agent");
    if (
      rule.variables.some((name) =>
        name === rule.nameUnderHome
          ? env[name]?.trim()
          : absolute(env[name], home),
      ) ||
      primary !== standard
    )
      yield* add(primary, "service");
    if (platform !== "win32" || standard === primary)
      yield* add(standard, "default");
    if (platform === "win32") return [...result.values()];
    if (facts.profiles) {
      const { root, suffix, xdg } = facts.profiles;
      const roots = new Map<string, string>();
      for (const folder of new Set([
        primary,
        standard,
        homeOf(rule, {
          ...ctx,
          env: { [rule.nameUnderHome!]: env[rule.nameUnderHome!] },
        }),
      ])) {
        yield* add(folder, folder === standard ? "default" : "service");
        roots.set(p.join(folder, root), suffix);
      }
      const base = absolute(env.XDG_DATA_HOME, home);
      if (base) {
        yield* add(p.join(base, xdg), "profile", xdg);
        roots.set(p.join(base, xdg, "profiles"), "");
      }
      for (const [list, tail] of roots) {
        for (const name of (yield { list }).slice(0, 64).sort()) {
          if (result.size >= 8) break;
          if (!name || name === "." || name === ".." || /[\r\n]/.test(name))
            continue;
          yield* add(p.join(list, name, tail), "profile", name);
        }
      }
    }
    if (facts.siblings && result.size < 8) {
      const { prefix } = facts.siblings;
      for (const name of (yield { list: home, prefix }).slice(0, 64).sort()) {
        if (result.size >= 8) break;
        if (
          !name.startsWith(prefix) ||
          !/^[_-][a-zA-Z0-9]+$/.test(name.slice(prefix.length)) ||
          /[_-](bak|old|backup|copy)$/i.test(name)
        )
          continue;
        yield* add(p.join(home, name), "marker");
      }
    }
    return [...result.values()];
  }
  function answer(q: Query): Answer {
    try {
      if ("list" in q) {
        const names: string[] = [];
        const dir = local.opendirSync(q.list);
        try {
          for (
            let entry = dir.readSync();
            entry && names.length < 64;
            entry = dir.readSync()
          ) {
            if (
              !q.prefix ||
              entry.name.startsWith(q.prefix + "_") ||
              entry.name.startsWith(q.prefix + "-")
            )
              names.push(entry.name);
          }
        } finally {
          dir.closeSync();
        }
        return names;
      }
      const real = local.realpathSync(q.directory);
      const stat = local.statSync(real);
      if (!stat.isDirectory()) return [];
      if (q.markers) {
        if (
          stat.uid !== process.getuid?.() ||
          !real.startsWith(local.realpathSync(q.home) + p.sep)
        )
          return [];
        const matches = (part: string) => {
          const info = local.lstatSync(p.join(real, part.replace(/\/$/, "")), {
            throwIfNoEntry: false,
          });
          return part.endsWith("/") ? !!info?.isDirectory() : !!info?.isFile();
        };
        if (!q.markers.all.every(matches) || !q.markers.any.some(matches))
          return [];
      }
      return [real];
    } catch {
      return [];
    }
  }
  function folders(facts: HarnessFolders, ctx: FolderContext, data = false) {
    const it = candidates(facts, ctx, data);
    let next = it.next();
    while (!next.done) next = it.next(answer(next.value));
    return next.value;
  }
  return { homeOf, folders, candidates };
}
const resolver = folderResolver(path, createHash, fs);
const homeOf = resolver.homeOf;
export function localContext(): FolderContext {
  return { home: homedir(), env: process.env, platform: process.platform };
}
export function configuredHome(id: string, ctx = localContext(), data = false) {
  const facts = harnessEntry(id).folders!;
  return homeOf((data && facts.data) || facts.home, ctx);
}
export function candidateFolders(
  id: string,
  ctx = localContext(),
  data = false,
) {
  const facts = harnessEntry(id).folders;
  return facts
    ? resolver.folders(facts, scoped(id, ctx, data && !!facts.data), data)
    : [];
}
export function folderPaths(id: string, ctx = localContext(), data = false) {
  const found = candidateFolders(id, ctx, data);
  return found.length
    ? found.map((f) => f.path)
    : [configuredHome(id, ctx, data)];
}
export function sessionRoots(id: string, ctx = localContext()) {
  const facts = harnessEntry(id).folders!;
  return folderPaths(id, ctx, true).flatMap((root) =>
    (facts.parts.sessions ?? []).map((part) => path.join(root, part)),
  );
}

/**
 * A remote route never falls through to this machine's file system. The
 * folders found stand for a short while per connection generation
 * (`rememberHostFact`): every agent poll asks, and each discovery costs
 * several commands on the host. A discovery a failed command cut short is
 * not kept.
 */
export async function hostFoldersFor(
  shell: FolderShell,
  id: string,
  ctx: FolderContext,
  data = false,
  clock?: Clock,
): Promise<HarnessFolder[]> {
  const facts = harnessEntry(id).folders;
  if (!facts || ctx.platform === "win32") return [];
  const asked = scoped(id, ctx, data && !!facts.data);
  const key = JSON.stringify([
    harnessEntry(id).id,
    data,
    asked.home,
    asked.platform ?? null,
    asked.hostId ?? null,
    asked.agents ?? null,
    Object.entries(asked.env).sort(([a], [b]) => a.localeCompare(b)),
  ]);
  const rows = await rememberHostFact(
    shell,
    `folders\u0000${key}`,
    () => discoverHostFolders(shell, facts, asked, data),
    clock,
  );
  return rows.map((row) => ({ ...row, found_by: [...row.found_by] }));
}

async function discoverHostFolders(
  shell: FolderShell,
  facts: HarnessFolders,
  asked: FolderContext,
  data: boolean,
) {
  const remote = folderResolver(path.posix, createHash, fs);
  const it = remote.candidates(facts, asked, data);
  let complete = true;
  async function run(argv: string[]) {
    const result = await shell.exec(argv, 3000);
    // A reply cut short or ended by its time on the host (-1) or a refused
    // SSH session (255) is no answer: this discovery is not kept.
    if (result.code === NOT_WHOLE || result.code === 255) complete = false;
    return result.code === 0 ? result.stdout.toString().replace(/\n$/, "") : "";
  }
  async function real(file: string) {
    const value =
      (await run(["realpath", "--", file])) ||
      (await run(["readlink", "-f", file]));
    return value.startsWith("/") && !/[\r\n]/.test(value) ? value : "";
  }
  let uid: string | undefined, home: string | undefined;
  async function answer(q: Query): Promise<Answer> {
    if ("list" in q) {
      const listing = await run([
        "find",
        q.list,
        "-mindepth",
        "1",
        "-maxdepth",
        "1",
        ...(q.prefix ? ["-name", q.prefix + "[_-]*"] : ["-type", "d"]),
        "-print0",
      ]);
      return listing
        .split("\0", 64)
        .filter(
          (file) =>
            path.posix.dirname(file) === q.list &&
            !!file &&
            !/[\r\n]/.test(file),
        )
        .map((file) => path.posix.basename(file));
    }
    const dir = await real(q.directory);
    if (!dir) return [];
    const check = ["find", dir, "-maxdepth", "0", "-type", "d"];
    if (q.markers) {
      uid ??= await run(["id", "-u"]);
      home ??= await real(q.home);
      if (!/^\d+$/.test(uid) || !home || !dir.startsWith(home + "/")) return [];
      check.push("-user", uid);
    }
    if ((await run(check)) !== dir) return [];
    if (q.markers) {
      const markers = await run([
        "find",
        dir,
        "-mindepth",
        "1",
        "-maxdepth",
        "1",
        "(",
        ...[...q.markers.all, ...q.markers.any].flatMap((part, i) => [
          ...(i ? ["-o"] : []),
          "-name",
          part.replace(/\/$/, ""),
          "-type",
          part.endsWith("/") ? "d" : "f",
        ]),
        ")",
        "-print0",
      ]);
      const found = new Set(markers.split("\0"));
      const matches = (part: string) =>
        found.has(path.posix.join(dir, part.replace(/\/$/, "")));
      if (!q.markers.all.every(matches) || !q.markers.any.some(matches))
        return [];
    }
    return [dir];
  }
  let next = it.next();
  while (!next.done)
    next = it.next(
      await answer(next.value).catch(() => {
        complete = false;
        return [];
      }),
    );
  return { value: next.value, keep: complete };
}

export async function hostPaths(
  shell: FolderShell,
  id: string,
  ctx: FolderContext,
  data = false,
) {
  const rows = await hostFoldersFor(shell, id, ctx, data);
  return rows.length
    ? rows.map((row) => row.path)
    : [configuredHome(id, ctx, data)];
}

// A read can span several adapters. Scope its candidate order to this
// connection and publication, including across overlapping Chat requests.
const activeFolders = new AsyncLocalStorage<{
  cache: HarnessFolderCache;
  preferred?: string;
}>();
export function withAgentFolders<T>(
  cache: HarnessFolderCache | undefined,
  preferred: string | undefined,
  read: () => T,
): T {
  return cache ? activeFolders.run({ cache, preferred }, read) : read();
}
export function preferredRoot(path: string) {
  const active = activeFolders.getStore();
  if (!active?.preferred) return false;
  const root = active.cache.pathFor(active.preferred);
  return !!root && path.startsWith(root + "/");
}
function scoped(id: string, ctx: FolderContext, data: boolean) {
  const active = activeFolders.getStore();
  return !active || ctx.agents
    ? ctx
    : {
        ...ctx,
        agents: active.cache.paths(harnessEntry(id).id, active.preferred, data),
      };
}
