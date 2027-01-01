import { expect, test } from "bun:test";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentWorktreeObservation } from "../../../shared/agentWorktree";
import { defaultGuiSettings } from "../config/gui-settings";
import { callCoreHost } from "../rpc/core-host";
import { runProcessWithCodeTimeout } from "../utils/process-utils";
import { createCoreHostRuntime } from "./host-runtime";
import { coreWorld } from "./testing/core-world";

/**
 * #2025: a folder is enough; Git is extra. An agent's working folder is its
 * Files root whether or not it is in Git, and a removed folder says so.
 * Synthetic folders, an in-process core and no World server.
 */
async function agentIn(setup: (folder: string) => Promise<void>) {
  const directory = await realpath(
    await mkdtemp(join(tmpdir(), "agent-folder-")),
  );
  const folder = join(directory, "work");
  const world = await coreWorld();
  await mkdir(folder);
  await setup(folder);
  await world.connect();
  world.fake.create({
    name: "worker",
    argv: ["synthetic-agent"],
    cwd: folder,
    keep: true,
  });
  await world.synchronize();
  const pane = (await world.rows()).panes[0]!;
  const lease = world.lease();
  const host = createCoreHostRuntime({
    lease,
    host: null,
    readSettings: async () => defaultGuiSettings(),
  });
  const call = (method: string, params: Record<string, unknown>) =>
    callCoreHost(host, method, { ...params, workspace_id: pane.workspace_id });
  const observe = async () =>
    (await call("agent_worktree.get", {
      subject: {
        connectionId: "box",
        generation: lease.generation,
        paneId: pane.pane_id,
        terminalId: pane.terminal_id,
        sessionFingerprint: null,
      },
      refresh: true,
    })) as AgentWorktreeObservation;
  return {
    folder,
    call,
    observe,
    async dispose() {
      await world.dispose();
      await rm(directory, { recursive: true, force: true });
    },
  };
}

const bound = (observation: AgentWorktreeObservation) => ({
  agent_worktree: {
    subject: observation.subject,
    revision: observation.revision,
    candidateId: observation.selectedCandidateId,
  },
});

test("an agent in a plain folder gets that folder in Files, with no branch or Git", async () => {
  const agent = await agentIn((folder) =>
    writeFile(join(folder, "notes.md"), "Plain folder notes\n"),
  );
  try {
    const observation = await agent.observe();
    expect(observation.state).toBe("resolved");
    expect(observation.unavailableEvidence).toBeUndefined();
    const [candidate] = observation.candidates;
    expect(observation.candidates).toHaveLength(1);
    expect(candidate).toMatchObject({
      canonicalRoot: agent.folder,
      gitCommonDir: null,
      branch: null,
      source: "foreground_cwd",
    });
    expect(candidate!.candidateId).toBe(observation.selectedCandidateId!);
    const listed = (await agent.call("file.list", bound(observation))) as {
      root: string;
      entries: { name: string }[];
    };
    expect(listed.root).toBe(agent.folder);
    expect(listed.entries.map((entry) => entry.name)).toContain("notes.md");
    const read = (await agent.call("file.read", {
      ...bound(observation),
      path: "notes.md",
    })) as { text: string };
    expect(read.text).toBe("Plain folder notes\n");
  } finally {
    await agent.dispose();
  }
}, 30000);

test("an agent in a Git checkout still gets its branch and Git directory", async () => {
  const agent = await agentIn(async (folder) => {
    const result = await runProcessWithCodeTimeout(
      ["git", "-C", folder, "init", "-b", "topic"],
      8000,
    );
    if (result.code) throw new Error(result.stderr);
  });
  try {
    const observation = await agent.observe();
    expect(observation.state).toBe("resolved");
    expect(
      observation.candidates.find(
        (candidate) =>
          candidate.candidateId === observation.selectedCandidateId,
      ),
    ).toMatchObject({
      canonicalRoot: agent.folder,
      gitCommonDir: join(agent.folder, ".git"),
      branch: "topic",
    });
  } finally {
    await agent.dispose();
  }
}, 30000);

test("a removed folder says so plainly and selects nothing", async () => {
  const agent = await agentIn(async () => {});
  try {
    const before = await agent.observe();
    expect(before.state).toBe("resolved");
    await rm(agent.folder, { recursive: true });
    // The earlier selection cannot read a folder that is gone.
    await expect(agent.call("file.list", bound(before))).rejects.toThrow(
      "moved or changed",
    );
    const observation = await agent.observe();
    expect(observation.state).toBe("unavailable");
    expect(observation.selectedCandidateId).toBeNull();
    expect(observation.candidates).toEqual([]);
    expect(observation.reason).toBe(
      "The agent's folder was removed or can't be reached.",
    );
    expect(observation.unavailableEvidence).toEqual([
      {
        path: agent.folder,
        source: "foreground_cwd",
        reason: "The folder is missing or can't be reached.",
      },
    ]);
  } finally {
    await agent.dispose();
  }
}, 30000);
