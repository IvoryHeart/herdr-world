import { qrModules } from "../cli/qr";
import {
  browserUrlFor,
  deviceAddresses,
  isAnyHost,
  type ServerConfig,
} from "../config/server-config";
import type { NetworkListeners } from "../service/network-listeners";
import { isLoopbackAddress } from "../workspace/file-manager";
import type { WorldCliResponse } from "../world/world-cli";
import { readJsonBody } from "./json-body";
import {
  chosenPasswordProblem,
  SIGN_IN_HEADER,
  type SignInHow,
  type SignIns,
} from "./sign-in";
import { handleWorldCliEndpoint } from "./world-cli-endpoint";

/** Signed-in browsers: add a device, list devices, choose a password. */
export const SIGN_IN_PATH = "/api/sign-in";
/** The CLI on this computer: `herdr-world open` and `herdr-world pair`. */
export const SIGN_IN_CLI_PATH = "/api/sign-in/cli";
const MAX_BODY_BYTES = 16 * 1024;
const MAX_ADDRESSES = 4;
const NO_STORE = { "cache-control": "no-store" };

type ListenerAddress = Pick<ServerConfig, "host" | "tls" | "publicOrigin">;

/** `origin`'s page that spends `secret`. After `#`: never sent to a server. */
export function oneTimeLink(origin: string, secret: string): string {
  return `${origin}/login#k=${secret}`;
}

/**
 * What `--open` (or OPEN_BROWSER=1) opens at start: with sign-in required,
 * a one-time link like `herdr-world open` prints, never the recovery key in
 * the address.
 */
export function startupBrowserUrl(
  config: Pick<ServerConfig, "authRequired">,
  url: string,
  openLink: () => string,
): string {
  return config.authRequired ? oneTimeLink(url, openLink()) : url;
}

function originIsLoopback(origin: string): boolean {
  const host = new URL(origin).hostname.replace(/^\[|\]$/g, "");
  return host === "localhost" || isLoopbackAddress(host);
}

/**
 * Addresses another device can open this World at, best first: the one the
 * asking browser itself uses, the configured public one, then this
 * computer's network addresses World listens on.
 * @internal
 */
export function reachableOrigins(
  config: ListenerAddress,
  port: number,
  hosts: string[],
  asking?: string,
): string[] {
  const own = hosts.map((ip) => browserUrlFor(ip, port, Boolean(config.tls)));
  return [...new Set([asking, config.publicOrigin, ...own])]
    .filter((origin): origin is string => !!origin && !originIsLoopback(origin))
    .slice(0, MAX_ADDRESSES);
}

/** The origin the asking browser shows, from its own same-origin request. */
function askingOrigin(req: Request): string | undefined {
  const origin = req.headers.get("origin");
  return origin && origin !== "null" ? origin : undefined;
}

