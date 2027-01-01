import { isAbsolute, resolve } from "node:path";
import { parseCommandArgs, UsageError } from "../../cli/command";
import {
  WORLD_OPEN_KIND_NAMES,
  WORLD_OPEN_KINDS,
  WORLD_OPEN_SHOWS,
  type WorldOpenTarget,
} from "../../../../shared/worldOpen";
import type { FeatureCli } from "../cli-contract";
import { terminalAttach, type TerminalAttach } from "./attach";
import { openKey } from "./register";
import { openRequest, resolveOpen } from "./resolve";

const OPEN_HELP = `Usage: herdr-world open [--print]
       herdr-world open <kind> <id> [--chat|--terminal|--files] [--all] [--print]
  [--connection ID] [--json]
       herdr-world open file PATH[:LINE] --code [--connection ID] [--all] [--print] [--json]

With no kind: open World in this computer's browser, signed in. With no
screen (over SSH), it prints World's address and a 6-digit code to type on
another device. --print prints the link instead. Each works once, for 2
minutes. For a phone or another computer, use herdr-world pair.

With a kind and id, for agents:

Show the owner one part of World: World resolves the id, then opens the
element in the World browser page the owner used last (--all: every open
page), in that view's own form, where choosing it in search lands. It also
prints a link that does the same; --print prints only the link. open never
changes anything. A caller World cannot verify opens nothing and gets the link.

open doc <path> shows a document an agent wrote in a window beside the view
(full screen on a phone): Markdown with its pictures, HTML, an image or a PDF
rendered, any other text as it is; it follows the file as it changes. A
relative path is taken from this folder. World shows only documents in a
room's folder or an agent's working folder, never a whole disk or home folder.
With --json, any caller also gets the element, and for a Herdr TUI agent
"attach": the program that shows its terminal inside another terminal, and
whether it runs on World's computer.

open file --code opens the file in the Code view, at that line, in the
project whose folder holds it on the host (the caller's own host first). A
workbench already open keeps its editors and unsaved edits.

Kinds:
${WORLD_OPEN_KIND_NAMES.map((kind) => `  ${kind.padEnd(9)}${WORLD_OPEN_KINDS[kind].summary}\n           id: ${WORLD_OPEN_KINDS[kind].ids}`).join("\n")}

Not found exits 4; an ambiguous id (its matches listed) or an offline host
exits 3; a malformed command exits 2.`;

function parseOpenArgs(args: string[]) {
  const { values, positionals } = parseCommandArgs(
    args,
    {
      json: { type: "boolean" },
      connection: { type: "string" },
      chat: { type: "boolean" },
      terminal: { type: "boolean" },
      files: { type: "boolean" },
      all: { type: "boolean" },
      print: { type: "boolean" },
      code: { type: "boolean" },
    },
    2,
  );
  const [kind, ...rest] = positionals;
  const shows = WORLD_OPEN_SHOWS.filter((show) => values[show]);
  if (shows.length > 1)
    throw new UsageError("choose one of --chat, --terminal and --files");
  if (values.all && values.print)
    throw new UsageError("--print only prints the link; drop --all");
  const id = rest.join(" ").trim();
  const params: Record<string, unknown> = {
    kind: kind ?? "",
    // A file's or document's path is the caller's: relative to the folder it
    // runs in.
    id:
      (kind === "file" || kind === "doc") && id && !isAbsolute(id)
        ? resolve(id)
        : id,
    ...(values.code ? { code: true } : {}),
    ...(shows[0] ? { show: shows[0] } : {}),
    ...(values.connection !== undefined
      ? { connection_id: values.connection }
      : {}),
    ...(values.all ? { all: true } : {}),
    ...(values.print ? { print: true } : {}),
  };
  try {
    openRequest(params);
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
  return {
    command: "open",
    params,
    json: values.json as boolean,
    // --print prints the bare link, wherever its output goes.
    ...(values.print && !values.json ? { plain: true } : {}),
  };
}

export type OpenResult = {
  target: WorldOpenTarget;
  link: string;
  /** The same link for other devices on the network; none when World listens here only. */
  network_links: string[];
  /** Browser pages it opened in; 0 with --print or for an unverified caller. */
  opened: number;
  /** World browser pages open. */
  pages: number;
  /** An agent on the Herdr TUI: what shows its terminal in another terminal. */
  attach?: TerminalAttach;
  print_only?: "requested" | "unverified caller";
};

const pagesWord = ({ opened, pages }: OpenResult) =>
  opened === pages
    ? pages === 1
      ? "the World page"
      : `all ${pages} World pages`
    : opened === 1
      ? `the World page used last (${pages} open)`
      : `${opened} of ${pages} World pages`;

function openHuman(result: unknown) {
  const open = result as OpenResult;
  if (open.print_only === "requested") return open.link;
  const what = `${open.target.kind} ${open.target.label}`;
  const first =
    open.print_only === "unverified caller"
      ? `World could not verify the caller, so it did not open ${what}; the owner can open this link:`
      : open.opened
        ? `Opened ${what} in ${pagesWord(open)}. Link:`
        : `No World page is open, so nothing opened; the owner can open ${what} with this link:`;
  return `${first}\n${open.link}`;
}

export const cli: readonly FeatureCli[] = [
  {
    before: "whoami",
    endpointBefore: "history",
    command: {
      name: "open",
      summary: "open World in your browser, signed in; agents: show one part",
      flags: [
        "--json",
        "--connection",
        "--chat",
        "--terminal",
        "--files",
        "--all",
        "--print",
        "--code",
      ],
      help: () => OPEN_HELP,
      run: async (args, context) => {
        const { opensWorld, runOpenWorld } = await import("../../cli/sign-in");
        return opensWorld(args)
          ? runOpenWorld(args, context)
          : (await import("../../cli/world")).runWorldCommand(
              "open",
              args,
              context,
            );
      },
    },
    agent: { parse: parseOpenArgs, human: openHuman },
    handlers: {
      open: async ({ params, actor, get }): Promise<OpenResult> => {
        const open = get(openKey);
        const target = await resolveOpen(
          openRequest(params),
          actor,
          open.sources,
        );
        const link = open.link(target);
        // Loaded here: the storage worker loads features, not the service.
        const { findHerdrBinary } = await import("../../herdr/bootstrap");
        const attach = terminalAttach(target, open.profile(target), {
          platform: process.platform,
          herdr: findHerdrBinary() ?? "herdr",
        });
        const printOnly =
          params.print === true
            ? "requested"
            : actor.verified
              ? null
              : "unverified caller";
        const delivered = printOnly
          ? { sessions: 0, of: open.pages() }
          : open.deliver(target, params.all === true);
        return {
          target,
          link,
          network_links: open.networkLinks(target),
          opened: delivered.sessions,
          pages: delivered.of,
          ...(attach ? { attach } : {}),
          ...(printOnly ? { print_only: printOnly } : {}),
        };
      },
    },
  },
];
