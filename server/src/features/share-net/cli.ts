import { randomUUID } from "node:crypto";
import {
  directNetLine,
  type PublishedDirectNet,
} from "../../../../shared/shareNet";
import {
  type CliContext,
  EXIT_FAILURE,
  EXIT_OK,
  parseCommandArgs,
  UsageError,
} from "../../cli/command";
import type { ShareNetResult } from "../../share/net/commands";
import { CliError } from "../../world/world-cli-errors";
import type { FeatureCli } from "../cli-contract";
import { shareNetKey } from "./register";

const HELP = `Usage: herdr-world share-net status [--json] [--local]
       herdr-world share-net install --yes [--json]
       herdr-world share-net install --local

Direct connections let two Worlds share without anything else installed:
World loads iroh's native library, which it never bundles. It downloads the
pinned release from the npm registry over HTTPS, checks its digests and
keeps it in World's data folder.

status   what World publishes: not available on this computer, not
         installed, installing, ready, or failed and why.
install  asks the running World to download it, recorded in its history;
         refused while sharing is off. Answers once the download has
         started; status shows how it ended.
--local  works on this computer's World data folder without the running
         World and records nothing (the installers use it).

HERDR_WORLD_IROH_LIB names a file to use instead; it must be the pinned one.`;

function parseArgs(args: string[]) {
  const { values, positionals } = parseCommandArgs(
    args,
    {
      json: { type: "boolean" },
      yes: { type: "boolean" },
      local: { type: "boolean" },
    },
    1,
  );
  const [action] = positionals;
  if (action !== "status" && action !== "install")
    throw new UsageError("choose status or install");
  return {
    command: `share-net ${action}`,
    params: action === "install" && values.yes ? { confirmed: true } : {},
    json: values.json as boolean,
  };
}

/** `--local`: the library over this computer's data folder, no service. */
async function local(args: string[], context: CliContext) {
  if (!args.includes("--local")) return undefined;
  const { command: action, json } = parseArgs(args);
  const { readServiceSetup, runtimeDataRoot } = await import(
    "../../cli/service-context"
  );
  const net = await import("../../share/net/library");
  // The data folder the installed service uses, as `herdr-world url` finds it.
  const setup = readServiceSetup(context.runtime);
  const root = setup.dataRoot ?? runtimeDataRoot(context.runtime, setup.env);
  const env = context.runtime.env;
  const library = net.systemDirectNetLibrary(root, env);
  const status = () =>
    net.publishedDirectNet(
      library.status(),
      net.directNetManual(
        context.runtime.platform,
        context.runtime.arch,
        net.detectLibc(context.runtime.platform),
        root,
      ),
    );
  let code = EXIT_OK;
  if (action === "share-net install") {
    const result = await library.install();
    // A computer with no build has nothing to install: not a failure.
    if (!result.ok && library.status().state !== "unsupported")
      code = EXIT_FAILURE;
  }
  const published = status();
  context.log(json ? JSON.stringify(published) : directNetLine(published));
  return code;
}

function human(result: unknown) {
  const value = result as PublishedDirectNet | ShareNetResult;
  if ("version" in value) return directNetLine(value);
  return value.detail ?? "World is installing direct connections.";
}

export const cli: readonly FeatureCli[] = [
  {
    command: {
      name: "share-net",
      summary:
        "direct connections for sharing: status, and install the library",
      actions: ["status", "install"],
      flags: ["--json", "--yes", "--local"],
      help: () => HELP,
      run: async (args, context) =>
        (await import("../../cli/world")).runWorldCommand(
          "share-net",
          args,
          context,
        ),
    },
    agent: { parse: parseArgs, local, human },
    handlers: {
      "share-net status": ({ get }) => get(shareNetKey).published(),
      "share-net install": async ({ get, actor }) => {
        const result = await get(shareNetKey).commands.submit(
          {
            id: `cli-${randomUUID()}`,
            entity: { kind: "share_net" },
            field: "install",
            value: "",
          },
          actor.label,
        );
        if (result.state === "refused")
          throw new CliError("refused", result.detail ?? "Refused.");
        if (result.state === "failed")
          throw new CliError("unavailable", result.detail ?? "Failed.");
        return result;
      },
    },
  },
];
