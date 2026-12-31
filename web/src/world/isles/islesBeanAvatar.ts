import type { TownLook } from "../spatial/look";

const SVG = "http://www.w3.org/2000/svg";

/**
 * A carried agent's bean, flat (owner try 6, item 12): the islands' bean
 * (islesBean.ts) drawn small beside a carry's label, in the agent's look,
 * so the agent carried is the figure seen on the islands.
 */
export function islesBeanAvatar(look: TownLook): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 28");
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "21");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("isles-carry-bean");
  const shape = (name: string, attrs: Record<string, string | number>) => {
    const el = document.createElementNS(SVG, name);
    for (const [key, value] of Object.entries(attrs))
      el.setAttribute(key, String(value));
    svg.append(el);
  };
  shape("ellipse", { cx: 12, cy: 22.5, rx: 7, ry: 5, fill: look.pants });
  shape("rect", { x: 5, y: 13, width: 14, height: 9, rx: 6, fill: look.shirt });
  shape("circle", { cx: 12, cy: 9, r: 7.5, fill: look.skin });
  shape("path", {
    d: "M4.5 8.6 A7.5 7.5 0 0 1 19.5 8.6 Q12 6.2 4.5 8.6 Z",
    fill: look.hair,
  });
  for (const x of [9.3, 14.7])
    shape("ellipse", { cx: x, cy: 10.4, rx: 0.9, ry: 1.2, fill: "#2a2622" });
  return svg;
}
