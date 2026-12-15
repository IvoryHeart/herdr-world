import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createGuiSettingsStore } from "../config/gui-settings";
import { WorldLedger } from "../world/world-ledger";
import { shareSource } from "./source";
import { composeShareTasks } from "./tasks/compose";
import { fakeScheduler } from "./testing/container";
import { openShareWorldId } from "./world-id";

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0))
    rmSync(folder, { recursive: true, force: true });
});

const unused = () => false;

/** One person's settings file, in a data folder of their own computer. */
function computer() {
  const folder = mkdtempSync(join(tmpdir(), "hw-share-id-"));
  folders.push(folder);
  const path = join(folder, "settings.json");
  return {
    open: (used = unused) =>
      openShareWorldId(createGuiSettingsStore(path), used),
    stored: async (): Promise<unknown> =>
      (await Bun.file(path).exists()) ? Bun.file(path).json() : null,
    write: (text: string) => Bun.write(path, text),
  };
}

test("two people whose computers are laid out the same are still two people", async () => {
  const person = async () => {
    const identity = await computer().open();
    const source = shareSource(
      {
        scheduler: fakeScheduler(),
        now: () => 0,
        elapsed: () => 0,
        watching: () => true,
        publish() {},
      },
      { shared: () => false, generation: () => null, host: () => null },
      identity,
    );
    const tasks = composeShareTasks({
      ...source,
      titleSuffix: async () => "Dev",
      now: () => 0,
      ledger: () =>
        new WorldLedger("/synthetic/ledger.json", { persist: false }),
      publish() {},
      log() {},
    });
    return tasks.person();
  };
  const [a, b] = [await person(), await person()];
  expect(a.world).toMatch(/^[a-z0-9]{26}$/);
  expect(a.world).not.toBe(b.world);
});

test("the id is stored only when a share needs it, once for callers at once, and stays", async () => {
  const { open, stored } = computer();
  const identity = await open();
  expect(await stored()).toBeNull();
  await Promise.all([identity.keep(), identity.keep()]);
  expect(await stored()).toMatchObject({ share_world_id: identity.world });
  const restarted = await open(() => true);
  expect(restarted.world).toBe(identity.world);
  await restarted.keep();
  expect((await open()).world).toBe(identity.world);
});

test("an id that can't be stored is refused in words, and tried again", async () => {
  let full = true;
  const real = createGuiSettingsStore(
    join(mkdtempSync(join(tmpdir(), "hw-share-id-")), "settings.json"),
  );
  folders.push(join(real.path, ".."));
  const identity = await openShareWorldId(
    {
      read: real.read,
      update: (change) =>
        full ? Promise.reject(new Error("ENOSPC")) : real.update(change),
    },
    unused,
  );
  await expect(identity.keep()).rejects.toThrow("couldn't save its identity");
  full = false;
  await identity.keep();
  expect((await real.read()).share_world_id).toBe(identity.world);
  // Whoever stored theirs first keeps it.
  const late = await openShareWorldId(
    {
      read: async () => ({ ...(await real.read()), share_world_id: undefined }),
      update: real.update,
    },
    unused,
  );
  await expect(late.keep()).rejects.toThrow("couldn't save its identity");
  expect((await real.read()).share_world_id).toBe(identity.world);
});

test("a lost id is never replaced while a share rests on it", async () => {
  const { open, stored, write } = computer();
  await write("{ damaged");
  const identity = await open(() => true);
  await expect(identity.keep()).rejects.toThrow("Restore that file");
  await expect(stored()).rejects.toThrow();
});
