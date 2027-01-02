// Frozen service-run parser/loader from v0.4.2, commit 6906fefafe505da08e193b527c5bbd4e24a6b718.
// Only the foreground branch is executed; no listener or service manager starts.
import { readFileSync } from "node:fs";
type ServiceAction = "install" | "uninstall" | "status" | "restart" | "reload";
interface ParsedServiceCommand {
  action: ServiceAction | "help" | "run";
  force: boolean;
  automatic?: boolean;
  configPath?: string;
}
function parseServiceCommand(args: string[]): ParsedServiceCommand | null {
  if (args[0] !== "service") return null;
  const tail = args.slice(1);
  if (
    tail.length === 0 ||
    tail[0] === "help" ||
    tail.includes("--help") ||
    tail.includes("-h")
  ) {
    return { action: "help", force: false };
  }

  const action = tail[0];
  if (action === "run") {
    if (tail.length !== 2 || !tail[1]) {
      throw new Error("internal service run requires one environment file");
    }
    return { action: "run", force: false, configPath: tail[1] };
  }
  if (
    !["install", "uninstall", "status", "restart", "reload"].includes(action)
  ) {
    throw new Error(`unknown service action: ${action}`);
  }
  const options = tail.slice(1);
  const unknown = options.filter(
    (option) => option !== "--force" && option !== "--automatic",
  );
  if (unknown.length > 0) {
    throw new Error(`unknown service option: ${unknown[0]}`);
  }
  if (options.includes("--force") && action !== "install") {
    throw new Error("--force is only valid with `service install`");
  }
  if (
    options.includes("--automatic") &&
    (action !== "install" || options.includes("--force"))
  ) {
    throw new Error(
      "--automatic is only valid with unforced `service install`",
    );
  }
  return {
    action: action as ServiceAction,
    force: options.includes("--force"),
    automatic: options.includes("--automatic"),
  };
}

function decodeEnvironmentValue(rawValue: string): string {
  const quote = rawValue[0];
  return rawValue.length >= 2 &&
    (quote === "'" || quote === '"') &&
    rawValue.at(-1) === quote
    ? rawValue.slice(1, -1)
    : rawValue;
}

function parseEnvironmentEntries(
  contents: string,
  path: string,
): Record<string, string> {
  const values: Record<string, string> = Object.create(null);
  for (const [index, line] of contents.split(/\r?\n/).entries()) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = line.match(
      /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/,
    );
    if (!match) {
      throw new Error(`invalid environment entry at ${path}:${index + 1}`);
    }
    values[match[1]] = decodeEnvironmentValue(match[2] ?? "");
  }
  return values;
}

function loadServiceEnvironmentFile(path: string) {
  Object.assign(
    process.env,
    parseEnvironmentEntries(readFileSync(path, "utf8"), path),
  );
}

const command = parseServiceCommand(process.argv.slice(2));
if (command?.action !== "run") throw new Error("expected service run");
loadServiceEnvironmentFile(command.configPath ?? "");
console.log(
  JSON.stringify({
    HOST: process.env.HOST,
    PORT: process.env.PORT,
    password: process.env.HERDR_WORLD_PASSWORD,
  }),
);
