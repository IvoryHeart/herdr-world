import "../../styles/tokens.css";
import "../../styles/base.css";
import "./isles.css";
import "../places/shipyard/shipyardInPlace.css";

/*
 * Calm in the World view's CSS (design D10, task 7.1), in real Chrome with
 * the real stylesheets: the shared places' looping lamps, bobbing ships and
 * launches, a berth's transition and an animation that holds its end state,
 * inside `.isles-view` with calm on and, as the control, off. Under calm
 * nothing runs and the held end state still holds; under default motion the
 * loops run. Reduced motion is read from its media rule.
 */

const failures: string[] = [];
const check = (condition: unknown, message: string) => {
  if (!condition) failures.push(message);
};

const probe = document.createElement("style");
probe.textContent = `
@keyframes isles-calm-gone { to { opacity: 0; } }
.isles-calm-hold { animation: isles-calm-gone 0.6s ease-in forwards; }
`;
document.head.append(probe);

/** The World view's overlay with a walked pier's moving parts. */
function view(calm: boolean) {
  const root = document.createElement("div");
  root.className = "isles-view";
  if (calm) root.dataset.calm = "true";
  root.innerHTML = `
    <div class="isles-in-place place-world" data-place="shipyard" data-level="2">
      <span class="town-pier-lamp" data-tone="fail"></span>
      <span class="town-pier-lamp" data-tone="pending"></span>
      <button class="isles-in-place-control" data-look="ship" style="left: 10px; top: 10px; width: 40px; height: 20px">
        <span class="town-pier-ship"></span>
      </button>
      <span class="town-pier-ship" data-arriving data-new style="--from-x: 40px; --from-y: 10px"></span>
      <span class="isles-calm-hold"></span>
    </div>`;
  document.body.append(root);
  return root;
}

const running = (root: Element) =>
  root
    .getAnimations({ subtree: true })
    .filter((animation) => animation.playState === "running");

async function run() {
  const calm = view(true);
  const moving = view(false);
  // getAnimations computes styles, so every animation has started.

  // The control: under default motion the lamps flash and the ships bob.
  const loops = running(moving).filter(
    (animation) =>
      animation.effect?.getComputedTiming().iterations === Infinity,
  );
  check(loops.length >= 3, `default motion runs its loops: ${loops.length}`);
  const berth = moving.querySelector<HTMLElement>('[data-look="ship"]')!;
  check(
    getComputedStyle(berth).transitionDuration !== "0s",
    "default motion moves a ship along its berth",
  );

  // Calm: every animation ends at once and none runs on.
  await Promise.all(
    calm
      .getAnimations({ subtree: true })
      .map((animation) => animation.finished),
  );
  check(running(calm).length === 0, "calm leaves nothing running");
  for (const element of calm.querySelectorAll<HTMLElement>("*")) {
    const style = getComputedStyle(element);
    check(
      style.animationIterationCount === "1" && style.animationDuration === "0s",
      `calm stops ${element.className}`,
    );
    check(
      style.transitionDuration === "0s",
      `calm cuts ${element.className}'s transition`,
    );
  }
  check(
    getComputedStyle(calm.querySelector(".isles-calm-hold")!).opacity === "0",
    "an animation that holds its end still holds it under calm",
  );
  const lamp = calm.querySelector<HTMLElement>('[data-tone="fail"]')!;
  check(
    getComputedStyle(lamp).opacity === "1",
    "the failing lamp stays steady red under calm",
  );
  const newest = calm.querySelector<HTMLElement>("[data-new]")!;
  check(
    getComputedStyle(newest).outlineStyle === "solid",
    "the newest ship stays marked under calm",
  );

  // Reduced motion stops the same, whatever the setting.
  const reduced = [...document.styleSheets]
    .flatMap((sheet) => [...sheet.cssRules])
    .filter(
      (rule): rule is CSSMediaRule =>
        rule instanceof CSSMediaRule &&
        rule.conditionText.includes("prefers-reduced-motion: reduce"),
    )
    .flatMap((rule) => [...rule.cssRules])
    .filter(
      (rule): rule is CSSStyleRule =>
        rule instanceof CSSStyleRule &&
        rule.selectorText
          .split(",")
          .some((part) => part.trim() === ".isles-view *"),
    );
  check(reduced.length === 1, `one reduced-motion stop: ${reduced.length}`);
  const stop = reduced[0]?.style;
  check(
    stop?.getPropertyValue("animation-duration") === "0s" &&
      stop.getPropertyPriority("animation-duration") === "important" &&
      stop.getPropertyValue("animation-iteration-count") === "1" &&
      stop.getPropertyValue("transition-duration") === "0s",
    "reduced motion ends every animation and transition at once",
  );
}

run()
  .catch((error: unknown) => failures.push(String(error)))
  .finally(() =>
    fetch("/result", { method: "POST", body: JSON.stringify(failures) }),
  );
