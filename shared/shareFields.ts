/**
 * Reading the fields of a share's files and commands (openspec share-world,
 * D2): what a container or a browser sent is `unknown` until each field has
 * been checked here. Shared by the tasks (`shareTasks.ts`) and the drivers
 * (`shareDrivers.ts`).
 */

type Fields = Record<string, unknown>;

/** The value as an object whose fields are still unchecked, or null. */
export const fields = (value: unknown): Fields | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Fields)
    : null;

/** C0 controls, DEL, C1 controls and bidirectional overrides. */
const CONTROL = /[\u0000-\u001f\u007f-\u009f‪-‮⁦-⁩]/u;

/** One non-empty line of at most `limit` characters, with no controls. */
export const line = (value: unknown, limit: number): value is string =>
  typeof value === "string" &&
  value.trim().length > 0 &&
  [...value].length <= limit &&
  !CONTROL.test(value);

/** A whole number from 0. */
export const counter = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) >= 0;

/** A share's file World refuses, with one plain sentence saying why. */
export class ShareFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ShareFileError";
  }
}
