import { existsSync } from "node:fs";
import { WORLD_INTEGRATIONS_PATH } from "../../../shared/integrations";
import { type CliRuntime, currentRuntime } from "../cli/command";
import { worldIntegrationStatus } from "../cli/integration";
import { integrationPaths, WORLD_HARNESSES } from "../cli/integration-paths";
import type { ConnectionProfileService } from "../connections/profile-service";
import {
  type ContainerEngineProbe,
  type EngineRun,
  probeContainerEngines,
} from "../containers/engines";
import { createSourcesHttpHandler } from "../sources/http";
import type { SourcesService } from "../sources/service";
import type { OfficeObservabilityService } from "../world/observability";
import {
  type HarnessInput,
  type IntegrationsInputs,
  integrationsSnapshot,
  type RuntimeInput,
} from "./registry";
import {
  HarnessTokenError,
  harnessTokenStatus,
  isHarnessTokenHarness,
  setHarnessToken,
} from "./harness-tokens";
import { fileVault, type Vault } from "./vault";
import { admitVerb, checkVerbResult, VerbRefusal } from "../verbs/admission";
import { registeredVerb } from "../verbs/registry";

const WORLD_HARNESS_TOKEN_PATH = `${WORLD_INTEGRATIONS_PATH}/harness-token`;
const MAX_TOKEN_BODY_BYTES = 4 * 1024;

type Profiles = Pick<
  // biome-ignore lint/suspicious/noExplicitAny: any runtime type lists alike.
  ConnectionProfileService<any>,
  "list" | "coreList"
> &
  Partial<Pick<ConnectionProfileService, "hosts">>;

/** The registry's inputs from the service's existing owners. */
export function serviceIntegrationsInputs(args: {
  profiles: Profiles;
  sources: Pick<SourcesService, "snapshot">;
  metrics: Pick<OfficeObservabilityService, "configuration">;
  /** Where harness configuration lives; the service user's by default. */
  runtime?: () => CliRuntime;
  vault: Pick<Vault, "status">;
  /** Runs an engine probe's fixed argv; absent, no engines are listed. */
  engineRun?: EngineRun;
  now: () => number;
}): IntegrationsInputs {
  const engineRun = args.engineRun;
  return {
    ...(engineRun
      ? {
          containers: cachedProbes(
            () => probeContainerEngines(engineRun),
            args.now,
          ),
        }
      : {}),
    ...(args.profiles.hosts
      ? { hosts: () => args.profiles.hosts!.integrations() }
      : {}),
    runtimes: () => [
      ...args.profiles.list().map(
        (item): RuntimeInput => ({
          id: item.id,
          label: item.label,
          runtime: "herdr",
          state: item.state,
          generation: item.generation,
          transport: item.type === "ssh" ? "ssh" : "local",
          ...(item.type === "ssh"
            ? { sshDestination: item.ssh_destination }
            : {}),
          readOnly: item.read_only,
          ...(item.error ? { error: item.error.message } : {}),
        }),
      ),
      ...args.profiles.coreList().map(
        (item): RuntimeInput => ({
          id: item.id,
          label: item.label,
          runtime: "herdr-core",
          state: item.state,
          generation: item.generation,
          transport: item.type,
          ...(item.type === "ssh" && item.ssh_destination
            ? { sshDestination: item.ssh_destination }
            : {}),
          readOnly: item.read_only,
          ...(item.error ? { error: item.error.message } : {}),
        }),
      ),
    ],
    sources: async () => (await args.sources.snapshot()).sources,
    metrics: () => args.metrics.configuration(),
    harnesses: () => {
      const runtime = (args.runtime ?? currentRuntime)();
      return WORLD_HARNESSES.map((harness): HarnessInput => {
        const config = integrationPaths(harness, runtime)?.config;
        return {
          skill: worldIntegrationStatus(harness, runtime),
          detected: config ? existsSync(config) : false,
        };
      });
    },
    vault: () => args.vault.status(),
    now: args.now,
  };
}

const ENGINE_PROBE_TTL_MS = 30_000;

/**
 * Engine probes run processes, so Integrations reuses one result for
 * `ENGINE_PROBE_TTL_MS` and shares a probe already under way.
 */
