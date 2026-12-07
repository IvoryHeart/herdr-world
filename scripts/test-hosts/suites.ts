/** Both interpreter-free runtimes run every independent acceptance boundary. */
export const runtimeHostSuites: readonly string[] = [
  "server/src/host-access/core-library-read.live.test.ts",
  "server/src/host-access/core-library-update.live.test.ts",
  "server/src/host-access/core-library-create.live.test.ts",
  "server/src/host-access/core-host-operations.live.test.ts",
  "server/src/host-access/tui-library-read.live.test.ts",
  "server/src/host-access/tui-library-update.live.test.ts",
  "server/src/host-access/tui-library-create.live.test.ts",
  "server/src/host-access/tui-host-operations.live.test.ts",
];
