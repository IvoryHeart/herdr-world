import fs from "node:fs";
import path from "node:path";
import { tuiHarnessRunner } from "./host-harnesses";

/** The standard tools the scripts use; nothing else is on the host's PATH. */
const TOOLS = [
  "cat",
  "wc",
  "find",
  "uname",
  "mkdir",
  "chmod",
  "cp",
  "mv",
  "rm",
];

const write = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

/**
 * A host with neither Bun nor Node, in a scratch `home`: plain `/bin/sh` and
 * the standard tools only. `codex` is the stand-in Codex's server list
 * (false: no Codex); `uname` replaces the host's system name. `scripts`
 * records each script run there.
 */
export function shHost(
  home: string,
  options: { codex?: unknown[] | false; uname?: string } = {},
) {
  const bin = path.join(home, ".host-bin");
  fs.mkdirSync(bin, { recursive: true });
  for (const tool of TOOLS) {
    if (tool === "uname" && options.uname) continue;
    const found = Bun.which(tool);
    if (!found) throw new Error(`${tool} is not installed`);
    fs.symlinkSync(found, path.join(bin, tool));
  }
  const script = (name: string, body: string) => {
    write(path.join(bin, name), `#!/bin/sh\n${body}`);
    fs.chmodSync(path.join(bin, name), 0o755);
  };
  if (options.uname) script("uname", `echo ${options.uname}\n`);
  if (options.codex)
    script("codex", `cat <<'EOF'\n${JSON.stringify(options.codex)}\nEOF\n`);
  const env = { HOME: home, PATH: bin };
  const scripts: string[] = [];
  const spawn = async (argv: string[], input?: string | Buffer) => {
    scripts.push(argv.at(-1) ?? "");
    const child = Bun.spawn(argv, {
      env,
      stdin: input === undefined ? "ignore" : Buffer.from(input),
      stdout: "pipe",
      stderr: "ignore",
    });
    const stdout = await new Response(child.stdout).text();
    return { code: await child.exited, stdout, stderr: "" };
  };
  return {
    env,
    scripts,
    runner: tuiHarnessRunner({
      windows: false,
      run: (argv) => spawn(argv),
      runInput: (argv, input) => spawn(argv, input),
    }),
  };
}

/**
 * What a read of a host prints, framed as the read script frames it, for a
 * fake host's runner: `home`'s folders, a `k` listing per skill folder and an
 * `f` frame per file.
 */
export function harnessReadOutput(
  script: string,
  host: {
    home: string;
    uname?: string;
    skills?: Record<string, string[]>;
    files?: Record<string, string>;
  },
) {
  // The script itself, or quoted inside an SSH command.
  const mark = /(?:^|')B=([^\s']+)/.exec(script)?.[1];
  if (!mark) return null;
  const { home } = host;
  const frame = (header: string, body: string) =>
    `\n${mark} ${header}\n${body}`;
  return [
    frame(
      "e",
      `${[home, `${home}/.claude`, `${home}/.claude.json`, `${home}/.codex`, host.uname ?? "Linux"].join("\n")}\n`,
    ),
    ...Object.entries(host.files ?? {}).map(([file, text]) =>
      frame(`f ${file}`, text),
    ),
    ...Object.entries(host.skills ?? {}).map(([dir, names]) =>
      frame(`k ${dir}`, names.map((name) => `${name}\n`).join("")),
    ),
  ].join("");
}
