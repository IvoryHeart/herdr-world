import { expect, test } from "bun:test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { runtimeSessionFiles } from "../agent/runtime-session-files";
import { mutateRemoteFile } from "../workspace/remote-files";
import { createAgentTabTitleReader } from "../connections/agent-tab-title";
import { remoteMemoryFiles } from "../memory/files";
import { prepareLibraryCases } from "../memory/library.cases";
import { withLiveHost } from "./testing/live-host";

test(
  `herdr-core alone, plain sh, no interpreter: Library deletion, Chat, moves and titles`,
  () =>
    withLiveHost("herdr-core", async ({ shell, host }) => {
      const cases = await prepareLibraryCases(remoteMemoryFiles(shell), host);
      await cases.remove();
      const transcript = join(host.root, "project/session.jsonl");
      await host.write(transcript, '{"type":"message","text":"hello"}\n');
      const files = runtimeSessionFiles({ shell, now: () => 0 });
      expect(await files.readText(transcript)).toContain("hello");
      expect((await files.statFile(transcript))?.size).toBeGreaterThan(0);
      await mkdir(join(host.root, "project/destination"));
      await mutateRemoteFile({
        shell,
        host: "example.invalid",
        rootPath: join(host.root, "project"),
        directory: "destination",
        name: "session.jsonl",
        path: "session.jsonl",
        runProcessWithCodeTimeout: async () => {
          throw new Error("unexpected SSH");
        },
      });
      expect(
        await host.text(join(host.root, "project/destination/session.jsonl")),
      ).toContain("hello");
      await host.write(
        join(
          host.root,
          "home/.gemini/antigravity-cli/annotations/example.pbtxt",
        ),
        'title: "Runtime title"\n',
      );
      const title = createAgentTabTitleReader({
        shell,
        sshHost: "example.invalid",
        herdrCall: async () => ({
          agent: {
            agent: "agy",
            agent_session: { agent: "agy", kind: "id", value: "example" },
          },
        }),
        readSummary: async () => null,
        run: async () => {
          throw new Error("unexpected SSH");
        },
      });
      expect(await title("p1")).toBe("Runtime title");
    }),
  60_000,
);
