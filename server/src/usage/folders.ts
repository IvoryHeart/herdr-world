import * as fs from "node:fs";
import * as path from "node:path";
import { createHash } from "node:crypto";
import { USAGE_TOKEN_HARNESSES } from "../../../shared/usageHarnesses";
import {
  harnessEntry,
  type HarnessFolders,
} from "../../../shared/harnessRegistry";
import {
  folderResolver,
  hostFoldersFor,
  type FolderContext,
  type FolderShell,
} from "../agent/harness-folders";
import type { UsageFolder, FolderOptions } from "./collector-types";

export const usageRules = USAGE_TOKEN_HARNESSES.map(
  (id) => [id, harnessEntry(id).folders!] as const,
);
const local = folderResolver(path, createHash, fs);

/** Also embedded in the worker. Keep the home and all paths on that host. */
export function usageFolderSet(
  ctx: FolderContext & FolderOptions,
  rules: readonly (readonly [string, HarnessFolders])[],
  resolver: typeof local,
) {
  const result: Record<string, UsageFolder[]> = {};
  for (const [id, facts] of rules) {
    const rows = resolver.folders(facts, {
      ...ctx,
      agents: ctx.agentRoots?.[id],
    });
    const parts = facts.parts.sessions!;
    result[id] = rows.length
      ? rows.map((row) => ({ ...row, parts }))
      : [
          {
            parts,
            path: resolver.homeOf(facts.home, ctx),
            default:
              resolver.homeOf(facts.home, ctx) ===
              resolver.homeOf(facts.home, ctx, true),
            label: "default",
            key: "",
          },
        ];
  }
  return result;
}
export const usageFolders = (ctx: FolderContext & FolderOptions) =>
  usageFolderSet(ctx, usageRules, local);
export async function remoteUsageFolders(
  host: FolderShell,
  ctx: FolderContext & FolderOptions,
) {
  const result: Record<string, UsageFolder[]> = {};
  for (const [id, facts] of usageRules) {
    const rows = await hostFoldersFor(host, id, {
      ...ctx,
      agents: ctx.agentRoots?.[id],
    });
    const parts = facts.parts.sessions!;
    result[id] = rows.length
      ? rows.map((row) => ({ ...row, parts }))
      : [
          {
            parts,
            path: local.homeOf(facts.home, ctx),
            default:
              local.homeOf(facts.home, ctx) ===
              local.homeOf(facts.home, ctx, true),
            label: "default",
            key: "",
          },
        ];
  }
  return result;
}
