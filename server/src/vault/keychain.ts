/**
 * The operating system's keychain, reached through each platform's own
 * command-line helper so World needs no native module:
 *
 * - Linux: the Secret Service (GNOME Keyring, KWallet) through `secret-tool`;
 *   its lock state is read first from D-Bus (`busctl` or `gdbus`), which never
 *   asks anyone anything.
 * - macOS: the login keychain through `security`, only inside a desktop
 *   (Aqua) session; secrets go in on standard input, never in arguments.
 * - Windows: Credential Manager through PowerShell's CredRead/CredWrite.
 *
 * Every helper runs with a short timeout, so a keychain that would show a
 * prompt costs World a few seconds once, never a wait for an answer.
 */

import { worldEnv } from "../config/environment";

/** @internal */
export type KeyStoreProbe = "unlocked" | "locked" | "absent";

export interface KeyStore {
  /** The keychain's plain name, for the vault page. */
  readonly label: string;
  /** Whether read and write would work now without asking anyone. */
  probe(): KeyStoreProbe;
  /** The stored value; null when there is no such item. Throws on failure. */
  read(account: string): string | null;
  write(account: string, value: string, label: string): void;
  remove(account: string): void;
}

/** @internal */
export type CommandResult = {
  exitCode: number | null;
  stdout: string;
  stderr: string;
};

/** Runs one helper; throws only when it cannot be started at all. */
export type RunCommand = (
  cmd: string[],
  options: { input?: string; timeoutMs: number },
) => CommandResult;

/** @internal Keychain items are named for this service plus the vault key's own id. */
export const KEYCHAIN_SERVICE = "herdr-world-vault";

const TIMEOUT_MS = 3_000;
/** An account World never stores: the probe's harmless lookup. */
const PROBE_ACCOUNT = "probe";
/** PowerShell compiles its credential helper on each call. */
const WINDOWS_TIMEOUT_MS = 10_000;

const runCommand: RunCommand = (cmd, { input, timeoutMs }) => {
  const result = Bun.spawnSync({
    cmd,
    stdin: input === undefined ? "ignore" : Buffer.from(input),
    stdout: "pipe",
    stderr: "pipe",
    timeout: timeoutMs,
  });
  return {
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  };
};

function attempt(
  run: RunCommand,
  cmd: string[],
  options: { input?: string; timeoutMs: number },
): CommandResult | null {
  try {
    return run(cmd, options);
  } catch {
    // The helper is not installed.
    return null;
  }
}

function failed(what: string, result: CommandResult | null): Error {
  // The helper's own words may echo a name, never a value: values go in on
  // standard input and come back only on success.
  const reason =
    result === null
      ? "the helper is missing"
      : result.exitCode === null
        ? "it did not answer in time"
        : `exit ${result.exitCode}`;
  return new Error(`The system keychain could not ${what} (${reason}).`);
}

/** The account names World makes are plain: hex and dashes. */
function assertAccount(account: string): void {
  if (!/^[a-z0-9-]{1,64}$/.test(account))
    throw new Error("Invalid keychain account name");
}

