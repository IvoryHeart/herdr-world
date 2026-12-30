import { clock } from "../testing/installTestClock";
/**
 * Edge arrows and Next in a real zoomed-in Town (townEdgeArrows.ts,
 * spatial/next.ts): an arrow points at a waiting agent off screen, its click
 * glides there at the same zoom and pulses the mark, and N / Shift+N step
 * through Needs you's order on a desktop, silent while typing and on phones.
 */
import { closeNeedsYou, needsYouState } from "../needsYou";
import { spatialSelection } from "../spatial/play/selection";

export async function checkTownEdgeArrows({
  host,
  check,
  waitFor,
}: {
  host: HTMLElement;
  check: (condition: boolean, message: string) => void;
  waitFor: (
    condition: () => boolean,
    message: string | (() => string),
  ) => Promise<void>;
}) {
  const renderer = window.__HERDR_TOWN_RENDERER__!;
  const phone = window.innerWidth <= 640;
  const arrows = () => [
    ...host.querySelectorAll<HTMLButtonElement>(".town-edge-arrow"),
  ];
  await waitFor(
    () => arrows().length > 0,
    "zoomed into a room, no arrow points at waiting agents off screen",
  );
  const arrow = arrows()[0]!;
  const label = arrow.getAttribute("aria-label") ?? "";
  check(
    /^\d+ .+ in .+, to the [a-z-]+, go there$/.test(label),
    `an edge arrow's name says what waits, where and the way: ${label}`,
  );
  check(
    ["!", "?", "✓"].includes(
      arrow.querySelector(".town-edge-arrow-mark")?.textContent ?? "",
    ),
    "an edge arrow carries the agent's mark",
  );
  const zoom = renderer.zoom;
  arrow.click();
  await waitFor(
    () => host.querySelector(".town-pulse") !== null,
    "an edge arrow's agent did not pulse",
  );
  // The glide ends with the agent in view (frames report flying a frame late).
  const ringAt = () => {
    const ring = host.querySelector(".town-pulse")?.getBoundingClientRect();
    return ring
      ? { x: ring.left + ring.width / 2, y: ring.top + ring.height / 2 }
      : null;
  };
  await waitFor(
    () => {
      const at = ringAt();
      return Boolean(
        at &&
          !renderer.flying &&
          at.x >= 0 &&
          at.x <= window.innerWidth &&
          at.y >= 0 &&
          at.y <= window.innerHeight,
      );
    },
    () =>
      `an edge arrow's agent is still off screen at ${JSON.stringify(ringAt())}`,
  );
  check(
    Math.abs(renderer.zoom - zoom) < zoom * 0.02,
    `an edge arrow changed the zoom from ${zoom} to ${renderer.zoom}`,
  );

  const press = (target: EventTarget, shiftKey = false) =>
    target.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: shiftKey ? "N" : "n",
        code: "KeyN",
        shiftKey,
        bubbles: true,
        cancelable: true,
      }),
    );
  // What N did is said by the selection's card (spatial/play/).
  const said = () => host.querySelector(".play-said")?.textContent ?? "";
  const selected = () =>
    host
      .querySelector(".play-card:not(.play-finder)")
      ?.getAttribute("aria-label") ?? null;
  const sequence = needsYouState().request.sequence;
  if (phone) {
    press(document.body);
    await clock.advance(100);
    check(
      needsYouState().request.sequence === sequence && selected() === null,
      "N acted on a phone, which has no N",
    );
    return;
  }
  await waitFor(
    () => host.querySelector(".play-finder") !== null,
    "with nothing selected, Town's finding buttons did not show",
  );
  // A question from a plain terminal has no agent to select: N opens Needs
  // you at it. Every other step selects its agent and opens nothing.
  const at = () => selected() ?? needsYouState().request.itemKey ?? null;
  let position = 0;
  let total = 1;
  let first: string | null = null;
  while (position < total && selected() === null) {
    const before = needsYouState().request.sequence;
    press(document.body);
    position += 1;
    const here = new RegExp(`^${position} of (\\d+) · N next$`);
    await waitFor(
      () => here.test(said()),
      () => `N did not show its position: ${said()}`,
    );
    total = Number(here.exec(said())![1]);
    check(
      (selected() !== null) !==
        (needsYouState().request.sequence === before + 1),
      `N's step ${said()} neither selected its agent nor opened its question`,
    );
    first = at();
  }
  check(selected() !== null, "N never selected an agent");
  press(document.body);
  await waitFor(
    () => said().startsWith(`${position + 1} of `),
    "another N did not step",
  );
  check(at() !== first, "another N stayed on the same item");
  press(document.body, true);
  await waitFor(
    () => said().startsWith(`${position} of `),
    "Shift+N did not go back",
  );
  check(at() === first, "Shift+N did not go back to the agent before");
  // Typing an N in a field is typing.
  const field = document.createElement("input");
  host.append(field);
  press(field);
  await clock.advance(100);
  check(
    selected() === first && said().startsWith(`${position} of `),
    "N in a text field moved Town",
  );
  field.remove();
  closeNeedsYou();
  // A press leaves the field: until then its next letters are not the map's.
  document.body.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true }),
  );
  // What its card opens is one step over it: Escape closes that first.
  const key = (name: string, code = name) =>
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: name,
        code,
        bubbles: true,
        cancelable: true,
      }),
    );
  const cardShown = () =>
    getComputedStyle(host.querySelector(".play-card:not(.play-finder)")!)
      .visibility === "visible";
  key("i", "KeyI");
  await waitFor(
    () => host.querySelector(".town-peek:not(.town-chooser)") !== null,
    "I did not open the agent's details",
  );
  key("Escape");
  await waitFor(
    () => host.querySelector(".town-peek") === null,
    "Escape did not close the details first",
  );
  check(selected() === first, "closing the details let go of the agent");
  // The Move window has the card's place while it is up.
  key("m", "KeyM");
  await waitFor(
    () => host.querySelector(".town-chooser") !== null && !cardShown(),
    "the card stayed over the Move window",
  );
  key("Escape");
  await waitFor(
    () => host.querySelector(".town-chooser") === null && cardShown(),
    "closing the Move window did not bring the card back",
  );
  check(selected() === first, "closing the Move window let go of the agent");
  spatialSelection.set([]);
  await waitFor(
    () => host.querySelector(".play-finder") !== null,
    "clearing the selection left its card",
  );
}
