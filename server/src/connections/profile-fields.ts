/**
 * Checks every connection profile shares: plain objects with exact keys, and
 * a label a person can read.
 */

const MAX_LABEL_LENGTH = 80;
/** C0 and C1 control characters: never in a label, path or name. */
export const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/;

/** The fields every herdr-core profile has, whatever its place. */
export type CoreProfileCommon = {
  id: string;
  label: string;
  runtime: "herdr-core";
  auto_connect: boolean;
};

/** Refuses anything but a plain object. */
export function assertPlainObject(
  value: unknown,
  description: string,
): asserts value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${description} must be an object`);
  }
}

/** Refuses an unknown field and a missing one. */
export function assertExactKeys(
  value: Record<string, unknown>,
  keys: readonly string[],
  description: string,
  optionalKeys: readonly string[] = [],
): void {
  const expected = new Set([...keys, ...optionalKeys]);
  for (const key of Object.keys(value)) {
    if (!expected.has(key))
      throw new Error(`${description} has unknown field: ${key}`);
  }
  for (const key of keys) {
    if (!Object.hasOwn(value, key))
      throw new Error(`${description} is missing field: ${key}`);
  }
}

/** A label of at most 80 characters, trimmed, with no control character. */
export function validateLabel(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_LABEL_LENGTH ||
    value.trim() !== value ||
    CONTROL_CHARACTERS.test(value)
  ) {
    throw new Error("connection label is invalid");
  }
  return value;
}
