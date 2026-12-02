import { describe, expect, test } from "bun:test";
import {
  orderTabsForDisplay,
  paneCloseBlockReason,
  PINNED_TAB_CLOSE_REASON,
  PINNED_TAB_LAST_PANE_CLOSE_REASON,
  tabCloseBlockReason,
} from "./tabPins";

describe("tab pin display order", () => {
  const tabs = [
    { tab_id: "w1:t3", number: 3 },
    { tab_id: "w1:t1", number: 1 },
    { tab_id: "w1:t5", number: 5 },
    { tab_id: "w1:t2", number: 2 },
  ];

  test("keeps Herdr tab-list order without pins", () => {
    expect(
      orderTabsForDisplay(tabs, new Set()).map((tab) => tab.tab_id),
    ).toEqual(["w1:t3", "w1:t1", "w1:t5", "w1:t2"]);
  });

  test("moves pinned tabs first and keeps each group in list order", () => {
    expect(
      orderTabsForDisplay(tabs, new Set(["w1:t5", "w1:t3"])).map(
        (tab) => tab.tab_id,
      ),
    ).toEqual(["w1:t3", "w1:t5", "w1:t1", "w1:t2"]);
  });
});

describe("tab pin close guards", () => {
  const pinned = new Set(["w1:t1"]);
  const panes = [
    { pane_id: "p1", tab_id: "w1:t1" },
    { pane_id: "p2", tab_id: "w1:t1" },
    { pane_id: "p3", tab_id: "w1:t2" },
  ];

  test("blocks closing a pinned tab only", () => {
    expect(tabCloseBlockReason("w1:t1", pinned)).toBe(PINNED_TAB_CLOSE_REASON);
    expect(tabCloseBlockReason("w1:t2", pinned)).toBeNull();
  });

  test("allows closing a pinned tab's pane while another remains", () => {
    expect(paneCloseBlockReason("p1", panes, pinned)).toBeNull();
    expect(paneCloseBlockReason("p3", panes, pinned)).toBeNull();
  });

  test("blocks closing the last pane of a pinned tab", () => {
    const lastPane = panes.filter((pane) => pane.pane_id !== "p2");
    expect(paneCloseBlockReason("p1", lastPane, pinned)).toBe(
      PINNED_TAB_LAST_PANE_CLOSE_REASON,
    );
  });

  test("ignores panes that are no longer listed", () => {
    expect(paneCloseBlockReason("gone", panes, pinned)).toBeNull();
  });
});
