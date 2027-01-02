import { authTokenVaultPath, rotateAuthToken } from "../config/auth-token";
import {
  readWorldCliToken,
  revokeSessionSecret,
  sessionSecretPath,
  sessionSecretVaultPath,
} from "../config/session-secret";
import { getLanIPs } from "../config/server-config";
import { VaultUnavailableError } from "../vault/vault";
import {
  type CliCommand,
  type CliContext,
  displayPath,
  EXIT_FAILURE,
  EXIT_OK,
  parseCommandArgs,
  printJson,
  UsageError,
  wantsHelp,
} from "./command";
import {
  accessUrls,
  generatedTokenPath,
  readServiceAccess,
  readServiceSetup,
  restartRunningService,
  runtimeDataRoot,
} from "./service-context";

function authHelp(): string {
  return `Inspect and rotate login credentials of the managed service.

Usage:
  herdr-world auth show [--reveal] [--json]
  herdr-world auth rotate [--no-restart]
  herdr-world auth revoke-sessions [--no-restart]

show             print the login method, where the token is kept and the PIN
                 state; the token is masked unless --reveal is given
rotate           replace the generated login token, which also signs out every
                 browser, then restart the running service and print new URLs
revoke-sessions  sign out every browser without changing the token or password

Both changes take effect when the server restarts. They restart a running
managed service unless --no-restart is given; restart foreground runs yourself.
Use \`herdr-world config set HERDR_WORLD_PASSWORD=- --restart\` to change a fixed password.
`;
}

function mask(token: string): string {
  return `${token.slice(0, 4)}...${token.slice(-4)}`;
}

function finish(context: CliContext, restart: boolean): number {
  return restartToApply(context, restart, "auth");
}

/** Restart a running managed service so a credential change applies. */
export function restartToApply(
  context: CliContext,
  restart: boolean,
  command: string,
): number {
  if (!restart) {
    context.log("Restart Herdr World to apply: `herdr-world service restart`.");
    return EXIT_OK;
  }
  let code: number | null;
  try {
    code = restartRunningService(context);
  } catch (error) {
    context.error(`herdr-world ${command}: ${(error as Error).message}`);
    return EXIT_FAILURE;
  }
  if (code === null) {
    context.log(
      "The managed service is not running; restart any foreground herdr-world process to apply.",
    );
    return EXIT_OK;
  }
  if (code === 0) context.log("Restarted the service.");
  return code;
}

export const authCommand: CliCommand = {
  name: "auth",
  summary: "show or rotate login credentials and sign out browsers",
  actions: ["show", "rotate", "revoke-sessions"],
  flags: ["--reveal", "--json", "--no-restart"],
  help: authHelp,
  async run(args, context) {
    const action = args[0];
    if (wantsHelp(args) || action === undefined) {
      context.log(authHelp());
      return EXIT_OK;
    }
    const rest = args.slice(1);
    const setup = readServiceSetup(context.runtime);
    const secretPath = sessionSecretPath(
      runtimeDataRoot(context.runtime, setup.env),
    );

    if (action === "show") {
      const access = readServiceAccess(setup);
      const { values } = parseCommandArgs(rest, {
        reveal: { type: "boolean" },
        json: { type: "boolean" },
      });
      const token =
        access.token && (values.reveal ? access.token : mask(access.token));
      // The signing secret is in World's vault (an older file is read too).
      let secretExists = false;
      let secretError: string | undefined;
      try {
        secretExists = readWorldCliToken(secretPath) !== null;
      } catch (error) {
        secretError = (error as Error).message;
      }
      if (values.json) {
        printJson(context, {
          method: access.auth,
          vault_path:
            access.auth === "token"
              ? authTokenVaultPath(access.tokenPath)
              : undefined,
          token: access.auth === "token" ? (token ?? null) : undefined,
          token_error: access.tokenError,
          pin_enabled: access.pinEnabled,
          session_secret_path: sessionSecretVaultPath(secretPath),
          session_secret_exists: secretExists,
          session_secret_error: secretError,
        });
        return EXIT_OK;
      }
      if (access.auth === "password") {
        context.log(
          "Login: fixed password (HERDR_WORLD_PASSWORD in the service config)",
        );
      } else {
        context.log("Login: generated token");
        context.log(
          `Kept in: World's vault, ${displayPath(authTokenVaultPath(access.tokenPath), context.runtime)}`,
        );
        context.log(
          `Token: ${
            access.tokenError
              ? `can't be read (${access.tokenError}); ${access.tokenInVault ? "see `herdr-world vault show`" : "run `herdr-world auth rotate`"}`
              : (token ?? "(not created yet)")
          }`,
        );
      }
      context.log(`PIN login: ${access.pinEnabled ? "enabled" : "disabled"}`);
      return EXIT_OK;
    }

    const { values } = parseCommandArgs(rest, {
      "no-restart": { type: "boolean" },
    });
    const restart = values["no-restart"] !== true;

    if (action === "rotate") {
      // A broken token file is reported, not thrown, so rotate can replace it.
      const access = readServiceAccess(setup);
      if (access.auth === "password") {
        context.error(
          "herdr-world auth: the service uses a fixed password, not a generated token.",
        );
        context.error(
          "Change it with `herdr-world config set HERDR_WORLD_PASSWORD=- --restart`.",
        );
        return EXIT_FAILURE;
      }
      // The server reads the current location and migrates only when it is absent.
      const tokenPath = generatedTokenPath(setup);
      const token = rotateAuthToken(tokenPath);
      context.log(
        `Rotated the login token in World's vault, ${displayPath(authTokenVaultPath(tokenPath), context.runtime)}.`,
      );
      context.log(
        "Every signed-in browser must sign in again with the new URL.",
      );
      if (access.pinEnabled)
        context.log("PIN login stays enabled with the same PIN.");
      const code = finish(context, restart);
      const urls = accessUrls({ ...access, token, tokenPath }, getLanIPs);
      context.log(`Open: ${urls.local}`);
      for (const url of urls.lan) context.log(`LAN: ${url}`);
      return code;
    }

    if (action === "revoke-sessions") {
      let removed: boolean;
      try {
        removed = revokeSessionSecret(secretPath);
      } catch (error) {
        if (!(error instanceof VaultUnavailableError)) throw error;
        // Its old key would come back with the vault, and every browser with it.
        context.error(
          `herdr-world auth: no browser was signed out. ${error.message}`,
        );
        context.error(
          "Sign every browser out once World can open its vault again (see `herdr-world vault show`).",
        );
        return EXIT_FAILURE;
      }
      context.log(
        removed
          ? "Discarded the session signing secret; every browser must sign in again."
          : "No session signing secret exists yet; there are no sessions to revoke.",
      );
      return removed ? finish(context, restart) : EXIT_OK;
    }

    throw new UsageError(`unknown auth action: ${action}`);
  },
};
