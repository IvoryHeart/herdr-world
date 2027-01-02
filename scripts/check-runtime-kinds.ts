import { readFileSync } from "node:fs";
import { parse } from "@babel/parser";

const PROVIDER_FILES = new Set([
  "server/src/connections/profiles.ts", // Native saved-profile schemas and legacy decoding.
  "server/src/connections/profile-providers.ts", // Provider registration/factories.
  "server/src/connections/host-discovery.ts", // Provider-owned executable probes.
  "server/src/world/runtime-registry.ts", // Legacy wire encoding at registration.
  "server/src/adapters/herdr-runtime.ts", // Native Herdr adapter construction.
  "web/src/world/town/TownRuntimeIcon.tsx", // Runtime branding only.
  "web/src/coreConnections.ts",
  "web/src/coreRecipient.ts", // Core's compatibility bridge/decoder.
  "server/src/assistant/core-context.ts", // Core's own assistant adapter.
]);
type Node = { type?: string; [field: string]: unknown };
const object = (value: unknown): value is Node =>
  !!value && typeof value === "object";
const nativeName = (node: unknown) =>
  object(node) &&
  node.type === "StringLiteral" &&
  ["herdr", "herdr-core", "tmux"].includes(String(node.value));
const runtimeField = (node: unknown) =>
  object(node) &&
  ((node.type === "Identifier" &&
    ["runtime", "runtimeKind", "kind"].includes(String(node.name))) ||
    (["MemberExpression", "OptionalMemberExpression"].includes(
      node.type ?? "",
    ) &&
      object(node.property) &&
      ["runtime", "runtimeKind", "kind"].includes(String(node.property.name))));

/** @internal Native labels and provider code may name a kind; consumers ask an ability. */
export function runtimeKindBranches(path: string, source: string): number[] {
  if (
    PROVIDER_FILES.has(path) ||
    /\/(?:herdr-core|herdr|tmux|testing)\/|\.(?:test|browser|fixture|cases|browserMock)\./.test(
      path,
    )
  )
    return [];
  const found: number[] = [];
  const root = parse(source, {
    sourceType: "module",
    plugins: [
      "typescript",
      ...(path.endsWith(".tsx") || path.endsWith(".jsx")
        ? ["jsx" as const]
        : []),
    ],
  });
  function visit(node: unknown, parent?: Node, scope?: string) {
    if (!object(node)) return;
    const name =
      [
        "FunctionDeclaration",
        "FunctionExpression",
        "ArrowFunctionExpression",
      ].includes(node.type ?? "") && object(node.id)
        ? String(node.id.name)
        : scope;
    if (
      node.type === "BinaryExpression" &&
      ["===", "!==", "==", "!="].includes(String(node.operator)) &&
      ((nativeName(node.left) && runtimeField(node.right)) ||
        (nativeName(node.right) && runtimeField(node.left)))
    ) {
      const label =
        parent?.type === "ConditionalExpression" &&
        object(parent.consequent) &&
        object(parent.alternate) &&
        parent.consequent.type === "StringLiteral" &&
        parent.alternate.type === "StringLiteral";
      const branding =
        path === "web/src/components/IntegrationsSettings.tsx" &&
        name === "IntegrationIcon";
      const versionLabel = path === "web/src/components/ConnectionSwitcher.tsx"; // Version text for old replies.
      const descriptive =
        path === "web/src/worldHosts.ts" &&
        ["runtimeTag", "hostRuntimeLabel"].includes(name ?? "");
      if (!label && !branding && !versionLabel && !descriptive)
        found.push((node.loc as { start: { line: number } }).start.line);
    }
    for (const [key, value] of Object.entries(node)) {
      if (["loc", "tokens", "comments"].includes(key)) continue;
      if (Array.isArray(value))
        for (const child of value) visit(child, node, name);
      else if (object(value)) visit(value, node, name);
    }
  }
  visit(root);
  return found;
}

if (import.meta.main) {
  const files = Bun.spawnSync([
    "git",
    "ls-files",
    "--cached",
    "--others",
    "--exclude-standard",
    "server/src",
    "web/src",
    "shared",
  ])
    .stdout.toString()
    .trim()
    .split("\n")
    .filter((path) => /\.[cm]?[jt]sx?$/.test(path));
  const failures = [...new Set(files)].flatMap((path) =>
    runtimeKindBranches(path, readFileSync(path, "utf8")).map(
      (line) =>
        `${path}:${line}: use a runtime ability instead of a runtime name`,
    ),
  );
  for (const failure of failures.slice(0, 100)) console.error(failure);
  if (failures.length) process.exitCode = 1;
  else
    console.log(
      "Runtime consumers use abilities; native provider names remain descriptive.",
    );
}
