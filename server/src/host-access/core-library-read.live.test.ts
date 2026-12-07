import { test } from "bun:test";
import { remoteMemoryFiles } from "../memory/files";
import { prepareLibraryCases } from "../memory/library.cases";
import { withLiveHost } from "./testing/live-host";

test(
  `herdr-core alone, plain sh, no interpreter: Library reads, contained links and refusals`,
  () =>
    withLiveHost("herdr-core", async ({ shell, host }) => {
      const cases = await prepareLibraryCases(remoteMemoryFiles(shell), host);
      await cases.read();
    }),
  60_000,
);
