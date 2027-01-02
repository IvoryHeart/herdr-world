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
const ONCE = "It works once, for 2 minutes.";

const waitFor = (scheduler: Scheduler, ms: number) =>
  new Promise<void>((resolve) => {
    scheduler.schedule(resolve, ms);
  });

async function call<T>(
  context: CliContext,
  command: string,
  params: Record<string, unknown> = {},
): Promise<T> {
  const reply = await httpTransport(context, SIGN_IN_CLI_PATH)(command, params);
  if (!reply.ok)
    throw new Error(
      /not reachable/.test(reply.error ?? "")
        ? "World isn't running. Start it with `herdr-world service restart`, then try again."
        : (reply.error ?? "World did not answer"),
    );
  return reply.result as T;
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

/** No screen here: the address and six digits to type on another device. */
async function printCode(context: CliContext): Promise<number> {
  const pairing = await call<Pairing>(context, "sign-in pair");
  const target = pairing.addresses[0];
  context.log("This computer has no screen to open a browser on.");
  context.log("");
  if (target) {
    context.log(`On your phone or computer, open  ${target.origin}`);
    context.log(`and type the code  ${spaced(pairing.code)}`);
  } else {
    const port = new URL(localOrigin(context)).port;
    context.log("World answers only on this computer. Forward its port:");
    context.log("");
    context.log(`  ssh -L ${port}:localhost:${port} <this computer>`);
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
  const origin = localOrigin(context);
  if (args.includes("--print")) {
    const { secret } = await call<{ secret: string }>(context, "sign-in open");
    context.log(oneTimeLink(origin, secret));
    return EXIT_OK;
  }
  if (!browserCommand(context, origin)) return printCode(context);
  const { secret } = await call<{ secret: string }>(context, "sign-in open");
  const link = oneTimeLink(origin, secret);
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
  const pairing = await call<Pairing>(context, "sign-in pair");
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
