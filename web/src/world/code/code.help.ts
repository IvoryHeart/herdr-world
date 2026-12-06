import type { HelpEntry } from "../../help/helpEntry";

/** The Code view's help (web/src/help/helpEntry.ts): declared beside its code. */
export const CODE_HELP: readonly HelpEntry[] = [
  {
    id: "code.project",
    title: "Your VS Code in World",
    summary: "Open your project’s VS Code beside its agents and terminals.",
    steps: [
      "Choose Code beside the views; on a phone, in the views menu.",
      "Pick a project in the bar at the top.",
      "Press Open, or Try again if the IDE server has stopped.",
    ],
    place: "code",
    where: "Code, the project picker at the left of its top bar",
    control: "code.project",
    since: "0.3.9",
    picture: { scene: "code" },
  },
];
