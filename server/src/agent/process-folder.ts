import { open, stat } from "node:fs/promises";

import { harnessEntry } from "../../../shared/harnessRegistry";
import type { HostShell } from "../host-access/host";
import {
  candidateFolders,
  configuredHome,
  hostFoldersFor,
  type HarnessFolder,
} from "./harness-folders";
import {
  localProcessFiles,
  processId,
  processFileEvidence,
} from "./process-file-evidence";

const MAX_BYTES = 1048576;
const TIMEOUT = 3000;
// Never translate newlines into record separators. A multiline value could
// otherwise forge a second variable. Reject incomplete records at the byte cap.
const LINUX = String.raw`u=$(id -u) || exit 3
[ "$(stat -c %u "/proc/$1")" = "$u" ] || exit 3
head -c 1048576 "/proc/$1/environ" | LC_ALL=C awk -v wanted="$2" '
BEGIN {RS="\0"}
{bytes+=length($0)+1; if(bytes>=1048576)exit}
$0 ~ wanted && !/[[:cntrl:]]/ {print; if(++n>=8)exit}'`;
// Parse on the host too. Reject duplicates (including a variable in argv),
// relative or unterminated ambiguous values, and any control character.
const MAC = String.raw`u=$(id -u) || exit 3
[ "$(ps -o uid= -p "$1" | tr -d " ")" = "$u" ] || exit 3
ps -E -ww -o command= -p "$1" | head -c 1048576 | LC_ALL=C awk -v names="$2" '
NR!=1 || length($0)>=1048575 || /[[:cntrl:]]/ {bad=1;next}
{count=split(names,keys,",");for(i=1;i<=count;i++){
 token=" " keys[i] "="; k=index($0,token); if(!k)continue
 tail=substr($0,k+length(token)); if(index(tail,token)){bad=1;next}
 sub(/ [A-Z_][A-Z0-9_]*=.*/,"",tail)
 if(substr(tail,1,1)!="/" || tail ~ / [^ ]+=/){bad=1;next}
 value[i]=tail
}}
END {if(!bad)for(i=1;i<=count&&i<=8;i++)if(i in value) print keys[i] "=" value[i]}'`;

function selected(input: Buffer, keys: readonly string[], separator: number) {
  const env: Record<string, string> = {};
  let start = 0;
  for (let pos = 0; pos < input.length; pos++) {
    if (input[pos] !== separator) continue;
    const record = input.subarray(start, pos);
    start = pos + 1;
    const key = keys.find((name) =>
      record.subarray(0, name.length + 1).equals(Buffer.from(name + "=")),
    );
    if (!key) continue;
    if (key in env) return {};
    const value = record.subarray(key.length + 1).toString();
    if (value.length > 4096 || /\p{Cc}/u.test(value)) return {};
    env[key] = value;
  }
  return env;
}
async function linuxLocal(pid: number, keys: string[]) {
  const root = "/proc/" + pid;
  if ((await stat(root)).uid !== process.getuid?.()) return null;
  const handle = await open(root + "/environ", "r");
  const buffer = Buffer.alloc(MAX_BYTES);
  try {
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return selected(buffer.subarray(0, bytesRead), keys, 0);
  } finally {
    buffer.fill(0);
    await handle.close();
  }
}

export type ProcessFolder = HarnessFolder & {
  dataOnly?: boolean;
  dataRoot?: string;
};

export function processFolderReader(shell: HostShell, local = false) {
  const evidence = processFileEvidence(
    shell,
    local ? localProcessFiles : undefined,
  );
  const command = (argv: string[]) => shell.exec(argv, TIMEOUT);
  const start = async (pid: number) => evidence.start(processId(pid));
  async function folderOfProcess(
    id: string,
    pid: number,
    hostId: string,
    before: string,
  ): Promise<ProcessFolder | null> {
    processId(pid);
    const facts = harnessEntry(id).folders;
    if (!before || !facts || shell.windows) return null;
    const keys = [...facts.home.variables, ...(facts.data?.variables ?? [])];
    if (keys.length > 8 || !keys.every((name) => /^[A-Z_]+$/.test(name)))
      return null;
    const login = await shell.variables(["HOME", ...keys], TIMEOUT);
    const home = login.HOME;
    if (!home?.startsWith("/")) return null;
    let env: Record<string, string> = {};
    try {
      const os = local
        ? process.platform
        : (await command(["uname", "-s"])).stdout
            .toString()
            .trim()
            .toLowerCase();
      if (keys.length && os === "linux" && local) {
        const localEnv = await linuxLocal(pid, keys);
        if (!localEnv) return null;
        env = localEnv;
      } else if (keys.length && (os === "linux" || os === "darwin")) {
        const linux = os === "linux";
        const match = linux ? "^(" + keys.join("|") + ")=" : keys.join(",");
        const out = await command([
          "sh",
          "-c",
          linux ? LINUX : MAC,
          "_",
          String(processId(pid)),
          match,
        ]);
        try {
          if (out.code === 3) return null;
          if (out.code === 0 && out.stdout.length < 33000)
            env = selected(out.stdout, keys, 10);
        } finally {
          out.stdout.fill(0);
        }
      }
    } catch {
      /* hidepid, a vanished process or denied access gives no evidence. */
    }
    const ctx = { home, hostId, env: login };
    async function folders(data: boolean) {
      const rule = data ? facts!.data! : facts!.home;
      const wanted = rule.variables.find((name) => env[name]);
      const value = wanted && env[wanted];
      const valid =
        value &&
        (value.startsWith("/") ||
          value.startsWith("~/") ||
          value === "~" ||
          wanted === rule.nameUnderHome);
      const path = valid
        ? configuredHome(id, { ...ctx, env }, data)
        : undefined;
      const options = { ...ctx, agents: path ? [path] : [] };
      return local
        ? candidateFolders(id, options, data)
        : hostFoldersFor(shell, id, options, data);
    }
    const candidates = await folders(false);
    const named = (f: HarnessFolder) => f.found_by.includes("agent");
    const config =
      candidates.find(named) ??
      (await evidence.nativeFolder(id, pid, before, candidates));
    const data =
      facts.data && facts.data.variables.some((name) => env[name])
        ? (await folders(true)).find(named)
        : undefined;
    if ((!config && !data) || (await start(pid)) !== before) return null;
    if (!data) return config ?? null;
    return config
      ? { ...config, dataRoot: data.path }
      : { ...data, dataOnly: true, dataRoot: data.path };
  }
  return { start, folderOfProcess };
}
export type ProcessFolderReader = ReturnType<typeof processFolderReader>;
