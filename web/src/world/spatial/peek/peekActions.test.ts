import { expect, test } from "bun:test";
import { peekPrimaryAction } from "./peekActions";

test("the card's main action follows the agent's state (#1847)", () => {
  expect(peekPrimaryAction("done", false)).toEqual({
    label: "Follow up",
    main: true,
  });
  expect(peekPrimaryAction("blocked", false)).toEqual({
    label: "Answer",
    main: true,
  });
  // Offered answers are the main action; Chat stays, quieter.
  expect(peekPrimaryAction("blocked", true)).toEqual({
    label: "Open chat",
    main: false,
  });
  for (const status of ["working", "idle", "unknown"])
    expect(peekPrimaryAction(status, false)).toEqual({
      label: "Open chat",
      main: true,
    });
});
