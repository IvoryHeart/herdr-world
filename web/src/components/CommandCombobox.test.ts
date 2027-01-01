/// <reference types="bun-types" />

import { describe, expect, test } from "bun:test";
import {
  commandFilter,
  commandPathQuery,
  normalizeSearchText,
} from "./CommandCombobox";
import {
  commandNumberedActions,
  commandNumberShortcutIndex,
  commandNumberShortcutTarget,
  runCommandNumberShortcut,
} from "./commandNumberShortcuts";
import {
  offeredArrangementChoices,
  type WindowArrangementControl,
} from "./WindowArrangementMenu";

describe("command combobox search helpers", () => {
  test("normalizes punctuation and spacing", () => {
    expect(normalizeSearchText("Open-Diff_Viewer:/Repo")).toBe(
      "open diff viewer repo",
    );
  });

  test("uses keywords to rank synonym searches", () => {
    const workspaceScore = commandFilter(
      "Create workspace Open a new Herdr workspace",
      "new workspace",
      ["new workspace", "add workspace"],
    );
    const tabScore = commandFilter("Create tab current repo", "new workspace", [
      "new tab",
    ]);
    expect(workspaceScore).toBeGreaterThan(tabScore);
    expect(workspaceScore).toBeGreaterThan(0);
  });

  test("a phrase sharing one word with a command does not match it", () => {
    // A line pasted from a test file once listed window commands (#1943).
    expect(
      commandFilter(
        "Fit left Fit the window to the left half",
        "cart fits left",
      ),
    ).toBe(0);
    expect(
      commandFilter("Fit left Fit the window to the left half", "fit left"),
    ).toBeGreaterThan(0);
  });

  test("detects direct file path queries without treating words as paths", () => {
    expect(commandPathQuery("docs/guides/runtime.md")).toBe(
      "docs/guides/runtime.md",
    );
    expect(commandPathQuery("./README.md")).toBe("README.md");
    expect(commandPathQuery("new workspace")).toBe("");
    expect(commandPathQuery("README")).toBe("");
  });

  test("maps modifier-number-row shortcuts across keyboard layouts", () => {
    const event = {
      altKey: true,
      code: "Digit4",
      ctrlKey: false,
      key: "4",
      metaKey: false,
      shiftKey: false,
    };
    expect(commandNumberShortcutIndex(event)).toBe(3);
    // Option+digit types alternate characters on macOS, so the physical key
    // code wins over the produced character.
    expect(
      commandNumberShortcutIndex({ ...event, code: "Digit1", key: "¡" }),
    ).toBe(0);
    // Unconfigured modifiers must not trigger hidden aliases.
    expect(
      commandNumberShortcutIndex({ ...event, altKey: false, ctrlKey: true }),
    ).toBeNull();
    expect(
      commandNumberShortcutIndex({ ...event, altKey: false, metaKey: true }),
    ).toBeNull();
    expect(commandNumberShortcutIndex({ ...event, altKey: false })).toBeNull();
    expect(
      commandNumberShortcutIndex({ ...event, ctrlKey: true, shiftKey: false }),
    ).toBeNull();
    expect(commandNumberShortcutIndex({ ...event, shiftKey: true })).toBeNull();
    expect(
      commandNumberShortcutIndex({ ...event, code: "Digit0", key: "0" }),
    ).toBeNull();
  });

  test("numbers the first nine actions in visible group order", () => {
    const groups = [
      { actions: ["top-1", "top-2"] },
      {
        actions: Array.from({ length: 10 }, (_, index) => `group-${index + 1}`),
      },
    ];
    expect(commandNumberedActions(groups)).toEqual([
      "top-1",
      "top-2",
      "group-1",
      "group-2",
      "group-3",
      "group-4",
      "group-5",
      "group-6",
      "group-7",
    ]);
  });

  test("selects the matching displayed action without wrapping", () => {
    const event = {
      altKey: true,
      code: "Digit2",
      ctrlKey: false,
      key: "2",
      metaKey: false,
      shiftKey: false,
    };
    expect(commandNumberShortcutTarget(event, ["first", "second"])).toBe(
      "second",
    );
    expect(
      commandNumberShortcutTarget({ ...event, code: "Digit3", key: "3" }, [
        "first",
        "second",
      ]),
    ).toBeNull();
  });

  test("runs a recognized shortcut once and consumes only that event", () => {
    let preventDefaultCalls = 0;
    let stopPropagationCalls = 0;
    const runs: string[] = [];
    const event = {
      altKey: true,
      code: "Digit2",
      ctrlKey: false,
      key: "é",
      metaKey: false,
      preventDefault: () => {
        preventDefaultCalls += 1;
      },
      repeat: false,
      shiftKey: false,
      stopPropagation: () => {
        stopPropagationCalls += 1;
      },
    };

    expect(
      runCommandNumberShortcut(event, ["first", "second"], (action) =>
        runs.push(action),
      ),
    ).toBe(true);
    expect(runs).toEqual(["second"]);
    expect(preventDefaultCalls).toBe(1);
    expect(stopPropagationCalls).toBe(1);

    expect(
      runCommandNumberShortcut(
        { ...event, code: "Digit1", repeat: true },
        ["first"],
        (action) => runs.push(action),
      ),
    ).toBe(false);
    expect(
      runCommandNumberShortcut(
        { ...event, code: "Digit3", key: "3" },
        ["first", "second"],
        (action) => runs.push(action),
      ),
    ).toBe(false);
    expect(runs).toEqual(["second"]);
    expect(preventDefaultCalls).toBe(1);
    expect(stopPropagationCalls).toBe(1);
  });
});

describe("arrangement actions", () => {
  const control = (hidden?: WindowArrangementControl["hidden"]) => ({
    activePreset: null,
    disabledReasons: {},
    hidden,
    onSelect: () => {},
  });

  test("phone layouts leave Fit right and Fit left out of Actions", () => {
    const desktop = offeredArrangementChoices(control()).map((c) => c.label);
    expect(desktop).toContain("Fit right");
    expect(desktop).toContain("Fit left");
    const phone = offeredArrangementChoices(
      control(["fit-right", "fit-left"]),
    ).map((c) => c.label);
    expect(phone).not.toContain("Fit right");
    expect(phone).not.toContain("Fit left");
    expect(phone).toContain("Single");
  });
});
