import type { ContainerEngineId } from "../../../shared/containerEngine";
import {
  harnessReadiness,
  harnessSpec,
  resolveExecutable,
} from "../agent/harness-readiness";
import { recipientShare } from "../connections/container-profile";
import type { CoreConnectionProfile } from "../connections/profiles";
import { type BoundedRunOptions, runBounded } from "../containers/bounded-run";
import {
  PAIR_BOX,
  pairBoxPlainArgv,
  shareContainerName,
  shareExecArgv,
} from "../containers/share-container";
import { type CopyProcess, spawnCopyProcess } from "../share/copy-process";
import {
  sshBridgeCommandArgv,
  sshCommandArgv,
  sshReadCommandArgv,
} from "../terminal/ssh-command";
import { powershellCommand } from "../terminal/ssh-windows";
import { runProcessWithCodeTimeout, shQuote } from "../utils/process-utils";
import { runProcessWithInputTimeout } from "../workspace/process";
import { containerSshDestination } from "./container-transport";
import { SharedRouteSlot, type SharedRoutes } from "./share-route";
import { coreShellArgv } from "./shell";
import { windowsCoreCommand } from "./windows";

/**
 * Where a core runs, locally, over the profile's SSH or in a share
 * container (through its engine), and how World runs
 * one fixed script there: POSIX `sh` on Unix, Windows PowerShell 5.1 on
 * Windows (the same route as the named-pipe probe).
 */
export type CoreHost = {
  /**
   * The SSH destination, or absent for this computer. A share container
   * names its login (`box@herdr-world-share-<id>`), so it is never taken for
   * this computer; its scripts run through its engine, below.
   */
  destination?: string;
  /**
   * Set only for a share container. World reaches it through its engine, or
   * through the World of the person who shares it (`uid`), so a command that
   * would build its own `ssh` to `destination` must refuse instead
   * (`container-refusal.ts`) and never run on this computer.
   */
  sharedContainer?: {
    engine: ContainerEngineId;
    shareId: string;
    /** The share's identity when another person runs the container. */
    uid?: string;
  };
  /**
   * Set only for a share container: the argv that runs one fixed command in
   * it as its account, with standard input and output held open for as long
   * as the caller likes, over this World's own way in.
   */
  openArgv?(command: readonly string[]): Promise<string[]>;
  /**
   * Set only for a share container: as `openArgv`, but under this World's
   * person's own run account (`sharer` through the engine, `guest` through
   * their login), never the shared `box` (share-world D17). A paid run's
   * relay, and the run, go on there alone.
   */
  runArgv?(command: readonly string[]): Promise<string[]>;
  /** A Windows host: scripts are PowerShell, executables Windows paths. */
  windows: boolean;
  run(
    script: string,
    timeoutMs: number,
  ): Promise<{ code: number; stdout: string }>;
  /** A POSIX `sh` script given `input`; it may write (never rerun). */
  runInput?(
    script: string,
    input: string,
    timeoutMs: number,
  ): Promise<{ code: number; stdout: string }>;
};

/**
 * The scope that says which machine a core host is, for usage totals: this
 * computer, an SSH host or one share container. A container is never an
 * `ssh:` scope, because nothing can dial its login name.
 */
export function coreHostScope(
  host: Pick<CoreHost, "destination" | "sharedContainer">,
): string {
  if (host.sharedContainer) {
    const { engine, shareId, uid } = host.sharedContainer;
    return uid ? `container:shared:${uid}` : `container:${engine}:${shareId}`;
  }
  return host.destination ? `ssh:${host.destination}` : "local";
}

/**
 * The host a core profile names. A share container's scripts run through
 * `containerProcess`, which caps what the container may print
 * (`containers/bounded-run.ts`): it is the other person's, so its output is
 * never read unbounded. A container another person shares is on their
 * computer, so its scripts log in to it over `sharedRoutes` and never run
 * through this computer's engine.
 */
