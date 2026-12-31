import { describe, expect, test } from "bun:test";
import {
  defaultShortcutBindings,
  type ShortcutEvent,
} from "../../../shortcutBindings";
import { playAfter, playKey } from "./playKey";

const bindings = defaultShortcutBindings("linux");
const press = (key: string, own: Partial<ShortcutEvent> = {}) =>
  ({
    key,
    code: /^[a-z]$/i.test(key)
      ? `Key${key.toUpperCase()}`
      : /^\d$/.test(key)
        ? `Digit${key}`
        : key,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    shiftKey: false,
    ...own,
  }) as ShortcutEvent & { repeat?: boolean };
const map = { mode: "map" } as const;
const answer = { mode: "answer" } as const;

describe("what a key means in a spatial view", () => {
  test("find, act and number keys", () => {
    for (const [key, id] of [
      ["n", "town.next"],
      [",", "play.finished"],
      [".", "play.quiet"],
      ["b", "play.busy"],
      ["a", "play.answer"],
      ["Enter", "play.chat"],
      ["Delete", "play.bin"],
      ["?", "play.help"],
      ["0", "stage.all"],
      ["3", "play.number3"],
    ] as const)
      expect([key, playKey(press(key), bindings, map)]).toEqual([
        key,
        { kind: "shortcut", id },
      ]);
    expect(
      playKey(press("#", { code: "Digit3", shiftKey: true }), bindings, map),
    ).toEqual({ kind: "shortcut", id: "play.assign3" });
    expect(playKey(press("x"), bindings, map)).toBeNull();
    // The browser's and the app's chords are never taken.
    expect(playKey(press("n", { ctrlKey: true }), bindings, map)).toBeNull();
  });
  test("a building's own [ and ] are left to it", () => {
    expect(playKey(press("["), bindings, map)).toBeNull();
  });
  test("G waits for its letter; another key after it does nothing", () => {
    expect(playKey(press("g"), bindings, map)).toEqual({
      kind: "leader",
      leader: "G",
    });
    const after = { mode: "map", leader: "G" } as const;
    expect(playKey(press("l"), bindings, after)).toEqual({
      kind: "shortcut",
      id: "go.library",
    });
    expect(playKey(press("4"), bindings, after)).toEqual({
      kind: "shortcut",
      id: "stage.island4",
    });
    // Never B's own meaning, which would surprise after a slip.
    expect(playKey(press("b"), bindings, after)).toEqual({ kind: "lost" });
    expect(playAfter("G", bindings).map(({ key }) => key)).toEqual([
      ..."ALPOWUSM123456789",
    ]);
  });
  test("while answering, digits choose and Enter sends; neither recalls or opens", () => {
    expect(playKey(press("1"), bindings, answer)).toEqual({
      kind: "choice",
      number: 1,
    });
    expect(
      playKey(press("!", { code: "Digit1", shiftKey: true }), bindings, answer),
    ).toEqual({ kind: "choice", number: 1 });
    expect(playKey(press("Enter"), bindings, answer)).toEqual({ kind: "send" });
    // The next one waiting is still a key away.
    expect(playKey(press("n"), bindings, answer)).toEqual({
      kind: "shortcut",
      id: "town.next",
    });
  });
  test("a held key repeats only the camera, never an answer or a step", () => {
    const held = { repeat: true };
    expect(
      playKey({ ...press("Enter"), ...held }, bindings, answer),
    ).toBeNull();
    expect(playKey({ ...press("n"), ...held }, bindings, map)).toBeNull();
    expect(playKey({ ...press("="), ...held }, bindings, map)).toEqual({
      kind: "shortcut",
      id: "stage.zoomIn",
    });
  });
  test("letters are the letter's while they show", () => {
    expect(playKey(press("n"), bindings, { mode: "letters" })).toEqual({
      kind: "letter",
      letter: "N",
    });
  });
  test("typed with Shift, as they are drawn, they are the same letters", () => {
    const letters = { mode: "letters" } as const;
    const shifted = (key: string) =>
      press(key, { code: `Key${key}`, shiftKey: true });
    expect(playKey(shifted("N"), bindings, letters)).toEqual({
      kind: "letter",
      letter: "N",
    });
    expect(playKey(shifted("F"), bindings, letters)).toEqual({
      kind: "shortcut",
      id: "play.letters",
    });
    // On the map it is a key of its own.
    expect(playKey(shifted("N"), bindings, map)).toEqual({
      kind: "shortcut",
      id: "town.previous",
    });
  });
  test("the key that shows the letters puts them away, whichever key it is", () => {
    const letters = { mode: "letters" } as const;
    const away = { kind: "shortcut", id: "play.letters" } as const;
    expect(playKey(press("f"), bindings, letters)).toEqual(away);
    // Held down, it doesn't flicker.
    expect(
      playKey({ ...press("f"), repeat: true }, bindings, letters),
    ).toBeNull();
    const own = { ...bindings, "play.letters": ["K"] };
    expect(playKey(press("k"), own, letters)).toEqual(away);
  });
  test("a changed key is followed, and its old one is free", () => {
    const own = { ...bindings, "play.answer": ["Y"] };
    expect(playKey(press("y"), own, map)).toEqual({
      kind: "shortcut",
      id: "play.answer",
    });
    expect(playKey(press("a"), own, map)).toBeNull();
  });
});
