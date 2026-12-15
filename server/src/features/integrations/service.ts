import type { CliRuntime } from "../../cli/command";
import {
  type HarnessTokenHarness,
  harnessToken,
} from "../../integrations/harness-tokens";
import { withIntegrations } from "../../integrations/http";
import { fileVault } from "../../integrations/vault";
import { tailscaleIdentity } from "../../share/identity/tailscale";
import { runProcessWithCodeTimeout } from "../../utils/process-utils";
import type { FeatureRpcHandler } from "../contract";
import { handleWorldIntegrationRpc } from "./rpc";

/**
 * This computer's container engines and network identity, which the
 * Integrations list probes with real processes; a test service gives quiet
 * ones (`server/src/service/testing/services.ts`).
 */
export type LocalProbes = {
  engineRun: NonNullable<Parameters<typeof withIntegrations>[1]["engineRun"]>;
  identity: NonNullable<Parameters<typeof withIntegrations>[1]["identity"]>;
};

/** `createIntegrations` with these probes in place of the real ones. */
export const integrationsWith = (
  probes?: LocalProbes,
): typeof createIntegrations =>
  probes
    ? (sources, owners, runtime) =>
        createIntegrations(sources, { ...owners, ...probes }, runtime)
    : createIntegrations;

/** Keep installer dependencies outside the storage worker's feature discovery. */
export function createIntegrations(
  sources: Parameters<typeof withIntegrations>[0],
  owners: Parameters<typeof withIntegrations>[1],
  runtime?: () => CliRuntime,
) {
  const vault = fileVault(owners.vaultPath);
  return {
    http: withIntegrations(sources, {
      engineRun: (argv, timeoutMs) =>
        runProcessWithCodeTimeout(argv, timeoutMs),
      identity: tailscaleIdentity(),
      ...owners,
      vault,
    }),
    /** For the service only (a run's model calls); never routed. */
    harnessToken: (harness: HarnessTokenHarness) =>
      harnessToken(vault, harness),
    rpc: (rpc: Parameters<FeatureRpcHandler>[0]) =>
      handleWorldIntegrationRpc(rpc, runtime),
  };
}
