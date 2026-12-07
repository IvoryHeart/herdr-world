import { createHash } from "node:crypto";
import { posix as path } from "node:path";
import {
  MEMORY_LIMITS,
  MemoryError,
  type MemoryEntry,
  type MemorySource,
} from "../../../shared/memory";
import type { MemoryFiles } from "./files";
import { NOT_TEXT } from "../host-access/host";
type Limits = typeof MEMORY_LIMITS;
type Source = Pick<
  MemorySource,
  "id" | "harnesses" | "kind" | "path" | "shape" | "load"
>;
type Entry = Omit<MemoryEntry, "age_ms" | "stale">;
type SearchRequest = {
  query: string;
  sources: Source[];
  entries: Entry[];
  truncated?: boolean;
};
const sha256 = (text: string) =>
  createHash("sha256").update(text).digest("hex");
const refused = (text: string) => new MemoryError("refused", text);
/** Windows uses only native file.read. Unknown folders/metadata stay explicitly unavailable. */
export async function nativeReadOnlyRequest(
  native: NonNullable<MemoryFiles["nativeReadOnly"]>,
  request: Record<string, unknown>,
  limits: Limits,
  resolve: (source: Source, entry: string) => string,
): Promise<unknown> {
  if (request.action === "environment") {
    const paths = request.paths as string[];
    return {
      home: "",
      codex: "",
      claude: "",
      pi: "",
      claude_memory: null,
      claude_project_name: null,
      project_only: true,
      read_only_reason: native.reason,
      contexts: Object.fromEntries(
        paths.map((one) => [one, { path: one, root: one, memory_root: one }]),
      ),
    };
  }
  const read = async (source: Source, entry: string) => {
    const text = await native.read(resolve(source, entry));
    if (text === null)
      throw new MemoryError("not_found", "Memory path no longer exists");
    if (text === NOT_TEXT || text.includes("\0"))
      throw refused("Memory entries must be UTF-8 text without NUL");
    const size = Buffer.byteLength(text);
    if (size > limits.file_bytes)
      throw new MemoryError("too_large", "Memory entry exceeds the byte limit");
    return {
      content: text,
      size,
      revision: sha256(text),
      modified_at: 0,
      metadata_known: false,
    };
  };
  if (request.action === "read")
    return read(request.source as Source, request.path as string);
  if (["create", "update", "delete"].includes(String(request.action)))
    throw refused(native.reason);
  if (request.action === "list") {
    const sources = request.sources as Source[];
    const entries: Entry[] = [];
    const states: { id: string; state: string; reason?: string }[] = [];
    for (const source of sources) {
      if (source.shape === "directory") {
        states.push({
          id: source.id,
          state: "refused",
          reason:
            "Listing this Windows folder needs herdr-core's file listing (requested upstream)",
        });
        continue;
      }
      try {
        const entry = path.basename(source.path);
        const got = await read(source, entry);
        if (entries.length >= limits.entries)
          return { states, entries, truncated: true };
        entries.push({
          id: sha256(source.path).slice(0, 24),
          source_id: source.id,
          path: entry,
          size: got.size,
          modified_at: 0,
          metadata_known: false,
          harness_loads: {},
          state: "available",
          load: source.load,
        });
        states.push({ id: source.id, state: "available" });
      } catch (error) {
        if (!(error instanceof MemoryError)) throw error;
        states.push({
          id: source.id,
          state: error.code === "not_found" ? "missing" : "refused",
          reason: error.message,
        });
      }
    }
    return { states, entries, truncated: false };
  }
  if (request.action === "search") {
    const req = request as unknown as SearchRequest;
    const result = {
      query: req.query,
      matches: [] as { entry: Entry; line: number; excerpt: string }[],
      scanned_bytes: 0,
      skipped: 0,
      truncated: req.truncated ?? false,
    };
    for (const entry of req.entries) {
      if (entry.state !== "available") {
        result.skipped++;
        continue;
      }
      if (result.scanned_bytes + entry.size > limits.search_bytes) {
        result.truncated = true;
        break;
      }
      const source = req.sources.find((one) => one.id === entry.source_id);
      if (!source) {
        result.skipped++;
        continue;
      }
      let got: Awaited<ReturnType<typeof read>>;
      try {
        got = await read(source, entry.path);
      } catch (error) {
        if (!(error instanceof MemoryError)) throw error;
        result.skipped++;
        continue;
      }
      if (result.scanned_bytes + got.size > limits.search_bytes) {
        result.truncated = true;
        break;
      }
      result.scanned_bytes += got.size;
      for (const [line, text] of got.content.split("\n").entries()) {
        const hit = text.toLowerCase().indexOf(req.query.toLowerCase());
        if (hit < 0) continue;
        result.matches.push({
          entry,
          line: line + 1,
          excerpt: text.slice(
            Math.max(0, hit - 60),
            Math.max(0, hit - 60) + 240,
          ),
        });
        if (result.matches.length >= limits.search_results) {
          result.truncated = true;
          return result;
        }
      }
    }
    return result;
  }
  throw new MemoryError("invalid", "Unknown memory action");
}
