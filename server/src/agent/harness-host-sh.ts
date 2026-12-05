/**
 * The scripts World runs on a host for its harness files (agent-university
 * D5, D7, D12): plain POSIX `sh` and standard tools (`cat`, `wc`, `find`,
 * `uname`, `mkdir`, `chmod`, `cp`, `mv`, `rm`), so a host needs neither Bun
 * nor Node. They print raw file text and folder listings in frames; World
 * parses them (`college-host.ts`). File contents World writes arrive on the
 * script's input, never on a command line.
 */
import { shQuote } from "../utils/process-utils";

/** The launch folder, under World's cache on the host: 0700, files 0600. */
const PRELUDE = `H=\${HOME:-}
[ -n "$H" ] || exit 6
if [ -n "\${CLAUDE_CONFIG_DIR:-}" ]; then C=$CLAUDE_CONFIG_DIR; J=$CLAUDE_CONFIG_DIR/.claude.json; else C=$H/.claude; J=$H/.claude.json; fi
X=\${CODEX_HOME:-$H/.codex}
D=$H/.cache/herdr-world/launch
fr() { printf '\\n%s %s\\n' "$B" "$1"; }
f() {
  [ -f "$1" ] && [ -r "$1" ] || return 0
  s=$(wc -c < "$1" 2>/dev/null) || return 0
  s=\${s##* }
  [ "$s" -le 33554432 ] 2>/dev/null || return 0
  fr "f $1"; cat "$1" 2>/dev/null; return 0
}
k() {
  [ -d "$1" ] || return 0
  fr "k $1"; n=0
  for e in "$1"/*; do
    [ -f "$e/SKILL.md" ] || continue
    m=\${e##*/}
    case $m in [!A-Za-z0-9]*|*[!A-Za-z0-9._-]*) continue ;; esac
    n=$((n + 1)); [ "$n" -le 10001 ] || break
    printf '%s\\n' "$m"
  done
  return 0
}
fr e
printf '%s\\n' "$H" "$C" "$J" "$X" "$(uname -s 2>/dev/null)"
`;

const script = (boundary: string, body: string) =>
  `B=${boundary}\n${PRELUDE}${body}\n`;

/** Every harness's files and skill folders World reads, in one run. */
function readBody(options: { cwd?: string; codex: boolean }) {
  const lines = [
    `f "$J"; f "$C/settings.json"; f "$C/plugins/installed_plugins.json"`,
    `k "$C/skills"; k "$H/.agents/skills"; k "$X/skills"; k "$X/skills/.system"; k "$H/.pi/agent/skills"`,
  ];
  if (options.cwd)
    lines.push(`CWD=${shQuote(options.cwd)}
f "$CWD/.claude/settings.local.json"; f "$CWD/.mcp.json"; k "$CWD/.claude/skills"
d=$CWD; i=0
while [ "$i" -lt 64 ]; do
  fr "w $d"
  k "$d/.agents/skills"; k "$d/.pi/skills"; k "$d/.codex/skills"
  if [ -e "$d/.git" ]; then fr "r $d"; break; fi
  [ "$d" = / ] && break
  p=\${d%/*}; [ -n "$p" ] || p=/
  d=$p; i=$((i + 1))
done`);
  // Codex lists its own servers; its list command starts no stdio server.
  if (options.codex)
    lines.push(`x=
for b in codex "$H/.local/bin/codex" /opt/homebrew/bin/codex /usr/local/bin/codex; do
  case $b in */*) [ -x "$b" ] || continue ;; *) command -v "$b" >/dev/null 2>&1 || continue ;; esac
  x=$b; break
done
if [ -n "$x" ]; then
  if o=$( (cd "\${CWD:-$H}" 2>/dev/null || cd "$H" || exit 1
    if command -v timeout >/dev/null 2>&1; then exec timeout 8 "$x" mcp list --json; fi
    exec "$x" mcp list --json) </dev/null 2>/dev/null ); then fr c; printf '%s' "$o"; fi
fi`);
  return lines.join("\n");
}

/**
 * One World connection's per-launch files whose terminal is gone are
 * deleted: a claimed file once its terminal is in `gone`, or a minute after
 * its claim once the connection no longer lists it; an unclaimed one after
 * ten minutes (a launch still starting). Another World's or connection's
 * claims are left to it.
 */
function sweepBody(live: { owner: string; alive: string[]; gone: string[] }) {
  return `O=${shQuote(live.owner)}; A=${shQuote(live.alive.join(" "))}; G=${shQuote(live.gone.join(" "))}
sw=0
if [ -d "$D" ] && [ ! -L "$D" ]; then
  nl='
'
  old=$nl$(find "$D" -type f -mmin +10 2>/dev/null)$nl
  min=$nl$(find "$D" -type f -mmin +1 2>/dev/null)$nl
  for p in "$D"/*.json "$D"/*.sh; do
    [ -f "$p" ] || continue
    n=\${p##*/}; id=\${n%.*}
    case $id in *[!a-z0-9]*) continue ;; esac
    [ "\${#id}" -ge 8 ] && [ "\${#id}" -le 64 ] || continue
    t=$D/$id.terminal
    if [ -f "$t" ]; then
      co=; ct=
      { IFS= read -r co; IFS= read -r ct; } < "$t" 2>/dev/null
      case $co in
        "{"*) case $old in *"$nl$p$nl"*) ;; *) continue ;; esac ;;
        "$O")
          case " $A " in *" $ct "*) continue ;; esac
          case " $G " in *" $ct "*) ;; *) case $min in *"$nl$t$nl"*) ;; *) continue ;; esac ;; esac ;;
        *) continue ;;
      esac
    else
      case $old in *"$nl$p$nl"*) ;; *) continue ;; esac
    fi
    rm -f "$p" "$t"; sw=$((sw + 1))
  done
fi
fr s
printf '%s\\n' "$sw"`;
}

