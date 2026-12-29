import { X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { isIP } from "node:net";
import { isLoopbackAddress } from "../workspace/file-manager";

/** Registry peers supply their public leaf, never a path to open on our host. */
export function localWorldRequest(
  url: URL,
  trust: string | Buffer | undefined,
  init: RequestInit,
  send = fetch,
) {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username ||
    url.password ||
    (host !== "localhost" && (!isIP(host) || !isLoopbackAddress(host)))
  )
    throw new Error(
      "World credentials require a loopback HTTP or HTTPS listener",
    );

  const options: BunFetchRequestInit = {
    ...init,
    redirect: "error",
    proxy: false,
    keepalive: false,
  };
  if (url.protocol === "https:") {
    if (!trust)
      throw new Error(
        "Missing World TLS certificate. Configure HERDR_WORLD_TLS_CERT for this listener",
      );
    const leaf = new X509Certificate(
      typeof trust === "string" ? readFileSync(trust) : trust,
    );
    const matches = isIP(host)
      ? leaf.checkIP(host)
      : leaf.checkHost(host, { subject: "never" });
    if (!matches)
      throw new Error(
        "World TLS certificate does not match the loopback address",
      );
    options.tls = {
      ca: leaf.toString(),
      rejectUnauthorized: true,
      checkServerIdentity: (_name, peer) =>
        peer.raw?.equals(leaf.raw)
          ? undefined
          : new Error("Unexpected World TLS certificate"),
    };
  }
  return send(url, options);
}
