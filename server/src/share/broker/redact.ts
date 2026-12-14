/**
 * Takes a credential out of an answer before it goes into the container
 * (openspec share-world, D5). No provider should send one back; this makes
 * sure none arrives even if one does. A piece of the answer is held back only
 * while its end could be the start of the credential, so streaming goes on.
 */
const MASK = Buffer.from("[redacted]");

/** How many of the last bytes could be the start of `secret`. */
function openEnd(bytes: Buffer, secret: Buffer): number {
  for (
    let size = Math.min(bytes.length, secret.length - 1);
    size > 0;
    size -= 1
  )
    if (bytes.subarray(bytes.length - size).equals(secret.subarray(0, size)))
      return size;
  return 0;
}

export function redactor(credential: string) {
  const secret = Buffer.from(credential);
  let held: Buffer = Buffer.alloc(0);
  return {
    push(bytes: Uint8Array): Buffer {
      let rest: Buffer = Buffer.concat([held, bytes]);
      const out: Buffer[] = [];
      for (let at = rest.indexOf(secret); at >= 0; at = rest.indexOf(secret)) {
        out.push(rest.subarray(0, at), MASK);
        rest = rest.subarray(at + secret.length);
      }
      const open = openEnd(rest, secret);
      held = rest.subarray(rest.length - open);
      out.push(rest.subarray(0, rest.length - open));
      return Buffer.concat(out);
    },
    /** What was held back: the answer is over, so it was no credential. */
    end: (): Buffer => held,
  };
}
