import { commandHostShell } from "./host";
import { sshCommandArgv, sshReadCommandArgv } from "../terminal/ssh-command";
import type { runProcessWithInputTimeout } from "../workspace/process";

/** One TUI connection generation's command port; local files use Bun instead. */
export function tuiHostShell(
  destination: string | undefined,
  windows: boolean,
  run: typeof runProcessWithInputTimeout,
) {
  if (!destination) return undefined;
  return commandHostShell({
    windows,
    run: (line, timeoutMs, input, readOnly) =>
      run(
        (readOnly ? sshReadCommandArgv : sshCommandArgv)(
          destination,
          line,
          [],
          "host.files",
        ),
        input ?? "",
        timeoutMs,
      ),
  });
}
