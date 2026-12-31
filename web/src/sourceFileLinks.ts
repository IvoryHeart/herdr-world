import { createContext } from "react";
import { relativePathWithinCheckout } from "./workspaceResource";

export type SourceFileLink = { path: string; line?: number; fragment?: string };

export const SourceFileLinkContext = createContext<
  ((href: string, cwd?: string) => void) | null
>(null);

/** Relative links open in the reply's source workspace (Ranger), not a folder. */
export const SourceFileWorkspaceContext = createContext(false);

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

/**
 * Absolute references use the host's existing Files policy; relative ones stay
 * confined. An absolute path under `root` is shown relative to it, so pass only
 * the root the file is then read under (#1981); without a root the path stays
 * exactly as written. @internal
 */
export function sourceFileOnHost(
  root: string | undefined,
  link: SourceFileLink,
  cwd = root,
): SourceFileLink | null {
  const windows =
    /^[a-z]:[\\/]/i.test(root ?? "") || /^[a-z]:[\\/]/i.test(link.path);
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

/**
 * A file another view asks an Inspector to open: a full path exactly as
 * written, since the explorer's root may not be the folder it is read under
 * (#1981); a relative one confined under `root`.
 */
export function sourceFileAsAsked(
  root: string | undefined,
  link: SourceFileLink,
): SourceFileLink | null {
  return sourceFileOnHost(
    /^(?:\/|[a-z]:[\\/])/i.test(link.path) ? undefined : root,
    link,
  );
}

/** What World does with one path an agent wrote, and the words on hover. */
export type SourceFilePathRule =
  | { kind: "open"; link: SourceFileLink; title: string }
  | { kind: "refused"; reason: string };

const lineSuffix = (link: SourceFileLink) =>
  link.line !== undefined ? ` at line ${link.line}` : "";

/**
 * The one rule for a file path in agent text, in every view (Chat, results,
 * questions, Library, phone): undefined is a web link. A full path opens
 * exactly that path; a relative path opens only from the folder the agent
 * published with the message (`folder`), or, for a Ranger reply, in the
 * workspace its source names (`inWorkspace`); anything else stays plain text
 * with a short reason.
 */
export function sourceFilePathRule(
  href: string,
  folder?: string,
  inWorkspace = false,
): SourceFilePathRule | undefined {
  const parsed = parseSourceFileLink(href);
  if (parsed === undefined) return undefined;
  if (parsed === null)
    return {
      kind: "refused",
      reason: "World can't open this: it isn't a plain file path.",
    };
  const path = parsed.path;
  if (path.startsWith("~"))
    return {
      kind: "refused",
      reason: "World can't open a ~ path. Ask the agent for the full path.",
    };
  if (/^(?:\/|[a-z]:[\\/])/i.test(path)) {
    const file = sourceFileOnHost(undefined, parsed);
    return file
      ? {
          kind: "open",
          link: file,
          title: `Open ${file.path}${lineSuffix(file)}`,
        }
      : {
          kind: "refused",
          reason:
            "World opens a full path only as written, without '..' steps.",
        };
  }
  const base = hostFolder(folder);
  if (!base && inWorkspace)
    return {
      kind: "open",
      link: parsed,
      title: `${path}${lineSuffix(parsed)}, in the reply's workspace`,
    };
  if (!base)
    return {
      kind: "refused",
      reason:
        "A relative path, and the agent published no folder for this message. Ask for the full path.",
    };
  const file = sourceFileFromMessage(undefined, parsed, base);
  return file
    ? {
        kind: "open",
        link: file,
        title: `${parsed.path}${lineSuffix(file)}, relative to ${base}`,
      }
    : {
        kind: "refused",
        reason: `World can't open this path from ${base}.`,
      };
}

/** An absolute host folder recorded with a message or pane, normalized; else undefined. */
function hostFolder(cwd?: string): string | undefined {
  if (
    !cwd ||
    !/^(?:\/|[a-z]:[\\/])/i.test(cwd) ||
    /[\u0000-\u001f\u007f-\u009f]/.test(cwd) ||
    /^(?:\/\/|\\\\)/.test(cwd) ||
    cwd.replace(/\\/g, "/").split("/").includes("..")
  )
    return undefined;
  const folder = cwd.replace(/\\/g, "/").replace(/\/+$/, "");
  return folder && !/^[a-z]:$/i.test(folder) ? folder : `${folder}/`;
}

/** Native message cwd identifies an exact host path, even in an older checkout. */
export function sourceFileFromMessage(
  root: string | undefined,
  link: SourceFileLink,
  cwd?: string,
): SourceFileLink | null {
  if (/^(?:\/|[a-z]:[\\/])/i.test(link.path))
    return sourceFileOnHost(root, link);
  if (!cwd || !hostFolder(cwd)) return null;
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

/**
 * A bounded, read-only existence check on the agent's own host connection and
 * runtime generation (`file.resolve`). It answers which of the asked paths
 * exist; the caller discards an answer whose connection is no longer current.
 */
export type SourceFileExists = (
  paths: readonly string[],
) => Promise<ReadonlySet<string>>;

/** Where an agent was when it wrote a relative path (#1875). */
export type SourceFileFolders = {
  /** The folder recorded with the message (or the pane's current folder). */
  cwd?: string;
  /** The agent's starting folder, when it differs. */
  startCwd?: string;
};

/** Repository-root discovery looks at most this many folders up. @internal */
export const MAX_REPOSITORY_ANCESTORS = 16;

function folderAncestors(folder: string) {
  const drive = /^[a-z]:\//i.exec(folder)?.[0];
  const top = drive ?? "/";
  const parts = folder.slice(top.length).split("/").filter(Boolean);
  const ancestors: string[] = [];
  for (
    let depth = parts.length;
    depth > 0 && ancestors.length < MAX_REPOSITORY_ANCESTORS;
    depth--
  )
    ancestors.push(top + parts.slice(0, depth).join("/"));
  return ancestors;
}

/**
 * The folders a relative path may be relative to, in order: the recorded
 * folder, the repository root of that folder (the nearest folder holding
 * `.git`, as Git finds it), then the starting folder. One existence batch.
 */
export async function sourceFileBases(
  root: string | undefined,
  folders: SourceFileFolders,
  exists: SourceFileExists,
): Promise<string[]> {
  const cwd = hostFolder(folders.cwd);
  const start = hostFolder(folders.startCwd);
  const bases = cwd ? [cwd] : [];
  if (cwd) {
    const markers = folderAncestors(cwd).flatMap((folder) => {
      const marker = sourceFileFromMessage(root, { path: ".git" }, folder);
      return marker ? [{ folder, path: marker.path }] : [];
    });
    if (markers.length) {
      const found = await exists([...new Set(markers.map((m) => m.path))]);
      const repository = markers.find((marker) => found.has(marker.path));
      if (repository) bases.push(repository.folder);
    }
  }
  if (start) bases.push(start);
  return [...new Set(bases)];
}

/** One link joined to each base, in base order, without duplicates. */
export function sourceFileCandidates(
  root: string | undefined,
  link: SourceFileLink,
  bases: readonly string[],
): SourceFileLink[] {
  if (/^(?:\/|[a-z]:[\\/])/i.test(link.path)) {
    const file = sourceFileOnHost(root, link);
    return file ? [file] : [];
  }
  const seen = new Set<string>();
  return bases.flatMap((base) => {
    const file = sourceFileFromMessage(root, link, base);
    if (!file || seen.has(file.path)) return [];
    seen.add(file.path);
    return [file];
  });
}

/** Read `file.resolve`'s answer: the asked paths that exist. */
export function existingFromResolve(value: unknown): Set<string> {
  const files = (value as { files?: unknown } | null)?.files;
  return new Set(
    Array.isArray(files)
      ? files.flatMap((file) =>
          typeof file?.candidate === "string" && typeof file?.path === "string"
            ? [file.candidate as string]
            : [],
        )
      : [],
  );
}

export type SourceFileResolution =
  | { kind: "found"; link: SourceFileLink }
  | { kind: "missing"; tried: SourceFileLink[] }
  | { kind: "unsupported" };

/**
 * The one resolver for an agent's file links in every view (Chat, History,
 * Inspector conversation, terminal): the first candidate that exists on the
 * agent's host, or "missing" with every candidate tried. At most two bounded
 * existence batches; nothing is written.
 */
export async function resolveSourceFileLink(
  root: string | undefined,
  link: SourceFileLink,
  folders: SourceFileFolders,
  exists: SourceFileExists,
): Promise<SourceFileResolution> {
  const absolute = /^(?:\/|[a-z]:[\\/])/i.test(link.path);
  const bases = absolute ? [] : await sourceFileBases(root, folders, exists);
  const candidates = sourceFileCandidates(root, link, bases);
  if (!candidates.length) return { kind: "unsupported" };
  const found = await exists(candidates.map((file) => file.path));
  const file = candidates.find((candidate) => found.has(candidate.path));
  return file
    ? { kind: "found", link: file }
    : { kind: "missing", tried: candidates };
}

export type TerminalWorkspaceFileRequest = {
  connectionId: string;
  connectionGeneration: number;
  workspaceId: string;
  paneId?: string;
  path: string;
  line?: number;
};
