/**
 * An in-process stand-in for the Library's Unix programs. Command construction,
 * quoting and output parsing still run through commandHostShell/remoteMemoryFiles;
 * real filesystem calls retain links, permissions and concurrent-edit checks.
 * Unknown command shapes fail rather than falling back to child processes.
 * Native utility behaviour remains covered by the live host suites.
 */
import assert from "node:assert/strict";
import * as fs from "node:fs";
import { join } from "node:path";

export function tuiProcess(env: Record<string, string>) {
  return async (line: string, input?: Buffer) => {
    const prefix = "env LC_ALL=C ";
    assert(line.startsWith(prefix));
    let rest = line.slice(prefix.length);
    const argv: string[] = [];
    // Only plain single-quoted arguments, including sh's escaped apostrophe.
    while (rest.startsWith("'")) {
      const match = /^'((?:[^']|'\\'')*)'(?: |$)/.exec(rest);
      assert(match, "Expected a quoted argument");
      argv.push(match[1]!.replaceAll("'\\''", "'"));
      rest = rest.slice(match[0].length);
    }
    assert.equal(rest, input === undefined ? "</dev/null" : "");
    const [program, ...args] = argv;
    let stdout = "";
    let stderr = "";
    let code = 0;
    const stat = (file: string) => {
      const info = fs.lstatSync(file);
      // GNU stat reports whole seconds, including the coarse-time race case.
      return `${info.mode.toString(16)} ${info.nlink} ${info.size} ${Math.floor(info.mtimeMs / 1000)} ${Math.floor(info.ctimeMs / 1000)} ${info.dev} ${info.ino} ${file}\n`;
    };
    const attempt = (file: string, run: () => void) => {
      try {
        run();
      } catch (error) {
        const kind = (error as NodeJS.ErrnoException).code;
        const reason = {
          ENOENT: "No such file or directory",
          ENOTDIR: "Not a directory",
          EEXIST: "File exists",
        }[kind ?? ""];
        if (!reason) throw error;
        code = 1;
        stderr += `${program}: ${file}: ${reason}\n`;
      }
    };
    switch (program) {
      case "printenv": {
        assert.equal(args.length, 1);
        const value = env[args[0]!];
        if (value === undefined) code = 1;
        else stdout = `${value}\n`;
        break;
      }
      case "stat":
        assert.deepEqual(args.slice(0, 3), [
          "-c",
          "%f %h %s %Y %Z %d %i %n",
          "--",
        ]);
        for (const file of args.slice(3))
          attempt(file, () => {
            stdout += stat(file);
          });
        break;
      case "realpath":
      case "readlink": {
        assert.deepEqual(
          args.slice(0, -1),
          program === "realpath" ? ["--"] : ["-f"],
        );
        const file = args.at(-1)!;
        attempt(file, () => {
          stdout = `${fs.realpathSync(file)}\n`;
        });
        break;
      }
      case "find": {
        const [folder, ...flags] = args;
        // These fixtures have no harness-profile directories. Their discovery
        // finds only absent folders; Library listings use find -exec stat.
        attempt(folder!, () => {
          const depth = Number(flags[flags.indexOf("-maxdepth") + 1]);
          assert(Number.isInteger(depth) && depth > 0);
          const exec = flags.indexOf("-exec");
          assert(exec >= 0, "Unexpected existing harness-profile directory");
          assert.deepEqual(flags.slice(0, exec), [
            "-mindepth",
            "1",
            "-maxdepth",
            String(depth),
          ]);
          assert.deepEqual(flags.slice(exec), [
            "-exec",
            "stat",
            "-c",
            "%f %h %s %Y %Z %d %i %n",
            "{}",
            "+",
          ]);
          const walk = (directory: string, level: number) => {
            for (const name of fs.readdirSync(directory).sort()) {
              const file = join(directory, name);
              stdout += stat(file);
              if (level < depth && fs.lstatSync(file).isDirectory())
                walk(file, level + 1);
            }
          };
          walk(folder!, 1);
        });
        break;
      }
      case "od": {
        assert.deepEqual(args.slice(0, 6), ["-A", "n", "-t", "x1", "-v", "-N"]);
        assert.equal(args[7], "--");
        const file = args[8]!;
        attempt(file, () => {
          const bytes = fs.readFileSync(file).subarray(0, Number(args[6]));
          for (let at = 0; at < bytes.length; at += 16)
            stdout +=
              " " +
              [...bytes.subarray(at, at + 16)]
                .map((byte) => byte.toString(16).padStart(2, "0"))
                .join(" ") +
              "\n";
        });
        break;
      }
      case "mkdir":
        assert.deepEqual(args.slice(0, 3), ["-m", "700", "--"]);
        for (const file of args.slice(3))
          attempt(file, () => fs.mkdirSync(file, { mode: 0o700 }));
        break;
      case "dd": {
        assert.equal(args.length, 1);
        assert(args[0]!.startsWith("of="));
        assert(input);
        fs.writeFileSync(args[0]!.slice(3), input);
        break;
      }
      case "chmod":
        assert.equal(args[1], "--");
        fs.chmodSync(args[2]!, Number.parseInt(args[0]!, 8));
        break;
      case "mv": {
        assert.equal(args.length, 4);
        assert.deepEqual(args.slice(0, 2), ["-f", "--"]);
        fs.renameSync(args[2]!, args[3]!);
        break;
      }
      case "rm": {
        const force = args[0] === "-f";
        assert.equal(args[force ? 1 : 0], "--");
        const file = args.at(-1)!;
        attempt(file, () => fs.rmSync(file, { force }));
        break;
      }
      case "rmdir":
        assert.equal(args[0], "--");
        fs.rmdirSync(args[1]!);
        break;
      default:
        throw new Error(`Unexpected Library program: ${program}`);
    }
    return { code, stdout: Buffer.from(stdout), stderr };
  };
}
