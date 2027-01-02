/**
 * The Library's link, hard-link, changed-file and missing-folder cases,
 * run against any host's file port: this computer, the stand-in hosts in
 * `host-access/testing/hosts.ts` and the CI test hosts (`scripts/test-hosts`).
 */
import { expect } from "bun:test";
import { posix as path } from "node:path";
import type {
  MemoryCatalog,
  MemoryMutation,
  MemoryRead,
  MemorySearch,
} from "../../../shared/memory";
import type { MemoryFiles } from "./files";
import { createMemoryHost } from "./host";
import { MemoryService } from "./service";

/** Sets up the host's synthetic files (its own tools, never World's port). */
export type LibraryHostFixture = {
  /** An empty folder on the host; the host's HOME is `<root>/home`. */
  root: string;
  write(file: string, text: string): Promise<void>;
  symlink(target: string, file: string): Promise<void>;
  hardlink(existing: string, file: string): Promise<void>;
  /** The file's text, or null when there is none. */
  text(file: string): Promise<string | null>;
  isLink(file: string): Promise<boolean>;
  /** Permission bits. */
  mode(file: string): Promise<number>;
};

export async function prepareLibraryCases(
  files: MemoryFiles,
  host: LibraryHostFixture,
) {
  const project = path.join(host.root, "project");
  const home = path.join(host.root, "home");
  await host.write(path.join(project, ".git/HEAD"), "ref: refs/heads/main\n");
  await host.write(path.join(project, "AGENTS.md"), "Shared instructions\n");
  // Inside the project: CLAUDE.md is AGENTS.md, and editable.
  await host.symlink("AGENTS.md", path.join(project, "CLAUDE.md"));
  // Out of the project: refused.
  await host.write(path.join(host.root, "outside.md"), "Private\n");
  await host.symlink(
    path.join(host.root, "outside.md"),
    path.join(project, "CLAUDE.local.md"),
  );
  // A hard link: refused.
  await host.hardlink(
    path.join(host.root, "outside.md"),
    path.join(project, ".claude/CLAUDE.md"),
  );
  await host.write(path.join(home, ".keep"), "");

  let hook: (() => Promise<void>) | null = null;
  let stageHook: (() => Promise<void>) | null = null;
  const watched: MemoryFiles = {
    ...files,
    async stage(folder, data, mode) {
      const made = await files.stage(folder, data, mode);
      const once = stageHook;
      stageHook = null;
      await once?.();
      return made;
    },
    async read(file, limit) {
      const got = await files.read(file, limit);
      const once = hook;
      hook = null;
      await once?.();
      return got;
    },
  };
  const service = new MemoryService({
    lease: () => ({
      generation: 1,
      isCurrent: () => true,
      runtime: {
        operations: {
          listWorkspaces: async () => ({
            workspaces: [
              { workspace_id: "w1", label: "Example", cwd: project },
            ],
          }),
          listTerminals: async () => ({
            panes: [
              {
                pane_id: "p1",
                workspace_id: "w1",
                cwd: project,
                agent: "claude",
              },
              { pane_id: "p2", workspace_id: "w1", cwd: project, agent: "pi" },
            ],
          }),
        },
        memoryHost: createMemoryHost({ files: () => watched }),
      },
    }),
    now: () => Date.now(),
  });
  const where = { connection_id: "host", connection_generation: 1 };
  const list = () => service.call("list", where) as Promise<MemoryCatalog>;
  const catalog = await list();
  const source = (file: string) =>
    catalog.sources.find((one) => one.path === path.join(project, file))!;
  const entry = (file: string) =>
    catalog.entries.find((one) => one.source_id === source(file)?.id);

  // A missing folder lists as missing.
  const memory = catalog.sources.find(
    (one) =>
      one.kind === "memory" && one.path.startsWith(`${home}/.claude/projects/`),
  )!;

  const at = (file: string) => ({
    ...where,
    source_id: source(file).id,
    path: path.basename(file),
  });
  const read = async () => {
    expect(memory.state).toBe("missing");
    expect(entry("CLAUDE.md")).toMatchObject({ state: "available" });
    expect(entry("CLAUDE.local.md")).toMatchObject({
      state: "refused",
      reason: "unsupported_file",
    });
    expect(entry(".claude/CLAUDE.md")).toMatchObject({
      state: "refused",
      reason: "unsupported_file",
    });
    const read = (await service.call("read", at("CLAUDE.md"))) as MemoryRead;
    expect(read.content).toBe("Shared instructions\n");
    for (const refused of ["CLAUDE.local.md", ".claude/CLAUDE.md"])
      await expect(service.call("read", at(refused))).rejects.toMatchObject({
        code: "refused",
      });
  };

  const updateConflict = async () => {
    const read = (await service.call("read", at("CLAUDE.md"))) as MemoryRead;
    // A file changed while it is read is a conflict, never half a read.
    hook = () =>
      host.write(path.join(project, "AGENTS.md"), "Changed meanwhile\n");
    await expect(service.call("read", at("CLAUDE.md"))).rejects.toMatchObject({
      code: "conflict",
    });
    // A stale revision is refused just before saving.
    await expect(
      service.call("update", {
        ...at("CLAUDE.md"),
        user_action: true,
        revision: read.revision,
        content: "Lost update\n",
      }),
    ).rejects.toMatchObject({ code: "conflict" });
  };

  const updateLink = async () => {
    const fresh = (await service.call("read", at("CLAUDE.md"))) as MemoryRead;
    const updated = (await service.call("update", {
      ...at("CLAUDE.md"),
      user_action: true,
      revision: fresh.revision,
      content: "Edited through the link\n",
    })) as MemoryMutation;
    expect(updated.status).toBe("updated");
    expect(await host.text(path.join(project, "AGENTS.md"))).toBe(
      "Edited through the link\n",
    );
    expect(await host.isLink(path.join(project, "CLAUDE.md"))).toBe(true);
    expect(await host.text(path.join(host.root, "outside.md"))).toBe(
      "Private\n",
    );
  };

  const updateStageConflict = async () => {
    await host.write(
      path.join(project, "AGENTS.md"),
      "Edited through the link\n",
    );
    // A same-size edit while the private copy is prepared must not be lost,
    // including on hosts whose stat timestamps have only whole seconds.
    const beforeStage = (await service.call(
      "read",
      at("CLAUDE.md"),
    )) as MemoryRead;
    stageHook = () =>
      host.write(path.join(project, "AGENTS.md"), "Update through the link\n");
    await expect(
      service.call("update", {
        ...at("CLAUDE.md"),
        user_action: true,
        revision: beforeStage.revision,
        content: "Lost staged save\n",
      }),
    ).rejects.toMatchObject({ code: "conflict" });
    expect(await host.text(path.join(project, "AGENTS.md"))).toBe(
      "Update through the link\n",
    );
    await host.write(
      path.join(project, "AGENTS.md"),
      "Edited through the link\n",
    );
  };

  const create = async () => {
    // A new memory in a folder that does not exist yet: made private.
    const created = (await service.call("create", {
      ...where,
      source_id: memory.id,
      path: "topic.md",
      user_action: true,
      content: "A synthetic decision\n",
    })) as MemoryMutation;
    expect(created.status).toBe("created");
    expect(await host.mode(path.join(memory.path, "topic.md"))).toBe(0o600);
    expect(await host.mode(memory.path)).toBe(0o700);
    stageHook = () =>
      host.write(path.join(memory.path, "raced.md/.keep"), "taken");
    await expect(
      service.call("create", {
        ...where,
        source_id: memory.id,
        path: "raced.md",
        user_action: true,
        content: "Do not put this in the new directory",
      }),
    ).rejects.toMatchObject({ code: "conflict" });
    expect(
      await host.text(path.join(memory.path, "raced.md/entry")),
    ).toBeNull();
    expect(await host.text(path.join(memory.path, "raced.md/.keep"))).toBe(
      "taken",
    );
    await expect(
      service.call("create", {
        ...where,
        source_id: memory.id,
        path: "topic.md",
        user_action: true,
        content: "Clobber",
      }),
    ).rejects.toMatchObject({ code: "conflict" });
    const found = (await service.call("search", {
      ...where,
      query: "synthetic decision",
    })) as MemorySearch;
    expect(found.matches.map((match) => match.entry.path)).toContain(
      "topic.md",
    );
  };

  const remove = async () => {
    await host.write(
      path.join(project, "AGENTS.md"),
      "Edited through the link\n",
    );
    // Deleting the link removes the link, never the file it leads to.
    const last = (await service.call("read", at("CLAUDE.md"))) as MemoryRead;
    expect(
      (
        (await service.call("delete", {
          ...at("CLAUDE.md"),
          user_action: true,
          confirmed: true,
          revision: last.revision,
        })) as MemoryMutation
      ).status,
    ).toBe("deleted");
    expect(await host.text(path.join(project, "CLAUDE.md"))).toBeNull();
    expect(await host.text(path.join(project, "AGENTS.md"))).toBe(
      "Edited through the link\n",
    );
  };
  const update = async () => {
    await updateConflict();
    await updateLink();
    await updateStageConflict();
  };
  return {
    read,
    update,
    updateConflict,
    updateLink,
    updateStageConflict,
    create,
    remove,
  };
}

/** All scenarios, in the same order, for the in-process file-port checks. */
export async function libraryCases(
  files: MemoryFiles,
  host: LibraryHostFixture,
) {
  const cases = await prepareLibraryCases(files, host);
  await cases.read();
  await cases.update();
  await cases.create();
  await cases.remove();
}
