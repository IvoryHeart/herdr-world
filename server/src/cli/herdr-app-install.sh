#!/bin/sh
# Herdr World's view for the Herdr app. Writes layouts/world.* and mods/world
# into the app's folder, and nothing else. Nothing is written before every
# place is known to be World's own or free.
set -eu
unset CDPATH
fail() {
  echo "$1" >&2
  exit 1
}
root=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
case $root in
  '~') root=$HOME ;;
  '~/'*) root=$HOME/${root#??} ;;
  /*) ;;
  *) root=./$root ;;
esac
cd "$root" 2>/dev/null ||
  fail "Open the Herdr app once to create its folder."

marker=mods/world/herdr-world.json
layout=layouts/world.json
hash='@HASH@'
files='@FILES@'

# Every folder on the way is a real one, and the file an ordinary one.
plain() {
  at=$1
  { [ ! -L "$at" ] && { [ ! -e "$at" ] || [ -f "$at" ]; }; } ||
    fail "Refusing to write through $at: it is not an ordinary file."
  while
    case $at in
      */*) at=${at%/*} ;;
      *) false ;;
    esac
  do
    { [ ! -L "$at" ] && { [ ! -e "$at" ] || [ -d "$at" ]; }; } ||
      fail "Refusing to write through $at: it is not an ordinary folder."
  done
}
# Whether $1 is one of the lines of $2. A shell match, not grep: it runs once
# per file, and a process each time made a large install slow.
nl='
'
among() {
  case "$nl$2$nl" in
    *"$nl$1$nl"*) true ;;
    *) false ;;
  esac
}

plain "$marker"
owned=
was=
# The app writes these into every mod folder it runs: a mods/world holding
# only them is a view removed before, and they go with it.
app_writes='gpui-kit.d.ts jsconfig.json'
left=
if [ -e "$marker" ]; then
  # Exactly what World writes, line by line; anything else is not World's.
  owned=$(awk '
    BEGIN { ok = 1 }
    NR == 1 { ok = ok && $0 == "{"; next }
    NR == 2 { ok = ok && $0 == "  \"managed_by\": \"herdr-world\","; next }
    NR == 3 { ok = ok && $0 ~ /^  "layout": "[0-9a-f]*",$/; next }
    NR == 4 { ok = ok && $0 == "  \"files\": ["; more = 1; next }
    !shut && /^    "[^"\\]*",?$/ {
      ok = ok && more
      more = $0 ~ /,$/
      sub(/^    "/, "")
      sub(/",?$/, "")
      print
      next
    }
    !shut && $0 == "  ]" { ok = ok && !more; shut = NR; next }
    shut && NR == shut + 1 && $0 == "}" { done = 1; next }
    { ok = 0 }
    END { exit !(ok && done) }
  ' "$marker") || fail "$marker is not World's. Rename mods/world first."
  owned=$(printf '%s\n' "$owned" |
    grep -E '^(layouts/world\.|mods/world/)[A-Za-z0-9_./-]+$' |
    grep -vF '..') || owned=
  was=$(sed -n 's/^  "layout": "\([0-9a-f]*\)",$/\1/p' "$marker")
elif [ -e mods/world ]; then
  left=1
  for name in $(ls -A mods/world); do
    among "$name" "$(printf '%s\n' $app_writes)" && plain "mods/world/$name" &&
      [ -f "mods/world/$name" ] || left=
  done
  [ -n "$left" ] ||
    fail "A mod named world is already there and not World's. Rename it first."
fi
for file in $files; do
  plain "$file"
  if [ -e "$file" ] && ! among "$file" "$owned"; then
    fail "$file is already there and not World's. Rename it first."
  fi
done
for file in $owned; do
  plain "$file"
done

stage=$(mktemp -d ./.herdr-world.XXXXXX)
trap 'rm -rf "$stage"' EXIT
trap 'exit 1' HUP INT TERM
# Every folder the files stand in, as World's program lists them.
folders() {
  for file in $files; do
    case $file in
      */*) printf '%s\n' "${file%/*}" ;;
    esac
  done | sort -u
}
for folder in $(folders); do
  mkdir -p "$stage/$folder"
done
@WRITE@
# Until the end the marker keeps the old layout's hash: an install cut short is
# still World's, and the next one finishes it.
{
  printf '{\n  "managed_by": "herdr-world",\n  "layout": "%s",\n  "files": [\n' "$was"
  printf '%s\n' $owned $files | sort -u | sed -e 's/.*/    "&"/' -e '$!s/$/,/'
  printf '  ]\n}\n'
} >"$stage/unfinished"
mkdir -p layouts mods
if [ -n "$left" ]; then
  for name in $app_writes; do
    rm -f "mods/world/$name"
  done
  rmdir mods/world
fi
if [ -e "$marker" ]; then
  mv -f "$stage/unfinished" "$marker"
else
  # The folder comes with its marker: never one that looks like the person's.
  mkdir "$stage/first"
  mv -f "$stage/unfinished" "$stage/first/${marker##*/}"
  mv "$stage/first" mods/world
fi
for folder in $(folders); do
  mkdir -p "$folder"
done
for file in $files; do
  [ "$file" = "$layout" ] || mv -f "$stage/$file" "$file"
done
# The app saves its state in the layout: an unchanged one stays as it is, and a
# new one keeps the World the person chose.
if [ "$was" != "$hash" ] || [ ! -f "$layout" ]; then
  kept=
  if [ -f "$layout" ]; then
    for prop in world program; do
      pair=$(grep -oE "\"$prop\"[[:space:]]*:[[:space:]]*\"([^\"\\\\]|\\\\.)*\"" "$layout" | sed -n 1p)
      [ -z "$pair" ] || kept="$kept, $pair"
    done
  fi
  KEPT=$kept awk '{
    role = "\"piece\": \"strip\""
    at = index($0, role)
    if (at) {
      end = at + length(role) - 1
      print substr($0, 1, end) ENVIRON["KEPT"] substr($0, end + 1)
    } else print
  }' "$stage/$layout" >"$stage/layout"
  mv -f "$stage/layout" "$layout"
fi
for file in $owned; do
  among "$file" "$files" || rm -f "$file"
done
mv -f "$stage/$marker" "$marker"
echo "Installed. In the Herdr app, choose \"World: back to World\" in the palette, or press ctrl-shift-l until World shows."
