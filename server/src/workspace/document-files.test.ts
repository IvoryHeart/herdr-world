import { expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { herdrRuntimeFixture } from "../adapters/testing/runtime";
import type { HerdrClient } from "../terminal/herdr-client";
import { workspaceFileParams } from "../http/workspace-file-params";
import { runProcessWithCodeTimeout, shQuote } from "../utils/process-utils";
import { DOCUMENT_REFUSED } from "../../../shared/worldDocument";
import { createFileHandlers } from "./files";
import {
  runBinaryProcessWithTimeout,
  runProcessWithInputTimeout,
} from "./process";

/**
 * `herdr-world open doc` (#1975): the host read of a document stays inside
 * the folder World showed it in, by real path, and only reads.
 */
async function documentHost() {
  const directory = await realpath(
    await mkdtemp(join(tmpdir(), "document-files-")),
  );
  const project = join(directory, "project");
  const scratch = join(directory, "scratch");
  const outside = join(directory, "private");
  await Promise.all([mkdir(project), mkdir(scratch), mkdir(outside)]);
  await writeFile(join(outside, "report.txt"), "outside text\n");
  await writeFile(join(project, "plan.md"), "# Plan\n");
  await symlink(join(outside, "report.txt"), join(project, "report.txt"));
  await writeFile(
    join(scratch, "report.html"),
    '<!doctype html><link rel="stylesheet" href="style.css"><h1>Report</h1>',
  );
  await writeFile(join(scratch, "style.css"), "h1 { color: teal; }");
  // Where the agent works now; a test moves it.
  const agent = { folder: scratch };
  const herdr = {
    async call(method: string) {
      if (method === "workspace.get") return { workspace: { cwd: project } };
      if (method === "pane.list")
        return {
          panes: [
            {
              workspace_id: "w1",
              cwd: project,
              foreground_cwd: agent.folder,
            },
            { workspace_id: "other", cwd: outside },
          ],
        };
      throw new Error(`unexpected call ${method}`);
    },
  };
  const files = createFileHandlers({
    runBinaryProcessWithTimeout,
    bindProcess: (argv) => argv,
    runProcessWithInputTimeout,
    ...herdrRuntimeFixture(herdr as HerdrClient),
    sshHost: () => undefined,
    runProcessWithCodeTimeout,
    shQuote,
    // An agent worktree Files read resolves to where the agent works now.
    resolveAgentWorktreeTarget: async () => ({
      root: agent.folder,
      workspaceId: "w1",
    }),
  });
  return { directory, project, scratch, outside, files, agent };
}

test("a document symlink leading out of its folder is refused at the host read", async () => {
  const { directory, project, files } = await documentHost();
  try {
    const read = (path: string) =>
      files.readWorkspaceFile({
        workspace_id: "w1",
        document_folder: project,
        path,
      });
    expect((await read("plan.md")).text).toBe("# Plan\n");
    await expect(read("report.txt")).rejects.toThrow("escaped");
    // A document read never takes an absolute path, even one inside.
    await expect(read(join(project, "plan.md"))).rejects.toThrow(
      DOCUMENT_REFUSED,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("a document is read only from the room's or its agents' folders on the host", async () => {
  const { directory, outside, project, files } = await documentHost();
  try {
    for (const folder of [outside, "/", directory, join(project, "..")])
      await expect(
        files.readWorkspaceFile({
          workspace_id: "w1",
          document_folder: folder,
          path: "report.txt",
        }),
      ).rejects.toThrow(DOCUMENT_REFUSED);
    // Only reads take a document folder.
    await expect(
      files.listWorkspaceFiles({
        workspace_id: "w1",
        document_folder: project,
      }),
    ).rejects.toThrow("only read");
    await expect(
      files.uploadWorkspaceFile(
        {
          workspace_id: "w1",
          document_folder: project,
          directory: "",
          filename: "x.txt",
        },
        new Request("https://world.example.test/file/upload", {
          method: "POST",
          body: "x",
        }),
      ),
    ).rejects.toThrow("only read");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("HTML in an agent's working folder reads relative to it and renders with its resources", async () => {
  const { directory, scratch, files } = await documentHost();
  try {
    const preview = await files.readWorkspaceFile({
      workspace_id: "w1",
      document_folder: scratch,
      path: "report.html",
    });
    // Relative to its folder, so Files' preview offers the rendered HTML.
    expect(preview.root).toBe(scratch);
    expect(preview.path).toBe("report.html");
    const url = new URL("https://world.example.test/file/download");
    url.searchParams.set("workspace_id", "w1");
    url.searchParams.set("path", "report.html");
    url.searchParams.set("inline", "1");
    url.searchParams.set("document_folder", scratch);
    const response = await files.downloadWorkspaceFile(
      workspaceFileParams(url),
    );
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("<h1>Report</h1>");
    // Its stylesheet, from the same folder, is inlined.
    expect(html).toContain(
      `data:text/css;base64,${Buffer.from("h1 { color: teal; }").toString("base64")}`,
    );
    url.searchParams.set("scope", "filesystem");
    url.searchParams.set("path", join(scratch, "report.html"));
    await expect(
      files.downloadWorkspaceFile(workspaceFileParams(url)),
    ).rejects.toThrow(DOCUMENT_REFUSED);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("an open document keeps reading by its own path after the agent moves to another folder", async () => {
  const { directory, scratch, outside, files, agent } = await documentHost();
  const next = join(directory, "next");
  const worktree = join(directory, "worktree");
  await Promise.all([mkdir(next), mkdir(worktree)]);
  await writeFile(join(worktree, "notes.md"), "# Notes\n");
  try {
    const read = (folder: string, path: string) =>
      files.readWorkspaceFile({
        workspace_id: "w1",
        document_folder: folder,
        path,
      });
    // Opened while the agent works in its scratch folder.
    expect((await read(scratch, "report.html")).path).toBe("report.html");
    // The agent moves on; the open document still reads, and refreshes.
    agent.folder = next;
    await writeFile(join(scratch, "report.html"), "<h1>Updated</h1>");
    expect((await read(scratch, "report.html")).text).toBe("<h1>Updated</h1>");
    // Its real-path containment still holds in the kept folder.
    await symlink(join(outside, "report.txt"), join(scratch, "out.txt"));
    await expect(read(scratch, "out.txt")).rejects.toThrow("escaped");
    // A folder World never showed documents from stays refused.
    await expect(read(outside, "report.txt")).rejects.toThrow(DOCUMENT_REFUSED);

    // Files read the agent's worktree, then the agent moved: the file it
    // showed keeps reading from that worktree folder as a document.
    agent.folder = worktree;
    await files.readWorkspaceFile({
      workspace_id: "w1",
      agent_worktree: { candidateId: "synthetic" },
      path: "notes.md",
    });
    agent.folder = next;
    expect((await read(worktree, "notes.md")).text).toBe("# Notes\n");
    // Kept only for the room it was shown in.
    await expect(
      files.readWorkspaceFile({
        workspace_id: "other",
        document_folder: worktree,
        path: "notes.md",
      }),
    ).rejects.toThrow(DOCUMENT_REFUSED);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
