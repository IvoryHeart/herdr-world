// @world-browser-suite
import { test } from "bun:test";
import {
  chrome,
  runUiScaleCase,
  uiScaleCaseTimeout,
  uiScaleCaseTitle,
} from "./testing/uiScaleBrowserCase";

// The update notice and connection profiles at the reference sizes.
test.skipIf(!chrome).concurrent.each([
  [390, 1, "updateNotification", 844, 100],
  [1512, 1, "updateNotification", 982, 100],
  [1280, 1, "updateNotification", 1440, 100],
  [2560, 1, "updateNotification", 1440, 100],
  [1440, 1, "updateNotification", 2560, 100],
  [1300, 1, "connectionProfiles", 800, 100],
  [390, 1, "connectionProfiles", 800, 100],
  [390, 1, "connectionProfiles", 844, 100],
  [1512, 1, "connectionProfiles", 982, 100],
  [1280, 1, "connectionProfiles", 1440, 100],
  [2560, 1, "connectionProfiles", 1440, 100],
  [1440, 1, "connectionProfiles", 2560, 100],
] as const)(uiScaleCaseTitle, runUiScaleCase, uiScaleCaseTimeout);
