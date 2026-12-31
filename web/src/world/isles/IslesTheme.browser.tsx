import "../../styles/tokens.css";
import "../../styles/base.css";
import "./isles.css";
import "./islesCampus.css";
import "../town/townOverlay.css";
import "../spatial/play/play.css";
import { furniture } from "./IslesOverlay";

/*
 * What a selection shows in the World view, in real Chrome with the real
 * stylesheets: its card follows the page's theme (Town's stays Town's dark
 * glass in both), and an open room's name is whole and as large however
 * small its wall is on the screen, with the labels told to keep clear of it.
 */

// A button eases to its new colours; what it eases to is read here.
const still = document.createElement("style");
still.textContent = "* { transition: none !important; }";
document.head.append(still);

const failures: string[] = [];
const same = (what: string, got: unknown, wanted: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(wanted))
    failures.push(
      `${what}: ${JSON.stringify(got)}, not ${JSON.stringify(wanted)}`,
    );
};

const LIGHT = {
  card: "rgba(251, 250, 247, 0.92)",
  text: "rgb(23, 32, 42)",
  muted: "rgb(93, 103, 115)",
  button: "rgba(23, 32, 42, 0.05)",
  line: "rgba(23, 32, 42, 0.1)",
};
const DARK = {
  card: "rgba(14, 17, 28, 0.88)",
  text: "rgb(241, 239, 230)",
  muted: "rgb(182, 190, 201)",
  button: "rgba(255, 255, 255, 0.06)",
  line: "rgba(255, 255, 255, 0.14)",
};

function card(shell: string, view: string) {
  const root = document.createElement("div");
  root.className = shell;
  root.innerHTML = `
    <div class="spatial-play" data-play-view="${view}">
      <div class="play-card">
        <div class="play-card-head"><div><b>evals</b><small>Room</small></div></div>
        <button class="play-button"><span>Open</span><kbd>Enter</kbd></button>
      </div>
      <div class="play-menu"><button>Go to</button></div>
    </div>`;
  document.body.append(root);
  const style = (selector: string) =>
    getComputedStyle(root.querySelector(selector)!);
  return (part: ".play-card" | ".play-menu") => ({
    card: style(part).backgroundColor,
    text: style(part).color,
    muted: style(".play-card-head small").color,
    button: style(`${part} button`).backgroundColor,
    line: style(`${part} button`).borderTopColor,
  });
}

/** An open room's name on a wall `wall` pixels wide. */
function roomName(wall: number, text: string) {
  const overlay = document.createElement("div");
  overlay.className = "isles-overlay";
  overlay.innerHTML = `
    <div class="isles-in-place" data-campus="true">
      <div class="isles-in-place-label" data-look="office-name"
        style="left: 300px; top: 200px; width: ${wall}px; height: ${wall / 8}px">
        <span class="isles-office-name"></span>
      </div>
    </div>`;
  document.body.append(overlay);
  const name = overlay.querySelector<HTMLElement>(".isles-office-name")!;
  name.textContent = text;
  const box = name.getBoundingClientRect();
  const kept = furniture(overlay).map((one) => Math.round(one.x1 - one.x0));
  const read = {
    whole:
      name.scrollWidth <= name.clientWidth &&
      name.scrollHeight <= name.clientHeight,
    width: Math.round(box.width),
    height: Math.round(box.height),
    middle: Math.round(box.left + box.width / 2) - 300 - wall / 2,
    font: getComputedStyle(name).fontSize,
    kept,
  };
  overlay.remove();
  return read;
}

function run() {
  const world = card("isles-view", "world");
  const town = card("town-view-shell", "town");
  for (const [theme, wanted] of [
    ["light", LIGHT],
    ["dark", DARK],
    ["light", LIGHT],
  ] as const) {
    document.documentElement.dataset.theme = theme;
    for (const part of [".play-card", ".play-menu"] as const) {
      same(`the World view's ${part}, ${theme}`, world(part), wanted);
      same(`Town's ${part}, ${theme}`, town(part), DARK);
    }
  }

  const near = roomName(320, "design-system");
  same("a name near", [near.whole, near.font], [true, "13px"]);
  for (const wall of [160, 48, 24])
    same(`the name on a wall of ${wall} px`, roomName(wall, "design-system"), {
      ...near,
      kept: [near.width],
    });
  same(
    "a very long name",
    roomName(24, "long-room-name-".repeat(8)).whole,
    true,
  );
}

try {
  run();
} catch (error) {
  failures.push(String(error));
}
void fetch("/result", { method: "POST", body: JSON.stringify(failures) });
