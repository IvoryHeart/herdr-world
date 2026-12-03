/**
 * The conversation an agent's working folder suggests: the newest session
 * its harness saved for that folder. Grok, Antigravity and Muse keep their
 * sessions by folder on this machine; Pi (without Herdr's integration) by
 * folder on the agent's host, locally or over SSH. This is World's weakest
 * claim (world/process-conversations.ts): taken only when the process
 * record, the runtime's report and the launch arguments name nothing, never
 * a disagreement and never where a message goes. Chat reads it only as World
 * publishes it.
 */
import { basename } from "node:path";
import { findAntigravitySessionForCwd } from "./antigravity-session";
import { findGrokSessionForCwd } from "./grok-session";
import { findMuseSession, type MuseMetadataCache } from "./muse-session";
import type { HarnessSession } from "./process-session";
import type { AgentSessionFileAccess } from "./session-file-access";

/** Harnesses whose sessions World finds by the agent's folder. */
export const DIRECTORY_SESSION_HARNESSES: ReadonlySet<string> = new Set([
  "grok",
  "agy",
  "pi",
  "muse",
]);

/** The source of a conversation World found by the agent's folder. */
export const DIRECTORY_SOURCE = "directory";

/** Harnesses whose folder search reads only this machine's files. */
const LOCAL_ONLY = new Set(["grok", "agy", "muse"]);

/** Muse workspace folders by transcript, kept between reads (an LRU). */
const museMetadata: MuseMetadataCache = new Map();

/**
 * The newest session `harness` saved for `folder` on the host `files`
 * reads, or undefined when none is found or the host cannot be searched.
 */
export async function directorySession(
  harness: string,
  folder: string,
  files: AgentSessionFileAccess,
): Promise<HarnessSession | undefined> {
  if (!folder || !DIRECTORY_SESSION_HARNESSES.has(harness)) return;
  if (LOCAL_ONLY.has(harness) && files.remote) return;
  if (harness === "grok") {
    const found = await findGrokSessionForCwd(folder);
    return found ? { kind: "id", value: found.session.sessionId } : undefined;
  }
  if (harness === "agy") {
    const found = await findAntigravitySessionForCwd(folder);
    return found ? { kind: "id", value: found.session.sessionId } : undefined;
  }
  if (harness === "muse") {
    const found = await findMuseSession({
      cwd: folder,
      metadataCache: museMetadata,
    });
    return found?.sessionId
      ? { kind: "id", value: found.sessionId }
      : undefined;
  }
  const found = await files.findPiSessionForCwd?.(folder);
  const id = found
    ? /(?:^|_)([^_]+)\.jsonl$/.exec(basename(found.path))?.[1]
    : undefined;
  return id ? { kind: "id", value: id } : undefined;
}
