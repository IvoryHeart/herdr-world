import { WORLD_SHARE_PATH } from "../../../../shared/worldShares";
import {
  downloadContentDisposition,
  inlineContentDisposition,
} from "../../workspace/file-paths";
import type { WorldShare } from "../../../../shared/worldShares";
import { closeFd, readFd } from "./opened";

/** What the route asks of the shares feature (register.ts `copy`). */
export type ShareCopies = {
  copy(id: string): Promise<
    | {
        share: Pick<WorldShare, "name" | "type" | "kind">;
        size: number;
        fd: number;
      }
    | "missing"
    | "expired"
    | "gone"
  >;
};

/**
 * A shared page: no script, an origin of its own, and nothing fetched from
 * anywhere: only its own inline styles and embedded (data:) pictures, fonts
 * and media. Stricter than Files' preview, which may load HTTPS styles.
 */
const SHARED_HTML_CSP =
  "sandbox; default-src 'none'; style-src 'unsafe-inline' data:; img-src data:; font-src data:; media-src data:; form-action 'none'; base-uri 'none'";
/** A shared picture or download: the same, as an SVG may carry markup. */
const SHARED_FILE_CSP =
  "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:";

/**
 * The opened copy's bytes, read from its descriptor, which closes at the
 * end, on an error, or when the client goes away.
 */
function streamOf(fd: number, size: number) {
  let left = size;
  let open = true;
  const close = async () => {
    if (!open) return;
    open = false;
    await closeFd(fd);
  };
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const buffer = new Uint8Array(Math.min(left, 256 * 1024));
        const read = buffer.length ? await readFd(fd, buffer) : 0;
        left -= read;
        if (read) controller.enqueue(buffer.subarray(0, read));
        if (!read || left <= 0) {
          await close();
          controller.close();
        }
      } catch (error) {
        await close();
        controller.error(error);
      }
    },
    cancel: close,
  });
}

const plain = (status: number, text: string) =>
  new Response(text, {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });

/**
 * `/api/world/shares/<id>`, behind the login (the listener routes it after
 * authentication): a shared file's copy as World serves it on its own origin,
 * or null for another path. IDs are plain hex, so a request that needs
 * decoding is not one. A plain file, or `?download=1`, downloads; others open
 * inline. An agent's page or picture never runs on World's origin: no script,
 * no request out, an origin of its own. Chrome shows no PDF in a sandbox, so
 * a PDF has none. The bytes come from the copy the feature opened and
 * checked, never from a second lookup of its path. The service, not the
 * feature, serves it: the storage worker loads every feature's registration.
 */
export async function serveShare(
  shares: ShareCopies,
  req: Request,
  pathname: string,
): Promise<Response | null> {
  if (!pathname.startsWith(WORLD_SHARE_PATH)) return null;
  if (req.method !== "GET" && req.method !== "HEAD")
    return plain(405, "method not allowed");
  const copy = await shares.copy(pathname.slice(WORLD_SHARE_PATH.length));
  if (copy === "missing") return plain(404, "No such shared file.");
  if (copy === "expired")
    return plain(
      410,
      "This shared file has expired. The agent can share it again.",
    );
  if (copy === "gone")
    return plain(
      410,
      "This shared file's copy is no longer in World. The agent can share it again.",
    );
  const { share, size, fd } = copy;
  const download =
    new URL(req.url).searchParams.get("download") === "1" ||
    share.kind === "file";
  const headers: Record<string, string> = {
    "content-type": share.type,
    "content-length": String(size),
    "content-disposition": download
      ? downloadContentDisposition(share.name)
      : inlineContentDisposition(share.name),
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
  };
  if (share.kind === "html")
    headers["content-security-policy"] = SHARED_HTML_CSP;
  else if (share.kind !== "pdf")
    headers["content-security-policy"] = SHARED_FILE_CSP;
  if (req.method === "HEAD") {
    await closeFd(fd);
    return new Response(null, { headers });
  }
  return new Response(streamOf(fd, size), { headers });
}