/** @internal */
export function secretServiceKeyStore(
  run: RunCommand = runCommand,
  environment: Record<string, string | undefined> = process.env,
): KeyStore {
  const lookup = (account: string) => [
    "service",
    KEYCHAIN_SERVICE,
    "account",
    account,
  ];
  return {
    label: "the Secret Service keyring",
    probe() {
      // Without a session bus there is no desktop keyring to reach.
      if (!environment.DBUS_SESSION_BUS_ADDRESS && !environment.XDG_RUNTIME_DIR)
        return "absent";
      const busctl = attempt(
        run,
        [
          "busctl",
          "--user",
          "--timeout=2",
          "get-property",
          "org.freedesktop.secrets",
          "/org/freedesktop/secrets/aliases/default",
          "org.freedesktop.Secret.Collection",
          "Locked",
        ],
        { timeoutMs: TIMEOUT_MS },
      );
      let locked: boolean | null = null;
      if (busctl?.exitCode === 0) {
        const value = busctl.stdout.trim();
        if (value === "b false") locked = false;
        else if (value === "b true") locked = true;
      }
      if (locked === null) {
        const gdbus = attempt(
          run,
          [
            "gdbus",
            "call",
            "--session",
            "--timeout",
            "2",
            "--dest",
            "org.freedesktop.secrets",
            "--object-path",
            "/org/freedesktop/secrets/aliases/default",
            "--method",
            "org.freedesktop.DBus.Properties.Get",
            "org.freedesktop.Secret.Collection",
            "Locked",
          ],
          { timeoutMs: TIMEOUT_MS },
        );
        if (gdbus?.exitCode === 0) {
          const value = gdbus.stdout.trim();
          if (value === "(<false>,)") locked = false;
          else if (value === "(<true>,)") locked = true;
        }
      }
      if (locked === null) return "absent";
      if (locked) return "locked";
      // secret-tool does the reading and writing; without it, nothing can.
      // It has no --version (any other word prints its usage and exits 2),
      // so look up an item that is never stored: a working helper finds
      // nothing, exits 1 and says nothing. No item matches, so nothing is
      // unlocked and nobody is asked.
      const tool = attempt(
        run,
        ["secret-tool", "lookup", ...lookup(PROBE_ACCOUNT)],
        { timeoutMs: TIMEOUT_MS },
      );
      return tool?.exitCode === 0 ||
        (tool?.exitCode === 1 && !tool.stdout && !tool.stderr.trim())
        ? "unlocked"
        : "absent";
    },
    read(account) {
      assertAccount(account);
      const result = attempt(
        run,
        ["secret-tool", "lookup", ...lookup(account)],
        {
          timeoutMs: TIMEOUT_MS,
        },
      );
      if (result?.exitCode === 0) return result.stdout.replace(/\n$/, "");
      // A lookup that finds nothing exits 1 and says nothing.
      if (result?.exitCode === 1 && !result.stdout && !result.stderr.trim())
        return null;
      throw failed("read World's vault key", result);
    },
    write(account, value, label) {
      assertAccount(account);
      const result = attempt(
        run,
        ["secret-tool", "store", `--label=${label}`, ...lookup(account)],
        { input: value, timeoutMs: TIMEOUT_MS },
      );
      if (result?.exitCode !== 0)
        throw failed("store World's vault key", result);
    },
    remove(account) {
      assertAccount(account);
      const result = attempt(
        run,
        ["secret-tool", "clear", ...lookup(account)],
        {
          timeoutMs: TIMEOUT_MS,
        },
      );
      if (result?.exitCode !== 0) throw failed("remove a vault key", result);
    },
  };
}

/** `security` exits 44 (errSecItemNotFound) for a missing item. */
const MACOS_NOT_FOUND = 44;

/** @internal */
export function macosKeyStore(run: RunCommand = runCommand): KeyStore {
  return {
    label: "the macOS login keychain",
    probe() {
      // Over SSH or before login there is no desktop session to unlock it in.
      const session = attempt(run, ["launchctl", "managername"], {
        timeoutMs: TIMEOUT_MS,
      });
      if (session?.exitCode !== 0 || session.stdout.trim() !== "Aqua")
        return "absent";
      const keychain = attempt(run, ["security", "default-keychain"], {
        timeoutMs: TIMEOUT_MS,
      });
      return keychain?.exitCode === 0 ? "unlocked" : "absent";
    },
    read(account) {
      assertAccount(account);
      const result = attempt(
        run,
        [
          "security",
          "find-generic-password",
          "-s",
          KEYCHAIN_SERVICE,
          "-a",
          account,
          "-w",
        ],
        { timeoutMs: TIMEOUT_MS },
      );
      if (result?.exitCode === 0) return result.stdout.replace(/\n$/, "");
      if (result?.exitCode === MACOS_NOT_FOUND) return null;
      throw failed("read World's vault key", result);
    },
    write(account, value, label) {
      assertAccount(account);
      if (!/^[A-Za-z0-9 ]+$/.test(label) || !/^[A-Za-z0-9]+$/.test(value))
        throw new Error("Invalid keychain item");
      // Interactive mode reads the command from standard input, so the value
      // never shows in the process list. Only `security` itself may read the
      // item back without asking.
      const result = attempt(run, ["security", "-i"], {
        input: `add-generic-password -U -s ${KEYCHAIN_SERVICE} -a ${account} -l "${label}" -T /usr/bin/security -w ${value}\n`,
        timeoutMs: TIMEOUT_MS,
      });
      if (result?.exitCode !== 0 || result.stderr.trim())
        throw failed("store World's vault key", result);
    },
    remove(account) {
      assertAccount(account);
      const result = attempt(
        run,
        [
          "security",
          "delete-generic-password",
          "-s",
          KEYCHAIN_SERVICE,
          "-a",
          account,
        ],
        { timeoutMs: TIMEOUT_MS },
      );
      if (result?.exitCode !== 0 && result?.exitCode !== MACOS_NOT_FOUND)
        throw failed("remove a vault key", result);
    },
  };
}

