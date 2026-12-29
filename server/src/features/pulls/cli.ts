import { PULL_REQUEST_BAY_LABELS } from "../../../../shared/worldSources";
import { parseCommandArgs } from "../../cli/command";
import type { FeatureCli } from "../cli-contract";
import { type OpenPulls, pullsKey } from "./register";

const PULLS_HELP = `Usage: herdr-world pulls [--json]

List the open pull requests World reads from GitHub, by project, as the
Warehouse shows them: World's bay for each (Ready, Your review, Failing,
Waiting, Changes, Draft) and why. Read-only: it never changes GitHub, and
World asks GitHub no more often than its views do. "refreshing" means World is
still reading; run again shortly.`;

function pullsHuman(value: unknown) {
  const { github, projects, refreshing } = value as OpenPulls;
  const lines = projects.flatMap(({ repo, open, pulls }) => [
    `${repo}: ${open} open`,
    ...pulls.map(
      (pull) =>
        `  #${pull.number} ${pull.title}\n    ${PULL_REQUEST_BAY_LABELS[pull.bay]}: ${pull.why}`,
    ),
  ]);
  if (!lines.length)
    lines.push(
      github && github.state !== "connected"
        ? `GitHub: ${github.detail}`
        : "No open pull requests.",
    );
  return [...lines, ...(refreshing ? ["Still reading GitHub."] : [])].join(
    "\n",
  );
}

export const cli: readonly FeatureCli[] = [
  {
    before: "usage",
    endpointBefore: "history",
    command: {
      name: "pulls",
      summary: "list the open pull requests World reads, by project",
      flags: ["--json"],
      help: () => PULLS_HELP,
      run: async (args, context) =>
        (await import("../../cli/world")).runWorldCommand(
          "pulls",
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
        return { command: "pulls", params: {}, json: values.json as boolean };
      },
      human: pullsHuman,
    },
    handlers: { pulls: ({ get }) => get(pullsKey).open() },
  },
];
