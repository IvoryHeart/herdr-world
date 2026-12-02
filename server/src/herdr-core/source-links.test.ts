import { expect, test } from "bun:test";
import { sourceLinksFixture } from "./testing/source-links.fixture";
import {
  sourceFileOnHost,
  sourceFileFromMessage,
  parseSourceFileLink,
} from "../../../web/src/sourceFileLinks";
import { projectAgentTrajectory } from "../agent/session-trajectory";
import {
  allHistoryEntriesFromTrajectory,
  historyEntriesBefore,
  historyEntriesFromTrajectory,
} from "../agent/session-history";

test("a paged older message opens its recorded folder while the agent uses another worktree", async () => {
  const f = await sourceLinksFixture();
  try {
    const file = { path: "/synthetic/session.jsonl", mtimeMs: 0 };
    const reply = (text: string) => ({
      type: "response_item",
      payload: {
        type: "message",
        role: "assistant",
        content: [{ type: "output_text", text }],
      },
    });
    const trajectory = projectAgentTrajectory("codex", file, [
      { type: "session_meta", payload: { cwd: f.main } },
      { type: "turn_context", payload: { cwd: `${f.sibling}/src` } },
      reply("[Older file](main.ts:12)"),
      { type: "turn_context", payload: { cwd: f.main } },
      ...Array.from({ length: 201 }, () => reply("Later message")),
    ]);
    const window = historyEntriesFromTrajectory(file, trajectory);
    const older = historyEntriesBefore(
      allHistoryEntriesFromTrajectory(file, trajectory),
      window[0]!.id,
      200,
    )!.entries[0]!;
    expect(older.cwd).toBe(`${f.sibling}/src`);
    const href = older.text.match(/\]\(([^)]+)\)/)![1]!;
    const link = sourceFileFromMessage(
      f.main,
      parseSourceFileLink(href)!,
      older.cwd,
    );
    expect(link).toEqual({ path: f.paths.sibling, line: 12 });
    const observation =
      f.observation as import("../../../shared/agentWorktree").AgentWorktreeObservation;
    const read = (await f.call("file.read", {
      path: link!.path,
      agent_worktree: {
        subject: observation.subject,
        candidateId: observation.selectedCandidateId,
        revision: observation.revision,
      },
    })) as { text: string; file_location: { root: string; label: string } };
    expect(read.text).toContain("// sibling line 12");
    expect(read.file_location).toMatchObject({
      root: f.sibling,
      label: "reference",
    });
  } finally {
    await f.dispose();
  }
});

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
