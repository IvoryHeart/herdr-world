import { test, expect } from "bun:test";
import { sessionStatBatch } from "./session-stat-batch";
import type { HostFileInfo } from "../host-access/stat";

test("session checks combine distinct paths within one reader and do not retain stale files", async () => {
  const batches: string[][] = [];
  const stat = async (paths: string[]) => {
    batches.push(paths);
    return new Map(
      paths.map((path) => [
        path,
        { modifiedMs: batches.length } as HostFileInfo,
      ]),
    );
  };
  const first = sessionStatBatch(stat);
  const next = sessionStatBatch(stat);
  const [a, b, c, d] = await Promise.all([
    first("/one"),
    first("/two"),
    first("/one"),
    next("/one"),
  ]);
  expect(batches).toEqual([["/one", "/two"], ["/one"]]);
  expect(a).toBe(c);
  expect(b?.modifiedMs).toBe(1);
  expect(d?.modifiedMs).toBe(2);
  expect((await first("/one"))?.modifiedMs).toBe(3);
});
