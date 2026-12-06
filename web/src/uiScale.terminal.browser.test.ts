// @world-browser-suite
import { test } from "bun:test";
import {
  chrome,
  runUiScaleCase,
  uiScaleCaseTimeout,
  uiScaleCaseTitle,
} from "./testing/uiScaleBrowserCase";

// Terminal loading, hidden attach, keyboard, link provider and the diff viewer.
test.skipIf(!chrome).concurrent.each([
  [1300, 1, "terminalLoading", 800, 100],
  [1300, 1, "terminalHiddenAttach", 800, 100],
  [1512, 1, "terminalKeyboard", 982, 100],
  [390, 1, "terminalKeyboard", 844, 100],
  [1300, 1, "terminalLinkProvider", 800, 100],
  [1300, 1, "diffViewer", 800, 100],
  [390, 1, "diffViewer", 800, 100],
] as const)(uiScaleCaseTitle, runUiScaleCase, uiScaleCaseTimeout);
