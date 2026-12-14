// Runs in a shared container as its account, like any program of either
// person's: looks for the words given on standard input (one per line, each
// written backwards so that this program never holds them whole before it
// looks) in every process's environment, arguments and memory, and in every
// file the account can read where a run could leave one. Prints where each
// was found, as JSON.
import { Buffer } from "node:buffer";
import fs from "node:fs";
import { join } from "node:path";
import process from "node:process";

const words = fs
  .readFileSync(0, "utf8")
  .trim()
  .split("\n")
  .map((line) => Buffer.from([...line].reverse().join("")));
const found = words.map(() => []);
let processes = 0;
let files = 0;
const look = (where, bytes) =>
  words.forEach((word, at) => {
    if (bytes.includes(word) && !found[at].includes(where))
      found[at].push(where);
  });
const attempt = (run) => {
  try {
    return run();
  } catch {
    return undefined;
  }
};

for (const pid of fs
  .readdirSync("/proc")
  .filter((name) => /^\d+$/.test(name))) {
  if (Number(pid) === process.pid) continue;
  const command = attempt(() => fs.readFileSync(`/proc/${pid}/cmdline`));
  if (!command) continue;
  processes += 1;
  look(`arguments of ${pid}`, command);
  attempt(() => look("environment", fs.readFileSync(`/proc/${pid}/environ`)));
  const maps = attempt(() => fs.readFileSync(`/proc/${pid}/maps`, "utf8"));
  const memory = attempt(() => fs.openSync(`/proc/${pid}/mem`, "r"));
  if (!maps || memory === undefined) continue;
  for (const line of maps.split("\n")) {
    const region = /^([0-9a-f]+)-([0-9a-f]+) r/.exec(line);
    if (!region || line.includes("[v")) continue;
    const end = Number.parseInt(region[2], 16);
    for (let at = Number.parseInt(region[1], 16); at < end; at += 1 << 24) {
      const bytes = Buffer.alloc(Math.min((1 << 24) + 256, end - at));
      const size = attempt(() =>
        fs.readSync(memory, bytes, 0, bytes.length, at),
      );
      if (size) look("memory", bytes.subarray(0, size));
    }
  }
  fs.closeSync(memory);
}
const walk = (folder) => {
  for (const entry of attempt(() =>
    fs.readdirSync(folder, { withFileTypes: true }),
  ) ?? []) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (entry.isFile()) {
      files += 1;
      attempt(() => look(`file ${path}`, fs.readFileSync(path)));
    }
  }
};
for (const folder of ["/workspace", "/tmp", "/run", "/etc", "/var"])
  walk(folder);
process.stdout.write(JSON.stringify({ processes, files, found }));
