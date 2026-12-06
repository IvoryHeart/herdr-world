import { expect, test } from "bun:test";
import { Pin, PinOff } from "lucide-react";
import type { CommandExtension } from "../components/CommandCombobox";
import {
  commandExtensionSignature,
  steadyCommandExtension,
} from "./steadyCommandExtension";

/** A view's extension as one World revision builds it. */
function extension(revision: number, ran: string[], pinned = false) {
  return {
    context: { connectionId: "local", runtimeGeneration: 1 },
    captureKey: '{"id":"agent-1"}',
    placeholder: "Search World",
    showNode: (nodeId: string) => ran.push(`show ${nodeId} @${revision}`),
    groups: [
      {
        heading: "Pinned panes",
        actions: [
          {
            key: "visual-pin",
            icon: pinned ? <PinOff size={15} /> : <Pin size={15} />,
            title: pinned ? "Unpin pane" : "Pin pane",
            run: () => ran.push(`pin @${revision}`),
            stay: () => revision > 1,
            secondary: {
              label: "Open",
              run: () => ran.push(`open @${revision}`),
            },
          },
        ],
      },
    ],
  } satisfies CommandExtension;
}

test("a new revision with the same shown actions keeps the signature; a changed word does not", () => {
  const ran: string[] = [];
  const first = commandExtensionSignature(extension(1, ran));
  expect(commandExtensionSignature(extension(2, ran))).toBe(first);
  expect(commandExtensionSignature(extension(2, ran, true))).not.toBe(first);
  const moved = { ...extension(2, ran), captureKey: '{"id":"agent-2"}' };
  expect(commandExtensionSignature(moved)).not.toBe(first);
  const disabled = extension(2, ran);
  disabled.groups[0]!.actions[0] = {
    ...disabled.groups[0]!.actions[0]!,
    disabledReason: "The selected pane is unavailable.",
  } as never;
  expect(commandExtensionSignature(disabled)).not.toBe(first);
});

test("a steady extension's functions run the newest extension's", () => {
  const ran: string[] = [];
  const latest = { current: extension(1, ran) as CommandExtension };
  const steady = steadyCommandExtension(latest.current, latest);
  const action = steady.groups[0]!.actions[0]!;
  expect(action.title).toBe("Pin pane");
  // Revision 2 arrives; the steady extension handed to the shell stays.
  latest.current = extension(2, ran);
  action.run();
  action.secondary?.run();
  steady.showNode?.("agent-1");
  expect(typeof action.stay === "function" && action.stay()).toBe(true);
  expect(ran).toEqual(["pin @2", "open @2", "show agent-1 @2"]);
  // An action the newest extension no longer has does nothing.
  latest.current = { ...latest.current, groups: [] };
  action.run();
  expect(ran).toHaveLength(3);
});
