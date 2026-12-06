// @world-browser-suite
import { test } from "bun:test";
import {
  chrome,
  runUiScaleCase,
  uiScaleCaseTimeout,
  uiScaleCaseTitle,
} from "./testing/uiScaleBrowserCase";

// Terminal links and file actions in the Terminal view.
test.skipIf(!chrome).concurrent.each([
  [390, 1, "terminalLinks", 800, 100],
  [1300, 1, "terminalLinks", 800, 100],
  [500, 1.25, "terminalLinks", 800, 100],
  [320, 1.5, "terminalLinks", 800, 100],
] as const)(uiScaleCaseTitle, runUiScaleCase, uiScaleCaseTimeout);
