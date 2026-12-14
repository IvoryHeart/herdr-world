/**
 * Reading a service reply into typed values without casts: each reader
 * checks the shape it needs and throws one plain sentence when the reply is
 * not that shape, so a half-read reply is never shown.
 */

const NOT_UNDERSTOOD =
  "World's reply about shared containers was not understood.";

export class ReplyError extends Error {
  constructor() {
    super(NOT_UNDERSTOOD);
  }
}

type Fields = { readonly [key: string]: unknown };

export function fields(value: unknown): Fields {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new ReplyError();
  return Object.fromEntries(Object.entries(value));
}

export function text(value: unknown): string {
  if (typeof value !== "string") throw new ReplyError();
  return value;
}

export function list<T>(value: unknown, read: (item: unknown) => T): T[] {
  if (!Array.isArray(value)) throw new ReplyError();
  return value.map(read);
}