/** The credential helper; Win32 error 1168 is ERROR_NOT_FOUND. */
const WINDOWS_HELPER = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class HerdrWorldCredential {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct CREDENTIAL {
    public int Flags; public int Type; public string TargetName; public string Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public int CredentialBlobSize; public IntPtr CredentialBlob; public int Persist;
    public int AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName;
  }
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool CredReadW(string target, int type, int flags, out IntPtr credential);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool CredWriteW(ref CREDENTIAL credential, int flags);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool CredDeleteW(string target, int type, int flags);
  [DllImport("advapi32.dll")]
  static extern void CredFree(IntPtr credential);
  public static string Read(string target) {
    IntPtr pointer;
    if (!CredReadW(target, 1, 0, out pointer)) {
      if (Marshal.GetLastWin32Error() == 1168) return null;
      throw new System.ComponentModel.Win32Exception();
    }
    try {
      var credential = (CREDENTIAL)Marshal.PtrToStructure(pointer, typeof(CREDENTIAL));
      var bytes = new byte[credential.CredentialBlobSize];
      Marshal.Copy(credential.CredentialBlob, bytes, 0, bytes.Length);
      return Encoding.UTF8.GetString(bytes);
    } finally { CredFree(pointer); }
  }
  public static void Write(string target, string comment, string value) {
    var bytes = Encoding.UTF8.GetBytes(value);
    var credential = new CREDENTIAL();
    credential.Type = 1; credential.TargetName = target; credential.Comment = comment;
    credential.UserName = "herdr-world"; credential.Persist = 2;
    credential.CredentialBlobSize = bytes.Length;
    credential.CredentialBlob = Marshal.AllocHGlobal(bytes.Length);
    try {
      Marshal.Copy(bytes, 0, credential.CredentialBlob, bytes.Length);
      if (!CredWriteW(ref credential, 0)) throw new System.ComponentModel.Win32Exception();
    } finally { Marshal.FreeHGlobal(credential.CredentialBlob); }
  }
  public static void Delete(string target) {
    if (!CredDeleteW(target, 1, 0) && Marshal.GetLastWin32Error() != 1168)
      throw new System.ComponentModel.Win32Exception();
  }
}
'@
`;

/** @internal */
export function windowsKeyStore(run: RunCommand = runCommand): KeyStore {
  const powershell = (script: string, input?: string) =>
    attempt(
      run,
      [
        "powershell.exe",
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        `${WINDOWS_HELPER}\n${script}`,
      ],
      { input, timeoutMs: WINDOWS_TIMEOUT_MS },
    );
  const target = (account: string) => `${KEYCHAIN_SERVICE}/${account}`;
  return {
    label: "Windows Credential Manager",
    probe() {
      // Credential Manager belongs to the signed-in account and never prompts.
      const result = powershell("exit 0");
      return result?.exitCode === 0 ? "unlocked" : "absent";
    },
    read(account) {
      assertAccount(account);
      const result = powershell(
        `$value = [HerdrWorldCredential]::Read('${target(account)}'); if ($null -eq $value) { exit 2 }; [Console]::Out.Write($value)`,
      );
      if (result?.exitCode === 0) return result.stdout;
      if (result?.exitCode === 2) return null;
      throw failed("read World's vault key", result);
    },
    write(account, value, label) {
      assertAccount(account);
      if (!/^[A-Za-z0-9 ]+$/.test(label)) throw new Error("Invalid label");
      const result = powershell(
        `[HerdrWorldCredential]::Write('${target(account)}', '${label}', [Console]::In.ReadToEnd())`,
        value,
      );
      if (result?.exitCode !== 0)
        throw failed("store World's vault key", result);
    },
    remove(account) {
      assertAccount(account);
      const result = powershell(
        `[HerdrWorldCredential]::Delete('${target(account)}')`,
      );
      if (result?.exitCode !== 0) throw failed("remove a vault key", result);
    },
  };
}

/**
 * This computer's keychain, or null when World is told to keep its key in a
 * file (`HERDR_WORLD_VAULT_KEYCHAIN=off`) or the platform has none.
 */
export function systemKeyStore(
  platform: string = process.platform,
  environment: Record<string, string | undefined> = process.env,
  run: RunCommand = runCommand,
): KeyStore | null {
  if (worldEnv("VAULT_KEYCHAIN", environment) === "off") return null;
  if (platform === "linux") return secretServiceKeyStore(run, environment);
  if (platform === "darwin") return macosKeyStore(run);
  if (platform === "win32") return windowsKeyStore(run);
  return null;
}
