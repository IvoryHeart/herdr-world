// Written by `bun run herdr-app:build` from shared/makeRoom.ts. Do not edit.
const ramp = (u, half) =>
  half > 0 ? Math.max(-1, Math.min(1, u / half)) : Math.sign(u);
export function roomShift(x, y, openings) {
  let dx = 0;
  let dy = 0;
  for (const { base, grown, open } of openings) {
    dx +=
      (Math.max(0, grown.w - base.w) / 2) * open * ramp(x - base.x, base.w / 2);
    dy +=
      (Math.max(0, grown.h - base.h) / 2) * open * ramp(y - base.y, base.h / 2);
  }
  return { x: dx, y: dy };
}
