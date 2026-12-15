/** Builds small gzip'd ustar archives for the library's tests. */
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import type { IrohPin } from "../pins";

type Member = {
  name: string;
  body: Uint8Array;
  /** `0` a file (default), `2` a link, `x` a pax header. */
  type?: string;
};

function header(name: string, size: number, type: string) {
  const block = new Uint8Array(512);
  const put = (text: string, at: number) =>
    block.set(new TextEncoder().encode(text), at);
  put(name.slice(0, 100), 0);
  put("0000644\0", 100);
  put(`${size.toString(8).padStart(11, "0")}\0`, 124);
  put("00000000000\0", 136);
  put("        ", 148);
  put(type, 156);
  put("ustar\0" + "00", 257);
  const sum = block.reduce((total, byte) => total + byte, 0);
  put(`${sum.toString(8).padStart(6, "0")}\0 `, 148);
  return block;
}

export function tarball(members: readonly Member[]) {
  const parts: Uint8Array[] = [];
  for (const { name, body, type = "0" } of members) {
    parts.push(header(name, body.length, type), body);
    const pad = (512 - (body.length % 512)) % 512;
    parts.push(new Uint8Array(pad));
  }
  parts.push(new Uint8Array(1024));
  return gzipSync(Buffer.concat(parts));
}

/** A pax record line, `<length> <key>=<value>\n`. */
export function paxRecord(key: string, value: string) {
  const body = ` ${key}=${value}\n`;
  let length = body.length + 1;
  while (`${length}${body}`.length !== length) length += 1;
  return new TextEncoder().encode(`${length}${body}`);
}

/** A pin matching `tgz` and `file`, under a synthetic platform. */
export function pinFor(tgz: Uint8Array, file: Uint8Array): IrohPin {
  return {
    platform: "test-x64",
    file: "iroh.test-x64.node",
    sha512: `sha512-${createHash("sha512").update(tgz).digest("base64")}`,
    sha256: createHash("sha256").update(file).digest("hex"),
  };
}
