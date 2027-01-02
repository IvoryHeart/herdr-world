import { expect, test } from "bun:test";
import {
  activateTerminalComposerDraftScope,
  readTerminalComposerDraft,
} from "../../terminalComposer";
import { handToChat, takeChatHandoffs } from "./chatHandoff";

const target = {
  connectionId: "alpha",
  generation: 7,
  paneId: "w1:p1",
  terminalId: "terminal-1",
};
const draft = (session: string, generation = 7) =>
  JSON.stringify(["alpha", generation, "chat", session]);

test("text handed to a Chat waits for that Chat's message box, and is taken once", () => {
  activateTerminalComposerDraftScope("alpha", 7);
  handToChat(target, "fix the build");
  handToChat(target, "and the lint");

  // Another terminal's box, or the same one after a reconnect, gets nothing.
  takeChatHandoffs({ ...target, terminalId: "terminal-2" }, draft("other"))();
  takeChatHandoffs({ ...target, generation: 8 }, draft("later", 8))();
  // Nor does a box whose drafts World does not keep now: the text waits on.
  takeChatHandoffs(target, draft("retired", 6))();
  for (const key of [draft("other"), draft("later", 8), draft("retired", 6)])
    expect(readTerminalComposerDraft(key)).toBe("");

  const close = takeChatHandoffs(target, draft("session-a"));
  expect(readTerminalComposerDraft(draft("session-a"))).toBe(
    "fix the build\n\nand the lint",
  );
  // Open, it takes the next one at once; closed, the next one waits.
  handToChat(target, "once more");
  expect(readTerminalComposerDraft(draft("session-a"))).toEndWith(
    "and the lint\n\nonce more",
  );
  close();
  handToChat(target, "later");
  expect(readTerminalComposerDraft(draft("session-a"))).not.toContain("later");
  takeChatHandoffs(target, draft("session-b"))();
  expect(readTerminalComposerDraft(draft("session-b"))).toBe("later");
});
