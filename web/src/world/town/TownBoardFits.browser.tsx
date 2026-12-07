import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { bridge } from "../../api";
import type { UsageLimit, WorldUsageSnapshot } from "../../../../shared/usage";
import { townUsageFixture } from "../testing/usageFixture";
import { waitForElement } from "../testing/waitForElement";
import { TownBoard } from "./TownBoard";
import "../../styles/tokens.css";
import "../../styles/base.css";
import "../worldFonts.css";
import "./town.css";
import "./townBoard.css";
import "./townOverlay.css";

/*
 * The open Town board fits the visible Town (#1602). A laptop window and a
 * phone, each with a top bar over the Town stage (and the phone's view bar
 * under it), show the status chip, a focus recap line ("While you focused ·
 * 1 h 30 m: …") and the board with its recap, counts, focus, economy and two
 * fuel gauges: taller than the room under the chip. A landscape phone leaves
 * less than the board's least height under it, and it still fits. The whole board stays
 * inside the window and the stage, its last row scrolls into reach, the chip
 * stays where it is, and on the laptop a revealed navigator over the left
 * edge moves the board clear of it. Each size is this page in a frame of
 * that size, so its media queries and window are the size's own. Every name
 * here is invented.
 */

type Size = {
  width: number;
  height: number;
  /** The top bar above the Town stage. */
  top: number;
  /** The phone's view bar under it. */
  bottom: number;
  /** Where the status chip sits in the stage (townBoard.css). */
  chip: { left: number; top: number };
};

const SIZES: Record<string, Size> = {
  // A 1366 x 768 laptop screen less the browser's own bars.
  laptop: {
    width: 1366,
    height: 625,
    top: 49,
    bottom: 0,
    chip: { left: 16, top: 16 },
  },
  // A 390 px phone's browser viewport.
  phone: {
    width: 390,
    height: 664,
    top: 48,
    bottom: 66,
    chip: { left: 12, top: 52 },
  },
  // The same phone turned landscape: under 100 px below the board.
  landscape: {
    width: 568,
    height: 320,
    top: 48,
    bottom: 66,
    chip: { left: 12, top: 52 },
  },
};

/** The top page: each size in its own frame, one after the other. */
async function framed() {
  const failures: string[] = [];
  try {
    for (const [name, { width, height }] of Object.entries(SIZES)) {
      const frame = document.createElement("iframe");
      frame.style.cssText = `position:absolute;left:0;top:0;width:${width}px;height:${height}px;border:0`;
      const reported = new Promise<string[]>((resolve) => {
        const listen = (event: MessageEvent) => {
          if (event.source !== frame.contentWindow) return;
          window.removeEventListener("message", listen);
          resolve(event.data as string[]);
        };
        window.addEventListener("message", listen);
      });
      frame.src = `/?size=${name}`;
      document.body.append(frame);
      failures.push(...(await reported));
      frame.remove();
    }
  } catch (error) {
    failures.push(String(error));
  }
  await fetch("/result", {
    method: "POST",
    body: JSON.stringify(failures.slice(0, 30)),
  });
}

const now = Date.now();
const HOUR = 3_600_000;
const limit = (harness: UsageLimit["harness"]): UsageLimit => ({
  connection_id: "example-studio",
  connection_generation: 1,
  harness,
  state: "available",
  reason: null,
  needs_sign_in: false,
  source: harness === "claude" ? "claude-status-line" : "codex-session-log",
  observed_at: now,
  reached: null,
  windows: [
    { window_minutes: 300, used_percent: 12, resets_at: now + HOUR },
    { window_minutes: 10_080, used_percent: 44, resets_at: now + 90 * HOUR },
  ],
});

