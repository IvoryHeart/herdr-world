import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { parse } from "@babel/parser";

const program = (text: string) =>
  parse(text, { sourceType: "module", plugins: ["typescript"] }).program;
const nameOf = (node: any): string | undefined => node?.name ?? node?.value;
function children(node: any): any[] {
  return Object.entries(node).flatMap(([key, value]) =>
    ["loc", "extra", "comments", "tokens"].includes(key) ||
    key.endsWith("Comments")
      ? []
      : (Array.isArray(value) ? value : [value]).filter(
          (item: any) =>
            item && typeof item === "object" && typeof item.type === "string",
        ),
  );
}
function keys(source: any, type: string): string[] {
  const declaration = source.body
    .map((node: any) => node.declaration ?? node)
    .find(
      (node: any) =>
        node.type === "TSTypeAliasDeclaration" && node.id.name === type,
    );
  if (declaration?.typeAnnotation.type !== "TSTypeLiteral")
    throw new Error(
      `Expected literal ${type} in snapshot-types.ts; update the coverage guard for the new shape.`,
    );
  return declaration.typeAnnotation.members.map((member: any) => {
    const key = nameOf(member.key);
    if (!key || member.computed) throw new Error(`Unsupported ${type} key`);
    return key;
  });
}

/** Names in executable cases and their local helpers count; comments, titles,
 * unrelated strings and unused fixture declarations do not. This is a cheap
 * omission guard, not proof that each named field has adequate assertions. */
function caseKeys(source: any): Set<string> {
  const declarations = new Map<string, any>();
  for (const statement of source.body) {
    const node = statement.declaration ?? statement;
    if (node.type === "FunctionDeclaration")
      declarations.set(node.id.name, node);
    if (node.type === "VariableDeclaration")
      for (const declaration of node.declarations)
        if (declaration.id.type === "Identifier" && declaration.init)
          declarations.set(declaration.id.name, declaration.init);
  }
  const found = new Set<string>();
  const visited = new Set<any>();
  const visit = (node: any) => {
    if (
      visited.has(node) ||
      (node.type.startsWith("TS") &&
        !["TSAsExpression", "TSNonNullExpression", "TSTypeAssertion"].includes(
          node.type,
        ))
    )
      return;
    visited.add(node);
    if (
      ["MemberExpression", "OptionalMemberExpression"].includes(node.type) &&
      (!node.computed || node.property.type === "StringLiteral")
    )
      found.add(nameOf(node.property)!);
    if (node.type === "ObjectProperty") found.add(nameOf(node.key)!);
    if (node.type === "Identifier" && declarations.has(node.name))
      visit(declarations.get(node.name));
    for (const child of children(node)) visit(child);
  };
  const cases = (node: any) => {
    if (node.type === "CallExpression" && node.callee.name === "test") {
      const body = node.arguments[1];
      if (
        body &&
        ["ArrowFunctionExpression", "FunctionExpression"].includes(body.type)
      )
        visit(body);
    }
    for (const child of children(node)) cases(child);
  };
  cases(source);
  return found;
}

// WorldPublication is the internal hook interface. WorldSnapshotResult is the
// actual wire object; check both so a new hook or published field needs review.
const NOT_SHOWN: Record<string, Record<string, string>> = {
  WorldPublication: {
    values:
      "Service hook that reads stores before publication; views receive its resulting fields.",
    derive:
      "Service hook that derives facts from the same revision; views receive its resulting fields.",
    attribute:
      "Service hook that attributes agents to terminal rows; views receive agents and connections.",
  },
  WorldSnapshotResult: {
    observed_at:
      "Observation timestamp is transport metadata; views order by revision, not wall time.",
  },
};

function coverageProblems(
  types: string,
  cases: string,
  exemptions = NOT_SHOWN,
): string[] {
  const source = program(types);
  const covered = caseKeys(program(cases));
  const problems: string[] = [];
  for (const type of ["WorldPublication", "WorldSnapshotResult"]) {
    const members = keys(source, type);
    const allowed = exemptions[type] ?? {};
    for (const [key, reason] of Object.entries(allowed)) {
      if (!members.includes(key))
        problems.push(`${type}.${key}: remove stale exemption`);
      if (!reason.trim())
        problems.push(`${type}.${key}: exemption needs a reason`);
    }
    for (const key of members)
      if (!covered.has(key) && !allowed[key]?.trim())
        problems.push(
          `${type}.${key}: name this key in a world-cross-view.test.ts case, or explain why it is not shown`,
        );
  }
  return problems;
}

test("every publication key is named by a cross-view case or has a reason it is not shown", () => {
  expect(
    coverageProblems(
      readFileSync(new URL("snapshot-types.ts", import.meta.url), "utf8"),
      readFileSync(
        new URL("world-cross-view.test.ts", import.meta.url),
        "utf8",
      ),
    ),
  ).toEqual([]);
});

const types =
  "type WorldPublication = { values(): unknown }; type WorldSnapshotResult = { connections: unknown };";
const exemptions = {
  WorldPublication: { values: "Internal store reader, not displayed." },
};

test("a planted publication key fails even when a comment, title or unused fixture names it", () => {
  const planted = types.replace(
    "connections: unknown",
    "connections: unknown; planted: string",
  );
  const cases = `const unused = { planted: 1 }; test("planted", () => { /* planted */ expect(snapshot.connections).toBeDefined(); const word = "planted"; });`;
  expect(coverageProblems(planted, cases, exemptions)).toEqual([
    expect.stringContaining("WorldSnapshotResult.planted"),
  ]);
  expect(
    coverageProblems(
      planted,
      cases.replace(
        "snapshot.connections",
        "snapshot.planted + snapshot.connections",
      ),
      exemptions,
    ),
  ).toEqual([]);
  expect(
    coverageProblems(
      types.replace("values(): unknown", "values(): unknown; newHook(): void"),
      cases,
      exemptions,
    ),
  ).toEqual([expect.stringContaining("WorldPublication.newHook")]);
});

test("case helpers and computed/destructured fields count; stale or empty exemptions fail", () => {
  expect(
    coverageProblems(
      types,
      `function check(value) { const { connections } = value; expect(value["connections"]).toEqual(connections); } test("agreement", () => check(snapshot));`,
      exemptions,
    ),
  ).toEqual([]);
  expect(
    coverageProblems(types, "test('agreement', () => snapshot.connections)", {
      WorldPublication: { values: "", obsolete: "Removed field." },
    }),
  ).toEqual([
    "WorldPublication.values: exemption needs a reason",
    "WorldPublication.obsolete: remove stale exemption",
    expect.stringContaining("WorldPublication.values: name this key"),
  ]);
});
