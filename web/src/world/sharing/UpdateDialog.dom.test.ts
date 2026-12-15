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
              commits: 1,
              intermediate: [],
              intermediate_total: 0,
              attention: ["Executable (new, or made executable): 1 file."],
              confirm: [],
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

  /** A pull preview whose review flags one file and lists one changed only in between. */
  const flaggedPull = (
    request: Parameters<typeof readyPreview>[0],
    commit = "2222222222222222222222222222222222222222",
  ) => {
    const base = readyPreview(request);
    if (base.change?.kind !== "repository") throw new Error("repository");
    return {
      ...base,
      expected: { ...base.expected, new_commit: commit },
      change: {
        ...base.change,
        review: {
          entries: [
            {
              path: ".vscode/tasks.json",
              change: "modified" as const,
              old_mode: "100644",
              new_mode: "100644",
              flags: [
                {
                  kind: "auto" as const,
                  label:
                    "editor or container settings the tool applies by itself",
                },
              ],
              binary: false,
              added: 1,
              removed: 1,
              diff: ["@@ -1 +1 @@", "-a", "+b"],
              note: null,
            },
          ],
          total: 1,
          commits: 3,
          intermediate: [
            {
              path: ".githooks/pre-commit",
              flags: [{ kind: "auto" as const, label: "a git hook" }],
            },
          ],
          intermediate_total: 1,
          attention: [
            "Changed only by commits in between, not in the end result: 1 flagged file.",
          ],
          confirm: [
            "1 changed file is flagged above.",
            "1 flagged file is changed only by commits in between, so the end result doesn't show it.",
          ],
        },
      },
    };
  };

  async function previewPull(view: Awaited<ReturnType<typeof open>>) {
    await view.type(view.input("Repository folder in the container"), "app");
    await view.type(view.input("Branch"), "main");
    await view.type(view.input("Local repository path"), REPO);
    await view.submit();
  }

  const acknowledgment = (view: Awaited<ReturnType<typeof open>>) =>
    view.host.querySelector<HTMLInputElement>(
      "[aria-label='Before you pull'] input[type='checkbox']",
    );

  test("a flagged pull waits for an acknowledgment, then one confirmation sends one apply; a new preview asks again", async () => {
    let previews = 0;
    const { client, calls } = fakeClient({
      previewUpdate: async (_container, request) => {
        previews += 1;
        return flaggedPull(
          request,
          previews === 1
            ? "2222222222222222222222222222222222222222"
            : "3333333333333333333333333333333333333333",
        );
      },
      applyUpdate: async (_container, request, expected) => {
        calls.push({ verb: "applyUpdate", arg: { request, expected } });
        return {
          outcome: {
            request,
            status: "refused",
            reason: "Moved; preview again.",
          },
          historyRecorded: true,
        };
      },
    });
    const view = await open(client, "pull");
    await previewPull(view);
    // The coverage is said before the import: net change, what lies between.
    const text = view.host.textContent ?? "";
    expect(text).toContain("net change over 3 commits");
    expect(text).toContain(".githooks/pre-commit (a git hook)");
    expect(text).toContain(
      "1 flagged file is changed only by commits in between",
    );
    expect(view.button("Pull these changes")?.disabled).toBe(true);
    await view.click("Pull these changes");
    expect(calls.filter((c) => c.verb === "applyUpdate")).toEqual([]);
    await act(async () => {
      acknowledgment(view)?.click();
    });
    expect(view.button("Pull these changes")?.disabled).toBe(false);
    await view.click("Pull these changes");
    expect(calls.filter((c) => c.verb === "applyUpdate")).toHaveLength(1);
    // The apply was refused; the fresh preview starts unacknowledged.
    await view.click("Preview again");
    expect(previews).toBe(2);
    expect(acknowledgment(view)?.checked).toBe(false);
    expect(view.button("Pull these changes")?.disabled).toBe(true);
    view.close();
  });

  test("a pull with nothing flagged and a whole review needs no acknowledgment", async () => {
    const { client } = fakeClient({
      previewUpdate: async (_container, request) => {
        const flagged = flaggedPull(request);
        return {
          ...flagged,
          change: {
            ...flagged.change,
            review: {
              ...flagged.change.review,
              entries: [],
              total: 0,
              commits: 1,
              intermediate: [],
              intermediate_total: 0,
              attention: [],
              confirm: [],
            },
          },
        };
      },
    });
    const view = await open(client, "pull");
    await previewPull(view);
    expect(acknowledgment(view)).toBeNull();
    expect(view.button("Pull these changes")?.disabled).toBe(false);
    view.close();
  });

  test("a refused push preview shows only its reason: no changed line, even after a valid preview", async () => {
    const marker = ["xo", "xb-", "1234567890-abcdefghij"].join("");
    let previews = 0;
    const { client } = fakeClient({
      previewUpdate: async (_container, request) => {
        previews += 1;
        const change = {
          kind: "file" as const,
          sizeBefore: 4,
          sizeAfter: 30,
          differs: true,
          text: {
            added: 1,
            removed: 0,
            lines: [previews === 1 ? "+ fine" : `+ slack: ${marker}`],
            truncated: false,
            tooLarge: false,
          },
        };
        return previews === 1
          ? { ...readyPreview(request), change }
          : {
              request,
              status: "refused" as const,
              reason:
                "World found what looks like a secret, so this wasn't pushed: /home/example/plan.md: Slack token.",
              // Even a reply that carried change data shows none of it.
              change,
            };
      },
    });
    const view = await open(client);
    await preview(view);
    expect(view.host.textContent).toContain("+ fine");
    await view.click("Change item");
    await view.submit();
    expect(previews).toBe(2);
    expect(view.host.textContent).toContain("Slack token");
    expect(view.host.textContent).not.toContain(marker);
    expect(view.host.innerHTML).not.toContain(marker);
    view.close();
  });
}
