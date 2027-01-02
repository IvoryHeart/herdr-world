import { expect, test } from "bun:test";
import { join } from "node:path";
import { chmodSync } from "node:fs";
import { shTestHost } from "../../host-access/testing/hosts";
import { unixReach } from "../../host-access/host";
import { listArgv, parseOd, statArgv } from "../../host-access/stat";
import { hostFolder } from "../remote.cases";
import { tuiProcess } from "./tui-process";

test("the Library's fake process matches native observations, including shell quoting", async () => {
  const host = hostFolder();
  const folder = join(host.root, "project's notes");
  const file = join(folder, "entry's note.md");
  const link = join(folder, "linked.md");
  const hardlink = join(folder, "hard.md");
  await host.write(file, "A synthetic decision\n");
  await host.symlink("entry's note.md", link);
  await host.hardlink(file, hardlink);
  chmodSync(file, 0o640);
  const env = { HOME: host.root };
  const native = shTestHost(env);
  const fake = shTestHost(env, tuiProcess(env));
  const reach = await unixReach(native.shell);
  const probes = native.spawned;
  const commands = [
    ["printenv", "HOME"],
    ["printenv", "UNSET"],
    ["stat", "-c", "%f %h %s %Y %Z %d %i %n", "--", file, link, hardlink],
    ["realpath", "--", link],
    ["readlink", "-f", link],
    ["od", "-A", "n", "-t", "x1", "-v", "-N", "5", "--", file],
    [
      "find",
      folder,
      "-mindepth",
      "1",
      "-maxdepth",
      "4",
      "-exec",
      "stat",
      "-c",
      "%f %h %s %Y %Z %d %i %n",
      "{}",
      "+",
    ],
  ];
  for (const argv of commands) {
    const actual = await fake.shell.exec(argv, 1000);
    const nativeArgv =
      argv[0] === "stat"
        ? statArgv(reach.stat, argv.slice(4))
        : argv[0] === "find"
          ? listArgv(reach.stat, folder, 4)
          : ["realpath", "readlink"].includes(argv[0]!)
            ? [...reach.realpath, "--", argv.at(-1)!]
            : argv;
    const expected = await native.shell.exec(nativeArgv, 1000);
    if (argv[0] === "find") {
      // Filesystem listing order is not a file fact.
      expect(actual.stdout.toString().trim().split("\n").sort()).toEqual(
        expected.stdout.toString().trim().split("\n").sort(),
      );
      expect(actual.code).toBe(expected.code);
      expect(actual.stderr).toBe(expected.stderr);
    } else if (argv[0] === "od") {
      expect(parseOd(actual.stdout.toString())).toEqual(
        parseOd(expected.stdout.toString()),
      );
      expect(actual.code).toBe(expected.code);
      expect(actual.stderr).toBe(expected.stderr);
    } else expect(actual).toEqual(expected);
  }
  // No catch-all success or real-process fallback can mask a new command.
  await expect(fake.shell.exec(["unknown"], 1000)).rejects.toThrow(
    "Unexpected Library program",
  );
  expect(fake.spawned).toBe(0);
  expect(native.spawned - probes).toBe(commands.length);
});
