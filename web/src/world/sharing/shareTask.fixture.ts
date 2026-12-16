import type { ShareTask, WorldShareTasks } from "../../../../shared/shareTasks";

export const me = { world: "a1b2c3d4e5f60718", name: "Dev A" };
export const other = { world: "b1b2c3d4e5f60718", name: "Dev B" };

export const task = (
  id: string,
  patch: Partial<ShareTask> = {},
): ShareTask => ({
  id,
  title: `Task ${id}`,
  body: "",
  owner: me,
  helpers: [],
  branch: `share/${id}`,
  worktree: `/workspace/tasks/${id}`,
  revision: 3,
  ...patch,
});

/** What World publishes for one shared container, as this World's person. */
export const published = (
  tasks: ShareTask[],
  state: "ready" | "reading" | "unavailable" = "ready",
): WorldShareTasks => ({
  me,
  hosts: [
    {
      connection_id: "box",
      generation: 4,
      state,
      as_of: 1,
      revision: 2,
      tasks,
      ...(state === "unavailable" ? { reason: "The container is busy." } : {}),
    },
  ],
});
