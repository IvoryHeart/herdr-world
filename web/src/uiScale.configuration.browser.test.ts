// @world-browser-suite
import { test } from "bun:test";
import {
  chrome,
  runUiScaleCase,
  uiScaleCaseTimeout,
  uiScaleCaseTitle,
} from "./testing/uiScaleBrowserCase";

// Menu and Settings. The phone Menu drags run in configurationMenu, so the
// 390 px configuration case reaches its lazy Settings checks without them.
test.skipIf(!chrome).concurrent.each([
  [1300, 1, "configuration", 800, 100],
  [390, 1.25, "configurationMenu", 800, 100],
  [390, 1.25, "configuration", 800, 100],
  [320, 1.5, "configuration", 800, 100],
  [320, 1.5, "configuration", 800, 150],
  [740, 1, "configuration", 360, 100],
] as const)(uiScaleCaseTitle, runUiScaleCase, uiScaleCaseTimeout);
