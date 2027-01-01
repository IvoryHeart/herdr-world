/**
 * Files an agent shared with the owner (#1837): `herdr-world share`, or the
 * owner's Share to Chat on a file a harness's own send-file tool named.
 * World copies each named file into its upload store (the one answer
 * attachments use) and publishes these records in `world.snapshot` as
 * `shares`; Chat, Desk, Board and the CLI show only them. A record never
 * carries a path: the copy is served by its ID on World's own origin.
 */

/**
 * How Chat shows a shared file; World decides it when it copies the file:
 * a picture, PDF or page by its name, `markdown` (rendered) and `text`
 * (code and plain text) for readable UTF-8 within the Files preview's
 * limit, and `file` (download only) for anything else (#1983).
 */
export type WorldShareKind =
  "image" | "pdf" | "html" | "markdown" | "text" | "file";

/**
 * The harness send-file call a share copied (#1983): the Library's record
 * of it (its ID, by the file's place) and the time the call named. Chat
 * shows that send as this share, not as a Share to Chat card. Null for
 * `herdr-world share`.
 */
export type WorldShareSend = { artefact: string; made_at: string };

export type WorldShare = {
  /** `share-<hex>`: the copy's address on World's origin. */
  id: string;
  /** The World agent it belongs to (its conversation). */
  agent_id: string;
  /** The file's own name, made safe for a download. */
  name: string;
  /** Bytes copied. */
  size: number;
  /** The MIME type World serves it as. */
  type: string;
  kind: WorldShareKind;
  caption: string | null;
  /**
   * Who shared it: the agent (`share`, or its harness's own send landing in
   * Chat by the owner's setting) or the owner (Share to Chat).
   */
  by: "agent" | "owner";
  send: WorldShareSend | null;
  shared_at: number;
  /** When the copy leaves World's upload store; the file at its source stays. */
  expires_at: number;
  /**
   * Whether World still serves the copy, by World's clock: World publishes
   * the change when the copy expires, so no view reads its own clock.
   */
  state: WorldShareState;
};

type WorldShareState = "shared" | "expired";

/** Files one `share` names. */
export const SHARE_FILES_LIMIT = 10;
/** Characters in one caption. */
export const SHARE_CAPTION_LIMIT = 500;
/**
 * Records kept, and published, per agent: past it the oldest expired ones
 * go, and a share that would need a live one to go is refused.
 */
export const AGENT_SHARE_LIMIT = 50;

/**
 * The most bytes a shared text or Markdown file may have to preview in
 * Chat: the Files preview's limit. A longer one is a download.
 */
export const SHARE_TEXT_PREVIEW_MAX_BYTES = 512 * 1024;

/**
 * Where a harness's own send-file call lands (#1983), World's setting in
 * `settings.json` `ui.chatNativeSends`: `wait` keeps today's Share to Chat
 * card; `chat` lets a send from the owner's verified agent (the one World
 * sees seated in that pane, on World's computer) land in Chat as a share.
 * A send World cannot verify always waits.
 */
export type ChatNativeSends = "wait" | "chat";
export const CHAT_NATIVE_SENDS_SETTING_KEY = "chatNativeSends";
export const CHAT_NATIVE_SENDS_DEFAULT: ChatNativeSends = "wait";
export const parseChatNativeSends = (value: unknown): ChatNativeSends | null =>
  value === "wait" || value === "chat" ? value : null;
/**
 * How recent a send must be to land by itself: World checks sends at least
 * once a minute while the setting is on, so older sends (from before it was
 * on, or while World was stopped) keep their Share to Chat card.
 */
export const CHAT_NATIVE_SEND_WINDOW_MS = 10 * 60_000;

/** Where World serves a shared file (behind its login). */
export const WORLD_SHARE_PATH = "/api/world/shares/";

export const SHARE_ID = /^share-[0-9a-f]{20}$/;

/**
 * Whether a written path names a folder, not a file: it ends in `/`, or its
 * last part is `.` or `..`. Reading `report.md/` fails, so tidying it to
 * `report.md` would share a file the path never named. The CLI and a
 * harness's own send-file call both refuse such a path.
 */
export function namesFolder(path: string) {
  const last = path.slice(path.lastIndexOf("/") + 1);
  return path.endsWith("/") || last === "." || last === "..";
}

/** The copy's URL on this World's origin; `download` asks for an attachment. */
export function worldShareUrl(id: string, download = false) {
  return `${WORLD_SHARE_PATH}${encodeURIComponent(id)}${download ? "?download=1" : ""}`;
}

const KINDS = new Set<WorldShareKind>([
  "image",
  "pdf",
  "html",
  "markdown",
  "text",
  "file",
]);
const ARTEFACT_ID = /^artefact-[0-9a-f]{16}$/;

/** A record's send, null for none, or undefined when it is malformed. */
function parseSend(value: unknown): WorldShareSend | null | undefined {
  if (value === undefined || value === null) return null;
  const send = value as Record<string, unknown>;
  if (
    typeof send !== "object" ||
    Array.isArray(send) ||
    typeof send.artefact !== "string" ||
    !ARTEFACT_ID.test(send.artefact) ||
    !text(send.made_at, 64)
  )
    return undefined;
  return { artefact: send.artefact, made_at: send.made_at as string };
}
const text = (value: unknown, max: number) =>
  typeof value === "string" && value.length > 0 && value.length <= max;
const count = (value: unknown) =>
  Number.isSafeInteger(value) && (value as number) >= 0;

/** One published record, or null for anything else. */
export function parseWorldShare(value: unknown): WorldShare | null {
  const item = value as Record<string, unknown> | null;
  const send = item && typeof item === "object" ? parseSend(item.send) : null;
  if (
    send === undefined ||
    !item ||
    typeof item !== "object" ||
    Array.isArray(item) ||
    typeof item.id !== "string" ||
    !SHARE_ID.test(item.id) ||
    !text(item.agent_id, 512) ||
    !text(item.name, 255) ||
    !count(item.size) ||
    !text(item.type, 255) ||
    !KINDS.has(item.kind as WorldShareKind) ||
    !(item.caption === null || text(item.caption, SHARE_CAPTION_LIMIT)) ||
    (item.by !== "agent" && item.by !== "owner") ||
    !count(item.shared_at) ||
    !count(item.expires_at) ||
    (item.state !== "shared" && item.state !== "expired")
  )
    return null;
  return {
    id: item.id,
    agent_id: item.agent_id as string,
    name: item.name as string,
    size: item.size as number,
    type: item.type as string,
    kind: item.kind as WorldShareKind,
    caption: item.caption as string | null,
    by: item.by,
    send,
    shared_at: item.shared_at as number,
    expires_at: item.expires_at as number,
    state: item.state,
  };
}

/** `shares` as World published them; malformed records are left out. */
export function parseWorldShares(value: unknown): WorldShare[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.flatMap((one) => {
    const share = parseWorldShare(one);
    return share ? [share] : [];
  });
}

/**
 * The share a harness's own send became (World landed it, or the owner
 * chose Share to Chat), if any: Chat shows that share in place of the
 * send's Share to Chat card (#1983).
 */
export function shareOfSend<T extends Pick<WorldShare, "send">>(
  shares: readonly T[],
  sent: { id: string; made_at: string | null },
): T | null {
  if (!sent.made_at) return null;
  return (
    shares.find(
      (share) =>
        share.send?.artefact === sent.id && share.send.made_at === sent.made_at,
    ) ?? null
  );
}

/** "1.2 MB": a file card's size. */
export function shareSizeText(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}
