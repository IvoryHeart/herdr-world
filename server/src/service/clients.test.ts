import { expect, test } from "bun:test";
import type { ServerWebSocket } from "bun";
import type { LogFields, Logger } from "../utils/logger";
import { createBrowserClients } from "./clients";

function recordingLogger() {
  const lines: { level: string; message: string; fields?: LogFields }[] = [];
  const logger: Logger = {
    enabled: () => true,
    error: (message, fields) => lines.push({ level: "error", message, fields }),
    warn: (message, fields) => lines.push({ level: "warn", message, fields }),
    info: (message, fields) => lines.push({ level: "info", message, fields }),
    debug: (message, fields) => lines.push({ level: "debug", message, fields }),
    child: () => logger,
  };
  return { logger, lines };
}

test("a page's socket logs its open and its close code and reason at info", () => {
  const { logger, lines } = recordingLogger();
  const browsers = createBrowserClients({
    logger,
    clock: { now: () => 0, monotonic: () => 0 } as never,
    forEachRuntime: () => undefined,
  });
  const ws = {} as ServerWebSocket<unknown>;
  browsers.clients.add(ws);
  expect(browsers.logOpened(ws)).toBe("c1");
  browsers.logClosed(ws, 4000, "bridge heartbeat timed out");
  const other = {} as ServerWebSocket<unknown>;
  browsers.clients.add(other);
  browsers.logOpened(other);
  browsers.logClosed(other, 1001, "");

  expect(lines).toEqual([
    {
      level: "info",
      message: "client connected",
      fields: { client: "c1", clients: 1 },
    },
    {
      level: "info",
      message: "client disconnected",
      fields: {
        client: "c1",
        code: 4000,
        reason: "bridge heartbeat timed out",
        clients: 0,
        terminals: "none",
      },
    },
    {
      level: "info",
      message: "client connected",
      fields: { client: "c2", clients: 1 },
    },
    {
      level: "info",
      message: "client disconnected",
      fields: {
        client: "c2",
        code: 1001,
        reason: "none",
        clients: 0,
        terminals: "none",
      },
    },
  ]);
});
