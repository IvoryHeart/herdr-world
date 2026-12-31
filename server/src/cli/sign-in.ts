import { browserUrlFor, isAnyHost } from "../config/server-config";
import { oneTimeLink, SIGN_IN_CLI_PATH } from "../http/sign-in-http";
import { type Scheduler, systemScheduler } from "../service/clock";
import {
  type CliCommand,
  type CliContext,
  EXIT_FAILURE,
  EXIT_OK,
  parseCommandArgs,
  UsageError,
  wantsHelp,
} from "./command";
import { renderTerminalQr } from "./qr";
import { httpTransport, serviceEndpoint } from "./world";

/**
 * `herdr-world open` with no element, and `herdr-world pair`: sign in
 * without a token. Both ask the running service on this computer for
 * something that works once, for two minutes.
 */

type Pairing = {
  id: string;
  secret: string;
  code: string;
  expires_in: number;
  addresses: { origin: string; link: string }[];
  /** Absent from an older World, which always offered the switch. */
  network_switch?: boolean;
  host?: string;
};
type PairingState = { state: "waiting" | "used" | "expired"; device?: string };

/** Ports for tests: the browser opener and the wait between checks. */
export type SignInCliPorts = {
  launch?: (command: string[]) => Promise<boolean>;
  scheduler?: Scheduler;
};

const POLL_MS = 1_000;
const OPENER_GRACE_MS = 1_500;
/**
 * World takes 2–3 s to start, 8–10 s on a busy computer: right after an
 * install or a restart, wait this long before saying it isn't running.
 * @internal
 */
export const START_WAIT_MS = 30_000;
/**
 * A first answer slower than this means World is still starting.
 * @internal
 */
export const START_NOTICE_MS = 2_000;
const ONCE = "It works once, for 2 minutes.";
const NOT_RUNNING =
  "World isn't running: it did not answer within 30 seconds. Start it with `herdr-world service restart`, then try again.";

/** Wait `ms`, or less when `signal` ends first. */
const waitFor = (scheduler: Scheduler, ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = scheduler.schedule(done, ms);
    signal?.addEventListener("abort", done, { once: true });
    function done() {
      timer.cancel();
      signal?.removeEventListener("abort", done);
      resolve();
    }
  });

/** An error that a World still starting gives: not listening, or no CLI key. */
const startingError = (error: string | undefined) =>
  /not reachable|no World CLI token/.test(error ?? "");

/**
 * Ask the service on this computer. With a scheduler, a World that is still
 * starting (not listening yet, no CLI key written yet, or listening but not
 * answering yet) is waited for: START_WAIT_MS from the first request, request
 * time included, after which a request still in flight is cancelled. "Starting
 * World…" is said once on stderr, when a check fails or the first answer takes
 * longer than START_NOTICE_MS.
 */
async function call<T>(
  context: CliContext,
  command: string,
  params: Record<string, unknown> = {},
  scheduler?: Scheduler,
): Promise<T> {
  if (!scheduler) {
    const reply = await httpTransport(context, SIGN_IN_CLI_PATH)(
      command,
      params,
    );
    if (reply.ok) return reply.result as T;
    throw new Error(
      startingError(reply.error)
        ? NOT_RUNNING
        : (reply.error ?? "World did not answer"),
    );
  }
  const deadline = new AbortController();
  const timeUp = scheduler.schedule(() => deadline.abort(), START_WAIT_MS);
  let said = false;
  const sayStarting = () => {
    if (said) return;
    said = true;
    context.error("Starting World…");
  };
  const slow = scheduler.schedule(sayStarting, START_NOTICE_MS);
  try {
    for (;;) {
      const reply = await httpTransport(
        context,
        SIGN_IN_CLI_PATH,
        deadline.signal,
      )(command, params);
      if (reply.ok) return reply.result as T;
      if (deadline.signal.aborted) throw new Error(NOT_RUNNING);
      if (!startingError(reply.error))
        throw new Error(reply.error ?? "World did not answer");
      sayStarting();
      await waitFor(scheduler, POLL_MS, deadline.signal);
      if (deadline.signal.aborted) throw new Error(NOT_RUNNING);
    }
  } finally {
    timeUp.cancel();
    slow.cancel();
  }
}

/** This computer's own address, always the same host so the cookie is too. */
function localOrigin(context: CliContext): string {
  const { hostname, port, protocol } = new URL(serviceEndpoint(context).url);
  const tls = protocol === "https:";
  const host = hostname.replace(/^\[|\]$/g, "");
  return browserUrlFor(
    isAnyHost(host) ? "127.0.0.1" : host,
    Number(port || (tls ? 443 : 80)),
    tls,
  );
}

/**
 * The command that opens a browser here; null over SSH or with no screen.
 * @internal
 */
export function browserCommand(
  context: Pick<CliContext, "runtime">,
  url: string,
): string[] | null {
  const { platform, env } = context.runtime;
  if (env.SSH_CONNECTION || env.SSH_TTY) return null;
  if (platform === "darwin") return ["open", url];
  if (platform === "win32")
    return ["rundll32", "url.dll,FileProtocolHandler", url];
  return env.DISPLAY || env.WAYLAND_DISPLAY ? ["xdg-open", url] : null;
}

/** Whether these `open` arguments mean "sign me in", not "show an element". */
export function opensWorld(args: readonly string[]): boolean {
  return args.every((arg) => arg === "--print");
}

/**
 * Start the browser without waiting for it: some openers stay until the
 * browser closes. Only an opener that fails at once counts as a failure.
 */
