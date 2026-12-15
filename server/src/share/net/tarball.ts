/**
 * Reads the one file World wants out of an npm tarball (openspec
 * share-world, D18), in TypeScript: no `tar` process, no file written but
 * the one asked for, every size bounded. The tarball is gzip over ustar
 * (npm's own format), possibly with pax headers; links, devices and every
 * other member are skipped, and a second member under the same name is
 * refused, so what is read is never ambiguous.
 */

import { gunzipSync } from "node:zlib";

/** Bytes: the tarball as downloaded, and what it unpacks to. */
export const TARBALL_LIMITS = {
  download: 64 * 1024 * 1024,
  unpacked: 160 * 1024 * 1024,
} as const;

const BLOCK = 512;

const ascii = (bytes: Uint8Array) => {
  const end = bytes.indexOf(0);
  return new TextDecoder().decode(end < 0 ? bytes : bytes.subarray(0, end));
};

function octal(bytes: Uint8Array): number {
  const text = ascii(bytes).trim();
  if (!/^[0-7]*$/.test(text)) throw new Error("The archive is damaged.");
  return text ? Number.parseInt(text, 8) : 0;
}

/** A pax header's `path` and `size` records, the only ones World reads. */
function paxRecords(body: Uint8Array) {
  const text = new TextDecoder().decode(body);
  const records: Record<string, string> = {};
  let at = 0;
  while (at < text.length) {
    const space = text.indexOf(" ", at);
    const length = Number(text.slice(at, space));
    if (space < 0 || !Number.isSafeInteger(length) || length <= 0)
      throw new Error("The archive is damaged.");
    const record = text.slice(space + 1, at + length - 1);
    const equals = record.indexOf("=");
    if (equals > 0) records[record.slice(0, equals)] = record.slice(equals + 1);
    at += length;
  }
  return records;
}

/**
 * The bytes of the regular file `name` in the gzip'd tarball, or an error
 * in one plain sentence.
 */
export function readTarballMember(gzipped: Uint8Array, name: string) {
  let tar: Uint8Array;
  try {
    tar = gunzipSync(gzipped, { maxOutputLength: TARBALL_LIMITS.unpacked });
  } catch {
    throw new Error("The download isn't a readable archive.");
  }
  let found: Uint8Array | null = null;
  let pax: Record<string, string> = {};
  for (let at = 0; at + BLOCK <= tar.length; ) {
    const header = tar.subarray(at, at + BLOCK);
    if (header.every((byte) => byte === 0)) break;
    const type = String.fromCharCode(header[156] ?? 0);
    const prefix = ascii(header.subarray(345, 500));
    const plain = ascii(header.subarray(0, 100));
    const path = pax.path ?? (prefix ? `${prefix}/${plain}` : plain);
    const size =
      pax.size === undefined
        ? octal(header.subarray(124, 136))
        : Number(pax.size);
    if (!Number.isSafeInteger(size) || size < 0)
      throw new Error("The archive is damaged.");
    const start = at + BLOCK;
    const end = start + size;
    if (end > tar.length) throw new Error("The archive is cut short.");
    const body = tar.subarray(start, end);
    if (type === "x") pax = paxRecords(body);
    else {
      if ((type === "0" || type === "\0") && path === name) {
        if (found) throw new Error("The archive holds the file twice.");
        found = body.slice();
      }
      if (type !== "g") pax = {};
    }
    at = start + Math.ceil(size / BLOCK) * BLOCK;
  }
  if (!found) throw new Error("The archive doesn't hold the library.");
  return found;
}
