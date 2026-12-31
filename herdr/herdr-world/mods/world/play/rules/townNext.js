// Written by `bun run herdr-app:build` from shared/townNext.ts. Do not edit.
export function townNextStep(keys, cursor, direction) {
  const n = keys.length;
  if (!n) return null;
  let index;
  if (!cursor) index = direction === 1 ? 0 : n - 1;
  else {
    const at = keys.indexOf(cursor.key);
    index =
      at >= 0
        ? at + direction
        : direction === 1
          ? cursor.index
          : cursor.index - 1;
  }
  index = ((index % n) + n) % n;
  return { key: keys[index], index };
}
