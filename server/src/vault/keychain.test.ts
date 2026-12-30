import { describe, expect, test } from "bun:test";
import {
  type CommandResult,
  KEYCHAIN_SERVICE,
  macosKeyStore,
  type RunCommand,
  secretServiceKeyStore,
  systemKeyStore,
  windowsKeyStore,
} from "./keychain";

type Call = { cmd: string[]; input?: string; timeoutMs: number };

/** A fake helper runner: each command's first words pick its answer. */
function fakeRun(
  answers: Record<string, CommandResult | "missing">,
): RunCommand & { calls: Call[] } {
  const calls: Call[] = [];
  const run = ((cmd, options) => {
    calls.push({ cmd, ...options });
    const key = Object.keys(answers)
      .filter((prefix) => cmd.join(" ").startsWith(prefix))
      .sort((a, b) => b.length - a.length)[0];
    const answer = key === undefined ? "missing" : answers[key]!;
    if (answer === "missing") throw new Error("spawn ENOENT");
    return answer;
  }) as RunCommand & { calls: Call[] };
  run.calls = calls;
  return run;
}

const ok = (stdout = ""): CommandResult => ({
  exitCode: 0,
  stdout,
  stderr: "",
});
const exit = (exitCode: number | null, stderr = ""): CommandResult => ({
  exitCode,
  stdout: "",
  stderr,
});

const SECRET = "f".repeat(64);
const bus = { DBUS_SESSION_BUS_ADDRESS: "unix:path=/run/user/1000/bus" };

describe("systemKeyStore", () => {
  test("keeps the key in a file when told to or on an unknown platform", () => {
    const run = fakeRun({});
    expect(
      systemKeyStore("linux", { HERDR_WORLD_VAULT_KEYCHAIN: "off" }, run),
    ).toBeNull();
    expect(systemKeyStore("freebsd", {}, run)).toBeNull();
    expect(run.calls).toEqual([]);
  });

  test("picks each platform's keychain", () => {
    const run = fakeRun({});
    expect(systemKeyStore("linux", {}, run)?.label).toBe(
      "the Secret Service keyring",
    );
    expect(systemKeyStore("darwin", {}, run)?.label).toBe(
      "the macOS login keychain",
    );
    expect(systemKeyStore("win32", {}, run)?.label).toBe(
      "Windows Credential Manager",
    );
  });
});

describe("Secret Service", () => {
  test("finds no keyring without a session bus and runs nothing", () => {
    const run = fakeRun({});
    expect(secretServiceKeyStore(run, {}).probe()).toBe("absent");
    expect(run.calls).toEqual([]);
  });

  test("reads the lock state from D-Bus, which never prompts", () => {
    // As libsecret's secret-tool answers: no --version (usage, exit 2); a
    // lookup that finds nothing exits 1 and prints nothing.
    const unlocked = fakeRun({
      "busctl --user": ok("b false\n"),
      "secret-tool --version": exit(
        2,
        "usage: secret-tool store --label='label' attribute value ...\n",
      ),
      "secret-tool lookup": exit(1),
    });
    expect(secretServiceKeyStore(unlocked, bus).probe()).toBe("unlocked");
    expect(unlocked.calls.every((call) => call.timeoutMs <= 3_000)).toBe(true);
    expect(unlocked.calls.at(-1)!.cmd).toEqual([
      "secret-tool",
      "lookup",
      "service",
      KEYCHAIN_SERVICE,
      "account",
      "probe",
    ]);
    expect(unlocked.calls.some((call) => call.cmd.includes("--version"))).toBe(
      false,
    );

    // A helper that fails its lookup can't keep a key either.
    const broken = fakeRun({
      "busctl --user": ok("b false\n"),
      "secret-tool lookup": exit(1, "Cannot autolaunch D-Bus without X11"),
    });
    expect(secretServiceKeyStore(broken, bus).probe()).toBe("absent");

    const locked = fakeRun({ "busctl --user": ok("b true\n") });
    expect(secretServiceKeyStore(locked, bus).probe()).toBe("locked");

    const viaGdbus = fakeRun({
      "gdbus call": ok("(<false>,)\n"),
      "secret-tool lookup": exit(1),
    });
    expect(secretServiceKeyStore(viaGdbus, bus).probe()).toBe("unlocked");

    const noService = fakeRun({ "busctl --user": exit(1, "not found") });
    expect(secretServiceKeyStore(noService, bus).probe()).toBe("absent");

    const noTool = fakeRun({ "busctl --user": ok("b false") });
    expect(secretServiceKeyStore(noTool, bus).probe()).toBe("absent");
  });

  test("reads, stores and clears with the value only on standard input", () => {
    const run = fakeRun({
      "secret-tool lookup": ok(`${SECRET}\n`),
      "secret-tool store": ok(),
      "secret-tool clear": ok(),
    });
    const store = secretServiceKeyStore(run, bus);
    expect(store.read("vault-0123456789abcdef")).toBe(SECRET);
    store.write("vault-0123456789abcdef", SECRET, "Herdr World vault key");
    store.remove("vault-0123456789abcdef");
    const write = run.calls[1]!;
    expect(write.cmd).toEqual([
      "secret-tool",
      "store",
      "--label=Herdr World vault key",
      "service",
      KEYCHAIN_SERVICE,
      "account",
      "vault-0123456789abcdef",
    ]);
    expect(write.input).toBe(SECRET);
    for (const call of run.calls)
      expect(call.cmd.join(" ")).not.toContain(SECRET);
  });

  test("tells a missing item from a failure, without the value", () => {
    const missing = fakeRun({ "secret-tool lookup": exit(1) });
    expect(secretServiceKeyStore(missing, bus).read("vault-a")).toBeNull();

    const failed = fakeRun({
      "secret-tool lookup": exit(1, "Cannot autolaunch"),
    });
    expect(() => secretServiceKeyStore(failed, bus).read("vault-a")).toThrow(
      "exit 1",
    );
    const slow = fakeRun({ "secret-tool lookup": exit(null) });
    expect(() => secretServiceKeyStore(slow, bus).read("vault-a")).toThrow(
      "did not answer in time",
    );
    const absent = fakeRun({});
    expect(() =>
      secretServiceKeyStore(absent, bus).write("vault-a", SECRET, "x"),
    ).toThrow("the helper is missing");
  });

  test("refuses account names World never makes", () => {
    const run = fakeRun({});
    const store = secretServiceKeyStore(run, bus);
    for (const account of ["", "Vault", "a b", "a;b", "x".repeat(65)])
      expect(() => store.read(account)).toThrow("Invalid keychain account");
    expect(run.calls).toEqual([]);
  });
});

