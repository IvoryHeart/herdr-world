import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { type Kit, kitEnv } from "../runtime-isolated-kit";

/** Inert IDE server and detached terminal: no provider install or network use. */
export async function startIdeStandIn(
  kit: Kit,
  options: {
    serverEnv?: Record<string, string>;
    terminalEnv?: Record<string, string | null> | null;
  } = {},
) {
  const env = {
    ...kitEnv(kit),
    ...options.serverEnv,
    HERDR_WORLD_IDE: randomBytes(16).toString("hex"),
  };
  const proc = spawn(
    "/bin/sh",
    [
      "-c",
      // The unit runner adds runtime tripwires; remove only those fixture vars.
      'unset HERDR_WORLD_TEST_ISOLATION HERDR_WORLD_TEST_TRIPWIRE; exec "$@"',
      "kit-ide",
      "python3",
      "-u",
      "-c",
      `import json, os, signal, subprocess, sys
overrides = json.loads(sys.argv[1])
env = os.environ.copy() if overrides is not None else {}
for key, value in (overrides or {}).items():
    if value is None:
        env.pop(key, None)
    else:
        env[key] = value
terminal = subprocess.Popen(
    [sys.executable, '-u', '-c', 'import signal; print("ready", flush=True); signal.pause()'],
    env=env, start_new_session=True, stdout=subprocess.PIPE)
if terminal.stdout.readline() != b'ready\\n':
    raise RuntimeError('IDE terminal did not start')
print(terminal.pid, flush=True)
signal.pause()
`,
      JSON.stringify(
        options.terminalEnv === undefined ? {} : options.terminalEnv,
      ),
    ],
    { env, cwd: `${kit.root}/scratch`, stdio: ["ignore", "pipe", "pipe"] },
  );
  const exited = once(proc, "exit");
  const [ready] = await Promise.race([
    once(proc.stdout!, "data"),
    exited.then(() => {
      throw new Error("IDE stand-in exited before its terminal was ready");
    }),
  ]);
  return { proc, exited, terminalPid: Number(String(ready).trim()) };
}
