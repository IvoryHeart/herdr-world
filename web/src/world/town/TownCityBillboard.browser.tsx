import { clock as fixtureTime } from "../testing/installTestClock";
import { createRoot } from "react-dom/client";
import type { WorldUsageSnapshot } from "../../../../shared/usage";
import { usageFixture } from "../testing/usageFixture";
import { TownCityBillboard } from "./TownExpenseBoards";
import { TOWN_CITY_BOARD_HEIGHT, type TownCenterLot } from "./townCenter";
import { TownUsageStore, type TownUsageWindow } from "./townPlaceUsage";
import "../../styles/tokens.css";
import "../../styles/base.css";
import "../worldFonts.css";
import "./town.css";
import "./townExpenses.css";

/*
 * The city expenses billboard is as big as its text (owner report 12-17):
 * at real-life lengths, today and over 7 days, nothing runs past its frame,
 * nothing is cut short, the figures stay on one line, and the board stays
 * within the height the camera keeps for it above the town center
 * (TOWN_CITY_BOARD_HEIGHT). Synthetic usage; every name is invented.
 */

const failures: string[] = [];

type Case = { label: string; read: (window: TownUsageWindow) => unknown };

/** 232.0M tokens, no price table, one host partial and one with no data. */
const owner = (window: TownUsageWindow) =>
  usageFixture({
    window,
    prices: null,
    rows: [
      {
        connection: "studio",
        workspace: "alpha",
        tab: "alpha:t0",
        pane: "alpha:p",
        input: window === "7d" ? 290_000_000 : 41_000_000,
        cacheRead: window === "7d" ? 1_200_000_000 : 186_000_000,
        cacheWrite: 4_000_000,
        output: 1_000_000,
      },
    ],
    sources: [
      { connection: "studio", state: "partial" },
      { connection: "workshop", state: "missing" },
    ],
  });

/** The longest line each part can take: every caveat at once. */
const longest = (window: TownUsageWindow) => ({
  ...usageFixture({
    window,
    truncated: true,
    rows: [
      {
        connection: "studio",
        workspace: "alpha",
        tab: "alpha:t0",
        pane: "alpha:p",
        model: "example-unlisted",
        input: 980_000_000,
        cacheRead: 8_400_000_000,
      },
      { connection: "studio", input: 2_000_000 },
      { connection: "studio", pane: "beta:p", input: 1_000, state: "stale" },
    ],
    sources: [
      { connection: "studio", state: "available" },
      { connection: "workshop", state: "missing" },
      { connection: "harbour", state: "missing" },
    ],
  }),
  incarnation: "town-economy-preview",
});

const cases: Case[] = [
  { label: "owner's reading", read: owner },
  { label: "every caveat", read: longest },
];

const center: TownCenterLot = { x: 0, y: 30, w: 34, h: 15, street: 45 };

function storesFor(read: Case["read"]) {
  const stores = new Map<TownUsageWindow, TownUsageStore>();
  return (window: TownUsageWindow) => {
    let store = stores.get(window);
    if (!store) {
      store = new TownUsageStore(
        {
          call: async () => structuredClone(read(window)) as WorldUsageSnapshot,
        },
        () => fixtureTime.now(),
        window,
      );
      stores.set(window, store);
    }
    return store;
  };
}

const world = document.createElement("div");
world.className = "town-world";
world.style.setProperty("--iz", "1");
document.body.append(world);

const hosts = cases.map((item, index) => {
  const host = document.createElement("div");
  host.style.position = "absolute";
  host.style.left = `${200 + index * 420}px`;
  host.style.top = "0";
  world.append(host);
  createRoot(host).render(
    <TownCityBillboard center={center} stores={storesFor(item.read)} />,
  );
  return { ...item, host };
});

async function waitFor(condition: () => boolean, message: string) {
  const until = performance.now() + 10_000;
  while (!condition()) {
    if (performance.now() > until) throw new Error(message);
    await fixtureTime.advance(20);
  }
}

