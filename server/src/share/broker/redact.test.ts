/** A credential never leaves in an answer, however the answer is cut (share-world D5). */
import { expect, test } from "bun:test";
import { redactor } from "./redact";

const HIDDEN = "synthetic-hidden-synthetic-end";

function through(text: string, size: number): string {
  const clean = redactor(HIDDEN);
  const bytes = Buffer.from(text);
  const out: Buffer[] = [];
  for (let at = 0; at < bytes.length; at += size)
    out.push(clean.push(bytes.subarray(at, at + size)));
  return Buffer.concat([...out, clean.end()]).toString();
}

test("it is taken out wherever the pieces are cut, and everything else stays", () => {
  const text = `a synthetic- é ${HIDDEN}${HIDDEN} b synthetic-hidden-synth`;
  for (let size = 1; size <= text.length; size += 1)
    expect(through(text, size)).toBe(
      "a synthetic- é [redacted][redacted] b synthetic-hidden-synth",
    );
});

test("a piece that can't be the start of it goes on at once", () => {
  const clean = redactor(HIDDEN);
  expect(clean.push(Buffer.from("event: ping\n\n")).toString()).toBe(
    "event: ping\n\n",
  );
  expect(clean.push(Buffer.from("xx syn")).toString()).toBe("xx ");
  expect(clean.push(Buffer.from("tax")).toString()).toBe("syntax");
});
