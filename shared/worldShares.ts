/**
 * Files an agent shared with the owner (#1837): `herdr-world share`, or the
 * owner's Share to Chat on a file a harness's own send-file tool named.
 * World copies each named file into its upload store (the one answer
 * attachments use) and publishes these records in `world.snapshot` as
 * `shares`; Chat, Desk, Board and the CLI show only them. A record never
 * carries a path: the copy is served by its ID on World's own origin.
 */

/** How Chat shows a shared file; World decides it from the file's type. */
export type WorldShareKind = "image" | "pdf" | "html" | "file";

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
  /** Who shared it: the agent (`share`) or the owner (Share to Chat). */
  by: "agent" | "owner";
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

const KINDS = new Set<WorldShareKind>(["image", "pdf", "html", "file"]);
const text = (value: unknown, max: number) =>
  typeof value === "string" && value.length > 0 && value.length <= max;
const count = (value: unknown) =>
  Number.isSafeInteger(value) && (value as number) >= 0;

/** One published record, or null for anything else. */
export function parseWorldShare(value: unknown): WorldShare | null {
  const item = value as Record<string, unknown> | null;
  if (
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
