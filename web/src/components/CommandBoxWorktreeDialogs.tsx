import { CreateWorkspaceDialog } from "./CreateWorkspaceDialog";
import { LazyWorktreeLifecycleDialog } from "./LazyWorktreeLifecycleDialog";
import { WorktreeHooksDialog } from "./WorktreeHooksDialog";
import { WorktreeLocationDialog } from "./WorktreeLocationDialog";
import { WorktreeOpenDialog } from "./WorktreeOpenDialog";

/** The workspace a dialog is open on, null when closed, and how to set it. */
type On = readonly [string | null, (workspaceId: string | null) => void];

/**
 * The command box's workspace and worktree dialogs. They stay mounted while
 * closed and keep their own steps, so the box keys them by connection and run.
 */
export function CommandBoxWorktreeDialogs({
  enabled,
  create: [creating, setCreating],
  open: [opening, setOpening],
  hooks: [hooks, setHooks],
  location: [location, setLocation],
  lifecycle: [lifecycle, setLifecycle],
}: {
  enabled: boolean;
  create: readonly [boolean, (open: boolean) => void];
  open: On;
  hooks: On;
  location: On;
  lifecycle: On;
}) {
  return (
    <>
      <CreateWorkspaceDialog
        open={enabled && creating}
        onClose={() => setCreating(false)}
      />
      <WorktreeOpenDialog
        open={enabled && !!opening}
        workspaceId={opening}
        onClose={() => setOpening(null)}
      />
      <WorktreeHooksDialog
        open={enabled && !!hooks}
        workspaceId={hooks ?? undefined}
        onClose={() => setHooks(null)}
      />
      <WorktreeLocationDialog
        open={!!location}
        workspaceId={location}
        onClose={() => setLocation(null)}
      />
      <LazyWorktreeLifecycleDialog
        open={enabled && !!lifecycle}
        workspaceId={lifecycle}
        onClose={() => setLifecycle(null)}
      />
    </>
  );
}
