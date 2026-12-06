import { test } from "bun:test";
import { remoteMemoryFiles } from "../memory/files";
import { prepareLibraryCases } from "../memory/library.cases";
import { withLiveHost } from "./testing/live-host";

test(
  `herdr alone, plain sh, no interpreter: Library revisions and saves through links`,
  () =>
    withLiveHost("herdr", async ({ shell, host }) => {
      const cases = await prepareLibraryCases(remoteMemoryFiles(shell), host);
      await cases.update();
    }),
  60_000,
);
