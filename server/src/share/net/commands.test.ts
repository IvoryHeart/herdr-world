import { expect, test } from "bun:test";
import type { ShareHistory } from "../grants/history";
import {
  createShareNetCommands,
  INSTALL_DEADLINE_MS,
  parseShareNetCommand,
} from "./commands";
import type { DirectNetLibrary, DirectNetStatus } from "./library";

const command = { id: "c1", entity: { kind: "share_net" }, field: "install" };

function world(state: DirectNetStatus["state"] = "missing") {
  const lines: string[] = [];
  const timers: { run: () => void; ms: number; cancelled: boolean }[] = [];
  let current = state;
  let finish!: (result: { ok: true } | { ok: false; why: string }) => void;
  const signals: AbortSignal[] = [];
  const library: DirectNetLibrary = {
    status: () => ({
      state: current,
      detail: `is ${current}`,
      version: "1.2.0",
    }),
    load: async () => ({ ok: false, why: "no" }),
    install: (signal) => {
      signals.push(signal!);
      current = "installing";
      return new Promise((resolve) => {
        finish = (result) => {
          current = result.ok ? "ready" : "failed";
          resolve(result);
        };
      });
    },
  };
  let on = true;
  let recording = true;
  const history: ShareHistory = {
    async begin({ by, command: name, summary }) {
      if (!recording) throw new Error("disk full");
      lines.push(`${by} ${name}: ${summary}`);
      const at = lines.length - 1;
      return async (outcome) => {
        lines[at] = `${by} ${name}: ${outcome}`;
      };
    },
  };
  const commands = createShareNetCommands({
    library,
    enabled: async () => on,
    history,
    scheduler: {
      schedule(run, ms) {
        const timer = { run, ms, cancelled: false };
        timers.push(timer);
        return { cancel: () => void (timer.cancelled = true) };
      },
    },
    log: () => {},
  });
  return {
    commands,
    lines,
    timers,
    signals,
    finish: (result: Parameters<typeof finish>[0]) => finish(result),
    off: () => void (on = false),
    unrecordable: () => void (recording = false),
  };
}

test("parse: only an install on share_net; anything else on it is refused", () => {
  expect(
    parseShareNetCommand({ ...command, entity: { kind: "share" } }),
  ).toBeNull();
  expect(parseShareNetCommand(command)).toEqual({
    id: "c1",
    entity: { kind: "share_net" },
    field: "install",
    value: "",
  });
  for (const bad of [
    { ...command, field: "remove" },
    { ...command, id: "" },
    { ...command, id: "x".repeat(65) },
    { ...command, value: "elsewhere" },
  ])
    expect(() => parseShareNetCommand(bad)).toThrow("not valid");
});

test("install: recorded before it starts, settled in place when it ends, ended by its deadline", async () => {
  const at = world();
  const reply = await at.commands.submit(
    parseShareNetCommand(command)!,
    "Dev A",
  );
  expect(reply).toEqual({ id: "c1", state: "stored", detail: "is installing" });
  expect(at.lines).toEqual([
    "Dev A share.net.install: Installing direct connections (iroh 1.2.0)",
  ]);
  expect(at.timers[0]?.ms).toBe(INSTALL_DEADLINE_MS);
  // Asked again while it runs: the same install, no second entry.
  expect(
    await at.commands.submit(parseShareNetCommand(command)!),
  ).toMatchObject({
    state: "stored",
  });
  expect(at.lines).toHaveLength(1);
  at.timers[0]!.run();
  expect(at.signals[0]?.aborted).toBe(true);
  at.finish({ ok: false, why: "The download was stopped." });
  await at.commands.settled();
  expect(at.lines).toEqual([
    "Dev A share.net.install: Installing direct connections (iroh 1.2.0) failed: The download was stopped.",
  ]);
  expect(at.timers[0]?.cancelled).toBe(true);
});

test("install: a finished one settles as installed", async () => {
  const at = world();
  await at.commands.submit(parseShareNetCommand(command)!);
  at.finish({ ok: true });
  await at.commands.settled();
  expect(at.lines).toEqual([
    "World share.net.install: Installed direct connections (iroh 1.2.0)",
  ]);
});

test("refused unrecorded: sharing off, or no build for this computer; ready needs nothing", async () => {
  const off = world();
  off.off();
  expect(await off.commands.submit(parseShareNetCommand(command)!)).toEqual({
    id: "c1",
    state: "refused",
    detail: "Turn on sharing first: direct connections are part of sharing.",
  });
  const unsupported = world("unsupported");
  expect(
    await unsupported.commands.submit(parseShareNetCommand(command)!),
  ).toMatchObject({ state: "refused", detail: "is unsupported" });
  const ready = world("ready");
  expect(
    await ready.commands.submit(parseShareNetCommand(command)!),
  ).toMatchObject({
    state: "stored",
  });
  for (const each of [off, unsupported, ready]) {
    expect(each.lines).toEqual([]);
    expect(each.signals).toEqual([]);
  }
});

test("a change World can't record is not made", async () => {
  const at = world();
  at.unrecordable();
  expect(
    await at.commands.submit(parseShareNetCommand(command)!),
  ).toMatchObject({
    state: "failed",
  });
  expect(at.signals).toEqual([]);
});

test("stop ends the download in progress", async () => {
  const at = world();
  await at.commands.submit(parseShareNetCommand(command)!);
  at.commands.stop();
  expect(at.signals[0]?.aborted).toBe(true);
});
