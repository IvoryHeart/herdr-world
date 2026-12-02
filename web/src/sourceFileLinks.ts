import { createContext } from "react";
import { relativePathWithinCheckout } from "./workspaceResource";

export type SourceFileLink = { path: string; line?: number; fragment?: string };

export const SourceFileLinkContext = createContext<
  ((href: string, cwd?: string) => void) | null
>(null);

/** Undefined is a web/fragment link; null is an invalid local reference. */
export function parseSourceFileLink(
  href: string,
): SourceFileLink | null | undefined {
  const value = href.trim();
  const drive = /^[a-z]:[\\/]/i.test(value);
  const fileLocation =
    /^[^/\\:?#]+\.[a-z0-9]{1,12}:\d+(?::\d+)?(?:#.*)?$/i.test(value);
  if (
    !value ||
    value.startsWith("#") ||
    value.startsWith("//") ||
    (!drive && !fileLocation && /^[a-z][a-z0-9+.-]*:/i.test(value))
  )
    return undefined;
  // Split syntax before decoding: escaped delimiters belong to the filename.
  const hash = value.indexOf("#");
  let rawPath = hash < 0 ? value : value.slice(0, hash);
  const rawFragment = hash < 0 ? undefined : value.slice(hash + 1);
  if (rawPath.includes("?")) return null;
  const location = /:(\d+)(?::\d+)?$/.exec(rawPath);
  if (location) rawPath = rawPath.slice(0, location.index);
  let path: string;
  let fragment: string | undefined;
  try {
    path = decodeURIComponent(rawPath);
    fragment =
      rawFragment === undefined ? undefined : decodeURIComponent(rawFragment);
  } catch {
    return null;
  }
  if (
    /[\u0000-\u001f\u007f-\u009f]/.test(path + (fragment ?? "")) ||
    path.startsWith("//") ||
    path.startsWith("\\\\")
  )
    return null;
  const anchorLine = fragment?.match(/^L(\d+)(?:-L?\d+)?$/i);
  const line =
    location || anchorLine ? Number((location ?? anchorLine)![1]) : undefined;
  if (
    !path ||
    (line !== undefined && (!Number.isSafeInteger(line) || line < 1))
  )
    return null;
  return {
    path,
    ...(line !== undefined ? { line } : {}),
    ...(fragment && !anchorLine ? { fragment } : {}),
  };
}

/** Resolve only inside the already admitted root; never choose another checkout. @internal */
export function sourceFileWithinWorktree(
  root: string,
  link: SourceFileLink,
  cwd?: string,
): SourceFileLink | null {
  const windows = /^[a-z]:[\\/]/i.test(root);
  if (!windows && link.path.includes("\\")) return null;
  const path = windows ? link.path.replace(/\\/g, "/") : link.path;
  const absolute = /^(?:\/|[a-z]:\/)/i.test(path);
  const folder = cwd ? relativePathWithinCheckout(root, cwd) : undefined;
  if (
    !absolute &&
    (folder === undefined || path.startsWith("~") || /^[a-z]:/i.test(path))
  )
    return null;
  const relative = absolute
    ? relativePathWithinCheckout(root, path)
    : folder
      ? `${folder}/${path}`
      : path;
  if (
    relative === undefined ||
    relative.startsWith("~") ||
    /^[a-z]:/i.test(relative)
  )
    return null;
  const parts: string[] = [];
  for (const part of relative.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!parts.length) return null;
      parts.pop();
    } else parts.push(part);
  }
  return parts.length ? { ...link, path: parts.join("/") } : null;
}

/** Absolute references use the host's existing Files policy; relative ones stay confined. */
export function sourceFileOnHost(
  root: string | undefined,
  link: SourceFileLink,
  cwd = root,
): SourceFileLink | null {
  const windows = /^[a-z]:[\\/]/i.test(root ?? "");
  if (!windows && link.path.includes("\\")) return null;
  const path = windows ? link.path.replace(/\\/g, "/") : link.path;
  if (/^(?:\/|[a-z]:\/)/i.test(path)) {
    if (path.split("/").includes("..")) return null;
    return (
      (root ? sourceFileWithinWorktree(root, link) : null) ?? { ...link, path }
    );
  }
  return sourceFileWithinWorktree(root ?? "", link, cwd);
}

/** Native message cwd identifies an exact host path, even in an older checkout. */
export function sourceFileFromMessage(
  root: string | undefined,
  link: SourceFileLink,
  cwd?: string,
): SourceFileLink | null {
  if (/^(?:\/|[a-z]:[\\/])/i.test(link.path))
    return sourceFileOnHost(root, link);
  if (
    !cwd ||
    !/^(?:\/|[a-z]:[\\/])/i.test(cwd) ||
    /[\u0000-\u001f\u007f-\u009f]/.test(cwd) ||
    /^(?:\/\/|\\\\)/.test(cwd) ||
    cwd.replace(/\\/g, "/").split("/").includes("..")
  )
    return null;
  const filesystemRoot = /^[a-z]:[\\/]/i.test(cwd)
    ? `${cwd.slice(0, 2)}/`
    : "/";
  const resolved = sourceFileWithinWorktree(filesystemRoot, link, cwd);
  return resolved
    ? sourceFileOnHost(root, {
        ...resolved,
        path: filesystemRoot + resolved.path,
      })
    : null;
}

export type TerminalWorkspaceFileRequest = {
  connectionId: string;
  connectionGeneration: number;
  workspaceId: string;
  paneId?: string;
  path: string;
  line?: number;
};
