import { expect, test } from "bun:test";
import { clientFrame, frameReader, OPCODES } from "./frames";
import { STREAM_LIMITS } from "./stream";

const server = (opcode: number, payload: Buffer) =>
  Buffer.concat([
    payload.length > 125
      ? Buffer.from([
          0x80 | opcode,
          126,
          payload.length >> 8,
          payload.length & 255,
        ])
      : Buffer.from([0x80 | opcode, payload.length]),
    payload,
  ]);

test("frames are read however their bytes are split", () => {
  const long = Buffer.alloc(STREAM_LIMITS.frame, 7);
  const wire = Buffer.concat([
    server(OPCODES.text, Buffer.from("96")),
    server(OPCODES.binary, long),
    server(OPCODES.close, Buffer.alloc(0)),
  ]);
  for (const step of [1, 3, 1_000, wire.length]) {
    const reader = frameReader();
    const frames = [];
    for (let at = 0; at < wire.length; at += step)
      frames.push(...reader.push(wire.subarray(at, at + step)));
    expect(
      frames.map(({ opcode, payload }) => [opcode, payload.length]),
    ).toEqual([
      [OPCODES.text, 2],
      [OPCODES.binary, long.length],
      [OPCODES.close, 0],
    ]);
  }
});

test("a frame the stream never uses is refused before its bytes are kept", () => {
  const huge = Buffer.alloc(10);
  huge[0] = 0x82;
  huge[1] = 127;
  huge.writeBigUInt64BE(600_000_000n, 2);
  const tooLong = STREAM_LIMITS.frame + 1;
  for (const [why, bytes] of Object.entries({
    "64-bit length": huge,
    "past the frame limit": Buffer.from([
      0x82,
      126,
      tooLong >> 8,
      tooLong & 255,
    ]),
    fragment: Buffer.from([0x02, 1, 0]),
    continuation: Buffer.from([0x80, 1, 0]),
    compressed: Buffer.from([0xc2, 1, 0]),
    masked: Buffer.from([0x82, 0x81, 1, 2, 3, 4, 5]),
    "long text": Buffer.from([0x81, 126, 1, 0]),
    "unknown opcode": Buffer.from([0x83, 0]),
  }))
    expect(() => frameReader().push(bytes), why).toThrow("broke the stream");
});

test("a client frame is masked, and its payload left as it was", () => {
  const payload = Buffer.alloc(300, 9);
  const frame = clientFrame(OPCODES.binary, payload);
  expect([frame[0], frame[1], frame.readUInt16BE(2)]).toEqual([
    0x82, 0xfe, 300,
  ]);
  const mask = frame.subarray(4, 8);
  expect(
    frame.subarray(8).every((byte, at) => (byte ^ (mask[at & 3] ?? 0)) === 9),
  ).toBe(true);
  expect(payload.every((byte) => byte === 9)).toBe(true);
  expect(() =>
    clientFrame(OPCODES.binary, Buffer.alloc(STREAM_LIMITS.frame + 1)),
  ).toThrow();
});
