import { test } from "bun:test";
import { remoteMemoryFiles } from "../memory/files";
import { prepareLibraryCases } from "../memory/library.cases";
import { withLiveHost } from "./testing/live-host";

test(
  `herdr alone, plain sh, no interpreter: Library creation, missing folders and conflicts`,
  () =>
    withLiveHost("herdr", async ({ shell, host }) => {
      const cases = await prepareLibraryCases(remoteMemoryFiles(shell), host);
      await cases.create();
    }),
  60_000,
);
