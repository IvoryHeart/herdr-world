import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { FeatureHosts, type FeatureSlotProps } from "../FeatureHosts";
import { sharedGreeting } from "../../world/townMasterGreeting";
import { feature_testing_probe } from "../index.gen";

// Exercise the real Town mount in every build path, with no runtime or service.
const root = createRoot(document.body);
const world = { hosts: [] } as unknown as FeatureSlotProps["stage"]["world"];
flushSync(() =>
  root.render(<FeatureHosts slot="stage" world={world} aggregate={world} />),
);
const figure = document.querySelector<HTMLButtonElement>(".town-master-figure");
if (!figure || figure.parentElement !== document.body)
  throw new Error("Town slot added a wrapper or omitted its figure");
for (const expected of ["true", "false"]) {
  flushSync(() => figure.click());
  if (figure.getAttribute("aria-expanded") !== expected)
    throw new Error("Town greeting toggle changed");
}
flushSync(() => root.unmount());
if (sharedGreeting().get().anchor !== null)
  throw new Error("Town anchor leaked after unmount");
document.body.dataset.townSlot = "passed";
const element = feature_testing_probe.mount();
document.body.textContent = `${element.type}:${element.props.children}`;