async function launchBrowser(
  command: string[],
  scheduler: Scheduler,
): Promise<boolean> {
  try {
    const child = Bun.spawn(command, {
      stdin: "ignore",
      stdout: "ignore",
      stderr: "ignore",
    });
    child.unref();
    const code = await Promise.race([
      child.exited,
      waitFor(scheduler, OPENER_GRACE_MS).then(() => 0),
    ]);
    return code === 0;
  } catch {
    return false;
  }
}

function spaced(code: string): string {
  return `${code.slice(0, 3)} ${code.slice(3)}`;
}

const overSsh = (context: CliContext) =>
  Boolean(context.runtime.env.SSH_CONNECTION || context.runtime.env.SSH_TTY);

/** No screen here: the address and six digits to type on another device. */
async function printCode(
  context: CliContext,
  scheduler: Scheduler,
): Promise<number> {
  const pairing = await call<Pairing>(context, "sign-in pair", {}, scheduler);
  const target = pairing.addresses[0];
  const port = new URL(localOrigin(context)).port;
  const forward = `  ssh -L ${port}:localhost:${port} <this computer>`;
  context.log("This computer has no screen to open a browser on.");
  context.log("");
  if (target) {
    context.log(`On your phone or computer, open  ${target.origin}`);
    context.log(`and type the code  ${spaced(pairing.code)}`);
    // The address may be one a firewall or another network keeps out.
    if (overSsh(context)) {
      context.log("");
      context.log("Can't open it? On the computer you sign in from, run:");
      context.log("");
      context.log(forward);
      context.log("");
      context.log(`then open  http://localhost:${port}  and type the code.`);
    }
  } else {
    context.log("World answers only on this computer. Forward its port:");
    context.log("");
    context.log(forward);
    context.log("");
    context.log(`then open  http://localhost:${port}`);
    context.log(`and type the code  ${spaced(pairing.code)}`);
  }
  context.log("");
  context.log(`${ONCE} For a QR code, run herdr-world pair.`);
  return EXIT_OK;
}

export async function runOpenWorld(
  args: string[],
  context: CliContext,
  ports: SignInCliPorts = {},
): Promise<number> {
  const scheduler = ports.scheduler ?? systemScheduler;
  const launch =
    ports.launch ?? ((command) => launchBrowser(command, scheduler));
  // World's address is read after it answers: a World still starting may
  // not have written what the address and key are read from.
  if (!args.includes("--print") && !browserCommand(context, ""))
    return printCode(context, scheduler);
  const { secret } = await call<{ secret: string }>(
    context,
    "sign-in open",
    {},
    scheduler,
  );
  const link = oneTimeLink(localOrigin(context), secret);
  if (args.includes("--print")) {
    context.log(link);
    return EXIT_OK;
  }
  if (await launch(browserCommand(context, link)!)) {
    context.log("World is open in your browser.");
    return EXIT_OK;
  }
  context.log("No browser opened. Open this link on this computer:");
  context.log("");
  context.log(`  ${link}`);
  context.log("");
  context.log(ONCE);
  return EXIT_OK;
}

function pairHelp(): string {
  return `Sign in a phone or another computer.

Usage:
  herdr-world pair [--address <host>]

Shows a QR code to scan and a 6-digit code to type. Either works once, for
2 minutes.

  --address <host>   a name or IP the other device can reach, such as a
                     Tailscale name
`;
}

/**
 * `herdr-world pair`, with its scheduler and its own context.
 * @internal
 */
export async function runPair(
  args: string[],
  context: CliContext,
  ports: SignInCliPorts = {},
): Promise<number> {
  const scheduler = ports.scheduler ?? systemScheduler;
  const { values } = parseCommandArgs(args, { address: { type: "string" } });
  const address = values.address?.trim();
  if (values.address !== undefined && (!address || /[\s/?#@]/.test(address)))
    throw new UsageError("--address must be a host name or IP address");
  const pairing = await call<Pairing>(context, "sign-in pair", {}, scheduler);
  let target = pairing.addresses[0];
  if (address) {
    const base = new URL(localOrigin(context));
    base.hostname = address;
    target = {
      origin: base.origin,
      link: oneTimeLink(base.origin, pairing.secret),
    };
  }
  if (!target) {
    context.log("Other devices can't reach World yet: it answers only here.");
    context.log("");
    if (pairing.network_switch === false)
      context.log(
        `World listens only on ${pairing.host ?? "this computer"}, as its host setting (--host or HOST) says. To let devices on your network connect, start World with --host 0.0.0.0, or reach it through a proxy such as Tailscale Serve and run herdr-world pair --address <its name>.`,
      );
    else
      context.log(
        "In World, open Add a device and turn on Let devices on my network connect.",
      );
    context.log("");
    context.log(
      `For another browser on this computer, type the code ${spaced(pairing.code)}. ${ONCE}`,
    );
    return EXIT_OK;
  }
  context.log("Scan this with your phone's camera:");
  context.log("");
  context.log(renderTerminalQr(target.link));
  context.log("");
  context.log(
    `Or open ${target.origin} on it and type  ${spaced(pairing.code)}`,
  );
  context.log("");
  context.log(`${ONCE} Waiting…`);
  for (;;) {
    const state = await call<PairingState>(context, "sign-in pair status", {
      id: pairing.id,
    });
    if (state.state === "used") {
      context.log(`Signed in: ${state.device}.`);
      return EXIT_OK;
    }
    if (state.state === "expired") {
      context.log("The code has expired. Run herdr-world pair again.");
      return EXIT_FAILURE;
    }
    await waitFor(scheduler, POLL_MS);
  }
}

export const pairCommand: CliCommand = {
  name: "pair",
  summary: "sign in a phone or another computer with a QR or 6-digit code",
  flags: ["--address"],
  help: pairHelp,
  async run(args, context) {
    if (wantsHelp(args)) {
      context.log(pairHelp());
      return EXIT_OK;
    }
    return runPair(args, context);
  },
};
