import { realpathSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { parseCommandArgs, UsageError } from "../../cli/command";
import {
  SHARE_CAPTION_LIMIT,
  SHARE_FILES_LIMIT,
  shareSizeText,
} from "../../../../shared/worldShares";
import { CliError } from "../../world/world-cli-errors";
import type { FeatureCli, FeatureCliHandler } from "../cli-contract";
import { sharesKey, type ShareListEntry, type ShareResult } from "./register";
import { ShareRefusal } from "./store";

const SHARE_HELP = `Usage: herdr-world share FILE... [--caption TEXT] [--json]
       herdr-world share ls [--json]

Show the owner files in your conversation in World's Chat: screenshots,
reports, exports. World copies each named file (at most ${SHARE_FILES_LIMIT}) into its upload
store, with the same size limit and expiry as answer attachments, and Chat
shows it: pictures inline, HTML and PDF in a viewer, anything else as a
download. The copy expires; the file itself is never changed or removed.

Only the files you name are copied: no folders and no symbolic links (name
the file a link points to). A linked folder in the path is resolved here,
where you run the command, as the system would read the path; World then
opens the result without following any link. World must see this command run in an agent's
terminal on the computer World runs on; an agent on another computer cannot
share files yet. To share a file named "ls", write ./ls.

  --caption TEXT  one line shown with the files (at most ${SHARE_CAPTION_LIMIT} characters)
  share ls        the files you shared, newest first, and whether each expired

A refusal exits 3; a malformed command exits 2.`;

/**
 * The absolute path the agent names: its folder as the system resolves it
 * (a temporary folder is often reached through a link, and `link/..` is
 * the link's parent, as any program reading the path would find) and the
 * file's own name as written, so a file that is itself a link is still
 * refused. Nothing is tidied by text first: that could name another file.
 */
function namedPath(path: string, cwd = process.cwd()) {
  const written = path.startsWith("/") ? path : `${cwd}/${path}`;
  const name = basename(written);
  if (
    written.endsWith("/") ||
    name === "." ||
    name === ".." ||
    path.includes("\0")
  )
    throw new UsageError(`${JSON.stringify(path)}: name a file, not a folder`);
  try {
    return join(realpathSync.native(dirname(written)), name);
  } catch {
    // World refuses it, naming what was written.
    return written;
  }
}

function parseShareArgs(args: string[]) {
  if (args[0] === "ls") {
    const { values } = parseCommandArgs(
      args.slice(1),
      { json: { type: "boolean" } },
      0,
    );
    return { command: "share ls", params: {}, json: values.json as boolean };
  }
  const { values, positionals } = parseCommandArgs(
    args,
    { json: { type: "boolean" }, caption: { type: "string" } },
    SHARE_FILES_LIMIT,
  );
  if (!positionals.length)
    throw new UsageError("name the files to share: herdr-world share FILE...");
  const caption = values.caption as string | undefined;
  if (caption !== undefined && caption.length > SHARE_CAPTION_LIMIT)
    throw new UsageError(
      `the caption is longer than ${SHARE_CAPTION_LIMIT} characters`,
    );
  return {
    command: "share",
    // Resolved here, in the agent's own folder: World reads only these paths.
    params: {
      paths: positionals.map((path) => namedPath(path)),
      ...(caption !== undefined ? { caption } : {}),
    },
    json: values.json as boolean,
  };
}

const expiresIn = (ms: number) => {
  const hours = Math.round(ms / 3_600_000);
  return hours >= 1
    ? `${hours} hour${hours === 1 ? "" : "s"}`
    : `${Math.max(1, Math.round(ms / 60_000))} minutes`;
};

function shareHuman(result: unknown) {
  const { shares } = result as ShareResult;
  const first = shares[0];
  const lines = shares.map(
    (share) =>
      `  ${share.name}  ${share.kind}  ${shareSizeText(share.size)}  ${share.url}`,
  );
  return [
    `Shared ${shares.length === 1 ? "1 file" : `${shares.length} files`} in your Chat; the copies expire in ${first ? expiresIn(first.expires_at - first.shared_at) : "a day"}:`,
    ...lines,
  ].join("\n");
}

function lsHuman(result: unknown) {
  const { shares } = result as { shares: ShareListEntry[] };
  if (!shares.length) return "(none)";
  return shares
    .map(
      (share) =>
        `${share.id}  ${share.state}  ${share.name}  ${shareSizeText(share.size)}${share.caption ? `  "${share.caption}"` : ""}`,
    )
    .join("\n");
}

/** A refusal keeps its words and exits 3. */
const refusing =
  (run: FeatureCliHandler): FeatureCliHandler =>
  async (context) => {
    try {
      return await run(context);
    } catch (error) {
      if (error instanceof ShareRefusal)
        throw new CliError("refused", error.message);
      throw error;
    }
  };

export const cli: readonly FeatureCli[] = [
  {
    before: "whoami",
    endpointBefore: "history",
    command: {
      name: "share",
      summary: "agents: show the owner files in Chat (pictures, reports)",
      actions: ["ls"],
      flags: ["--json", "--caption"],
      help: () => SHARE_HELP,
      run: async (args, context) =>
        (await import("../../cli/world")).runWorldCommand(
          "share",
          args,
          context,
        ),
    },
    agent: {
      parse: parseShareArgs,
      human: (result) =>
        Array.isArray((result as { shares?: unknown }).shares) &&
        "agent_id" in (result as object)
          ? shareHuman(result)
          : lsHuman(result),
    },
    handlers: {
      share: refusing(async ({ params, actor, get }) => {
        const paths = params.paths;
        if (
          !Array.isArray(paths) ||
          !paths.every((path) => typeof path === "string")
        )
          throw new CliError("usage", "name the files to share");
        return get(sharesKey).share(
          actor,
          paths as string[],
          typeof params.caption === "string" ? params.caption : null,
        );
      }),
      "share ls": refusing(({ actor, get }) => ({
        shares: get(sharesKey).list(actor),
      })),
    },
  },
];
