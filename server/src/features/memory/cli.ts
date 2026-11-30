import { MEMORY_ACTIONS } from "../../../../shared/memory";
import { parseCommandArgs, EXIT_OK } from "../../cli/command";
import type { FeatureCli, FeatureCliHandler } from "../cli-contract";
import { MEMORY_HELP, parseMemoryArgs } from "./cli-args";
import { runMemoryCli } from "./cli-handler";
import { memoryKey } from "./register";

export const cli: readonly FeatureCli[] = [
  {
    before: "group",
    endpointBefore: "group create",
    command: {
      name: "memory",
      summary: "inspect and explicitly manage harness memory on one connection",
      actions: [...MEMORY_ACTIONS, "demo"],
      flags: [
        "--json",
        "--connection",
        "--generation",
        "--workspace",
        "--agent",
        "--harness",
        "--source",
        "--path",
        "--file",
        "--revision",
        "--user-action",
        "--yes",
      ],
      help: () => MEMORY_HELP,
      run: async (args, context) =>
        (await import("../../cli/world")).runWorldCommand(
          "memory",
          args,
          context,
        ),
    },
    agent: {
      parse: parseMemoryArgs,
      async local(args, context) {
        if (args[0] !== "demo") return;
        parseCommandArgs(args.slice(1), { json: { type: "boolean" } }, 0);
        context.log(
          JSON.stringify(
            await (await import("../../memory/demo")).memoryDemo(),
          ),
        );
        return EXIT_OK;
      },
    },
    handlers: Object.fromEntries(
      MEMORY_ACTIONS.map((action) => [
        `memory ${action}`,
        (({ get, params, recheck }) =>
          runMemoryCli(
            (action, params, check) =>
              get(memoryKey).call(action, params, check),
            `memory ${action}`,
            params,
            recheck,
          )) satisfies FeatureCliHandler,
      ]),
    ),
  },
];
