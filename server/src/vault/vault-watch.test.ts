import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { VaultStatus } from "../../../shared/worldVault";
import { openVault } from "./vault";
import { VAULT_WATCH_MS, VaultWatch } from "./vault-watch";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

/** A scheduler the test fires by hand. */
function fakeScheduler() {
  const timers = new Set<{ delay: number; run(): void }>();
  return {
    delays: () => [...timers].map((timer) => timer.delay),
    schedule(callback: () => void, delay: number) {
      const timer = { delay, run: callback };
      timers.add(timer);
      return { cancel: () => void timers.delete(timer) };
    },
    fire() {
      const due = [...timers];
      timers.clear();
      for (const timer of due) timer.run();
    },
  };
}

function setup() {
  const root = mkdtempSync(join(tmpdir(), "world-vault-watch-"));
  dirs.push(root);
  const path = join(root, "vault.json");
  const scheduler = fakeScheduler();
  const state = { watching: true, publishes: 0, reads: 0 };
  const vault = openVault({ path, keyStore: null });
  const watch = new VaultWatch({
    scheduler,
    watching: () => state.watching,
    vault: {
      status: () => {
        state.reads++;
        return vault.status();
      },
    },
    path,
    files: [path, join(root, "vault.key")],
    publish: () => state.publishes++,
  });
  return { root, path, scheduler, state, watch };
}

const names = (status: VaultStatus) =>
  status.secrets.map((secret) => secret.name);

test("publishes a write in this process at once", () => {
  const { path, scheduler, state, watch } = setup();
  expect(names(watch.published())).toEqual([]);
  openVault({ path, keyStore: null }).set("jira.token", "synthetic-token");
  expect(scheduler.delays()).toEqual([0]);
  scheduler.fire();
  expect(state.publishes).toBe(1);
  expect(names(watch.published())).toEqual(["jira.token"]);
  watch.stop();
});

test("sees another process's write on its next look while a browser watches", () => {
  const { path, scheduler, state, watch } = setup();
  watch.published();
  watch.reconcile();
  expect(scheduler.delays()).toEqual([VAULT_WATCH_MS]);
  // Nothing changed: the files are compared, the vault is not read again.
  scheduler.fire();
  expect(state.reads).toBe(1);
  expect(state.publishes).toBe(0);
  // Another World process (the CLI) writes; this process hears nothing of it.
  const cli = Bun.spawnSync([
    process.execPath,
    "-e",
    `import { openVault } from ${JSON.stringify(join(import.meta.dir, "vault.ts"))};
     openVault({ path: process.argv[1], keyStore: null }).set("login.token", "a".repeat(64));`,
    path,
  ]);
  expect(cli.stderr.toString()).toBe("");
  expect(cli.exitCode).toBe(0);
  expect(scheduler.delays()).toEqual([VAULT_WATCH_MS]);
  scheduler.fire();
  expect(state.publishes).toBe(1);
  expect(names(watch.published())).toEqual(["login.token"]);
  // An unchanged status after a look publishes nothing more.
  scheduler.fire();
  expect(state.publishes).toBe(1);
  watch.stop();
});

test("looks only while a browser is connected", () => {
  const { scheduler, state, watch } = setup();
  watch.published();
  state.watching = false;
  watch.reconcile();
  expect(scheduler.delays()).toEqual([]);
  state.watching = true;
  watch.reconcile();
  expect(scheduler.delays()).toEqual([VAULT_WATCH_MS]);
  state.watching = false;
  watch.reconcile();
  expect(scheduler.delays()).toEqual([]);
  watch.stop();
});

test("publishes an unreadable status rather than failing the snapshot", () => {
  const scheduler = fakeScheduler();
  const watch = new VaultWatch({
    scheduler,
    watching: () => false,
    vault: {
      status: () => {
        throw new Error("synthetic");
      },
    },
    path: join(tmpdir(), "world-vault-watch-missing", "vault.json"),
    files: [],
    publish: () => {},
  });
  expect(watch.published()).toMatchObject({
    state: "unreadable",
    secrets: [],
  });
  watch.stop();
});
