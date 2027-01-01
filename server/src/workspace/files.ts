import { basename, dirname, isAbsolute } from "node:path";
import type { HostResources } from "../adapters/runtime-ports";
import { sshReadCommandArgv } from "../terminal/ssh-command";
import { checkoutPath as getCheckoutPath } from "./utils";
import {
  DOCUMENT_REFUSED,
  documentFolderAllowed,
  documentFolderKey,
} from "../../../shared/worldDocument";
import {
  downloadContentDisposition,
  inlineContentDisposition,
  sanitizeExplorerPath,
  sanitizeMutationPath,
  sanitizeFilesystemPath,
  sanitizePreviewPath,
  sanitizeUploadFilename,
} from "./file-paths";
import type {
  FileDownloadResult,
  FileResolution,
  RunProcessWithCodeTimeout,
  RunProcessWithInputTimeout,
  RunBinaryProcessWithTimeout,
} from "./file-types";
import { FileDownloadError } from "./file-download";
import {
  deleteLocalFile,
  downloadLocalFile,
  listLocalFiles,
  readLocalFile,
  resolveLocalFilePaths,
  uploadLocalFile,
  createLocalDirectory,
  moveLocalFile,
} from "./local-files";
import {
  deleteRemoteFile,
  downloadRemoteFile,
  listRemoteFiles,
  readRemoteFile,
  resolveRemoteFilePaths,
  uploadRemoteFile,
  mutateRemoteFile,
} from "./remote-files";
import {
  pullGit,
  readDiffFile,
  readDiffSummary,
  type LastStepBaselineStore,
} from "./git-diff";
import { runGitFileAction, runGitRepoAction } from "./git-actions";
import {
  listCommits,
  readCommit,
  readCommitFile,
  readCommitPreview,
} from "./git-history";
import { readPullRequestStatus } from "./pull-request";
import { collectIgnoredNames } from "./git-ignore";
import { GIT_DIFF_TIMEOUT_MS } from "./file-constants";
import { inlinePreviewMimeForPath } from "./preview";
import { canRevealFiles, revealLocalPath } from "./file-manager";
import {
  HTML_PREVIEW_MAX_BYTES,
  isHtmlPath,
} from "../../../shared/filePreview";
import { HtmlPreviewError, readHtmlPreviewFile } from "./html-preview-files";
import { HTML_PREVIEW_CSP, renderHtmlPreview } from "./html-preview";
import { searchWorkspaceFiles } from "./search";
import { readHostFile } from "./host-file-read";
import type { HostShell } from "../host-access/host";

const agentRoot = Symbol("agent worktree root");
/** How many admitted document folders one host's reads remember. */
const KEPT_DOCUMENT_FOLDERS = 64;

/** A document's read names a path inside its folder, never an absolute one. */
function refuseDocumentEscape(params: Record<string, unknown>, path: string) {
  if (
    params.document_folder !== undefined &&
    (params.scope === "filesystem" ||
      path.startsWith("/") ||
      /^[a-z]:/i.test(path))
  )
    throw new Error(DOCUMENT_REFUSED);
}
const MAX_FILE_RESOLUTION_CANDIDATES = 32;
const MAX_FILE_RESOLUTION_PATH_LENGTH = 4096;

