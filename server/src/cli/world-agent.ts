import { parseCommandArgs, UsageError } from "./command";

type AgentBinResult = {
  agents: { target: string; done: boolean; reason?: string }[];
};

export function parseAgentBinArgs(args: string[]) {
  const [verb, ...tail] = args;
  if (verb !== "bin" && verb !== "unbin")
    throw new UsageError(
      "use `agent bin TARGET...` or `agent unbin TARGET...`",
    );
  const { values, positionals } = parseCommandArgs(
    tail,
    {
      force: { type: "boolean" },
      connection: { type: "string" },
      json: { type: "boolean" },
    },
    64,
  );
  if (!positionals.length) throw new UsageError("missing target");
  return {
    command: `agent ${verb}`,
    params: {
      ...(values.connection ? { connection: values.connection } : {}),
      targets: positionals,
      force: values.force === true,
    },
    json: values.json,
    plain: true,
  };
}

export const agentBinHuman = (result: unknown) =>
  (result as AgentBinResult).agents
    .map(
      (agent) =>
        `${agent.done ? "Done" : "Not done"}: ${agent.target}${agent.reason ? ` — ${agent.reason}` : ""}`,
    )
    .join("\n");

export const agentBinFailed = (result: unknown) =>
  (result as AgentBinResult).agents.some((agent) => !agent.done);
