import { worldVault } from "../vault/vault";
import { restartToApply } from "./auth";
import {
  type CliCommand,
  displayPath,
  EXIT_FAILURE,
  EXIT_OK,
  parseCommandArgs,
  printJson,
  UsageError,
  wantsHelp,
} from "./command";
import { readServiceSetup, runtimeDataRoot } from "./service-context";

function vaultHelp(): string {
  return `Show World's vault, or set aside one World can't open.

Usage:
  herdr-world vault show [--json]
  herdr-world vault reset [--no-restart]

show   print where the vault's key is kept, whether World can open it and the
       names of the secrets it holds; never their values
reset  only when World can't open its vault (a damaged file, or its key is
       missing or different): keep it as vault.unreadable-<n>.json (with its
       vault.key) and let World start a new, empty vault, then restart the
       running service. Its secrets are not read; enter them again.

World never replaces a vault it can't open on its own: putting the right key
back and restarting World brings every secret back.
`;
}

export const vaultCommand: CliCommand = {
  name: "vault",
  summary: "show World's vault or set aside one it can't open",
  actions: ["show", "reset"],
  flags: ["--json", "--no-restart"],
  help: vaultHelp,
  async run(args, context) {
    const action = args[0];
    if (wantsHelp(args) || action === undefined) {
      context.log(vaultHelp());
      return EXIT_OK;
    }
    const setup = readServiceSetup(context.runtime);
    const root = runtimeDataRoot(context.runtime, setup.env);
    const vault = worldVault(root);

    if (action === "show") {
      const { values } = parseCommandArgs(args.slice(1), {
        json: { type: "boolean" },
      });
      const status = vault.status();
      if (values.json) {
        printJson(context, status);
        return EXIT_OK;
      }
      context.log(`Vault: ${status.label}, ${status.state ?? "open"}`);
      context.log(status.detail);
      context.log(
        `Secrets: ${status.secrets.map((secret) => secret.label).join(", ") || "none"}`,
      );
      return status.state === "unreadable" ? EXIT_FAILURE : EXIT_OK;
    }

    if (action === "reset") {
      const { values } = parseCommandArgs(args.slice(1), {
        "no-restart": { type: "boolean" },
      });
      const kept = vault.reset();
      if (!kept) {
        context.error(
          `herdr-world vault: World can open its vault (${vault.status().state ?? "open"}); nothing was set aside.`,
        );
        return EXIT_FAILURE;
      }
      context.log(
        `Set World's vault aside in ${displayPath(root, context.runtime)}: ${kept.join(", ")}.`,
      );
      context.log(
        "World starts a new vault: it makes a new sign-in recovery key, every browser signs in again, and integration tokens must be entered again.",
      );
      return restartToApply(context, values["no-restart"] !== true, "vault");
    }

    throw new UsageError(`unknown vault action: ${action}`);
  },
};
