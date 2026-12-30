/** The project a folder belongs to, as every view names it. */
export type WorldProject = {
  /** `github:<owner/repository>` or `folder:<path>`; per connection. */
  id: string;
  name: string;
  /** Its main folder on the host. */
  path: string;
};

export function folderName(path: string) {
  return (
    path
      .replace(/[\\/]+$/u, "")
      .split(/[\\/]/u)
      .pop() || path
  );
}

/** A folder World has no repository for is its own project. */
export const folderProject = (path: string): WorldProject => ({
  id: `folder:${path}`,
  name: folderName(path),
  path,
});
