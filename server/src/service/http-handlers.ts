import { authTokenPrintCommand } from "../config/auth-token";
import type { DataPaths } from "../config/data-paths";
import type { ServerConfig } from "../config/server-config";
import { createAuthHandlers } from "../http/auth";
import { createSignIns } from "../http/sign-in";
import { signInFileStorage, signInSecretId } from "../http/sign-in-store";
import { createUpdateHandlers } from "../http/update";
import { runProcessWithCodeTimeout, shQuote } from "../utils/process-utils";
import type { Clock, Scheduler } from "./clock";
import {
  createNetworkAccess,
  type NetworkListeners,
} from "./network-listeners";

/** How often expired and idle devices are signed out while World runs. */
const SIGN_IN_SWEEP_MS = 60_000;

/** Configure the listener's authentication and update handlers for one service. */
export function createServiceHttpHandlers(
  config: ServerConfig,
  sessionSecret: string,
  scheduleProcessExit: () => void,
  signIn: {
    clock: Clock;
    scheduler: Scheduler;
    paths: Pick<DataPaths, "signIn">;
    log: (message: string) => void;
  },
) {
  const signIns = createSignIns({
    clock: signIn.clock,
    storage: signInFileStorage(signIn.paths.signIn),
    secretId: signInSecretId(sessionSecret),
    log: (entry) =>
      signIn.log(
        `sign-in ${entry.event} ${entry.reason}${entry.device ? ` (${entry.device})` : ""}${entry.address ? ` from ${entry.address}` : ""}`,
      ),
  });
  const auth = createAuthHandlers({
    authRequired: config.authRequired,
    password: config.password,
    pin: config.pin,
    sessionSecret,
    urlLoginToken: config.generatedAuthToken,
    tokenCommand:
      config.generatedAuthTokenPath &&
      authTokenPrintCommand(config.generatedAuthTokenPath),
    secureCookies: Boolean(config.tls),
    publicOrigin: config.publicOrigin,
    signIns,
    clock: signIn.clock,
  });
  const update = createUpdateHandlers({
    appVersion: config.appVersion,
    runProcessWithCodeTimeout,
    shQuote,
    scheduleProcessExit,
  });
  // Expired and idle devices are signed out on time, open sockets and all,
  // not only when they next make a request.
  let sweep = signIn.scheduler.schedule(function again() {
    signIns.sweep();
    sweep = signIn.scheduler.schedule(again, SIGN_IN_SWEEP_MS);
    sweep.unref?.();
  }, SIGN_IN_SWEEP_MS);
  sweep.unref?.();
  // The network switch's extra listeners, once the listener has made them;
  // they close with the service even when the main listener stays.
  let listeners: NetworkListeners | null = null;
  const network = {
    ready(made: NetworkListeners) {
      listeners = made;
    },
    stop() {
      sweep.cancel();
      listeners?.stop();
    },
    // "Let devices on my network connect" as a World setting.
    ...createNetworkAccess({ config, signIns, listeners: () => listeners }),
  };
  return { auth, signIns, network, update };
}
