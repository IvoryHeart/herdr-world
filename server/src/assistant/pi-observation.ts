import type { WatchHandle } from "@earendil-works/chord/watch";

/** Adapt Pi's watch frames and serialize asynchronous view projections. */
export async function observePiView<T>(
  watch: WatchHandle<T>,
  draw: (view: T) => Promise<void>,
) {
  let drawing = Promise.resolve();
  const render = (view: T) => {
    drawing = drawing.then(() => draw(view));
    return drawing;
  };
  await render(watch.value);
  watch.start(async (call) => {
    if (call.kind === "failed") throw call.error;
    await render(call.value);
  });
  return render;
}
