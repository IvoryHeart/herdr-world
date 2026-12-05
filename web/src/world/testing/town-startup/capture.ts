import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { captureScene, resizeCapture } from "../captureScene";
import { resumeViewports } from "../resumeVisualCapture";
import type { connectCapture } from "../connectCapture";
import { withBrowserDeadline } from "../../../browserChrome";
import type { StartupSample } from "./types";

/** Each viewport owns a fresh page, so later captures do not cross the old
 * page's periodic Town observation. Animation and native raster stay live. */
export async function captureStartupViews(
  cdp: Awaited<ReturnType<typeof connectCapture>>,
  fixture: { server: { url: URL }; reset(): Promise<StartupSample> },
  directory: string,
) {
  await mkdir(directory, { recursive: true });
  const receipts = [];
  await cdp.command("Emulation.setCPUThrottlingRate", { rate: 1 });
  for (const viewport of resumeViewports) {
    await cdp.command("Page.navigate", { url: "about:blank" });
    await resizeCapture(cdp.command, viewport.width, viewport.height);
    const mounted = fixture.reset();
    await cdp.command("Page.navigate", {
      url: new URL("/town", fixture.server.url).href,
    });
    await withBrowserDeadline(mounted, "Town capture startup", 45_000);
    const screenshot = await captureScene(cdp.command, {
      ...viewport,
      view: "town",
      content: { selector: ".town-room, .town-building-sign" },
    });
    const filename = `cold-town-${viewport.name}.png`;
    await Bun.write(join(directory, filename), screenshot.bytes);
    receipts.push({
      ...viewport,
      filename,
      receipt: screenshot.receipt,
      sanity: screenshot.sanity,
    });
  }
  await Bun.write(
    join(directory, "cold-town.json"),
    JSON.stringify(
      { browser: await cdp.command("Browser.getVersion"), receipts },
      null,
      2,
    ),
  );
}
