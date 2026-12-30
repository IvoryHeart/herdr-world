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
  return send(url, options).catch((error: unknown) => {
    throw plainRequestError(error);
  });
}

const FETCH_HINT =
  /\.?\s*For more information, pass `verbose: true` in the second argument to fetch\(\)\.?/;

/**
 * A failed request in words a person running the CLI can act on: Bun's
 * hint for developers is dropped and a refused connection says so plainly.
 * The name (a timeout or abort) and the original error stay available.
 */
function plainRequestError(error: unknown): unknown {
  if (!(error instanceof Error)) return error;
  const code = (error as { code?: unknown }).code;
  const message =
    code === "ECONNREFUSED" || code === "ConnectionRefused"
      ? "nothing is listening there"
      : code === "ConnectionClosed" ||
          /socket connection was closed unexpectedly/.test(error.message)
        ? "the connection closed before World answered"
        : error.message.replace(FETCH_HINT, "").trim();
  if (message === error.message) return error;
  const plain = new Error(message || "the request failed", { cause: error });
  plain.name = error.name;
  return plain;
}