export function createFileHandlers({
  resources,
  sshHost,
  runProcessWithCodeTimeout,
  runProcessWithInputTimeout,
  runBinaryProcessWithTimeout,
  bindProcess,
  shQuote,
  lastStepBaselines,
  revealPath = revealLocalPath,
  resolveAgentWorktreeTarget,
  hostShell,
}: {
  resources: HostResources;
  sshHost: () => string | undefined;
  runProcessWithCodeTimeout: RunProcessWithCodeTimeout;
  runProcessWithInputTimeout: RunProcessWithInputTimeout;
  runBinaryProcessWithTimeout: RunBinaryProcessWithTimeout;
  bindProcess: (argv: string[]) => string[];
  shQuote: (value: string) => string;
  lastStepBaselines?: LastStepBaselineStore;
  revealPath?: typeof revealLocalPath;
  resolveAgentWorktreeTarget?: (
    target: unknown,
  ) => Promise<{ root: string; workspaceId: string }>;
  /** A herdr-core host other than World's computer: reads go through hc. */
  hostShell?: () => HostShell | undefined;
}) {
  async function explorerRoot(
    workspaceId: string,
    workspace: any,
  ): Promise<string> {
    if (workspace[agentRoot]) return workspace[agentRoot] as string;
    const checkoutPath = getCheckoutPath(workspace);
    if (checkoutPath) return checkoutPath;
    const paneResult = await resources.listTerminals({});
    const panes = Array.isArray((paneResult as any)?.panes)
      ? (paneResult as any).panes
      : [];
    const pane =
      panes.find((p: any) => p?.workspace_id === workspaceId && p?.focused) ??
      panes.find((p: any) => p?.workspace_id === workspaceId);
    return (
      (typeof pane?.foreground_cwd === "string" && pane.foreground_cwd) ||
      (typeof pane?.cwd === "string" && pane.cwd) ||
      ""
    );
  }

  // Folders World has shown documents from on this host (a document's
  // folder, an agent worktree Files read), by room. In memory only, bounded,
  // oldest dropped first: an open document keeps reading by its own path
  // after the agent's working folder moves on (#1975).
  const keptFolders = new Map<string, true>();
  const keptFolder = (workspaceId: string, folder: string) => {
    const key = documentFolderKey(folder);
    return key ? JSON.stringify([workspaceId, key]) : null;
  };
  function keepFolder(workspaceId: string, folder: string) {
    const key = keptFolder(workspaceId, folder);
    if (!key) return;
    keptFolders.delete(key);
    keptFolders.set(key, true);
    if (keptFolders.size > KEPT_DOCUMENT_FOLDERS)
      keptFolders.delete(keptFolders.keys().next().value!);
  }

  /**
   * `herdr-world open doc` (#1975): a document is read relative to the
   * folder World showed it in: this room's folder or one of its agents'
   * working folders now, or a folder this host's reads already admitted
   * (so an open document survives the agent moving away). The read's own
   * real-path check then refuses anything outside it, symlinks included.
   * Only reads take it.
   */
  async function documentWorkspace(
    workspaceId: string,
    workspace: any,
    value: unknown,
  ) {
    const folder = typeof value === "string" ? value : "";
    const paneResult = await resources.listTerminals({});
    const panes = Array.isArray((paneResult as any)?.panes)
      ? (paneResult as any).panes
      : [];
    const kept = keptFolder(workspaceId, folder);
    if (
      !(kept && keptFolders.has(kept)) &&
      !documentFolderAllowed(
        folder,
        workspaceId,
        [{ workspace_id: workspaceId, cwd: workspace?.cwd }],
        panes,
      )
    )
      throw new Error(DOCUMENT_REFUSED);
    keepFolder(workspaceId, folder);
    return {
      ...workspace,
      cwd: folder,
      worktree: { ...workspace?.worktree, checkout_path: folder },
      [agentRoot]: folder,
    };
  }

  async function getWorkspace(
    workspaceId: string,
    params: Record<string, unknown>,
    readsDocument = false,
  ) {
    const result = await resources.getWorkspace({
      workspace_id: workspaceId,
    });
    const workspace = (result as any)?.workspace ?? result;
    if (params.document_folder !== undefined) {
      if (!readsDocument || params.agent_worktree !== undefined)
        throw new Error("A document opened from World is only read.");
      return documentWorkspace(workspaceId, workspace, params.document_folder);
    }
    if (params.agent_worktree === undefined) return workspace;
    if (!resolveAgentWorktreeTarget)
      throw new Error("Agent worktree selection is unavailable.");
    const selected = await resolveAgentWorktreeTarget(params.agent_worktree);
    if (selected.workspaceId !== workspaceId)
      throw new Error("Agent worktree no longer belongs to this workspace.");
    keepFolder(workspaceId, selected.root);
    return {
      ...workspace,
      cwd: selected.root,
      worktree: { ...workspace.worktree, checkout_path: selected.root },
      [agentRoot]: selected.root,
    };
  }

  async function fileTarget(params: Record<string, unknown>, method: string) {
    const workspaceId = String(params.workspace_id ?? "");
    if (!workspaceId) throw new Error(`${method} requires workspace_id`);
    const path = sanitizePreviewPath(params.path);
    if (!path) throw new Error(`${method} requires path`);
    refuseDocumentEscape(params, path);
    const workspace = await getWorkspace(workspaceId, params, true);
    const checkoutPath = await explorerRoot(workspaceId, workspace);
    // An absolute path never needs the room's folder (#1988).
    if (!checkoutPath && !isAbsolute(path))
      throw new Error("workspace has no directory path");
    return { workspaceId, workspace, checkoutPath, path };
  }

  async function downloadTarget(
    params: Record<string, unknown>,
    method = "file.download",
  ) {
    const workspaceId = String(params.workspace_id ?? "");
    if (!workspaceId) throw new Error(`${method} requires workspace_id`);
    const path =
      params.scope === "filesystem"
        ? sanitizeFilesystemPath(params.path)
        : sanitizeExplorerPath(params.path);
    if (!path) throw new Error(`${method} requires path`);
    refuseDocumentEscape(params, path);
    const workspace = await getWorkspace(workspaceId, params, true);
    const checkoutPath = await explorerRoot(workspaceId, workspace);
    if (!checkoutPath) throw new Error("workspace has no directory path");
    return { checkoutPath, path };
  }

  async function uploadTarget(params: Record<string, unknown>) {
    const workspaceId = String(params.workspace_id ?? "");
    if (!workspaceId) throw new Error("file.upload requires workspace_id");
    const directory = sanitizeExplorerPath(params.directory);
    const filename = sanitizeUploadFilename(params.filename);
    const workspace = await getWorkspace(workspaceId, params);
    const checkoutPath = await explorerRoot(workspaceId, workspace);
    if (!checkoutPath) throw new Error("workspace has no directory path");
    return { workspaceId, checkoutPath, directory, filename };
  }

  async function deleteTarget(params: Record<string, unknown>) {
    const workspaceId = String(params.workspace_id ?? "");
    if (!workspaceId) throw new Error("file.delete requires workspace_id");
    const path = sanitizeExplorerPath(params.path);
    if (!path) throw new Error("file.delete requires path");
    const workspace = await getWorkspace(workspaceId, params);
    const checkoutPath = await explorerRoot(workspaceId, workspace);
    if (!checkoutPath) throw new Error("workspace has no directory path");
    return { workspaceId, checkoutPath, path };
  }

  async function listFiles(params: Record<string, unknown>) {
    const workspaceId = String(params.workspace_id ?? "");
    if (!workspaceId) throw new Error("file.list requires workspace_id");
    const workspace = await getWorkspace(workspaceId, params);
    const checkoutPath = await explorerRoot(workspaceId, workspace);
    if (!checkoutPath) throw new Error("workspace has no directory path");
    const filesystem = params.scope === "filesystem";
    const rootPath = filesystem
      ? sanitizeFilesystemPath(params.path || checkoutPath)
      : checkoutPath;
    const relativePath = filesystem ? "" : sanitizeExplorerPath(params.path);
    const showHidden = params.show_hidden === true;
    const host = sshHost();
    const list = host
      ? await listRemoteFiles({
          shell: hostShell?.(),
          host,
          rootPath,
          relativePath,
          showHidden,
          runProcessWithCodeTimeout,
          shQuote,
        })
      : await listLocalFiles(rootPath, relativePath, showHidden, filesystem);
    if (list.entries.length) {
      const shell = hostShell?.();
      const directory = relativePath
        ? `${list.root}/${relativePath}`
        : list.root;
      const ignored = shell
        ? await shell
            .exec(
              ["git", "-C", directory, "check-ignore", "--stdin", "-z"],
              GIT_DIFF_TIMEOUT_MS,
              Buffer.from(
                list.entries.map((entry) => entry.name).join("\0") + "\0",
              ),
            )
            .then(
              (reply) =>
                new Set(
                  reply.code === 0
                    ? reply.stdout.toString("utf8").split("\0").filter(Boolean)
                    : [],
                ),
            )
        : await collectIgnoredNames({
            runProcess: runProcessWithInputTimeout,
            host,
            directory,
            names: list.entries.map((entry) => entry.name),
            shQuote,
          });
      if (ignored.size) {
        list.entries = list.entries.map((entry) =>
          ignored.has(entry.name) ? { ...entry, ignored: true } : entry,
        );
      }
    }
    if (filesystem) {
      const directory = list.root.replace(/\\/g, "/").replace(/\/+$/, "");
      list.entries = list.entries.map((entry) => ({
        ...entry,
        path: `${directory}/${entry.name}`,
      }));
    }
    return {
      ...list,
      ...(filesystem ? { scope: "filesystem" as const } : {}),
      workspace_id: workspaceId,
      repo_name: workspace?.worktree?.repo_name ?? workspace?.label ?? "",
      checkout_path: checkoutPath,
    };
  }

  async function readFile(params: Record<string, unknown>) {
    const { workspaceId, workspace, checkoutPath, path } = await fileTarget(
      params,
      "file.read",
    );
    const host = sshHost();
    const shell = hostShell?.();
    const preview = await (shell
      ? readHostFile({ shell, rootPath: checkoutPath, requestedPath: path })
      : host
        ? readRemoteFile({
            host,
            rootPath: checkoutPath,
            requestedPath: path,
            runProcessWithCodeTimeout,
            shQuote,
          })
        : readLocalFile(checkoutPath, path)
    ).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      if (/ENOENT|No such file/i.test(message))
        throw new Error(
          `File not found: ${isAbsolute(path) ? path : `${checkoutPath}/${path}`}`,
        );
      throw error;
    });
    // Location is observed on the same host as the file, never guessed by a view.
    const absolute = preview.path.startsWith("/")
      ? preview.path
      : `${preview.root}/${preview.path}`;
    const directory =
      preview.type === "directory" ? absolute : dirname(absolute);
    const gitLocation = [
      "git",
      "-C",
      directory,
      "rev-parse",
      "--show-toplevel",
      "--abbrev-ref",
      "HEAD",
    ];
    const location = await (shell
      ? shell.exec(gitLocation, GIT_DIFF_TIMEOUT_MS).then((result) => ({
          ...result,
          stdout: result.stdout.toString("utf8"),
        }))
      : runProcessWithCodeTimeout(
          bindProcess(
            host
              ? sshReadCommandArgv(
                  host,
                  `git -C ${shQuote(directory)} rev-parse --show-toplevel --abbrev-ref HEAD`,
                  [],
                  "files.location",
                )
              : gitLocation,
          ),
          GIT_DIFF_TIMEOUT_MS,
        )
    ).catch(() => null);
    // An unborn repository reports its root before failing to resolve HEAD.
    const [repoRoot, branch] = location?.stdout.trim().split("\n") ?? [];
    const root = repoRoot && isAbsolute(repoRoot) ? repoRoot : directory;
    return {
      ...preview,
      file_location: {
        root,
        label: basename(root),
        ...(location?.code === 0 && branch ? { branch } : {}),
      },
      workspace_id: workspaceId,
      repo_name: workspace?.worktree?.repo_name ?? workspace?.label ?? "",
      checkout_path: checkoutPath,
    };
  }

  async function searchFiles(params: Record<string, unknown>) {
    const workspaceId = String(params.workspace_id ?? "");
    if (!workspaceId) throw new Error("file.search requires workspace_id");
    if (params.mode !== "files" && params.mode !== "content") {
      throw new Error("invalid file.search mode");
    }
    if (
      typeof params.query !== "string" ||
      !params.query.trim() ||
      params.query.length > 512 ||
      /[\x00-\x1f\x7f]/.test(params.query)
    ) {
      throw new Error("invalid file.search query");
    }
    const workspace = await getWorkspace(workspaceId, params);
    const root = await explorerRoot(workspaceId, workspace);
    if (!root) throw new Error("workspace has no directory path");
    const result = await searchWorkspaceFiles({
      root,
      host: sshHost(),
      bindProcess,
      query: params.query.trim(),
      mode: params.mode,
      showHidden: params.show_hidden === true,
      shQuote,
    });
    return { ...result, workspace_id: workspaceId, root };
  }

  async function revealFile(
    params: Record<string, unknown>,
    clientAddress: string,
  ) {
    if (sshHost() || !canRevealFiles(clientAddress)) {
      throw new Error(
        "file.reveal requires host opt-in, a local profile and a loopback peer",
      );
    }
    const scope = params.scope ?? "workspace";
    if (scope !== "workspace" && scope !== "filesystem") {
      throw new Error("invalid file.reveal scope");
    }
    if (params.source !== undefined && params.source !== "changes") {
      throw new Error("invalid file.reveal source");
    }
    const changes = params.source === "changes";
    if (changes && scope !== "workspace") {
      throw new Error("Changes reveal requires a Git-root-relative path");
    }
    const workspaceId = String(params.workspace_id ?? "");
    if (!workspaceId) throw new Error("file.reveal requires workspace_id");
    if (typeof params.path !== "string" || !params.path) {
      throw new Error("file.reveal requires path");
    }
    const workspace = await getWorkspace(workspaceId, params);
    const root = changes
      ? await gitRoot(workspaceId, workspace)
      : await explorerRoot(workspaceId, workspace);
    if (!root) throw new Error("workspace has no directory path");
    return revealPath(root, params.path, {
      scope,
      nearestExistingAncestor: changes,
    });
  }

  async function resolveFiles(params: Record<string, unknown>) {
    const workspaceId = String(params.workspace_id ?? "");
    if (!workspaceId) throw new Error("file.resolve requires workspace_id");
    const rawPaths = Array.isArray(params.paths) ? params.paths : [];
    const candidates: FileResolution[] = [];
    const seen = new Set<string>();
    for (const value of rawPaths.slice(0, MAX_FILE_RESOLUTION_CANDIDATES)) {
      if (typeof value !== "string") continue;
      const candidate = value.trim();
      if (
        !candidate ||
        candidate.length > MAX_FILE_RESOLUTION_PATH_LENGTH ||
        seen.has(candidate)
      ) {
        continue;
      }
      try {
        const sanitized = sanitizePreviewPath(candidate);
        const path = sanitized.startsWith("/")
          ? sanitized
          : sanitized
              .split("/")
              .filter((part) => part && part !== ".")
              .join("/");
        if (!path) continue;
        candidates.push({ candidate, path });
        seen.add(candidate);
      } catch {
        // Invalid candidates are unresolved rather than failing the whole batch.
      }
    }
    if (candidates.length === 0) {
      return { workspace_id: workspaceId, files: [] };
    }
    const workspace = await getWorkspace(workspaceId, params);
    const checkoutPath = await explorerRoot(workspaceId, workspace);
    if (!checkoutPath) throw new Error("workspace has no directory path");
    const paths = Array.from(new Set(candidates.map((entry) => entry.path)));
    const host = sshHost();
    const existing = host
      ? await resolveRemoteFilePaths({
          shell: hostShell?.(),
          host,
          rootPath: checkoutPath,
          requestedPaths: paths,
          runProcessWithCodeTimeout,
          shQuote,
        })
      : await resolveLocalFilePaths(checkoutPath, paths);
    const existingPaths = new Set(existing);
    return {
      workspace_id: workspaceId,
      checkout_path: checkoutPath,
      files: candidates.filter((entry) => existingPaths.has(entry.path)),
    };
  }

  async function downloadFile(params: Record<string, unknown>) {
    const { checkoutPath, path } = await downloadTarget(params);
    const host = sshHost();
    if (params.inline === true && isHtmlPath(path)) {
      const headers = {
        "content-type": "text/html; charset=utf-8",
        "content-disposition": inlineContentDisposition(path.split("/").pop()!),
        "content-security-policy": HTML_PREVIEW_CSP,
        "referrer-policy": "no-referrer",
        "x-content-type-options": "nosniff",
        "cache-control": "private, no-store",
      };
      try {
        const readResource = (resourcePath: string, limit: number) =>
          readHtmlPreviewFile({
            shell: hostShell?.(),
            rootPath: checkoutPath,
            path: resourcePath,
            limit,
            host,
            runProcessWithCodeTimeout,
            shQuote,
          });
        const document = await readResource(path, HTML_PREVIEW_MAX_BYTES);
        return new Response(await renderHtmlPreview(document, readResource), {
          headers,
        });
      } catch (error) {
        const status = error instanceof HtmlPreviewError ? error.status : 400;
        const message =
          status === 413
            ? "HTML is too large to render, or its static resources exceed the preview limits. Use Source or Download."
            : "Unable to render HTML. Preview requires a readable UTF-8 HTML file and static resources inside the workspace. Use Source or Download.";
        return new Response(message, {
          status,
          headers: { ...headers, "content-type": "text/plain; charset=utf-8" },
        });
      }
    }
    const options = {
      inline: params.inline === true,
      range: typeof params.range === "string" ? params.range : undefined,
      ifRange:
        typeof params.if_range === "string" ? params.if_range : undefined,
    };
    let download: FileDownloadResult;
    try {
      download = host
        ? await downloadRemoteFile({
            shell: hostShell?.(),
            host,
            rootPath: checkoutPath,
            requestedPath: path,
            runProcessWithCodeTimeout,
            shQuote,
            options,
          })
        : await downloadLocalFile(
            checkoutPath,
            path,
            runBinaryProcessWithTimeout,
            options,
          );
    } catch (error) {
      if (!(error instanceof FileDownloadError)) throw error;
      return new Response(error.message, {
        status: error.status,
        headers: {
          "cache-control": "private, no-store",
          "x-content-type-options": "nosniff",
          ...(error.status === 416
            ? { "content-range": `bytes */${error.size}` }
            : {}),
        },
      });
    }
    const inlineMime =
      options.inline && download.contentType !== "application/gzip"
        ? inlinePreviewMimeForPath(download.path)
        : null;
    const headers: Record<string, string> = {
      "content-type": inlineMime ?? download.contentType,
      "content-length": String(download.size),
      "content-disposition": inlineMime
        ? inlineContentDisposition(download.filename)
        : downloadContentDisposition(download.filename),
      "x-file-path": encodeURIComponent(download.path),
    };
    if (download.acceptRanges) headers["accept-ranges"] = "bytes";
    if (download.contentRange) headers["content-range"] = download.contentRange;
    if (inlineMime) {
      headers["cache-control"] = "private, no-store";
      headers["x-content-type-options"] = "nosniff";
    }
    if (inlineMime === "image/svg+xml") {
      // SVGs are inert in <img>. Keep direct navigation to the same endpoint
      // isolated too, without granting workspace content the Studio origin.
      headers["content-security-policy"] =
        "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:";
    }
    return new Response(download.body, {
      status: download.contentRange ? 206 : 200,
      headers,
    });
  }

  async function uploadFile(params: Record<string, unknown>, request: Request) {
    const { workspaceId, checkoutPath, directory, filename } =
      await uploadTarget(params);
    const body = Buffer.from(await request.arrayBuffer());
    const host = sshHost();
    const upload = host
      ? await uploadRemoteFile({
          shell: hostShell?.(),
          runProcessWithInputTimeout,
          host,
          rootPath: checkoutPath,
          directory,
          filename,
          body,
          shQuote,
        })
      : await uploadLocalFile(checkoutPath, directory, filename, body);
    return {
      workspace_id: workspaceId,
      directory,
      filename,
      ...upload,
    };
  }

  async function deleteFile(params: Record<string, unknown>) {
    const { workspaceId, checkoutPath, path } = await deleteTarget(params);
    const host = sshHost();
    const deleted = host
      ? await deleteRemoteFile({
          shell: hostShell?.(),
          host,
          rootPath: checkoutPath,
          requestedPath: path,
          runProcessWithCodeTimeout,
          shQuote,
        })
      : await deleteLocalFile(checkoutPath, path);
    return {
      workspace_id: workspaceId,
      ...deleted,
    };
  }

  async function mutateFile(params: Record<string, unknown>, move: boolean) {
    const method = move ? "file.move" : "file.mkdir";
    const workspaceId = String(params.workspace_id ?? "");
    if (!workspaceId) throw new Error(`${method} requires workspace_id`);
    if (params.scope !== undefined && params.scope !== "workspace")
      throw new Error(`${method} only supports workspace scope`);
    const directory = sanitizeMutationPath(params.directory ?? "");
    const path = move ? sanitizeMutationPath(params.path) : undefined;
    if (move && !path) throw new Error("file.move requires path");
    const name =
      path === undefined
        ? sanitizeUploadFilename(params.name)
        : path.split("/").pop()!;
    const workspace = await getWorkspace(workspaceId, params);
    const rootPath = await explorerRoot(workspaceId, workspace);
    if (!rootPath) throw new Error("workspace has no directory path");
    const host = sshHost();
    const result = host
      ? await mutateRemoteFile({
          shell: hostShell?.(),
          host,
          rootPath,
          directory,
          name,
          path,
          runProcessWithCodeTimeout,
        })
      : path === undefined
        ? await createLocalDirectory(rootPath, directory, name)
        : await moveLocalFile(rootPath, path, directory);
    return { workspace_id: workspaceId, ...result };
  }

  async function gitRoot(workspaceId: string, workspace: any) {
    if (workspace[agentRoot]) return workspace[agentRoot] as string;
    const host = sshHost();
    const tried = new Set<string>();
    let lastError = "workspace is not inside a git repository";

    const resolveCandidate = async (candidate: unknown) => {
      if (typeof candidate !== "string" || !candidate || tried.has(candidate)) {
        return null;
      }
      tried.add(candidate);
      const argv = host
        ? sshReadCommandArgv(
            host,
            `git -C ${shQuote(candidate)} rev-parse --show-toplevel`,
          )
        : ["git", "-C", candidate, "rev-parse", "--show-toplevel"];
      const result = await runProcessWithCodeTimeout(argv, GIT_DIFF_TIMEOUT_MS);
      if (result.code === 0 && result.stdout.trim())
        return result.stdout.trim();
      lastError = (
        result.stderr ||
        result.stdout ||
        "workspace is not inside a git repository"
      )
        .trim()
        .slice(0, 1000);
      return null;
    };

    // A pane's foreground process can belong to an agent plugin rather than
    // the checkout. Use stable workspace identity first, then probe pane cwd,
    // and only treat foreground_cwd as a final fallback for interactive shells.
    const workspaceRoot = await resolveCandidate(getCheckoutPath(workspace));
    if (workspaceRoot) return workspaceRoot;

    const paneResult = await resources.listTerminals({});
    const panes = Array.isArray((paneResult as any)?.panes)
      ? (paneResult as any).panes
      : [];
    const pane =
      panes.find(
        (item: any) => item?.workspace_id === workspaceId && item?.focused,
      ) ?? panes.find((item: any) => item?.workspace_id === workspaceId);
    for (const candidate of [pane?.cwd, pane?.foreground_cwd]) {
      const root = await resolveCandidate(candidate);
      if (root) return root;
    }
    if (tried.size === 0) throw new Error("workspace has no directory path");
    throw new Error(lastError);
  }

  async function workspaceAndGitRoot(
    params: Record<string, unknown>,
    method = "git diff",
  ) {
    const workspaceId = String(params.workspace_id ?? "");
    if (!workspaceId) throw new Error(`${method} requires workspace_id`);
    const workspace = await getWorkspace(workspaceId, params);
    const root = await gitRoot(workspaceId, workspace);
    return { workspaceId, workspace, root };
  }

  async function readGitDiffSummary(params: Record<string, unknown>) {
    const { workspaceId, workspace, root } = await workspaceAndGitRoot(params);
    return readDiffSummary({
      workspaceId,
      workspace,
      root,
      params,
      host: sshHost(),
      shQuote,
      runProcessWithCodeTimeout,
      lastStepBaselines,
    });
  }

  async function readWorkspacePullRequest(params: Record<string, unknown>) {
    let { root } = await workspaceAndGitRoot(params, "git.pull_request");
    if (params.worktree_path !== undefined) {
      const listed = (await resources.listWorktrees({
        workspace_id: String(params.workspace_id ?? ""),
      })) as {
        worktrees?: {
          path: string;
          is_bare?: boolean;
          is_prunable?: boolean;
        }[];
      };
      const worktree = listed.worktrees?.find(
        (entry) => entry.path === params.worktree_path,
      );
      // A definite answer, unlike transport failures: the browser must not
      // keep showing this target's previous request as last known.
      if (!worktree)
        return {
          state: "error" as const,
          root: "",
          branch: "",
          remotes: [],
          refreshedAt: new Date().toISOString(),
          message: "Worktree is unavailable in this repository.",
        };
      if (worktree.is_bare || worktree.is_prunable)
        return {
          state: "unsupported" as const,
          root: worktree.path,
          branch: "",
          remotes: [],
          refreshedAt: new Date().toISOString(),
          message: "Bare or prunable worktrees cannot resolve PR/MR status.",
        };
      root = worktree.path;
    }
    return readPullRequestStatus(
      { root, host: sshHost(), shQuote, runProcessWithCodeTimeout },
      params,
    );
  }

  async function readGitDiffFile(params: Record<string, unknown>) {
    const { workspaceId, root } = await workspaceAndGitRoot(params);
    return readDiffFile({
      workspaceId,
      root,
      params,
      host: sshHost(),
      shQuote,
      runProcessWithCodeTimeout,
      lastStepBaselines,
    });
  }

  async function gitHistoryContext(params: Record<string, unknown>) {
    const { workspaceId, root } = await workspaceAndGitRoot(
      params,
      "git history",
    );
    return {
      workspaceId,
      context: { root, host: sshHost(), shQuote, runProcessWithCodeTimeout },
    };
  }

  async function readGitCommits(params: Record<string, unknown>) {
    const { context } = await gitHistoryContext(params);
    return listCommits(context, params);
  }

  async function readGitCommit(params: Record<string, unknown>) {
    const { context } = await gitHistoryContext(params);
    return readCommit(context, params.sha);
  }

  async function readGitCommitFile(params: Record<string, unknown>) {
    const { workspaceId, context } = await gitHistoryContext(params);
    return {
      workspace_id: workspaceId,
      root: context.root,
      ...(await readCommitFile(context, params)),
    };
  }

  async function readGitCommitPreview(params: Record<string, unknown>) {
    const { workspaceId, context } = await gitHistoryContext(params);
    return {
      workspace_id: workspaceId,
      root: context.root,
      ...(await readCommitPreview(context, params)),
    };
  }

  async function runGitPull(params: Record<string, unknown>) {
    const { workspaceId, root } = await workspaceAndGitRoot(params);
    return pullGit({
      workspaceId,
      root,
      host: sshHost(),
      shQuote,
      runProcessWithCodeTimeout,
    });
  }

  async function runWorkspaceGitFileAction(params: Record<string, unknown>) {
    const { workspaceId, root } = await workspaceAndGitRoot(
      params,
      "git.file_action",
    );
    const result = await runGitFileAction({
      context: { root, host: sshHost(), shQuote, runProcessWithCodeTimeout },
      params,
    });
    return { workspace_id: workspaceId, root, ...result };
  }

  async function runWorkspaceGitRepoAction(params: Record<string, unknown>) {
    const { workspaceId, root } = await workspaceAndGitRoot(
      params,
      "git.repo_action",
    );
    const result = await runGitRepoAction({
      context: { root, host: sshHost(), shQuote, runProcessWithCodeTimeout },
      params,
    });
    return { workspace_id: workspaceId, root, ...result };
  }

  return {
    listWorkspaceFiles: listFiles,
    resolveWorkspaceFiles: resolveFiles,
    readWorkspaceFile: readFile,
    searchWorkspaceFiles: searchFiles,
    revealWorkspaceFile: revealFile,
    downloadWorkspaceFile: downloadFile,
    uploadWorkspaceFile: uploadFile,
    deleteWorkspaceFile: deleteFile,
    createWorkspaceDirectory: (params: Record<string, unknown>) =>
      mutateFile(params, false),
    moveWorkspaceFile: (params: Record<string, unknown>) =>
      mutateFile(params, true),
    readGitDiffSummary,
    readWorkspacePullRequest,
    readGitDiffFile,
    readGitCommits,
    readGitCommit,
    readGitCommitFile,
    readGitCommitPreview,
    runGitPull,
    runWorkspaceGitFileAction,
    runWorkspaceGitRepoAction,
    resolveWorkspaceGitRoot: workspaceAndGitRoot,
  };
}
