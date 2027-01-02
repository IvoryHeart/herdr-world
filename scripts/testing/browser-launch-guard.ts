import { parse } from "@babel/parser";

type Node = {
  type: string;
  loc?: { start: { line: number } };
  [key: string]: unknown;
};

/** @internal Browser binaries are spawned at one maintained boundary. */
export function browserLaunchProblems(files: Map<string, string>): string[] {
  const problems: string[] = [];
  for (const [path, source] of files) {
    // This unit file executes shell fakes to verify quoting and startup refusal.
    if (
      path === "scripts/test-chrome.test.ts" ||
      (!source.includes("--headless") &&
        !source.includes("HEADLESS_CHROME_FLAGS"))
    )
      continue;
    const ast = parse(source, {
      sourceType: "unambiguous",
      plugins: path.endsWith("x") ? ["typescript", "jsx"] : ["typescript"],
    });
    const hasHeadless = (
      node: Node | undefined,
      bindings: Map<string, Node>,
      seen = new Set<string>(),
      sharedOnly = false,
    ): boolean => {
      if (!node) return false;
      if (node.type === "StringLiteral")
        return !sharedOnly && String(node.value).startsWith("--headless");
      if (node.type === "Identifier") {
        const name = String(node.name);
        if (name === "HEADLESS_CHROME_FLAGS") return true;
        if (seen.has(name)) return false;
        return hasHeadless(
          bindings.get(name),
          bindings,
          new Set([...seen, name]),
          sharedOnly,
        );
      }
      if (node.type === "ArrayExpression")
        return (node.elements as Node[]).some((item) =>
          hasHeadless(item, bindings, seen, sharedOnly),
        );
      if (node.type === "SpreadElement")
        return hasHeadless(node.argument as Node, bindings, seen, sharedOnly);
      return false;
    };
    const inspect = (node: Node, inherited = new Map<string, Node>()) => {
      let bindings = inherited;
      if (
        [
          "FunctionDeclaration",
          "FunctionExpression",
          "ArrowFunctionExpression",
        ].includes(node.type)
      ) {
        bindings = new Map(inherited);
        for (const parameter of node.params as Node[])
          if (parameter.type === "Identifier")
            bindings.delete(String(parameter.name));
      }
      if (node.type === "Program" || node.type === "BlockStatement") {
        bindings = new Map(bindings);
        for (const statement of node.body as Node[]) {
          if (statement.type !== "VariableDeclaration") continue;
          for (const declaration of statement.declarations as Node[]) {
            const id = declaration.id as Node;
            if (id.type === "Identifier") {
              bindings.delete(String(id.name));
              if (declaration.init)
                bindings.set(String(id.name), declaration.init as Node);
            }
          }
        }
      }
      const callee = node.callee as Node | undefined;
      const object = callee?.object as Node | undefined;
      const property = callee?.property as Node | undefined;
      if (
        node.type === "CallExpression" &&
        callee?.type === "MemberExpression" &&
        object?.type === "Identifier" &&
        object.name === "Bun" &&
        property?.type === "Identifier" &&
        /^spawn(?:Sync)?$/.test(String(property.name)) &&
        hasHeadless((node.arguments as Node[])[0], bindings) &&
        !(
          path === "scripts/testing/browser-session.ts" &&
          hasHeadless((node.arguments as Node[])[0], bindings, new Set(), true)
        )
      )
        problems.push(
          `${path}:${node.loc?.start.line}: launch Chrome through the shared browser-session helper`,
        );
      for (const value of Object.values(node))
        for (const child of Array.isArray(value) ? value : [value])
          if (child && typeof child === "object" && "type" in child)
            inspect(child as Node, bindings);
    };
    inspect(ast.program as unknown as Node);
  }
  return problems;
}
