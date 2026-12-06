// @world-browser-suite
import { test } from "bun:test";
import {
  chrome,
  runUiScaleCase,
  uiScaleCaseTimeout,
  uiScaleCaseTitle,
} from "./testing/uiScaleBrowserCase";

// Terminal links opened from Board.
test.skipIf(!chrome).concurrent.each([
  [2560, 1, "terminalLinksBoard", 1440, 100],
  [1440, 1, "terminalLinksBoard", 2560, 100],
  [390, 1, "terminalLinksBoard", 844, 100],
] as const)(uiScaleCaseTitle, runUiScaleCase, uiScaleCaseTimeout);