/** One size: a Town stage under a top bar, its board opened from the chip. */
async function inFrame(name: string, size: Size) {
  const failures: string[] = [];
  const fail = (message: string) => failures.push(`${name}: ${message}`);
  try {
    const snapshot: WorldUsageSnapshot = {
      ...townUsageFixture({ window: "7d" }),
      limits: [limit("claude"), limit("codex")],
    };
    snapshot.today = {
      total: snapshot.total,
      unattributed: snapshot.unattributed,
      rollups: snapshot.rollups,
    };
    bridge.call = (async (method: string) =>
      method === "world.usage.get"
        ? structuredClone(snapshot)
        : null) as typeof bridge.call;

    document.body.style.margin = "0";
    const topbar = document.createElement("div");
    topbar.className = "topbar";
    topbar.style.cssText = `position:absolute;left:0;right:0;top:0;height:${size.top}px;padding:0`;
    const stage = document.createElement("div");
    stage.style.cssText = `position:absolute;left:0;right:0;top:${size.top}px;bottom:${size.bottom}px`;
    const shell = document.createElement("div");
    shell.className = "town-shell";
    stage.append(shell);
    document.body.append(topbar, stage);

    const lines = [
      "4 for you",
      "1 merged",
      "2 finished",
      "3 questions answered",
    ];
    flushSync(() =>
      createRoot(shell).render(
        <TownBoard
          counts={{
            agents: 12,
            buildings: 3,
            working: 4,
            needsYou: 4,
            finished: 2,
            quiet: 2,
            unknown: 1,
            outOfFuel: 0,
          }}
          quiet={{ count: 2, minutes: 10, onFind: () => {} }}
          harnesses={["claude", "codex"]}
          onOpenSummary={() => {}}
          sinceYouLeft={{
            // The focus recap's markup (TownFocus.tsx), as its chip and sign.
            chip: (
              <button
                type="button"
                className="town-recap-chip"
                data-focus-recap="true"
              >
                <span>While you focused · 1 h 30 m: 4 for you, 1 merged</span>
                <span aria-hidden="true">›</span>
              </button>
            ),
            board: (
              <section className="town-recap" aria-label="While you focused">
                <header>
                  <span>While you focused · 1 h 30 m</span>
                  <button type="button" className="town-recap-clear">
                    ✕
                  </button>
                </header>
                <ul>
                  {lines.map((line) => (
                    <li key={line}>
                      <button type="button">
                        {line} <span aria-hidden="true">›</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ),
          }}
        />,
      ),
    );
    const board = shell.querySelector<HTMLElement>(".town-board")!;
    const chip = shell.querySelector<HTMLButtonElement>(".town-board-chip")!;
    const recap = shell.querySelector<HTMLElement>(".town-recap-chip")!;
    await waitForElement(
      board,
      () =>
        board.querySelectorAll(".town-fuel-gauge").length === 2 &&
        board.querySelector(
          ".town-board-economy-caveats, .town-board-economy b",
        )
          ? board
          : null,
      "the board never showed its fuel gauges and economy",
    );
    await document.fonts.ready;
    const chipBefore = chip.getBoundingClientRect();
    // The board opens and fits in the same commit (useBoardInView).
    flushSync(() => chip.click());
    if (getComputedStyle(board).display === "none")
      fail("a tap on the chip did not open the board");

    const shellBox = shell.getBoundingClientRect();
    const area = {
      left: Math.max(0, shellBox.left),
      top: Math.max(0, shellBox.top),
      right: Math.min(window.innerWidth, shellBox.right),
      bottom: Math.min(window.innerHeight, shellBox.bottom),
    };
    const inside = (element: Element, label: string) => {
      const box = element.getBoundingClientRect();
      if (
        box.left < area.left - 0.5 ||
        box.top < area.top - 0.5 ||
        box.right > area.right + 0.5 ||
        box.bottom > area.bottom + 0.5
      )
        fail(
          `${label} spans ${box.left.toFixed(1)}–${box.right.toFixed(1)} × ${box.top.toFixed(1)}–${box.bottom.toFixed(1)}, the visible Town ${area.left}–${area.right} × ${area.top}–${area.bottom}`,
        );
    };
    const checkChip = () => {
      const box = chip.getBoundingClientRect();
      if (
        Math.abs(box.left - chipBefore.left) > 0.5 ||
        Math.abs(box.top - chipBefore.top) > 0.5 ||
        Math.abs(box.left - shellBox.left - size.chip.left) > 0.5 ||
        Math.abs(box.top - shellBox.top - size.chip.top) > 0.5
      )
        fail(`the status chip moved to ${box.left}, ${box.top}`);
    };
    /** The last row scrolls fully into the board's border. */
    const checkReach = (label: string) => {
      board.scrollTop = board.scrollHeight;
      const last = board.lastElementChild!.getBoundingClientRect();
      const box = board.getBoundingClientRect();
      const bottom =
        box.bottom - parseFloat(getComputedStyle(board).borderBottomWidth);
      if (last.bottom > bottom + 0.5)
        fail(
          `${label}: the last row ends at ${last.bottom.toFixed(1)}, under the board's border at ${bottom.toFixed(1)}`,
        );
      // Scrolled to its end, the board's Close stays in view at its top.
      const close = board.querySelector(".place-close");
      if (!close) fail(`${label}: the board has no Close`);
      else {
        const at = close.getBoundingClientRect();
        if (at.top < box.top - 0.5 || at.bottom > box.top + 60)
          fail(
            `${label}: scrolled, its Close is at ${at.top.toFixed(1)}–${at.bottom.toFixed(1)}, the board's top ${box.top.toFixed(1)}`,
          );
      }
      board.scrollTop = 0;
    };

    checkChip();
    inside(chip, "the status chip");
    inside(recap, "the recap line");
    inside(board, "the open board");
    if (
      board.dataset.scroll !== "true" ||
      board.scrollHeight <= board.clientHeight ||
      getComputedStyle(board).overflowY !== "auto"
    )
      fail(
        `the board is ${board.scrollHeight}px tall in ${board.clientHeight}px but does not scroll`,
      );
    checkReach("the open board");

    // A revealed navigator over the stage's left edge (visibleArea.ts), once
    // the board fits: one that never fits would never move either.
    if (name === "laptop" && !failures.length) {
      const moved = new Promise<void>((resolve) => {
        const observer = new MutationObserver(() => {
          if (!board.style.translate) return;
          observer.disconnect();
          resolve();
        });
        observer.observe(board, {
          attributes: true,
          attributeFilter: ["style"],
        });
      });
      const navigator = document.createElement("div");
      navigator.className = "sidebar";
      navigator.style.cssText =
        "position:fixed;z-index:110;left:0;top:6px;bottom:6px;width:280px";
      document.body.append(navigator);
      await moved;
      area.left = 280;
      checkChip();
      inside(board, "the board beside the navigator");
      if (board.getBoundingClientRect().left < 280 + 8 - 0.5)
        fail("the board did not move clear of the navigator");
      checkReach("the board beside the navigator");
    }
  } catch (error) {
    fail(String(error));
  }
  parent.postMessage(failures, "*");
}

const size = new URLSearchParams(location.search).get("size");
if (size) void inFrame(size, SIZES[size]!);
else void framed();
