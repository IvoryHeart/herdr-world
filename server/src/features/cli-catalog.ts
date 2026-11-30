import * as index from "./cli.gen";
import type { FeatureCli, FeatureCliHandler } from "./cli-contract";

export const featureCli: readonly FeatureCli[] = Object.values(index)
  .flatMap((entry) => entry.cli)
  .sort((a, b) =>
    a.command.name < b.command.name
      ? -1
      : a.command.name > b.command.name
        ? 1
        : 0,
  );
const handlers = featureCli.flatMap((entry) => Object.entries(entry.handlers));
export const featureCliHandlers: ReadonlyMap<string, FeatureCliHandler> =
  new Map(handlers);
if (featureCliHandlers.size !== handlers.length)
  throw new Error("Duplicate feature CLI endpoint");

/** Resolve anchors independently of generated import order; refuse drift. */
export function insertCliEntries<T>(
  legacy: readonly T[],
  additions: readonly { before?: string; values: readonly T[] }[],
  name: (entry: T) => string,
): T[] {
  const result = [...legacy];
  const names = new Set(result.map(name));
  const pending = [...additions];
  for (const { values } of pending)
    for (const entry of values) {
      if (names.has(name(entry)))
        throw new Error(`Duplicate CLI entry: ${name(entry)}`);
      names.add(name(entry));
    }
  while (pending.length) {
    const next = pending.findIndex(
      ({ before }) => !before || result.some((entry) => name(entry) === before),
    );
    if (next < 0) throw new Error("Unknown or cyclic CLI anchor");
    const { before, values } = pending.splice(next, 1)[0]!;
    const at = before
      ? result.findIndex((entry) => name(entry) === before)
      : result.length;
    result.splice(at, 0, ...values);
  }
  return result;
}
