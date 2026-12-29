import { test, expect } from "bun:test";
import { networkRetry } from "./network-retry";
import type { Scheduler } from "../service/clock";

test("changed external addresses wake only pending retries once, then stop watching", () => {
  const jobs = new Map<number, () => void>();
  const scheduler: Scheduler = {
    schedule(callback, ms) {
      jobs.set(ms, callback);
      return { cancel: () => jobs.delete(ms) };
    },
  };
  let address = "192.0.2.1";
  const read = () => ({
    network: [
      {
        internal: false,
        family: "IPv4" as const,
        address,
        mac: "00:00:00:00:00:00",
        cidr: null,
        netmask: "255.255.255.0",
      },
    ],
  });
  const schedule = networkRetry(scheduler, read);
  const calls: string[] = [];
  const removed = schedule(
    scheduler.schedule,
    () => calls.push("removed"),
    12000,
  );
  const old = jobs.get(12000)!;
  removed.cancel();
  schedule(scheduler.schedule, () => calls.push("active"), 18000);
  const late = jobs.get(18000)!;
  jobs.get(5000)!();
  expect(calls).toEqual([]);
  address = "192.0.2.2";
  jobs.get(5000)!();
  late();
  old();
  expect(calls).toEqual(["active"]);
  expect(jobs.has(18000)).toBe(false);
});
