import { expect, test } from "bun:test";
import type { ContainersClient } from "./containersClient";
import type { ImageBuildOutcome, ImageState } from "./imageBuildReply";
import { insideIsolatedDom } from "./shareDom.fixture";

if (
  insideIsolatedDom(
    import.meta,
    "IMAGE_BUILD_DOM",
    "image build in an isolated React DOM",
  )
) {
  const { act, createElement: h } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { ImageBuild } = await import("./ImageBuild");
  const { fakeClient } = await import("./sharing.fixture");

  const state = (over: Partial<ImageState> = {}): ImageState => ({
    engines: [{ engine: "docker", built: false }],
    building: null,
    note: "Building downloads a base image.",
    ...over,
  });

  async function show(image: ImageState, overrides: Partial<ContainersClient>) {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    const { client, calls } = fakeClient(overrides);
    let changed = 0;
    /** Shows the image state as World publishes it now. */
    const publish = (shown: ImageState) =>
      act(async () => {
        root.render(
          h(ImageBuild, {
            engine: "docker",
            image: shown,
            client,
            onChanged: () => {
              changed += 1;
            },
          }),
        );
      });
    await publish(image);
    return {
      host,
      publish,
      calls,
      changed: () => changed,
      click: (label: string) =>
        act(async () => {
          [...host.querySelectorAll("button")]
            .find((button) => button.textContent === label)
            ?.click();
        }),
      close: () => {
        act(() => root.unmount());
        host.remove();
      },
    };
  }

  test("nothing is shown while the chosen engine has the image, or didn't say", async () => {
    for (const built of [true, null]) {
      const view = await show(
        state({ engines: [{ engine: "docker", built }] }),
        {},
      );
      expect(view.host.textContent).toBe("");
      view.close();
    }
  });

  test("what is downloaded is said first; nothing is built until Build image is pressed, and it can be cancelled", async () => {
    const ended = Promise.withResolvers<ImageBuildOutcome>();
    const asked: string[] = [];
    const view = await show(state(), {
      buildImage: (engine) => {
        asked.push(engine);
        return ended.promise;
      },
    });
    expect(view.host.textContent).toContain("Building downloads a base image.");
    expect(asked).toEqual([]);
    await view.click("Build image");
    expect(asked).toEqual(["docker"]);
    // Pressed once: no second build is asked while its answer is due.
    await view.click("Build image");
    expect(asked).toEqual(["docker"]);
    // What is being built is World's published state, as every window shows.
    await view.publish(state({ building: "docker" }));
    expect(view.host.textContent).not.toContain("Build image");
    await view.click("Cancel build");
    expect(view.calls).toEqual([{ verb: "cancelBuild" }]);
    await act(async () => {
      ended.resolve({ status: "cancelled", output: [], historyRecorded: true });
    });
    expect(view.host.textContent).toContain("The build was cancelled.");
    expect(view.changed()).toBe(2);
    view.close();
  });

  test("a failed build shows its reason and last lines; one running elsewhere is shown with Cancel", async () => {
    const failed = await show(state(), {
      buildImage: async () => ({
        status: "failed",
        reason: "The build stopped with an error.",
        output: ["E: Unable to fetch"],
        historyRecorded: false,
      }),
    });
    await failed.click("Build image");
    expect(failed.host.querySelector('[role="alert"]')?.textContent).toContain(
      "The build stopped with an error.E: Unable to fetch",
    );
    expect(failed.host.textContent).toContain("could not record");
    failed.close();
    const elsewhere = await show(state({ building: "docker" }), {});
    expect(elsewhere.host.textContent).toContain("Cancel build");
    elsewhere.close();
  });
}
