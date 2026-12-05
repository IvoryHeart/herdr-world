/**
 * A harness's account request, made on the remote host that holds its login
 * (#1734): the host reads the token from the harness's own login and sends
 * it with its own `curl`, so the token never leaves that computer; only the
 * endpoint's status and body come back to World, which keeps the numbers.
 * Where the host has no `curl`, the answer is `unavailable` and World asks
 * itself (account.ts), holding the token in memory only.
 */
import type { AccountHostAnswer, AccountHostRequest } from "./account";
import type { UsageHost } from "./host-fs";

/**
 * `sh -c` script, every value a positional argument: login file ("" for
 * Claude's macOS keychain item), URL, token field, account field ("" for
 * none), then header lines that hold no secret. The token passes only
 * through the shell's own `printf` into `curl -H @-` (headers from stdin),
 * never through a program's arguments or environment. `-q` (it must come
 * first) keeps the host's `.curlrc` out, so a `verbose` or `trace` setting
 * there never prints the header; curl's own messages are discarded, since
 * `machine.exec` and SSH carry stderr back to World.
 * Exits 69 without `curl`, 66 without a login, 65 without a token; else
 * prints the body, a newline and the HTTP status.
 * A login value is a plain JSON string (no escapes), as both harnesses
 * write their tokens; any other shape reads as no token.
 * @internal Tests check a host only ever runs this fixed script.
 */
export const ACCOUNT_REQUEST = [
  "src=$1 url=$2 key=$3 acct=$4; shift 4",
  "command -v curl >/dev/null 2>&1 || exit 69",
  'if [ -n "$src" ]; then',
  '  [ -f "$src" ] && [ ! -h "$src" ] || exit 66',
  "  login=$(tr -d '\\r\\n' <\"$src\") || exit 66",
  "else",
  "  login=$(/usr/bin/security find-generic-password -s 'Claude Code-credentials' -w 2>/dev/null | tr -d '\\r\\n')",
  "fi",
  '[ -n "$login" ] || exit 66',
  "field() {",
  `  printf '%s' "$login" | sed -n "s/.*\\"$1\\"[[:space:]]*:[[:space:]]*\\"\\([^\\"\\\\\\\\]*\\)\\".*/\\1/p"`,
  "}",
  'token=$(field "$key")',
  '[ -n "$token" ] || exit 65',
  "account=",
  '[ -z "$acct" ] || account=$(field "$acct")',
  "{",
  "  printf 'Authorization: Bearer %s\\n' \"$token\"",
  '  [ -z "$account" ] || printf \'ChatGPT-Account-Id: %s\\n\' "$account"',
  '  for header in "$@"; do printf \'%s\\n\' "$header"; done',
  "} | curl -q -s --proto =https --max-redirs 0 --max-time 8 -H @- -w '\\n%{http_code}' \"$url\" 2>/dev/null",
].join("\n");

/** The script's own exits, and the request's bound. */
const NO_CURL = 69;
const NO_LOGIN = 66;
const NO_TOKEN = 65;
const REQUEST_MS = 12_000;

/** `AccountPorts.hostRequest` for one remote host. */
export async function hostAccountRequest(
  host: UsageHost,
  request: AccountHostRequest,
  signal: AbortSignal,
): Promise<AccountHostAnswer> {
  signal.throwIfAborted();
  const headers = Object.entries(request.headers).map(
    ([name, value]) => `${name}: ${value}`,
  );
  const result = await host.exec(
    [
      "sh",
      "-c",
      ACCOUNT_REQUEST,
      "sh",
      request.source ?? "",
      request.url,
      request.token,
      request.account ?? "",
      ...headers,
    ],
    REQUEST_MS,
  );
  // 127: no `sh` to start (a runtime that cannot run it): World asks.
  if (result.code === NO_CURL || result.code === 127) return "unavailable";
  if (result.code === NO_LOGIN) return "no-login";
  if (result.code === NO_TOKEN) return "no-token";
  const text = result.stdout.toString("utf8");
  const at = text.lastIndexOf("\n");
  const status = Number(text.slice(at + 1));
  if (result.code !== 0 || at < 0 || !Number.isInteger(status) || !status)
    return { status: 0, body: null };
  return { status, body: text.slice(0, at) };
}
