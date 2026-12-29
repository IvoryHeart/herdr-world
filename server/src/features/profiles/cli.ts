import { harnessName } from "../../../../shared/harnessLabels";
import { parseCommandArgs } from "../../cli/command";
import type { FeatureCli } from "../cli-contract";
import { profilesKey, type SavedAgent } from "./register";

const PROFILES_HELP = `Usage: herdr-world profiles [--json]

List the saved agents, the University's diplomas: each one's name, harness,
model, effort, skills and look. Read-only. Roles and briefs stay in World.`;

const profilesHuman = (value: unknown) =>
  (value as { profiles: SavedAgent[] }).profiles
    .map((one) =>
      [
        `${one.name}: ${harnessName(one.harness)}`,
        one.model,
        one.effort,
        one.skills.length ? `skills ${one.skills.join(", ")}` : "",
      ]
        .filter(Boolean)
        .join(", "),
    )
    .join("\n") || "No saved agents.";

export const cli: readonly FeatureCli[] = [
  {
    before: "usage",
    endpointBefore: "history",
    command: {
      name: "profiles",
      summary: "list the saved agents World launches from",
      flags: ["--json"],
      help: () => PROFILES_HELP,
      run: async (args, context) =>
        (await import("../../cli/world")).runWorldCommand(
          "profiles",
          args,
          context,
        ),
    },
    agent: {
      parse(args) {
        const { values } = parseCommandArgs(
          args,
          { json: { type: "boolean" } },
          0,
        );
        return {
          command: "profiles",
          params: {},
          json: values.json as boolean,
        };
      },
      human: profilesHuman,
    },
    handlers: {
      profiles: ({ get }) => ({ profiles: get(profilesKey).saved() }),
    },
  },
];
