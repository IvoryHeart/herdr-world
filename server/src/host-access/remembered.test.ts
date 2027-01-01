import { expect, test } from "bun:test";
import { commandHostShell, coreHostShell, HostUnavailableError } from "./host";
import { HOST_FACT_MS, NOT_WHOLE, rememberHostFact } from "./remembered";
import { coreUsageHost } from "../usage/host-fs";
import { coreHarnessRunner } from "../agent/harness-access";
import { CoreUnavailableError } from "../herdr-core/errors";
import { hostFoldersFor } from "../agent/harness-folders";
import { processFileEvidence } from "../agent/process-file-evidence";

const clockAt = (start = 1_000) => {
  let at = start;
  return {
    now: () => at,
    monotonic: () => at,
    advance: (ms: number) => {
      at += ms;
    },
  };
};
const output = (text: string, code = 0, stderr = "") => ({
  code,
  stdout: Buffer.from(text).toString("base64"),
  stderr: Buffer.from(stderr).toString("base64"),
});

/**
 * A remote herdr-core host that records every command. `lost` makes the
 * named program fail the way a full command queue does: hc never answers.
 */
function remoteHost(
  options: { proc?: boolean; lost?: Set<string>; slow?: Set<string> } = {},
) {
  const commands: string[] = [];
  const clock = clockAt();
  const shell = coreHostShell({
    clock,
    async hostFiles(method, params) {
      if (method !== "machine.exec") throw new Error(`unexpected ${method}`);
      const argv = params.argv as string[];
      commands.push(argv.join(" "));
      if (options.lost?.has(argv[0]!))
        throw new CoreUnavailableError("timeout: machine.exec");
      // The program ran past its own time on the host: hc ends it.
      if (options.slow?.has(argv[0]!))
        return { ...output("", 124), timed_out: true };
      if (argv[0] === "printenv")
        return argv[1] === "HOME" ? output("/example\n") : output("", 1);
      if (argv[0] === "cat" && argv.at(-1)!.startsWith("/proc/"))
        return options.proc
          ? output(`42 (claude) ${Array(19).fill("0").join(" ")} 987654`)
          : output("", 1, `cat: ${argv.at(-1)}: No such file or directory\n`);
      if (argv[0] === "env" && argv.includes("ps"))
        return output("Fri Jan  1 09:00:00 2027\n");
      if (argv[0] === "realpath" || argv[0] === "readlink")
        return output(`${argv.at(-1)}\n`);
      if (argv[0] === "find" && argv.includes("-type") && argv[1] !== "/")
        return output(`${argv[1]}\n`);
      return output("", 1);
    },
  });
  return { shell, commands, clock };
}

test("concurrent readers share one read; a kept fact stands for its time, a failed one is asked again", async () => {
  const clock = clockAt();
  const owner = {};
  let reads = 0;
  const read = async () => ({ value: ++reads, keep: true });
  const [a, b] = await Promise.all([
    rememberHostFact(owner, "k", read, clock),
    rememberHostFact(owner, "k", read, clock),
  ]);
  expect([a, b, reads]).toEqual([1, 1, 1]);
  clock.advance(HOST_FACT_MS - 1);
  expect(await rememberHostFact(owner, "k", read, clock)).toBe(1);
  clock.advance(1);
  expect(await rememberHostFact(owner, "k", read, clock)).toBe(2);
  // Another owner (a new connection generation) reads afresh.
  expect(await rememberHostFact({}, "k", read, clock)).toBe(3);
  // A failed read and an incomplete one are both asked again at once.
  const failing = async () => {
    throw new Error("lost");
  };
  await expect(rememberHostFact(owner, "f", failing, clock)).rejects.toThrow(
    "lost",
  );
  expect(await rememberHostFact(owner, "f", read, clock)).toBe(4);
  const partial = async () => ({ value: -1, keep: false });
  expect(await rememberHostFact(owner, "p", partial, clock)).toBe(-1);
  expect(await rememberHostFact(owner, "p", read, clock)).toBe(5);
});

