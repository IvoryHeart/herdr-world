// @world-browser-suite
import { test } from "bun:test";
import {
  chrome,
  runUiScaleCase,
  uiScaleCaseTimeout,
  uiScaleCaseTitle,
} from "./testing/uiScaleBrowserCase";

// Interface scale, pane jumps, task push and the phone system Back.
test.skipIf(!chrome).concurrent.each([
  [1300, 1, "uiScale", 800, 100],
  [500, 1.25, "uiScale", 800, 100],
  [1300, 1, "paneJump", 800, 100],
  [390, 1, "paneJump", 800, 100],
  [1300, 1, "taskPush", 800, 100],
  [390, 1, "taskPush", 800, 100],
  [390, 1, "systemBack", 800, 100],
] as const)(uiScaleCaseTitle, runUiScaleCase, uiScaleCaseTimeout);