export function coreHostForProfile(
  profile: CoreConnectionProfile,
  {
    run = runProcessWithCodeTimeout,
    runInput = runProcessWithInputTimeout,
    containerProcess = spawnCopyProcess,
    sharedRoutes = new SharedRouteSlot(),
  }: {
    run?: typeof runProcessWithCodeTimeout;
    runInput?: typeof runProcessWithInputTimeout;
    containerProcess?: CopyProcess;
    sharedRoutes?: SharedRoutes;
  } = {},
): CoreHost {
  if (profile.type === "container") {
    // The engine's id of the container the host was added for: a container
    // made again under the name since is never reached through this host.
    const {
      container_engine: engine,
      share_id: shareId,
      container_id: containerId,
    } = profile;
    const destination = containerSshDestination(profile);
    const uid = recipientShare(profile);
    const scriptArgv = async (script: string, stdin: boolean) =>
      uid
        ? sshCommandArgv(
            destination,
            `sh -c ${shQuote(script)}`,
            (await sharedRoutes.open(uid)).command,
            "core-host",
          )
        : shareExecArgv(
            engine,
            shareId,
            ["sh", "-c", script],
            stdin,
            containerId,
          );
    const runScript = async (script: string, options: BoundedRunOptions) =>
      runBounded(
        await scriptArgv(script, options.input !== undefined),
        options,
        containerProcess,
      );
    return {
      destination,
      sharedContainer: { engine, shareId, ...(uid ? { uid } : {}) },
      windows: false,
      openArgv: async (command) =>
        uid
          ? sshBridgeCommandArgv(
              destination,
              command.map(shQuote).join(" "),
              (await sharedRoutes.open(uid)).command,
            )
          : shareExecArgv(engine, shareId, command, true, containerId),
      runArgv: async (command) =>
        uid
          ? sshBridgeCommandArgv(
              `${PAIR_BOX.runAccounts.recipient}@${shareContainerName(shareId)}`,
              command.map(shQuote).join(" "),
              (await sharedRoutes.open(uid)).command,
            )
          : shareExecArgv(
              engine,
              shareId,
              command,
              true,
              containerId,
              PAIR_BOX.runAccounts.owner,
            ),
      run: (script, timeoutMs) => runScript(script, { timeoutMs }),
      runInput: (script, input, timeoutMs) =>
        runScript(script, { timeoutMs, input }),
    };
  }
  if (profile.type === "ssh" && profile.ssh_destination) {
    const destination = profile.ssh_destination;
    const windows = profile.remote_platform === "windows";
    return {
      destination,
      windows,
      run: (script, timeoutMs) =>
        run(
          sshReadCommandArgv(
            destination,
            windows ? windowsCoreCommand(script) : `sh -c ${shQuote(script)}`,
            [],
            "core-host",
          ),
          timeoutMs,
        ),
      ...(windows
        ? {}
        : {
            runInput: (script: string, input: string, timeoutMs: number) =>
              runInput(
                sshCommandArgv(
                  destination,
                  `sh -c ${shQuote(script)}`,
                  [],
                  "core-host",
                ),
                input,
                timeoutMs,
              ),
          }),
    };
  }
  const windows = process.platform === "win32";
  return {
    windows,
    run: (script, timeoutMs) =>
      run(
        windows ? powershellCommand(script).split(" ") : ["sh", "-c", script],
        timeoutMs,
      ),
    ...(windows
      ? {}
      : {
          runInput: (script: string, input: string, timeoutMs: number) =>
            runInput(["sh", "-c", script], input, timeoutMs),
        }),
  };
}

/**
 * The shell line a probe runs on a core host: the account's interactive
 * shell, where its rc files add tools (as its launches do), except in a
 * share container. There the other person writes the rc files and
 * `~/.local/bin`, so a probe runs a plain `/bin/sh` with the image's fixed
 * `HOME` and root-owned `PATH`.
 */
function probeLine(host: CoreHost, argv: string[]): string {
  return (host.sharedContainer ? pairBoxPlainArgv(argv) : coreShellArgv(argv))
    .map(shQuote)
    .join(" ");
}