/** Terminal IDs and owners travel as words in the sweep's lists. */
const WORD = /^[A-Za-z0-9._:/@-]{1,200}$/;

export function readScript(
  boundary: string,
  options: {
    cwd?: string;
    codex: boolean;
    live?: { owner: string; terminals: string[]; gone?: string[] };
  },
) {
  const live = options.live;
  // A sweep that cannot name every live terminal sweeps nothing.
  const sweep =
    live && WORD.test(live.owner) && live.terminals.every((id) => WORD.test(id))
      ? sweepBody({
          owner: live.owner,
          alive: live.terminals,
          gone: (live.gone ?? []).filter((id) => WORD.test(id)),
        })
      : "";
  return script(boundary, [readBody(options), sweep].join("\n"));
}

export function sweepScript(
  boundary: string,
  live: { owner: string; terminals: string[]; gone?: string[] },
) {
  if (!WORD.test(live.owner) || !live.terminals.every((id) => WORD.test(id)))
    return script(boundary, "fr s\nprintf '0\\n'");
  return script(
    boundary,
    sweepBody({
      owner: live.owner,
      alive: live.terminals,
      gone: (live.gone ?? []).filter((id) => WORD.test(id)),
    }),
  );
}

/** Plugin folders' skills and servers, once their paths are known. */
export function pluginScript(boundary: string, dirs: readonly string[]) {
  return script(
    boundary,
    dirs
      .map(
        (dir) =>
          `k ${shQuote(`${dir}/skills`)}; f ${shQuote(`${dir}/.mcp.json`)}`,
      )
      .join("\n"),
  );
}

/**
 * A new private file in the launch folder, its content on the script's
 * input: the folder made 0700 (never a link), the file 0600 and never one
 * that exists. Prints the file's path.
 */
export function launchFileScript(boundary: string, name: string) {
  return script(
    boundary,
    `N=${shQuote(name)}
umask 077
mkdir -p "$D" || exit 4
[ -d "$D" ] && [ ! -L "$D" ] || exit 4
chmod 700 "$D" || exit 4
F=$D/$N
set -C
cat > "$F" || exit 4
fr p
printf '%s\\n' "$F"`,
  );
}

/** Tie a launch file to its terminal: `owner` and `terminal`, one a line. */
export function claimScript(
  boundary: string,
  claim: { file: string; owner: string; terminal: string },
) {
  if (!WORD.test(claim.owner) || !WORD.test(claim.terminal))
    throw new Error("not a launch claim");
  return script(
    boundary,
    `F=${shQuote(claim.file)}; O=${shQuote(claim.owner)}; T=${shQuote(claim.terminal)}
n=\${F##*/}; id=\${n%.json}
[ "\${F%/*}" = "$D" ] && [ "$n" = "$id.json" ] || exit 7
case $id in ''|*[!a-z0-9]*) exit 7 ;; esac
umask 077
printf '%s\\n%s\\n' "$O" "$T" > "$D/$id.terminal" || exit 4
fr ok`,
  );
}

/**
 * Copy one skill folder into another harness's user folder (D12): never
 * over an existing folder, and without symbolic links, so nothing outside
 * the source folder is followed. Frames: `x` exists, `g` gone, `ok` count.
 */
export function teachScript(
  boundary: string,
  teach: { source: string; to: string; skill: string; temporary: string },
) {
  return script(
    boundary,
    `S=${shQuote(teach.source)}; TO=${shQuote(teach.to)}; K=${shQuote(teach.skill)}; W=$TO/${shQuote(teach.temporary)}
T=$TO/$K
if [ -e "$T" ] || [ -L "$T" ]; then fr x; exit 0; fi
[ -f "$S/SKILL.md" ] || { fr g; exit 0; }
c=$(find "$S/" 2>/dev/null | wc -l); c=\${c##* }
[ "$c" -le 2001 ] || { fr many; exit 0; }
umask 022
mkdir -p "$TO" || exit 4
mkdir "$W" || exit 4
if ! cp -RP "$S/." "$W/" 2>/dev/null; then rm -rf "$W"; exit 4; fi
find "$W" -type l -exec rm -f {} + 2>/dev/null
if [ -e "$T" ] || [ -L "$T" ]; then rm -rf "$W"; fr x; exit 0; fi
mv "$W" "$T" || { rm -rf "$W"; exit 4; }
if [ -e "$T/\${W##*/}" ]; then rm -rf "$T/\${W##*/}"; fr x; exit 0; fi
c=$(find "$T" -type f | wc -l); c=\${c##* }
fr ok
printf '%s\\n' "$c"`,
  );
}

/** Only the host's platform (its terminal line limit differs). */
export const platformScript = (boundary: string) => script(boundary, "");
