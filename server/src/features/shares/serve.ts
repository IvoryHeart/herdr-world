import { WORLD_SHARE_PATH } from "../../../../shared/worldShares";
import {
  downloadContentDisposition,
  inlineContentDisposition,
} from "../../workspace/file-paths";
import { HTML_PREVIEW_CSP } from "../../workspace/html-preview";
import type { SharesService } from "./register";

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
 * no request out, an origin of its own (as Files' previews). Chrome shows no
 * PDF in a sandbox, so a PDF has none. The service, not the feature, serves
 * it: the storage worker loads every feature's registration.
 */
export async function serveShare(
  shares: Pick<SharesService, "copy">,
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
  const { share, size } = copy;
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
    headers["content-security-policy"] = HTML_PREVIEW_CSP;
  else if (share.kind !== "pdf")
    headers["content-security-policy"] =
      "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:";
  return new Response(req.method === "HEAD" ? null : Bun.file(share.stored), {
    headers,
  });
}
