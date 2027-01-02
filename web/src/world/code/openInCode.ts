import { isWorldOpenPath } from "../../../../shared/worldOpen";
import type { ConnectionClient } from "../../connectionClient";
import { requestWorldOpen } from "../worldOpenRequest";

/** The absolute path of a file World shows relative to its checkout. */
export function absoluteFilePath(root: string, path: string): string {
  if (path.startsWith("/")) return path;
  return `${root.replace(/\/+$/, "")}/${path.replace(/^\.?\/+/, "")}`;
}

/**
 * Open one file in the Code view, as `herdr-world open file PATH --code`
 * does: on the connection and runtime generation World published for the
 * view that asked. False when there is no published generation to name.
 */
export function openFileInCode(
  client: Pick<ConnectionClient, "connectionId" | "serverRuntimeGeneration">,
  file: { path: string; line?: number; workspaceId?: string },
): boolean {
  const generation = client.serverRuntimeGeneration;
  if (generation === null || !isWorldOpenPath(file.path)) return false;
  const name = file.path.slice(file.path.lastIndexOf("/") + 1) || file.path;
  requestWorldOpen({
    kind: "file",
    connection_id: client.connectionId,
    generation,
    ...(file.workspaceId ? { workspace_id: file.workspaceId } : {}),
    path: file.path,
    ...(file.line ? { line: file.line } : {}),
    label: file.line ? `${name}:${file.line}` : name,
  });
  return true;
}

/**
 * Changes' Open in Code menu item for a file (DiffViewerPanel.tsx): none for
 * a folder, a deleted file or a checkout World can't name absolutely.
 */
export function openInCodeMenuItems(
  client: Pick<ConnectionClient, "connectionId" | "serverRuntimeGeneration">,
  root: string | undefined,
  menu: { path: string; directory?: boolean; entries: { status: string }[] },
  workspaceId: string | undefined,
) {
  if (
    menu.directory ||
    !root?.startsWith("/") ||
    client.serverRuntimeGeneration === null ||
    menu.entries.every((entry) => entry.status === "deleted")
  )
    return [];
  const path = absoluteFilePath(root, menu.path);
  return [
    {
      key: "open-code",
      label: "Open in Code",
      action: () =>
        openFileInCode(client, {
          path,
          ...(workspaceId ? { workspaceId } : {}),
        }),
    },
  ];
}