/** Every drawn element sits within the panel, inside its frame. */
function checkBoard(board: HTMLElement, label: string) {
  const panel = board.querySelector<HTMLElement>(".town-expenses-panel")!;
  const box = panel.getBoundingClientRect();
  const style = getComputedStyle(panel);
  const left = box.left + parseFloat(style.borderLeftWidth);
  const right = box.right - parseFloat(style.borderRightWidth);
  if (panel.scrollWidth > panel.clientWidth)
    failures.push(
      `${label}: content is ${panel.scrollWidth}px wide in a ${panel.clientWidth}px board`,
    );
  for (const element of panel.querySelectorAll<HTMLElement>("*")) {
    const rect = element.getBoundingClientRect();
    if (!rect.width) continue;
    if (rect.left < left - 0.5 || rect.right > right + 0.5)
      failures.push(
        `${label}: "${element.textContent?.slice(0, 40)}" spans ${rect.left.toFixed(1)}–${rect.right.toFixed(1)}, the board ${left.toFixed(1)}–${right.toFixed(1)}`,
      );
    // A clipped or ellipsised line is cut short.
    if (
      element.childElementCount === 0 &&
      element.scrollWidth > element.clientWidth + 0.5 &&
      getComputedStyle(element).overflow !== "visible"
    )
      failures.push(
        `${label}: "${element.textContent}" is cut short (${element.scrollWidth}px in ${element.clientWidth}px)`,
      );
  }
  // The figures read on one line.
  const headline = panel.querySelector<HTMLElement>(".town-expenses-headline")!;
  const lineHeight = parseFloat(getComputedStyle(headline).lineHeight) || 16;
  if (headline.getBoundingClientRect().height > lineHeight * 1.5)
    failures.push(`${label}: "${headline.textContent}" wraps`);
  // The camera keeps TOWN_CITY_BOARD_HEIGHT above the center for it.
  if (board.offsetHeight > TOWN_CITY_BOARD_HEIGHT)
    failures.push(
      `${label}: the board is ${board.offsetHeight}px tall; the camera keeps ${TOWN_CITY_BOARD_HEIGHT}px`,
    );
}

async function run() {
  await document.fonts.ready;
  for (const { label, host } of hosts) {
    const board = () => host.querySelector<HTMLElement>(".town-expenses-city");
    const headline = () =>
      board()?.querySelector(".town-expenses-headline")?.textContent ?? "";
    await waitFor(
      () => headline().includes("tokens"),
      `${label}: the billboard never showed its figures (${headline()})`,
    );
    await waitFor(
      () => board()!.querySelector(".town-expenses-caveats") !== null,
      `${label}: the billboard shows no caveat line`,
    );
    checkBoard(board()!, `${label}, today`);
    board()!
      .querySelector<HTMLButtonElement>('[aria-pressed="false"]')!
      .click();
    await waitFor(
      () => headline().startsWith("7 days") && headline().includes("tokens"),
      `${label}: the 7-day figures never showed (${headline()})`,
    );
    checkBoard(board()!, `${label}, 7 days`);
  }
  // The owner's reading says what it said on the owner's screen.
  const text = hosts[0]!.host.textContent ?? "";
  for (const part of ["no price table", "partial", "1 host missing"])
    if (!text.includes(part))
      failures.push(`the owner's reading lacks "${part}": ${text}`);
  const every = hosts[1]!.host.textContent ?? "";
  for (const part of ["TEST DATA", "stale left out", "2 hosts missing"])
    if (!every.includes(part))
      failures.push(`the longest reading lacks "${part}": ${every}`);
}

run()
  .catch((error) => failures.push(String(error)))
  .finally(() =>
    fetch("/result", {
      method: "POST",
      body: JSON.stringify(failures.slice(0, 30)),
    }),
  );
