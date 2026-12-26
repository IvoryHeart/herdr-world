import { Database } from "bun:sqlite";
import { configuredHome } from "../agent/harness-folders";
import { harnessEntry } from "../../../shared/harnessRegistry";
import { join } from "node:path";
import type { HerdrCall } from "../agent/session-types";
import {
  isRecord,
  normalizeAgentName,
  stringValue,
} from "../agent/session-utils";
import { antigravityHome } from "../agent/antigravity-session";
import {
  commandHostShell,
  NOT_TEXT,
  type HostShell,
} from "../host-access/host";
import { sshReadCommandArgv } from "../terminal/ssh-command";
import { isGenericTerminalTitle } from "./tab-auto-rename";

type Run = (
  argv: string[],
  timeoutMs: number,
) => Promise<{ code: number; stdout: Buffer; stderr: string }>;

const REMOTE_MS = 3000;
/** An annotation is a few lines; its title comes first. */
const ANNOTATION_BYTES = 64 * 1024;

function cleanTitle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const title = Bun.stripANSI(value)
    .replace(/[\x00-\x1f\x7f-\x9f]/g, " ")
    .trim();
  return title ? Array.from(title).slice(0, 160).join("") : null;
}
function annotationTitle(text: string): string | null {
  const match = text.match(/(?:^|\n)\s*title:\s*("(?:\\.|[^"\\])*")/);
  return match ? cleanTitle(JSON.parse(match[1])) : null;
}
/** @internal — regression-test seam. */
export function readHermesSessionTitle(
  path: string,
  id: string,
): string | null {
  const db = new Database(path, { readonly: true });
  try {
    const row = db.query("SELECT title FROM sessions WHERE id = ?").get(id) as {
      title: unknown;
    } | null;
    return cleanTitle(row?.title);
  } finally {
    db.close();
  }
}

export function createAgentTabTitleReader(args: {
  herdrCall: HerdrCall;
  readSummary: (params: Record<string, unknown>) => Promise<unknown>;
  sshHost?: string;
  remotePlatform?: string;
  shell?: HostShell;
  run: Run;
}) {
  let shell: ReturnType<typeof commandHostShell> | undefined;
  /** The session's annotation on the SSH host: one plain command per fact. */
  async function remoteAnnotation(id: string) {
    const host = args.sshHost!;
    shell ??=
      args.shell ??
      commandHostShell({
        windows: false,
        run: (line, timeoutMs) =>
          args.run(sshReadCommandArgv(host, line, [], "tab-title"), timeoutMs),
      });
    const idOfHarness = "antigravity-cli";
    const rule = harnessEntry(idOfHarness).folders!.data!;
    const env = await shell.variables([...rule.variables, "HOME"], REMOTE_MS);
    const home = env.HOME?.trim();
    const override = rule.variables.map((k) => env[k]?.trim()).find(Boolean);
    if (
      override &&
      !override.startsWith("/") &&
      !override.startsWith("~/") &&
      override !== "~"
    )
      return null;
    if (!home?.startsWith("/") && !override?.startsWith("/")) return null;
    const root = configuredHome(idOfHarness, { home: home ?? "", env }, true);
    const file = `${root}/annotations/${id}.pbtxt`;
    if (shell.readText) {
      const text = await shell.readText(file, REMOTE_MS);
      return text === NOT_TEXT ||
        (text !== null && Buffer.byteLength(text) > ANNOTATION_BYTES)
        ? null
        : text;
    }
    const result = await shell.exec(
      ["head", "-c", String(ANNOTATION_BYTES), "--", file],
      REMOTE_MS,
    );
    return result.code === 0 ? result.stdout.toString("utf8") : null;
  }
  async function readBoundTitle(agent: string, id: string) {
    // IDs become annotation filenames and remote command arguments. Never guess a session.
    if (!/^[a-zA-Z0-9_-]{1,200}$/.test(id)) return null;
    if (args.sshHost) {
      // Hermes keeps titles in SQLite, which a host without Python or
      // sqlite3 cannot answer from: its tab keeps the terminal title.
      if (args.remotePlatform === "windows" || agent === "hermes") return null;
      const text = await remoteAnnotation(id);
      return text === null ? null : annotationTitle(text);
    }
    return agent === "hermes"
      ? readHermesSessionTitle(join(configuredHome(agent), "state.db"), id)
      : annotationTitle(
          await Bun.file(
            join(antigravityHome(), "annotations", `${id}.pbtxt`),
          ).text(),
        );
  }
  return async (paneId: string): Promise<string | null> => {
    const result = await args.herdrCall("agent.get", { target: paneId });
    if (!isRecord(result) || !isRecord(result.agent)) return null;
    const info = result.agent;
    const agent = normalizeAgentName(stringValue(info.agent));
    if (!agent) return null;
    const session = isRecord(info.agent_session) ? info.agent_session : null;
    let title: string | null = null;
    if (
      session &&
      (!session.agent ||
        normalizeAgentName(stringValue(session.agent)) === agent)
    ) {
      if (agent === "claude") {
        const summary = await args
          .readSummary({ pane_id: paneId })
          .catch(() => null);
        if (
          isRecord(summary) &&
          isRecord(summary.session) &&
          summary.session.kind === session.kind &&
          summary.session.value === session.value
        )
          title = cleanTitle(summary.title);
      } else if (
        (agent === "hermes" || agent === "agy") &&
        session.kind === "id"
      ) {
        title = await readBoundTitle(agent, stringValue(session.value)).catch(
          () => null,
        );
      }
    }
    if (!title) {
      const terminal =
        cleanTitle(info.terminal_title_stripped) ??
        cleanTitle(info.terminal_title);
      const stripped = terminal?.replace(/^[\s\u2733*\u2022]+/, "").trim();
      if (stripped && !isGenericTerminalTitle(stripped)) title = stripped;
    }
    if (!title) return null;
    // A new agent/session may have replaced this one while its title was being read.
    const latest = await args.herdrCall("agent.get", { target: paneId });
    if (
      !isRecord(latest) ||
      !isRecord(latest.agent) ||
      latest.agent.agent !== info.agent ||
      JSON.stringify(latest.agent.agent_session) !==
        JSON.stringify(info.agent_session)
    )
      return null;
    return title;
  };
}
