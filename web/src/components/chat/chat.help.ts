import type { HelpEntry } from "../../help/helpEntry";

/** Chat's help (web/src/help/helpEntry.ts): declared beside Chat's code. */
export const CHAT_HELP: readonly HelpEntry[] = [
  {
    id: "chat.composer",
    title: "Talk to an agent",
    summary: "Chat opens immediately and shows conversations on both runtimes.",
    steps: [
      "Open an agent and type a message.",
      "Use Timeline or Session beside Refresh for details.",
      "Click file links to open them in Files.",
    ],
    place: "chat",
    where: "Chat, the box at the bottom of an agent's window",
    control: "chat.composer",
    since: "0.3.9",
    picture: { scene: "chat" },
    firstRun: 3,
  },
  {
    id: "chat.speak",
    title: "Hear a reply",
    summary: "World reads an agent's reply aloud with your browser's voice.",
    steps: [
      "Point at a reply from the agent.",
      "Press the speaker beside Copy; press it again to stop.",
    ],
    place: "chat",
    where: "Chat, beside each reply's Copy button",
    control: "chat.speak",
    since: "0.3.0",
    picture: { scene: "chat" },
  },
];
