import type { WorldCliDeps } from "./world-cli";
import {
  LEDGER_LIMITS,
  RESULT_STATUSES,
  type ResultStatus,
  type CliActor,
} from "./world-ledger";
import { refused, usage } from "./world-cli-errors";

/** Results are a World command; receiver and receipt work stays on the service. */
export async function handleWorldResults(
  deps: Pick<WorldCliDeps, "ledger" | "results" | "publishLedger">,
  command: "result" | "result ls",
  params: Record<string, unknown>,
  actor: CliActor,
  now: () => number,
  recheck: () => void,
  text: (value: unknown, what: string, max?: number) => string,
) {
  switch (command) {
    case "result": {
      const status = (params.status ?? "done") as ResultStatus;
      if (!RESULT_STATUSES.includes(status))
        usage(`status: one of ${RESULT_STATUSES.join(", ")}`);
      const pr =
        params.pr === undefined
          ? undefined
          : Number.isInteger(params.pr) && (params.pr as number) > 0
            ? (params.pr as number)
            : usage("--pr takes a pull request number");
      const id = await deps.ledger.nextId("r");
      const entry = {
        id,
        at: now(),
        actor,
        task: text(params.task, "--task", LEDGER_LIMITS.task),
        summary: text(params.summary, "the summary"),
        status,
        ...(pr ? { pr } : {}),
      };
      if (deps.results)
        return deps.results.record(
          entry,
          params.to === undefined ? undefined : text(params.to, "--to"),
          recheck,
        );
      if (params.to !== undefined)
        refused("Result receiver delivery is unavailable");
      deps.publishLedger(
        await deps.ledger.update((document) => document.results.push(entry)),
      );
      return entry;
    }
    case "result ls": {
      const task = typeof params.task === "string" ? params.task : "";
      if (deps.results)
        return deps.results.list(
          actor,
          task,
          params.owed === true,
          Array.isArray(params.received) &&
            params.received.every((id) => typeof id === "string")
            ? params.received
            : undefined,
          recheck,
        );
      if (params.owed) refused("Result receipt is unavailable");
      return deps.ledger
        .get()
        .results.filter((entry) => !task || entry.task === task);
    }
  }
}