test("an agent poll on a remote host re-reads neither its variables nor its harness folders", async () => {
  const { shell, commands, clock } = remoteHost();
  const poll = async () => {
    const env = await shell.variables(["HOME", "CLAUDE_CONFIG_DIR"], 3000);
    return hostFoldersFor(
      shell,
      "claude",
      { home: env.HOME!, env },
      false,
      clock,
    );
  };
  // Several agents polled at the same moment share one read of each fact.
  const first = await Promise.all([poll(), poll(), poll()]);
  const asked = commands.length;
  expect(commands.filter((c) => c === "printenv HOME")).toHaveLength(1);
  expect(commands.filter((c) => c.startsWith("find"))).not.toHaveLength(0);
  expect(first[1]).toEqual(first[0]);
  // The next polls, seconds later, ask the host nothing.
  clock.advance(5_000);
  expect(await poll()).toEqual(first[0]!);
  clock.advance(5_000);
  await poll();
  expect(commands).toHaveLength(asked);
  // After a minute the host is asked again, so a new folder shows up.
  const finds = () => commands.filter((c) => c.startsWith("find")).length;
  const found = finds();
  clock.advance(HOST_FACT_MS);
  await poll();
  expect(finds()).toBeGreaterThan(found);
});

test("a discovery or variable read a lost command cut short is not kept", async () => {
  const lost = new Set(["find", "printenv"]);
  const { shell, commands } = remoteHost({ lost });
  await expect(shell.variables(["HOME"], 3000)).rejects.toBeInstanceOf(
    HostUnavailableError,
  );
  const ctx = { home: "/example", env: { HOME: "/example" } };
  await hostFoldersFor(shell, "claude", ctx);
  lost.clear();
  const before = commands.length;
  expect(await shell.variables(["HOME"], 3000)).toEqual({
    HOME: "/example",
  });
  await hostFoldersFor(shell, "claude", ctx);
  expect(commands.slice(before)).toContain("printenv HOME");
  expect(commands.slice(before).some((c) => c.startsWith("find"))).toBe(true);
});

test("a host without /proc is asked for a process's start with ps only, once it has shown it", async () => {
  const mac = remoteHost();
  const evidence = processFileEvidence(mac.shell);
  expect(await evidence.start(4243)).toBe("Fri Jan  1 09:00:00 2027");
  expect(await evidence.start(4243)).toBe("Fri Jan  1 09:00:00 2027");
  expect(await processFileEvidence(mac.shell).start(4244)).toBe(
    "Fri Jan  1 09:00:00 2027",
  );
  expect(mac.commands.filter((c) => c.startsWith("cat"))).toEqual([
    "cat -- /proc/4243/stat",
  ]);
  // A Linux host keeps reading /proc, and never needs ps.
  const linux = remoteHost({ proc: true });
  const onLinux = processFileEvidence(linux.shell);
  expect(await onLinux.start(42)).toBe("987654");
  expect(await onLinux.start(42)).toBe("987654");
  expect(linux.commands).toEqual([
    "cat -- /proc/42/stat",
    "cat -- /proc/42/stat",
  ]);
});

test("a Linux host whose cat timed out or was refused keeps reading /proc", async () => {
  // Over herdr-core: a cat that ran past its time on the host (-1).
  const slow = new Set(["cat"]);
  const linux = remoteHost({ proc: true, slow });
  const evidence = processFileEvidence(linux.shell);
  // The read fails as the host's, never as a ps date for a Linux record.
  await expect(evidence.start(42)).rejects.toBeInstanceOf(HostUnavailableError);
  slow.clear();
  expect(await evidence.start(42)).toBe("987654");
  // Over SSH: a refused session (255) for cat, then a healthy host.
  let refused = true;
  const commands: string[] = [];
  const shell = commandHostShell({
    windows: false,
    async run(line) {
      commands.push(line);
      if (line.includes("/proc/"))
        return refused
          ? { code: 255, stdout: "", stderr: "ssh: connect failed" }
          : {
              code: 0,
              stdout: `42 (claude) ${Array(19).fill("0").join(" ")} 987654`,
            };
      if (line.includes("lstart"))
        return { code: 0, stdout: "Fri Jan  1 09:00:00 2027\n" };
      return { code: 1, stdout: "" };
    },
  });
  const overSsh = processFileEvidence(shell);
  await expect(overSsh.start(42)).rejects.toBeInstanceOf(HostUnavailableError);
  refused = false;
  expect(await overSsh.start(42)).toBe("987654");
  expect(commands.filter((line) => line.includes("/proc/"))).toHaveLength(2);
});

