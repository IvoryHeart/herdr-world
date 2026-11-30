import { expect, test } from "bun:test";
import { sourceLinksFixture } from "./testing/source-links.fixture";
import { sourceFileOnHost } from "../../../web/src/sourceFileLinks";

test("host links keep real worktree contents, ignored files, sibling identity and path confinement", async () => {
  const f = await sourceLinksFixture();
  try {
    for (const kind of ["linked", "ignored"] as const) {
      const link = sourceFileOnHost(f.main, { path: f.paths[kind], line: 12 });
      expect(link).not.toBeNull();
      const read = (await f.call("file.read", { path: link!.path })) as {
        text: string;
      };
      expect(read.text).toContain(`// ${kind} line 12`);
    }
    expect(sourceFileOnHost(f.main, { path: f.paths.sibling })).toEqual({
      path: f.paths.sibling,
    });
    expect(sourceFileOnHost(f.main, { path: f.paths.missing })).toEqual({
      path: f.paths.missing,
    });
    const linked = (await f.call("file.read", { path: f.paths.linked })) as {
      file_location: { root: string; label: string; branch: string };
    };
    expect(linked.file_location).toEqual({
      root: f.linked,
      label: "topic",
      branch: "topic",
    });
    const sibling = (await f.call("file.read", { path: f.paths.sibling })) as {
      file_location: { root: string; label: string };
    };
    expect(sibling.file_location).toMatchObject({
      root: f.sibling,
      label: "reference",
    });
    const observation =
      f.observation as import("../../../shared/agentWorktree").AgentWorktreeObservation;
    const target = {
      subject: observation.subject,
      candidateId: observation.selectedCandidateId,
      revision: observation.revision,
    };
    for (const mismatch of [
      { connectionId: "other" },
      { generation: f.generation + 1 },
      { paneId: "other" },
    ]) {
      await expect(
        f.call("file.read", {
          path: f.paths.sibling,
          agent_worktree: {
            ...target,
            subject: { ...target.subject, ...mismatch },
          },
        }),
      ).rejects.toThrow();
    }
    // Host filesystem browsing already admits absolute paths on this host.
    expect(
      (
        (await f.call("file.read", { path: f.paths.sibling })) as {
          text: string;
        }
      ).text,
    ).toContain("sibling line 12");
    await expect(
      f.call("file.read", { path: f.paths.missing }),
    ).rejects.toThrow(`File not found: ${f.paths.missing}`);
    for (const path of ["../reference/main.ts", "escape/src/main.ts"])
      await expect(f.call("file.read", { path })).rejects.toThrow();
  } finally {
    await f.dispose();
  }
});
