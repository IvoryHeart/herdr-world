import { expect, test } from "bun:test";
import { UsageAnalyticsStore } from "./usageStore";

test("a host's usage read asks the service for that host's connections only", async () => {
  const asked: unknown[] = [];
  const client = {
    call: async (_method: string, params?: Record<string, unknown>) => {
      asked.push(params);
      return { version: 1, rows: [] };
    },
  };
  const now = () => 0;
  new UsageAnalyticsStore(client, "run", "7d", now).request();
  new UsageAnalyticsStore(client, "run", "7d", now, [
    "box",
    "box-core",
  ]).request();
  expect(asked).toEqual([
    { window: "7d", group_by: "run" },
    { window: "7d", group_by: "run", connection_ids: ["box", "box-core"] },
  ]);
});