/** The launcher inventory uses the same shell environment as its launches. */
export function coreHarnessReadiness(host: CoreHost, kinds: string[]) {
  return harnessReadiness({
    kinds,
    windows: host.windows,
    shQuote,
    run: async (argv, timeoutMs) => ({
      ...(await host.run(
        probeLine(host, ["/bin/sh", ...argv.slice(1)]),
        timeoutMs,
      )),
      stderr: "",
    }),
  });
}

/** The Windows resolver's one line of output: the path, after this marker. */
export const WINDOWS_EXECUTABLE_MARKER = "herdr-core-executable:";
const BINARY = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
/** A local drive path to a program core can start (`.cmd` through cmd). */
const WINDOWS_EXECUTABLE =
  /^[A-Za-z]:\\(?:[^\0-\x1f"*?<>|:/\\]+\\)*[^\0-\x1f"*?<>|:/\\]+\.(?:exe|cmd|bat)$/i;

/**
 * Finds a harness on a Windows host: on the PATH (an application, not a
 * script or alias), else where its native installer (`~\.local\bin`) or npm
 * (`%APPDATA%\npm`) puts it. Its only input is the validated binary name; it
 * runs nothing and prints the path after a marker.
 */
export function windowsExecutableScript(binary: string): string {
  if (!BINARY.test(binary)) throw new Error("invalid harness executable name");
  const name = Buffer.from(binary, "utf8").toString("base64");
  return [
    "$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'",
    `$n=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${name}'))`,
    "$p=Get-Command -Name $n -CommandType Application -ErrorAction SilentlyContinue|Where-Object{$_.Path -match '\\.(exe|cmd|bat)$'}|Select-Object -First 1 -ExpandProperty Path",
    "if(!$p){$d=@();if($env:USERPROFILE){$d+=[IO.Path]::Combine($env:USERPROFILE,'.local','bin')};if($env:APPDATA){$d+=[IO.Path]::Combine($env:APPDATA,'npm')};foreach($x in $d){foreach($e in '.exe','.cmd'){$f=[IO.Path]::Combine($x,$n+$e);if(!$p -and (Test-Path -LiteralPath $f -PathType Leaf)){$p=$f}}}}",
    `if($p){[Console]::Out.WriteLine('${WINDOWS_EXECUTABLE_MARKER}'+$p)}`,
    "exit 0",
  ].join("\n");
}

/**
 * The absolute path of a harness's executable on the core's host: found on
 * the shell's PATH, else in its usual install places. Unix probes enter the
 * same interactive shell as the agent (a share container: `probeLine`),
 * returning only the executable path.
 * Core never receives a bare name, which it would look up as a template.
 */
export async function resolveCoreExecutable(
  host: CoreHost,
  kind: string,
): Promise<string> {
  const spec = harnessSpec(kind);
  if (host.windows) {
    for (const binary of [spec.binary, ...(spec.aliases ?? [])]) {
      const result = await host.run(windowsExecutableScript(binary), 15_000);
      const path =
        result.stdout
          .replace(/\r\n/g, "\n")
          .split("\n")
          .filter((line) => line.startsWith(WINDOWS_EXECUTABLE_MARKER))
          .pop()
          ?.slice(WINDOWS_EXECUTABLE_MARKER.length) ?? "";
      if (
        result.code === 0 &&
        path.length <= 4096 &&
        WINDOWS_EXECUTABLE.test(path)
      )
        return path;
    }
    throw new Error(`no ${spec.binary} executable was found`);
  }
  const script = [
    ...resolveExecutable(spec),
    'case "$b" in /*) [ -x "$b" ] && [ ! -d "$b" ] && printf "%s\\n" "$b" ;; esac',
    "exit 0",
  ].join("\n");
  const result = await host.run(
    probeLine(host, ["/bin/sh", "-c", script]),
    15_000,
  );
  const path = result.stdout.trim().split("\n").pop() ?? "";
  if (result.code !== 0 || !/^\/[^\0\r\n]*$/.test(path) || path.length > 4096)
    throw new Error(`no ${spec.binary} executable was found`);
  return path;
}
