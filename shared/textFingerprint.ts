/**
 * A short fingerprint of a file's text, the same in the browser and the
 * service. A save names the fingerprint of the text the editor started from,
 * and the service refuses it when the file on disk no longer matches, so a
 * change made meanwhile (by an agent, say) is never overwritten unseen. It
 * is not a security hash: the browser may run without Web Crypto on a LAN.
 */
export function textFingerprint(text: string): string {
  // cyrb53: two 32-bit FNV-style lanes mixed into 53 bits, plus the length.
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hash = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return `${text.length.toString(36)}-${hash.toString(36)}`;
}
