import { createWeatherCommand } from "./weather";
import { serverOptionsHelp } from "../config/server-config";
import {
  runServiceCommand,
  SERVICE_COMMAND_CONTINUE,
} from "../config/service-manager";
import { runHerdrCommand } from "../herdr/cli";
import { runSpawnStampCommand, stampHelp } from "../herdr/spawn-stamp";
import { authCommand } from "./auth";
import {
  type CliCommand,
  type CliContext,
  type CommandResult,
  CONTINUE_TO_SERVER,
  EXIT_FAILURE,
  EXIT_OK,
  EXIT_USAGE,
  UsageError,
  wantsHelp,
} from "./command";
import { createCompletionCommand } from "./completion";
import { configCommand } from "./config";
import { createConnectionsCommand } from "./connections";
import { createDoctorCommand } from "./doctor";
import { integrationCommand } from "./integration";
import { createPushCommand } from "./push";
import { pairCommand } from "./sign-in";
import { serviceRuntime } from "./service-context";
import { runServiceLogs } from "./service-logs";
import { createUpdateCommand, rollbackCommand } from "./update";
import {
  supportedVaultFormat,
  supportedWorldSchema,
  WORLD_SCHEMA_FLAG,
  WORLD_VAULT_FLAG,
} from "./rollback-schema";
import { urlCommand } from "./url";
import { vaultCommand } from "./vault";
import { worldCommands } from "./world";
import { WORLD_SKILL } from "./world-skill";
import { createShipyardCommand } from "./shipyard";
import { featureCli, insertCliEntries } from "../features/cli-catalog";
import type { FeatureCli } from "../features/cli-contract";

// The existing command families keep their own parsers, help and exit codes;
// the router only adds dispatch, discovery and completion metadata.
const serviceCommand: CliCommand = {
  name: "service",
  summary: "install and manage the Herdr World user service",
  actions: ["install", "status", "restart", "reload", "uninstall", "logs"],
  flags: ["--force", "--automatic", "--follow", "--lines"],
  help: () => "Run `herdr-world service --help`.",
  async run(args, context) {
    if (args[0] === "logs" && !wantsHelp(args.slice(1)))
      return runServiceLogs(args.slice(1), context);
    const result = runServiceCommand(["service", ...args], {
      runtime: serviceRuntime(context.runtime),
      runCommand: context.runCommand,
      captureCommand: context.captureCommand,
      log: context.log,
      error: context.error,
    });
    if (result === SERVICE_COMMAND_CONTINUE) return CONTINUE_TO_SERVER;
    return result ?? EXIT_FAILURE;
  },
};

const herdrCommand: CliCommand = {
  name: "herdr",
  summary: "install, start and check the local Herdr server",
  actions: ["setup", "status", "upgrade"],
  flags: [
    "--install",
    "--only-if-missing",
    "--no-integrations",
    "--no-plugin",
    "--json",
  ],
  help: () => "Run `herdr-world herdr --help`.",
  async run(args, context) {
    return (
      (await runHerdrCommand(["herdr", ...args], context.version, {
        log: context.log,
        error: context.error,
      })) ?? EXIT_FAILURE
    );
  },
};

const DELEGATED_HELP = new Set(["service", "herdr"]);

/** `stamp <child> <parent>`: the spawn stamp Town and Board group by. */
const stampCommand: CliCommand = {
  name: "stamp",
  summary: "record that one agent's pane spawned another",
  flags: ["--session", "--ssh-host", "--socket-path", "--client-socket-path"],
  help: stampHelp,
  async run(args, context) {
    return (
      (await runSpawnStampCommand(["stamp", ...args], context.version, {
        log: context.log,
        error: context.error,
      })) ?? EXIT_FAILURE
    );
  },
};

export function cliCommands(
  features: readonly FeatureCli[] = featureCli,
): CliCommand[] {
  if (features.some((entry) => entry.command.name === "help"))
    throw new Error("Duplicate CLI entry: help");
  let commands: CliCommand[] = [
    serviceCommand,
    herdrCommand,
    integrationCommand,
    stampCommand,
    createDoctorCommand(),
    pairCommand,
    urlCommand,
    configCommand,
    authCommand,
    vaultCommand,
    createConnectionsCommand(),
    createWeatherCommand(),
    createPushCommand(),
    createShipyardCommand(),
    createUpdateCommand(),
    rollbackCommand,
    ...worldCommands(),
  ];
  commands.push(createCompletionCommand(() => commands));
  commands = insertCliEntries(
    commands,
    features.map((entry) => ({
      before: entry.before ?? "completion",
      values: [entry.command],
    })),
    (entry) => entry.name,
  );
  return commands;
}

export function topLevelHelp(commands: readonly CliCommand[]): string {
  const width = Math.max(...commands.map((command) => command.name.length));
  const lines = commands.map(
    (command) => `  ${command.name.padEnd(width)}  ${command.summary}`,
  );
  return `Herdr World — Web and PWA client for Herdr

Usage: herdr-world [options]              run the server
       herdr-world <command> [arguments]  manage an installation

Commands:
${lines.join("\n")}

Run \`herdr-world <command> --help\` or \`herdr-world help <command>\` for details.
Agents: run \`herdr-world --skill\` for the World CLI guide.

${serverOptionsHelp()}`;
}

/**
 * Dispatch a management command. Returns null when argv belongs to the server
 * (no arguments or only flags), so the caller starts the listener.
 */
export async function runCli(
  argv: string[],
  context: CliContext,
  commands: readonly CliCommand[] = cliCommands(),
): Promise<CommandResult | null> {
  const first = argv[0];
  if (first === "--skill") {
    context.log(WORLD_SKILL);
    return EXIT_OK;
  }
  if (first === WORLD_SCHEMA_FLAG) {
    // Read by an older or newer executable's `rollback` before it swaps.
    context.log(String(supportedWorldSchema()));
    return EXIT_OK;
  }
  if (first === WORLD_VAULT_FLAG) {
    // Read by a later executable's `rollback`: this one reads World's vault.
    context.log(String(supportedVaultFormat()));
    return EXIT_OK;
  }
  if (first === undefined || first.startsWith("-")) return null;
  if (first === "help") {
    const topic = argv[1];
    if (topic === undefined) {
      context.log(topLevelHelp(commands));
      return EXIT_OK;
    }
    const command = commands.find((entry) => entry.name === topic);
    if (!command) {
      context.error(`herdr-world: unknown command: ${topic}`);
      return EXIT_USAGE;
    }
    if (DELEGATED_HELP.has(command.name))
      return command.run(["--help"], context);
    context.log(command.help());
    return EXIT_OK;
  }
  const command = commands.find((entry) => entry.name === first);
  if (!command) {
    context.error(`herdr-world: unknown command: ${first}`);
    context.error("Run `herdr-world --help` for the list of commands.");
    return EXIT_USAGE;
  }
  try {
    return await command.run(argv.slice(1), context);
  } catch (error) {
    context.error(`herdr-world ${command.name}: ${(error as Error).message}`);
    if (error instanceof UsageError) {
      context.error(`Run \`herdr-world ${command.name} --help\` for usage.`);
      return EXIT_USAGE;
    }
    return EXIT_FAILURE;
  }
}
