import { expect, test } from "bun:test";

if (process.env.UPDATE_DOM !== "1") {
  test("update dialog in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, UPDATE_DOM: "1" },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    const [out, err, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    if (code !== 0) throw new Error(`${out}\n${err}`);
    expect(code).toBe(0);
  }, 30000);
} else {
  const { act, createElement: h } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { UpdateDialog } = await import("./UpdateDialog");
  const { appliedUpdate, fakeClient, readyPreview, running } = await import(
    "./sharing.fixture"
  );
  type Client = ReturnType<typeof fakeClient>["client"];

  async function open(
    client: Client,
    direction: "push" | "pull" = "push",
    onClose = () => {},
  ) {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => {
      root.render(
        h(UpdateDialog, { container: running, direction, client, onClose }),
      );
    });
    const button = (label: string) =>
      [...host.querySelectorAll("button")].find((b) =>
        b.textContent?.includes(label),
      );
    const click = (label: string) =>
      act(async () => {
        button(label)?.click();
      });
    const input = (label: string) =>
      host.querySelector<HTMLInputElement>(`input[aria-label='${label}']`);
    const type = async (element: HTMLElement | null, value: string) => {
      const setter = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(element),
        "value",
      )?.set;
      await act(async () => {
        setter?.call(element, value);
        element?.dispatchEvent(new Event("input", { bubbles: true }));
      });
    };
    const submit = () =>
      act(async () => {
        host
          .querySelector("form")
          ?.dispatchEvent(
            new Event("submit", { bubbles: true, cancelable: true }),
          );
      });
    return {
      host,
      button,
      click,
      input,
      type,
      submit,
      close: () => {
        act(() => root.unmount());
        host.remove();
      },
    };
  }

  const REPO = "/home/example/app";

  async function preview(view: Awaited<ReturnType<typeof open>>) {
    await view.type(view.input("Repository path"), REPO);
    await view.type(view.input("Branch"), "main");
    await view.submit();
  }

  test("a pull with nothing new says what the container has not committed, not that both sides are the same", async () => {
    const note = "The container has 2 uncommitted changes in /workspace/app.";
    const { client } = fakeClient({
      previewUpdate: async (_container, request) => ({
        request,
        status: "unchanged",
        note,
      }),
    });
    const view = await open(client, "pull");
    await view.type(view.input("Repository folder in the container"), "app");
    await view.type(view.input("Branch"), "main");
    await view.type(view.input("Local repository path"), REPO);
    await view.submit();
    expect(view.host.textContent).toContain(note);
    expect(view.host.textContent).toContain("every commit is already here");
    expect(view.host.textContent).not.toContain("already the same");
    view.close();
  });

  test("a pull preview shows the diffs and puts what to look at first and plainly", async () => {
    const { client } = fakeClient({
      previewUpdate: async (_container, request) => {
        const base = readyPreview(request);
        if (base.change?.kind !== "repository") throw new Error("repository");
        return {
          ...base,
          change: {
            ...base.change,
            review: {
              entries: [
                {
                  path: ".github/workflows/ci.yml",
                  change: "added" as const,
                  old_mode: null,
                  new_mode: "100755",
                  flags: [
                    {
                      kind: "executable" as const,
                      label: "an executable file",
                    },
                    { kind: "auto" as const, label: "a CI workflow" },
                  ],
                  binary: false,
                  added: 1,
                  removed: 0,
                  diff: ["@@ -0,0 +1 @@", "+run: ./deploy.sh"],
                  note: "cut" as const,
                },
                {
                  path: "logo.png",
                  change: "modified" as const,
                  old_mode: "100644",
                  new_mode: "100644",
                  flags: [],
                  binary: true,
                  added: null,
                  removed: null,
                  diff: null,
                  note: "binary" as const,
                },
              ],
              total: 2,
              attention: ["Executable (new, or made executable): 1 file."],
            },
          },
        };
      },
    });
    const view = await open(client, "pull");
    await view.type(view.input("Repository folder in the container"), "app");
    await view.type(view.input("Branch"), "main");
    await view.type(view.input("Local repository path"), REPO);
    await view.submit();
    const text = view.host.textContent ?? "";
    expect(text).toContain("Look before you pull");
    expect(text.indexOf("Look before you pull")).toBeLessThan(
      text.indexOf("deploy.sh"),
    );
    expect(text).toContain("a CI workflow");
    expect(text).toContain("+run: ./deploy.sh");
    expect(text).toContain("The diff is cut here");
    expect(text).toContain("A binary file: no text diff.");
    view.close();
  });

  test("nothing is sent until the item is valid, and a preview never applies", async () => {
    const { client, calls } = fakeClient();
    const view = await open(client);
    await view.submit();
    expect(calls).toEqual([]);
    expect(view.host.textContent).toContain("Enter the full path");
    await preview(view);
    expect(calls.map((c) => c.verb)).toEqual(["previewUpdate"]);
    expect(view.host.textContent).toContain("2 commits");
    expect(view.host.textContent).toContain("src/app.ts");
    expect(view.button("Push these changes")).toBeDefined();
    view.close();
  });

  test("confirming applies with the preview's own values", async () => {
    const { client, calls } = fakeClient();
    const view = await open(client);
    await preview(view);
    await view.click("Push these changes");
    const apply = calls.find((c) => c.verb === "applyUpdate");
    expect(apply?.arg).toEqual({
      request: {
        direction: "push",
        item: { kind: "repository", path: REPO, branch: "main" },
      },
      expected: {
        old_commit: "1111111111111111111111111111111111111111",
        new_commit: "2222222222222222222222222222222222222222",
      },
    });
    expect(view.host.querySelector("[data-status='done']")?.textContent).toBe(
      "Done: /workspace/app.",
    );
    expect(view.button("Done")).toBeDefined();
    view.close();
  });

  test("when something moved, the service's sentence is shown and a fresh preview is offered", async () => {
    let previews = 0;
    const { client, calls } = fakeClient({
      previewUpdate: async (_container, request) => {
        previews++;
        return readyPreview(request);
      },
      applyUpdate: async (_container, request) => ({
        outcome: {
          request,
          status: "refused",
          reason: "The branch moved since the preview. Preview it again.",
        },
        historyRecorded: true,
      }),
    });
    const view = await open(client);
    await preview(view);
    await view.click("Push these changes");
    expect(
      view.host.querySelector("[data-status='refused']")?.textContent,
    ).toBe(
      "Not applied: The branch moved since the preview. Preview it again.",
    );
    await view.click("Preview again");
    expect(previews).toBe(2);
    expect(view.button("Push these changes")).toBeDefined();
    expect(calls).toEqual([]);
    view.close();
  });

  test("a refused or unchanged preview offers no confirmation", async () => {
    const { client } = fakeClient({
      previewUpdate: async (_container, request) => ({
        request,
        status: "refused",
        reason: "The container's branch is ahead: pull first.",
      }),
    });
    const view = await open(client);
    await preview(view);
    expect(view.host.querySelector("[role='alert']")?.textContent).toContain(
      "pull first",
    );
    expect(view.button("Push these changes")).toBeUndefined();
    expect(view.button("Preview again")).toBeDefined();
    view.close();
  });

  test("a failed call and an unrecorded history are said so", async () => {
    let fail = true;
    const { client } = fakeClient({
      previewUpdate: async (_container, request) => {
        if (fail) throw new Error("The container is not running.");
        return readyPreview(request);
      },
      applyUpdate: async (_container, request) => ({
        ...appliedUpdate(request),
        historyRecorded: false,
      }),
    });
    const view = await open(client);
    await preview(view);
    expect(view.host.textContent).toContain("The container is not running.");
    expect(view.input("Branch")?.disabled).toBe(false);
    fail = false;
    await view.submit();
    await view.click("Push these changes");
    expect(view.host.textContent).toContain("could not record this");
    view.close();
  });

  test("Change item returns to the form with what was typed", async () => {
    const view = await open(fakeClient().client);
    await preview(view);
    expect(view.input("Repository path")?.disabled).toBe(true);
    await view.click("Change item");
    expect(view.input("Repository path")?.value).toBe(REPO);
    expect(view.input("Repository path")?.disabled).toBe(false);
    view.close();
  });

  test("pull asks for the container's name and a local place, and sends the pull item", async () => {
    const { client, calls } = fakeClient();
    const view = await open(client, "pull");
    await view.type(view.input("Repository folder in the container"), "app");
    await view.type(view.input("Branch"), "main");
    await view.type(view.input("Local repository path"), REPO);
    await view.submit();
    expect(calls[0]).toEqual({
      verb: "previewUpdate",
      arg: {
        direction: "pull",
        item: { kind: "repository", folder: "app", branch: "main", path: REPO },
      },
    });
    expect(view.button("Pull these changes")).toBeDefined();
    view.close();
  });
}
