import type { HelpEntry } from "../../help/helpEntry";

/** The Code view's help (web/src/help/helpEntry.ts): declared beside its code. */
export const CODE_HELP: readonly HelpEntry[] = [
  {
    id: "code.project",
    title: "Your VS Code in World",
    summary: "Open your project's VS Code beside its agents and terminals.",
    steps: [
      "Choose Code beside the views; on a phone, in the views menu.",
      "Pick a project in the bar at the top.",
      "Press Open (enable an IDE the first time), or Try again if it stopped.",
      "To open a file there, press Open in Code on it in Files or Changes; a room's menu and an agent's window ⋯ open their project.",
    ],
    place: "code",
    where: "Code, the project picker at the left of its top bar",
    control: "code.project",
    since: "0.4.0",
    picture: { scene: "code" },
  },
];
