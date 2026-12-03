import { afterEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  findGrokSessionById,
  findGrokSessionForCwd,
  grokReasoningText,
  grokUserMessageText,
} from "./grok-session";
import { resolveAgentSession } from "./session-resolver";
import { DIRECTORY_SOURCE, directorySession } from "./directory-session";
import { localAgentSessionFiles } from "./session-file-access";
import { readSessionProjection } from "./session-projection-cache";

const tempRoots: string[] = [];
const originalGrokHome = process.env.GROK_HOME;

afterEach(async () => {
  await Promise.all(
    tempRoots.splice(0).map((path) => rm(path, { recursive: true })),
  );
  if (originalGrokHome === undefined) {
    delete process.env.GROK_HOME;
  } else {
    process.env.GROK_HOME = originalGrokHome;
  }
});

async function createSession(
  root: string,
  cwd: string,
  id: string,
  updatedAt: string,
) {
  const sessionDir = join(root, encodeURIComponent(cwd), id);
  await mkdir(sessionDir, { recursive: true });
  await writeFile(join(sessionDir, "chat_history.jsonl"), '{"type":"user"}\n');
  await writeFile(
    join(sessionDir, "summary.json"),
    JSON.stringify({
      info: { id, cwd },
      created_at: "2026-07-01T00:00:00.000Z",
      updated_at: updatedAt,
      current_model_id: "grok-4.5",
    }),
  );
  return sessionDir;
}

describe("Grok Build sessions", () => {
  test("projects the native summary folder onto relative-link messages", async () => {
    const root = await mkdtemp(join(tmpdir(), "herdr-grok-"));
    tempRoots.push(root);
    const sessionDir = await createSession(
      root,
      "/workspace/repo",
      "source-links",
      "2026-07-01T00:00:00Z",
    );
    await writeFile(
      join(sessionDir, "chat_history.jsonl"),
      JSON.stringify({ type: "assistant", content: "[file](src/main.ts:3)" }),
    );
    const found = await findGrokSessionById("source-links", "", root);
    expect(found).not.toBeNull();
    const projection = await readSessionProjection(
      "grok",
      found!.file,
      localAgentSessionFiles,
    );
    expect(projection.entries[0]).toMatchObject({ cwd: "/workspace/repo" });
    expect(projection.messages[0]).toMatchObject({ cwd: "/workspace/repo" });
  });

  test("finds the newest session for the exact working directory", async () => {
    const root = await mkdtemp(join(tmpdir(), "herdr-grok-"));
    tempRoots.push(root);
    const cwd = "/workspace/repo";
    await createSession(root, cwd, "older", "2026-07-01T00:00:00.000Z");
    await createSession(root, cwd, "newer", "2026-07-02T00:00:00.000Z");
    await createSession(
      root,
      "/workspace/other",
      "other",
      "2026-07-03T00:00:00.000Z",
    );

    const found = await findGrokSessionForCwd(cwd, root);

    expect(found?.session.sessionId).toBe("newer");
    expect(found?.session.modelName).toBe("grok-4.5");
    expect(found?.file.path).toEndWith("newer/chat_history.jsonl");
  });

  test("resolves a known session id without an integration-provided path", async () => {
    const root = await mkdtemp(join(tmpdir(), "herdr-grok-"));
    tempRoots.push(root);
    await createSession(
      root,
      "/workspace/repo",
      "session-1",
      "2026-07-01T00:00:00Z",
    );

    const found = await findGrokSessionById("session-1", "", root);

    expect(found?.session.cwd).toBe("/workspace/repo");
    expect(await findGrokSessionById("../session-1", "", root)).toBeNull();
  });

  test("World's folder claim finds the session saved for that folder only", async () => {
    const home = await mkdtemp(join(tmpdir(), "herdr-grok-home-"));
    tempRoots.push(home);
    process.env.GROK_HOME = home;
    const foregroundCwd = "/workspace/actual-agent-directory";
    await createSession(
      join(home, "sessions"),
      foregroundCwd,
      "foreground-session",
      "2026-07-02T00:00:00.000Z",
    );
    // World passes the folder the agent works in (its foreground first:
    // process-conversations.ts); the claim is the session saved there.
    expect(
      await directorySession("grok", foregroundCwd, localAgentSessionFiles),
    ).toEqual({ kind: "id", value: "foreground-session" });
    expect(
      await directorySession(
        "grok",
        "/workspace/pane-identity-directory",
        localAgentSessionFiles,
      ),
    ).toBeUndefined();
    // Never this machine's folders for an agent on an SSH host.
    expect(
      await directorySession("grok", foregroundCwd, {
        ...localAgentSessionFiles,
        remote: true,
      }),
    ).toBeUndefined();

    // Chat reads the conversation World names, by its ID.
    const resolved = await resolveAgentSession(
      { pane_id: "p1", agent: "grok" },
      async () => ({
        agent: {
          agent: "grok",
          cwd: "/workspace/pane-identity-directory",
          foreground_cwd: foregroundCwd,
          agent_session: {
            source: DIRECTORY_SOURCE,
            agent: "grok",
            kind: "id",
            value: "foreground-session",
          },
        },
      }),
    );
    expect(resolved.status).toBe("ok");
    expect(resolved.session?.value).toBe("foreground-session");
    // Without World's claim Chat finds nothing itself.
    const unclaimed = await resolveAgentSession(
      { pane_id: "p1", agent: "grok" },
      async () => ({ agent: { agent: "grok", foreground_cwd: foregroundCwd } }),
    );
    expect(unclaimed.status).toBe("missing_session");
  });

  test("extracts only real user queries and reasoning summaries", () => {
    expect(
      grokUserMessageText({
        type: "user",
        content: [
          {
            type: "text",
            text: "<user_info>ignored</user_info>\n<user_query>Ship it</user_query>",
          },
        ],
      }),
    ).toBe("Ship it");
    expect(
      grokUserMessageText({
        type: "user",
        synthetic_reason: "system_reminder",
        content: [{ type: "text", text: "ignore me" }],
      }),
    ).toBe("");
    expect(
      grokReasoningText({
        type: "reasoning",
        summary: [{ type: "summary_text", text: "Inspect the repository" }],
      }),
    ).toBe("Inspect the repository");
  });
});
