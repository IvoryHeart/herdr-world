import { expect, test } from "bun:test";
import { fitBoard } from "./townBoardInView";

// The board as townBoard.css hangs it on a laptop: under the chip and the
// recap line, 236 px wide.
const hung = { left: 16, top: 141, right: 252, bottom: 686 };

test("a board in the clear keeps its place and gets the room down to the visible bottom", () => {
  expect(
    fitBoard(hung, { left: 0, top: 49, right: 1366, bottom: 625 }),
  ).toEqual({ x: 0, y: 0, room: 625 - 8 - 141 });
});

test("a cover over the left or top edge moves the board clear, never up or left", () => {
  // A revealed navigator over the stage's left edge.
  expect(
    fitBoard(hung, { left: 280, top: 49, right: 1366, bottom: 625 }),
  ).toEqual({ x: 280 + 8 - 16, y: 0, room: 625 - 8 - 141 });
  // A revealed top bar down to 180 px: the board moves under it, with less room.
  expect(
    fitBoard(hung, { left: 0, top: 180, right: 1366, bottom: 625 }),
  ).toEqual({ x: 0, y: 180 + 8 - 141, room: 625 - 8 - 188 });
});

test("a board squeezed to nothing keeps its title and a few rows", () => {
  expect(
    fitBoard(hung, { left: 0, top: 49, right: 1366, bottom: 150 }).room,
  ).toBe(96);
});
