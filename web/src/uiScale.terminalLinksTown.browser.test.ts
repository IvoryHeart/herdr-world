// @world-browser-suite
import { test } from "bun:test";
import {
  chrome,
  runUiScaleCase,
  uiScaleCaseTimeout,
  uiScaleCaseTitle,
} from "./testing/uiScaleBrowserCase";

// Terminal links opened from Town.
test.skipIf(!chrome).concurrent.each([
  [390, 1, "terminalLinksTown", 844, 100],
  [1512, 1, "terminalLinksTown", 982, 100],
  [1280, 1, "terminalLinksTown", 1440, 100],
] as const)(uiScaleCaseTitle, runUiScaleCase, uiScaleCaseTimeout);
