import type { HelpEntry } from "../help/helpEntry";

/** Help for what works on every screen (web/src/help/helpEntry.ts). */
export const WORLD_HELP: readonly HelpEntry[] = [
  {
    id: "world.help",
    title: "What can I do here?",
    summary:
      "Every screen answers what you can do on it, with a picture and a Try button for each thing.",
    steps: [
      "Press ? beside the views, or open the views menu on a phone.",
      "Choose What can I do here?",
      "Press Try to see the control on screen.",
    ],
    place: "world",
    where: "Beside the views at the top; on a phone, the views button",
    control: "world.help",
    since: "0.3.7",
    picture: {
      scene: "town",
      press: ['[data-help-opens~="world.help"]'],
    },
    firstRun: 4,
  },
  {
    id: "world.command-box",
    title: "Find or act",
    summary:
      "One search finds agents, rooms and actions on every host and runtime, from every view.",
    steps: [
      "Press /, Ctrl+F or Ctrl+K (Cmd+K on Mac).",
      "Type a name, task or action.",
      "Press Enter to find it; Shift+Enter opens its terminal.",
    ],
    place: "world",
    where: "Beside the views at the top; on a phone, in the views menu",
    control: "world.command-box",
    since: "0.3.9",
    picture: { scene: "town", sizes: ["desktop"] },
  },
  {
    id: "world.phone-hosts",
    title: "Filter by host",
    summary: "The Hosts filter chooses which computers World shows.",
    steps: [
      "Open Hosts in the top bar or phone views menu.",
      "Tick the hosts to show.",
    ],
    place: "world",
    where: "On a phone, the views button in the bottom corner",
    control: "world.phone-hosts",
    since: "0.3.9",
    picture: {
      scene: "town",
      sizes: ["phone"],
      press: ['[data-help-opens~="world.phone-hosts"]'],
    },
  },
  {
    id: "world.spaces",
    title: "Switch core terminals in Spaces",
    summary: "Spaces opens terminals from Herdr TUI and herdr-core.",
    steps: [
      "Choose Spaces and select a host in the sidebar.",
      "Open a terminal and use its tabs to switch.",
    ],
    place: "world",
    where: "World views, Spaces",
    control: "world.spaces",
    since: "0.3.9",
    picture: { scene: "town", press: ['[data-help-opens~="world.spaces"]'] },
  },
  {
    id: "world.core-layout",
    title: "Share layouts with the Herdr app",
    summary: "Core rooms and tabs share their layout with the Herdr app.",
    steps: [
      "Open Hosts, then Manage connections.",
      "On a core connection, choose Publish legacy layout to import old rooms.",
    ],
    place: "world",
    where: "Hosts, Manage connections",
    control: "world.phone-hosts",
    since: "0.3.9",
    picture: {
      scene: "town",
      sizes: ["phone"],
      press: ['[data-help-opens~="world.phone-hosts"]'],
    },
  },
];