function cachedProbes(
  probe: () => Promise<ContainerEngineProbe[]>,
  now: () => number,
): () => Promise<ContainerEngineProbe[]> {
  let last: { at: number; result: Promise<ContainerEngineProbe[]> } | null =
    null;
  return () => {
    const at = now();
    if (last && at - last.at < ENGINE_PROBE_TTL_MS) return last.result;
    const result = probe();
    last = { at, result };
    result.catch(() => {
      if (last?.result === result) last = null;
    });
    return result;
  };
}

/** `GET /api/world/integrations`: the read-only registry. */
export function createIntegrationsHttpHandler(inputs: IntegrationsInputs) {
  return async (request: Request, pathname: string) => {
    if (pathname !== WORLD_INTEGRATIONS_PATH) return null;
    if (request.method !== "GET")
      return new Response("method not allowed", {
        status: 405,
        headers: { allow: "GET" },
      });
    return Response.json(await integrationsSnapshot(inputs), {
      headers: { "cache-control": "no-store" },
    });
  };
}

/**
 * `GET|PUT /api/world/integrations/harness-token/<harness>`: a person's token
 * for shared runs. PUT takes `{token: string|null, kind?: "oauth"|"api_key"}`
 * (null clears) and, like GET, answers only `{harness, set, kind?}`; the value
 * is write-only. Browser only.
 */
/** @internal */
export function createHarnessTokenHttpHandler(
  vault: Pick<Vault, "get" | "set">,
) {
  const json = (body: unknown, status = 200) =>
    Response.json(body, {
      status,
      headers: { "cache-control": "no-store" },
    });
  return async (request: Request, pathname: string) => {
    if (!pathname.startsWith(`${WORLD_HARNESS_TOKEN_PATH}/`)) return null;
    const harness = pathname.slice(WORLD_HARNESS_TOKEN_PATH.length + 1);
    if (!isHarnessTokenHarness(harness))
      return json({ error: "No shared-run token for that harness" }, 404);
    if (request.method === "GET")
      return json(harnessTokenStatus(vault, harness));
    if (request.method !== "PUT")
      return new Response("method not allowed", {
        status: 405,
        headers: { allow: "GET, PUT" },
      });
    let body: Record<string, unknown>;
    try {
      const text = await request.text();
      if (text.length > MAX_TOKEN_BODY_BYTES) throw new Error("too large");
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
        throw new Error("not an object");
      body = parsed;
    } catch {
      return json({ error: "Send a JSON object" }, 400);
    }
    const clearing = body.token === null || body.token === undefined;
    try {
      const declaration = registeredVerb(
        "source",
        clearing ? "harness-token.clear" : "harness-token.set",
      );
      admitVerb(
        declaration,
        { harness, ...body },
        {
          actor: "browser",
          authorized: () => !request.signal.aborted,
          capabilities: () => new Set(["world"]),
          preconditions: () => true,
        },
      );
      const result = setHarnessToken(vault, harness, body.token, body.kind);
      checkVerbResult(declaration, result);
      return json(result);
    } catch (cause) {
      if (cause instanceof VerbRefusal)
        return json({ error: "The token request is not valid" }, 400);
      return cause instanceof HarnessTokenError
        ? json({ error: cause.message }, 400)
        : json({ error: "Could not save the token" }, 500);
    }
  };
}

/**
 * The service's `/api/world` sources handler with the read-only registry
 * ahead of it. Each registry row acts through its owner's existing route.
 */
export function withIntegrations(
  sources: SourcesService,
  owners: {
    profiles: Profiles;
    metrics: Pick<OfficeObservabilityService, "configuration">;
    vaultPath: string;
    /** Runs container engine probes; absent, no engines are listed. */
    engineRun?: EngineRun;
    now: () => number;
    vault?: Vault;
  },
) {
  const next = createSourcesHttpHandler(sources);
  const vault = owners.vault ?? fileVault(owners.vaultPath);
  const integrations = createIntegrationsHttpHandler(
    serviceIntegrationsInputs({
      ...owners,
      sources,
      vault,
    }),
  );
  const harnessTokens = createHarnessTokenHttpHandler(vault);
  return async (request: Request, pathname: string) =>
    (await harnessTokens(request, pathname)) ??
    (await integrations(request, pathname)) ??
    next(request, pathname);
}
