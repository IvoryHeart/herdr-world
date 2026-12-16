import { expect, test } from "bun:test";

if (process.env.COPY_IN_DOM !== "1") {
  test("copy-in dialog in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, COPY_IN_DOM: "1" },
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
  const { CopyInDialog } = await import("./CopyInDialog");
  const { fakeClient, running } = await import("./sharing.fixture");
  type Client = ReturnType<typeof fakeClient>["client"];

  async function open(client: Client, onClose = () => {}) {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => {
      root.render(h(CopyInDialog, { container: running, client, onClose }));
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
  const FILE = "/home/example/notes.txt";

  async function addBoth(view: Awaited<ReturnType<typeof open>>) {
    await view.click("Add repository");
    await view.type(view.input("Repository path"), REPO);
    await view.type(view.input("Branch"), "main");
    await view.click("Add file");
    await view.type(view.input("File path"), FILE);
  }

  test("states the copy-once, secret-scan and history notes; nothing to send yet", async () => {
    const { client, calls } = fakeClient();
    const view = await open(client);
    const text = view.host.textContent ?? "";
    expect(text).toContain("copied once");
    expect(text).toContain(
      "checked for secrets first; an item with one is not copied",
    );
    expect(text).toContain("older history stays on this computer");
    expect(view.button("Copy in")?.hasAttribute("disabled")).toBe(true);
    await view.submit();
    expect(calls).toEqual([]);
    view.close();
  });

  test("items are added, checked as typed, removed, and capped at 20", async () => {
    const view = await open(fakeClient().client);
    await view.click("Add repository");
    await view.type(view.input("Repository path"), "app");
    expect(view.host.querySelector('[role="alert"]')?.textContent).toContain(
      "starting with /",
    );
    await view.type(view.input("Repository path"), REPO);
    expect(view.host.querySelector('[role="alert"]')).toBeNull();
    await view.click("Add file");
    expect(view.host.querySelectorAll("li")).toHaveLength(2);
    await act(async () => {
      view.host
        .querySelector<HTMLButtonElement>('button[aria-label^="Remove file"]')
        ?.click();
    });
    expect(view.host.querySelectorAll("li")).toHaveLength(1);
    for (let i = 0; i < 19; i++) await view.click("Add file");
    expect(view.host.querySelectorAll("li")).toHaveLength(20);
    expect(view.button("Add file")?.hasAttribute("disabled")).toBe(true);
    expect(view.host.textContent).toContain("at most 20 items");
    view.close();
  });

  test("blank fields send nothing and name what is missing", async () => {
    const { client, calls } = fakeClient();
    const view = await open(client);
    await view.click("Add repository");
    await view.submit();
    expect(calls).toEqual([]);
    expect(view.host.textContent).toContain("Enter the full path");
    expect(view.host.textContent).toContain("Name the branch.");
    view.close();
  });

  test("submit sends the items and shows each result as the service worded it", async () => {
    const { client, calls } = fakeClient({
      copyIn: async (_container, items) => ({
        container: running.name,
        historyRecorded: true,
        results: [
          {
            item: items[0] as never,
            status: "copied",
            destination: "/workspace/app",
          },
          {
            item: items[1] as never,
            status: "refused",
            reason: "notes.txt holds a private key.",
          },
        ],
      }),
    });
    const view = await open(client);
    await addBoth(view);
    await view.submit();
    const lines = [...view.host.querySelectorAll("[data-status]")];
    expect(lines.map((l) => l.textContent)).toEqual([
      "Copied to /workspace/app.",
      "Not copied: notes.txt holds a private key.",
    ]);
    view.close();
    expect(calls).toEqual([]);
  });

  test("the request carries the items in order", async () => {
    const { client, calls } = fakeClient();
    const view = await open(client);
    await addBoth(view);
    await view.submit();
    expect(calls.filter((c) => c.verb === "copyIn")).toEqual([
      {
        verb: "copyIn",
        arg: [
          { kind: "repository", path: REPO, branch: "main" },
          { kind: "file", path: FILE },
        ],
      },
    ]);
    expect(view.button("Done")).toBeDefined();
    view.close();
  });

  test("a retry sends only the items that were refused or failed, after edits", async () => {
    const sent: unknown[][] = [];
    let round = 0;
    const { client } = fakeClient({
      copyIn: async (_container, items) => {
        sent.push(items);
        round++;
        return {
          container: running.name,
          historyRecorded: true,
          results: items.map((item, index) =>
            round === 1 && index === 1
              ? { item, status: "failed", reason: "The copy did not finish." }
              : { item, status: "copied", destination: "/workspace/x" },
          ),
        };
      },
    });
    const view = await open(client);
    await addBoth(view);
    await view.submit();
    expect(view.host.querySelector("[data-status='failed']")?.textContent).toBe(
      "Failed: The copy did not finish.",
    );
    expect(view.input("Repository path")?.disabled).toBe(true);
    expect(view.button("Retry 1 item")).toBeDefined();
    await view.type(view.input("File path"), "/home/example/other.txt");
    expect(view.host.querySelector("[data-status='failed']")).toBeNull();
    await view.submit();
    expect(sent).toEqual([
      [
        { kind: "repository", path: REPO, branch: "main" },
        { kind: "file", path: FILE },
      ],
      [{ kind: "file", path: "/home/example/other.txt" }],
    ]);
    expect(view.host.querySelectorAll("[data-status='copied']")).toHaveLength(
      2,
    );
    view.close();
  });

  test("a failed call is shown as the service worded it and the person can try again", async () => {
    let attempts = 0;
    const { client } = fakeClient({
      copyIn: async () => {
        attempts++;
        throw new Error("The container is not running.");
      },
    });
    const view = await open(client);
    await view.click("Add file");
    await view.type(view.input("File path"), FILE);
    await view.submit();
    expect(view.host.querySelector('form > [role="alert"]')?.textContent).toBe(
      "The container is not running.",
    );
    await view.submit();
    expect(attempts).toBe(2);
    view.close();
  });

  test("an unrecorded history is said so", async () => {
    const { client } = fakeClient({
      copyIn: async (container, items) => ({
        container: container.name,
        historyRecorded: false,
        results: items.map((item) => ({ item, status: "copied" })),
      }),
    });
    const view = await open(client);
    await view.click("Add file");
    await view.type(view.input("File path"), FILE);
    await view.submit();
    expect(view.host.textContent).toContain("could not record this copy");
    view.close();
  });
}
