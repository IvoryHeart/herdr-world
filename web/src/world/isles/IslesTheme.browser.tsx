import "../../styles/tokens.css";
import "../../styles/base.css";
import "./isles.css";
import "./islesCampus.css";
import "./islesSummary.css";
import "./islesDock.css";
import "../town/townOverlay.css";
import "../spatial/play/play.css";
import { furniture } from "./IslesOverlay";

/*
 * The World view's cards in real Chrome with the real stylesheets: the
 * selection's card, the summary, a phone's tray and the map's card with its
 * controls, menu and top right follow the page's theme
 * (Town's card stays Town's dark glass in both), and an open room's name is whole and as large however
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

/** The summary card and a phone's tray, in the colours they paint. */
function summary() {
  const root = document.createElement("div");
  root.className = "isles-view";
  root.innerHTML = `
    <section class="isles-phone-card" data-form="desktop">
      <header><strong>Herdr World</strong><span>3 agents</span>
        <button class="isles-phone-card-fold" aria-expanded="true"></button></header>
      <ul><li data-tile="busy"><b>2</b><span>Busy</span></li>
        <li data-tile="needs"><b>1</b><span>Needs you</span></li></ul>
      <div class="isles-phone-card-lenses">
        <button aria-checked="true">Attention</button>
        <button aria-checked="false">Spend</button></div>
    </section>
    <section class="isles-phone-tray">
      <div class="isles-phone-tray-top">
        <button class="isles-phone-tray-head"><strong>1 need you</strong><span>0 to review</span></button>
        <div class="isles-phone-tray-filter"><button aria-pressed="true">All</button><button aria-pressed="false">Asks</button></div>
      </div>
      <ul><li><button><b data-kind="asks">?</b><span>auth</span><small>asks</small></button></li></ul>
      <p class="isles-phone-tray-empty">Nothing needs you</p>
    </section>`;
  document.body.append(root);
  return root;
}

/** The map's card, its menu, the top right and a phone's rail. */
function dock() {
  const root = document.createElement("div");
  root.className = "isles-view";
  const buttons = `
    <button class="isles-dock-button" data-rest>All</button>
    <button class="isles-dock-button" aria-pressed="true">Roofs off</button>`;
  root.innerHTML = `
    <div class="isles-corner"><div class="isles-panel">
      <div class="isles-controls isles-dock">${buttons}
        <div class="isles-chooser"><ul role="menu"><li><button>Studio<kbd>G 1</kbd></button></li></ul></div>
      </div></div></div>
    <div class="isles-controls isles-dock" data-phone="true">${buttons}</div>
    <div class="isles-topright"><button>Spec</button></div>`;
  document.body.append(root);
  return (selector: string) => {
    const style = getComputedStyle(root.querySelector(selector)!);
    return [style.backgroundColor, style.color];
  };
}

type Rgba = [number, number, number, number];

const rgba = (value: string): Rgba => {
  const [r = 0, g = 0, b = 0, a = 1] = (value.match(/[\d.]+/g) ?? []).map(
    Number,
  );
  return [r, g, b, a];
};

const over = ([r, g, b, a]: Rgba, [br, bg, bb]: Rgba): Rgba => [
  r * a + br * (1 - a),
  g * a + bg * (1 - a),
  b * a + bb * (1 - a),
  1,
];

const luminance = (colour: Rgba) => {
  const [r, g, b] = colour.slice(0, 3).map((value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};

/** How a text reads on what is painted under it, over `scene`. */
function contrast(element: Element, scene: Rgba) {
  const under: Rgba[] = [];
  for (let at: Element | null = element; at; at = at.parentElement) {
    under.push(rgba(getComputedStyle(at).backgroundColor));
    if (at.tagName === "SECTION") break;
  }
  const paper = under.reduceRight((below, paint) => over(paint, below), scene);
  const ink = over(rgba(getComputedStyle(element).color), paper);
  const [hi, lo] = [luminance(ink), luminance(paper)].sort((a, b) => b - a);
  return (hi! + 0.05) / (lo! + 0.05);
}

/** How a desk's work bubble is drawn, with its icon and without. */
function bubble(silent: boolean) {
  const label = document.createElement("div");
  label.className = "isles-label isles-label-agent";
  label.dataset.named = "true";
  label.dataset.silent = String(silent);
  label.innerHTML = `
    <span class="isles-pin-work"><span class="isles-pin-work-icon"></span></span>
    <span class="isles-pin-work">Redraw</span>`;
  document.body.append(label);
  const drawn = [...label.querySelectorAll(".isles-pin-work")].map(
    (work) => getComputedStyle(work).display !== "none",
  );
  label.remove();
  return drawn;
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
  const glance = summary();
  const controls = dock();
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
    for (const part of [".isles-phone-card", ".isles-phone-tray"]) {
      const style = getComputedStyle(glance.querySelector(part)!);
      same(
        `${part}, ${theme}`,
        [style.backgroundColor, style.color],
        theme === "dark"
          ? [DARK.card, DARK.text]
          : ["rgba(226, 236, 243, 0.92)", "rgb(31, 42, 51)"],
      );
    }
    const dark = theme === "dark";
    const glass = dark ? DARK.card : "rgba(251, 250, 247, 0.8)";
    const clear = "rgba(0, 0, 0, 0)";
    const ink = dark ? DARK.text : "rgb(74, 84, 98)";
    const on = dark
      ? ["rgb(241, 239, 230)", "rgb(23, 32, 42)"]
      : ["rgb(44, 107, 112)", "rgb(251, 250, 247)"];
    const strong = dark ? DARK.text : LIGHT.text;
    for (const [part, painted] of [
      [".isles-panel", [glass, ink]],
      [".isles-panel [data-rest]", [clear, ink]],
      [".isles-panel [aria-pressed]", on],
      [
        ".isles-chooser ul",
        [dark ? "rgba(14, 17, 28, 0.97)" : "rgba(252, 251, 249, 0.96)", strong],
      ],
      [".isles-chooser kbd", [clear, dark ? DARK.muted : LIGHT.muted]],
      [".isles-controls[data-phone]", [glass, ink]],
      [".isles-controls[data-phone] [aria-pressed]", on],
      [".isles-topright button", [glass, strong]],
    ] as const)
      same(`${part}, ${theme}`, controls(part), painted);
    // Dark, every text on them reads over the brightest and darkest scene.
    if (theme === "dark")
      for (const text of glance.querySelectorAll(
        "strong, span, b, small, p, button",
      ))
        for (const scene of [0, 255]) {
          const ratio = contrast(text, [scene, scene, scene, 1]);
          if (ratio < 4.5)
            failures.push(
              `"${text.textContent}" reads ${ratio.toFixed(2)} over ${scene}`,
            );
        }
  }

  same("a desk's bubble", bubble(false), [true, true]);
  same("a silent desk's bubble", bubble(true), [false, false]);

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
