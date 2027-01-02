import { Code2 } from "lucide-react";
import type { ConnectionClient } from "../../connectionClient";
import { absoluteFilePath, openFileInCode } from "./openInCode";

/**
 * Open in Code on a file preview's head (FilePreviewContent.tsx): shown for
 * a file whose checkout World names absolutely, on a published generation.
 */
export function OpenInCodeButton({
  client,
  root,
  path,
  line,
  workspaceId,
}: {
  client: Pick<ConnectionClient, "connectionId" | "serverRuntimeGeneration">;
  root: string;
  path: string;
  line?: number | null;
  workspaceId?: string;
}) {
  if (!root.startsWith("/") || client.serverRuntimeGeneration === null)
    return null;
  return (
    <button
      type="button"
      className="file-preview-refresh file-preview-open-code"
      title="Open in Code"
      aria-label="Open in Code"
      onClick={() =>
        openFileInCode(client, {
          path: absoluteFilePath(root, path),
          ...(line ? { line } : {}),
          ...(workspaceId ? { workspaceId } : {}),
        })
      }
    >
      <Code2 size={13} aria-hidden="true" />
    </button>
  );
}