export function createSignInHttp(deps: {
  config: ListenerAddress & Pick<ServerConfig, "generatedAuthToken">;
  signIns: SignIns;
  network?: Pick<NetworkListeners, "offered" | "addresses" | "set">;
  addresses?: () => string[];
  /** Cookie headers of a new session for the browser that asked. */
  renew(req: Request, how: SignInHow): [string, string][];
}) {
  const { config, signIns } = deps;
  const addresses = deps.addresses ?? deviceAddresses;

  /** Where this World listens beyond this computer, now. */
  function listeningHosts(): string[] {
    if (isAnyHost(config.host)) return addresses();
    if (deps.network?.offered) return deps.network.addresses();
    return [config.host];
  }

  function pairing(port: number, asking?: string) {
    const origins = reachableOrigins(config, port, listeningHosts(), asking);
    const pair = signIns.startPairing();
    return {
      ...pair,
      addresses: origins.map((origin) => {
        const link = oneTimeLink(origin, pair.secret);
        return { origin, link, qr: qrModules(link) };
      }),
      // For another browser on this computer when nothing else can reach it.
      local: browserUrlFor("127.0.0.1", port, Boolean(config.tls)),
      // Whether Add a device offers "Let devices on my network connect";
      // without it, the host setting decides who can reach World.
      network_switch: Boolean(deps.network?.offered),
      host: config.host,
    };
  }

  return {
    /**
     * Apply the stored network switch; at start and after each change.
     * Returns the addresses now listening.
     */
    applyNetwork(): string[] {
      return deps.network?.set(signIns.network()) ?? [];
    },

    /** A signed-in, same-origin browser's request (admission already ran). */
    async handle(
      req: Request,
      url: URL,
      port: number,
      session: string | null,
    ): Promise<Response> {
      const json = (body: unknown, status = 200) =>
        Response.json(body, { status, headers: NO_STORE });
      // Every change needs the header, which a cross-site form cannot send
      // and a cross-site script cannot without a preflight never granted.
      if (
        req.method !== "GET" &&
        (req.headers.get(SIGN_IN_HEADER) !== "1" ||
          req.headers.get("sec-fetch-site") === "cross-site")
      )
        return json({ error: "forbidden" }, 403);
      const id = url.searchParams.get("id") ?? "";
      switch (`${req.method} ${url.pathname.slice(SIGN_IN_PATH.length)}`) {
        case "GET ":
          return json({
            password: config.generatedAuthToken
              ? signIns.hasPassword()
                ? "chosen"
                : "none"
              : "config",
            devices: signIns.list(session),
            history: signIns.history().slice(0, 50),
          });
        case "POST /pair":
          return json(pairing(port, askingOrigin(req)));
        case "GET /pair":
          return json(signIns.pairingState(id));
        case "DELETE /pair":
          signIns.cancelPairing(id);
          return json({ ok: true });
        case "DELETE /devices":
          return json({ ok: true, signed_out: signIns.remove(id, session) });
        case "PUT /password":
        case "DELETE /password": {
          if (!config.generatedAuthToken)
            return json(
              {
                error: "The password is set in World's service configuration.",
              },
              409,
            );
          let password: string | null = null;
          if (req.method === "PUT") {
            // An unreadable body is refused below as an empty password.
            const body = (await readJsonBody(req, MAX_BODY_BYTES).catch(
              () => null,
            )) as { password?: unknown } | null;
            const problem = chosenPasswordProblem(body?.password);
            if (problem) return json({ error: problem }, 400);
            password = body!.password as string;
          }
          // Every session ends, this browser's too; it gets a new one here,
          // so the person who changed it stays signed in.
          const how = await signIns.setPassword(password, session);
          return Response.json(
            { ok: true },
            {
              headers: [
                ["cache-control", "no-store"],
                ...deps.renew(req, how ?? (password ? "password" : "key")),
              ],
            },
          );
        }
        default:
          return json({ error: "not found" }, 404);
      }
    },

    /** Local command-line clients only, with the World CLI token. */
    cli(
      req: Request,
      peer: { address: string; port: number } | null,
      port: number,
      bearerAuth: (req: Request, ip: string) => true | Response | null,
    ): Promise<Response> {
      return handleWorldCliEndpoint(req, peer, {
        serverPort: port,
        bearerAuth,
        handle: async (body): Promise<WorldCliResponse> => {
          const { command, params } = (body ?? {}) as {
            command?: unknown;
            params?: { id?: unknown };
          };
          let result: unknown;
          if (command === "sign-in open")
            result = {
              ...signIns.openLink(),
              local: browserUrlFor("127.0.0.1", port, Boolean(config.tls)),
            };
          else if (command === "sign-in pair") result = pairing(port);
          else if (command === "sign-in pair status")
            result = signIns.pairingState(String(params?.id ?? ""));
          else return { ok: false, code: "usage", error: "unknown command" };
          return { ok: true, result } as WorldCliResponse;
        },
      });
    },
  };
}
