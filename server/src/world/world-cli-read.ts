import type { WorldCliDeps } from "./world-cli";
import { CliError, usage } from "./world-cli-errors";
import { worldLs, WORLD_CLI_CONTRACT_VERSION } from "./world-cli-ls";

/** Read one published object, optionally held at the caller's revision. */
export async function readWorldPublication(
  deps: WorldCliDeps,
  command: string,
  params: Record<string, unknown>,
) {
  switch (command) {
    case "ls": {
      if (params.wait_ms !== undefined && params.after === undefined)
        usage("--wait-ms requires --after REVISION");
      if (params.after !== undefined) {
        if (!Number.isSafeInteger(params.after) || Number(params.after) < 0)
          usage("--after needs a nonnegative revision");
        const ms =
          params.wait_ms === undefined ? 30_000 : Number(params.wait_ms);
        if (!Number.isFinite(ms) || ms < 0 || ms > 30_000)
          usage("--wait-ms must be between 0 and 30000");
        if (!deps.waitForRevision)
          throw new CliError("unavailable", "Revision waits are unavailable");
        const changed = await deps.waitForRevision(
          Number(params.after),
          ms,
          deps.signal,
        );
        if (!changed)
          return {
            contract_version: WORLD_CLI_CONTRACT_VERSION,
            revision: params.after,
            unchanged: true,
          };
      }
      return worldLs(await deps.snapshot());
    }
    case "board show": {
      const snapshot = await deps.snapshot();
      return snapshot.board
        ? {
            ...snapshot.board,
            world_revision: snapshot.revision,
            zones: {
              hosts: snapshot.host_grouping?.groups ?? [],
              groups: snapshot.groups?.views ?? [],
            },
          }
        : { unavailable: true, reason: "Board has not been published" };
    }
  }
}