test("a folder discovery a reply cut short on the host made incomplete is asked again", async () => {
  const ctx = { home: "/example", env: { HOME: "/example" } };
  const finds = (commands: string[]) =>
    commands.filter((c) => c.startsWith("find")).length;
  // herdr-core's host shell: a find that ran past its time (-1).
  const slow = new Set(["find"]);
  const core = remoteHost({ slow });
  await hostFoldersFor(core.shell, "claude", ctx, false, core.clock);
  slow.clear();
  const before = finds(core.commands);
  await hostFoldersFor(core.shell, "claude", ctx, false, core.clock);
  expect(finds(core.commands)).toBeGreaterThan(before);
  // The usage host's port says the same, not find's own exit 1.
  let cut = true;
  const usageCommands: string[] = [];
  const usage = coreUsageHost({
    async hostFiles(_method, params) {
      const argv = params.argv as string[];
      usageCommands.push(argv.join(" "));
      if (argv[0] === "find" && cut)
        return { ...output("", 124), timed_out: true };
      if (argv[0] === "realpath") return output(`${argv.at(-1)}\n`);
      return output("", 1);
    },
  });
  expect((await usage.exec(["find", "/example"], 3000)).code).toBe(NOT_WHOLE);
  const harness = coreHarnessRunner(
    { hostFiles: async () => ({ ...output("", 124), timed_out: true }) },
    false,
  );
  expect((await harness.exec(["find", "/example"], 3000)).code).toBe(NOT_WHOLE);
  await hostFoldersFor(usage, "claude", ctx, false, core.clock);
  cut = false;
  const usageBefore = finds(usageCommands);
  await hostFoldersFor(usage, "claude", ctx, false, core.clock);
  expect(finds(usageCommands)).toBeGreaterThan(usageBefore);
  // Over SSH: a refused session (255).
  let refused = true;
  const sshLines: string[] = [];
  const overSsh = commandHostShell({
    windows: false,
    async run(line) {
      sshLines.push(line);
      if (refused) return { code: 255, stdout: "", stderr: "ssh: refused" };
      return { code: 1, stdout: "" };
    },
  });
  await hostFoldersFor(overSsh, "claude", ctx, false, core.clock);
  refused = false;
  const sshBefore = sshLines.length;
  await hostFoldersFor(overSsh, "claude", ctx, false, core.clock);
  expect(sshLines.length).toBeGreaterThan(sshBefore);
});

test("a cat that was refused permission, not told the file is missing, keeps /proc in play", async () => {
  let denied = true;
  const commands: string[] = [];
  const shell = coreHostShell({
    async hostFiles(_method, params) {
      const argv = params.argv as string[];
      commands.push(argv.join(" "));
      if (argv[0] === "cat")
        return denied
          ? output("", 1, `cat: ${argv.at(-1)}: Permission denied\n`)
          : output(`42 (claude) ${Array(19).fill("0").join(" ")} 987654`);
      if (argv[0] === "env") return output("Fri Jan  1 09:00:00 2027\n");
      return output("", 1);
    },
  });
  const evidence = processFileEvidence(shell);
  expect(await evidence.start(42)).toBe("Fri Jan  1 09:00:00 2027");
  denied = false;
  expect(await evidence.start(42)).toBe("987654");
  expect(commands.filter((c) => c.startsWith("cat"))).toHaveLength(2);
});
