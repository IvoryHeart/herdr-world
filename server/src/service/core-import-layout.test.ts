import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CORE_FIXTURE_CONNECTION_ID } from "../herdr-core/fixture";
import {
  browserSocket,
  login,
  startTestService,
  type TestService,
} from "./testing/services";

/**
 * "Publish legacy layout" as the browser sends it: the verb table, admission,
 * the RPC handler and the core provider in one World service, never the
 * handler alone (a handled but unregistered verb was refused before).
 */

let root = "";
let started: TestService | undefined;
let browser: Awaited<ReturnType<typeof browserSocket>> | undefined;
afterEach(async () => {
  await browser
    ?.call("connections.core_fixture", { action: "remove" })
    .catch(() => {});
  browser?.close();
  await started?.service.stop();
  if (root) rmSync(root, { recursive: true, force: true });
  started = browser = undefined;
  root = "";
});

async function until(predicate: () => Promise<boolean>, ms = 10_000) {
  const deadline = Date.now() + ms;
  while (!(await predicate())) {
    if (Date.now() > deadline) throw new Error("condition not reached");
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

test("Publish legacy layout reaches the core through the browser RPC bridge", async () => {
  root = mkdtempSync(join(tmpdir(), "hw-import-"));
  started = await startTestService(root);
  await started.connected;
  browser = await browserSocket(
    started.base,
    await login(started.base, "world-service-test-password"),
  );
  const call = browser.call;

  // Registered and admitted: the handler answers, not the verb table.
  await expect(
    call("connections.core_import_layout", { id: CORE_FIXTURE_CONNECTION_ID }),
  ).rejects.toThrow("Connect this core before publishing its layout.");

  await call("connections.core_fixture", {
    action: "start",
    scenario: "migration",
  });
  await until(async () =>
    (await call("connections.list")).core_connections.some(
      (core: { id: string; state: string }) =>
        core.id === CORE_FIXTURE_CONNECTION_ID && core.state === "ready",
    ),
  );
  const crewSpace = async () => {
    const snapshot = await call("world.snapshot");
    const connection = snapshot.connections.find(
      (c: { connection_id: string }) =>
        c.connection_id === CORE_FIXTURE_CONNECTION_ID,
    );
    return (connection?.snapshot.workspaces ?? []).find(
      (w: { label: string }) => w.label === "Crew",
    );
  };
  expect(await crewSpace()).toBeUndefined();

  expect(
    await call("connections.core_import_layout", {
      id: CORE_FIXTURE_CONNECTION_ID,
    }),
  ).toEqual({ ok: true });
  await until(async () => (await crewSpace()) !== undefined);
});