describe("macOS keychain", () => {
  test("is reachable only inside a desktop session", () => {
    const ssh = fakeRun({ "launchctl managername": ok("Background\n") });
    expect(macosKeyStore(ssh).probe()).toBe("absent");
    const desktop = fakeRun({
      "launchctl managername": ok("Aqua\n"),
      "security default-keychain": ok(
        '    "/Users/example/login.keychain-db"\n',
      ),
    });
    expect(macosKeyStore(desktop).probe()).toBe("unlocked");
  });

  test("passes the value through interactive mode, never as an argument", () => {
    const run = fakeRun({
      "security -i": ok(),
      "security find-generic-password": ok(`${SECRET}\n`),
    });
    const store = macosKeyStore(run);
    store.write("vault-0123456789abcdef", SECRET, "Herdr World vault key");
    expect(run.calls[0]!.cmd).toEqual(["security", "-i"]);
    expect(run.calls[0]!.input).toContain(`-w ${SECRET}`);
    expect(run.calls[0]!.input).toContain("-T /usr/bin/security");
    expect(store.read("vault-0123456789abcdef")).toBe(SECRET);
    for (const call of run.calls)
      expect(call.cmd.join(" ")).not.toContain(SECRET);
    expect(() => store.write("vault-a", "a b", "x")).toThrow(
      "Invalid keychain item",
    );
  });

  test("reads a missing item as none", () => {
    const run = fakeRun({ "security find-generic-password": exit(44) });
    expect(macosKeyStore(run).read("vault-a")).toBeNull();
    const failed = fakeRun({ "security find-generic-password": exit(51) });
    expect(() => macosKeyStore(failed).read("vault-a")).toThrow("exit 51");
  });
});

describe("Windows Credential Manager", () => {
  test("reads and writes through the credential helper on standard input", () => {
    const run = fakeRun({
      "powershell.exe": ok(SECRET),
    });
    const store = windowsKeyStore(run);
    expect(store.probe()).toBe("unlocked");
    expect(store.read("vault-0123456789abcdef")).toBe(SECRET);
    store.write("vault-0123456789abcdef", SECRET, "Herdr World vault key");
    const write = run.calls[2]!;
    expect(write.input).toBe(SECRET);
    expect(write.cmd.join(" ")).toContain(
      `${KEYCHAIN_SERVICE}/vault-0123456789abcdef`,
    );
    for (const call of run.calls)
      expect(call.cmd.join(" ")).not.toContain(SECRET);
  });

  test("reads a missing credential as none", () => {
    expect(
      windowsKeyStore(fakeRun({ "powershell.exe": exit(2) })).read("vault-a"),
    ).toBeNull();
    expect(windowsKeyStore(fakeRun({})).probe()).toBe("absent");
  });
});
