import { constants } from "node:fs";
import { open, realpath } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import type { HostShell } from "../host-access/host";
import { hostFacts } from "../host-access/facts";
import { remoteFileShell, readBytes } from "./remote-files";
import { assertInsideRoot, relativePreviewPath } from "./file-paths";
import type { RunProcessWithCodeTimeout } from "./file-types";
import { PREVIEW_TIMEOUT_MS } from "./file-constants";

export class HtmlPreviewError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export type PreviewResource = { path: string; bytes: Buffer };

// The extra byte detects growth after stat without reading the entire file.
export async function readHtmlPreviewFile({
  rootPath,
  path,
  limit,
  host,
  runProcessWithCodeTimeout,
  shell,
}: {
  rootPath: string;
  path: string;
  limit: number;
  host?: string;
  runProcessWithCodeTimeout: RunProcessWithCodeTimeout;
  shQuote: (value: string) => string;
  shell?: HostShell;
}): Promise<PreviewResource> {
  if (host || shell) {
    const port = shell ?? remoteFileShell(host!, runProcessWithCodeTimeout);
    const facts = hostFacts(port, PREVIEW_TIMEOUT_MS);
    const root = await facts.real(rootPath);
    const target =
      root && (await facts.real(isAbsolute(path) ? path : `${root}/${path}`));
    if (!root || !target)
      throw new HtmlPreviewError("Unable to read HTML preview file");
    assertInsideRoot(root, target);
    const info = (await facts.stat([target])).get(target);
    if (info?.kind !== "file")
      throw new HtmlPreviewError("HTML preview requires a regular file");
    if (info.size > limit)
      throw new HtmlPreviewError("Preview file is too large", 413);
    const text = await port.readText?.(target, PREVIEW_TIMEOUT_MS);
    const bytes =
      typeof text === "string"
        ? Buffer.from(text)
        : await readBytes(port, target, limit + 1, PREVIEW_TIMEOUT_MS);
    if (bytes.length > limit)
      throw new HtmlPreviewError("Preview file is too large", 413);
    return { path: relativePreviewPath(root, target), bytes };
  }

  const rootReal = await realpath(rootPath);
  const targetReal = await realpath(
    isAbsolute(path) ? path : resolve(rootReal, path),
  );
  assertInsideRoot(rootReal, targetReal);
  const file = await open(
    targetReal,
    constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW,
  );
  try {
    const info = await file.stat();
    if (!info.isFile())
      throw new HtmlPreviewError("HTML preview requires a regular file");
    if (info.size > limit)
      throw new HtmlPreviewError("Preview file is too large", 413);
    const buffer = Buffer.alloc(limit + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await file.read(
        buffer,
        length,
        buffer.length - length,
        length,
      );
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length > limit)
      throw new HtmlPreviewError("Preview file is too large", 413);
    return {
      path: relativePreviewPath(rootReal, targetReal),
      bytes: Buffer.from(buffer.subarray(0, length)),
    };
  } finally {
    await file.close();
  }
}
