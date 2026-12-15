import { expect, test } from "bun:test";

if (process.env.SHARE_TASKS_DOM !== "1") {
  test("share task list in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, SHARE_TASKS_DOM: "1" },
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
  const { ShareTaskListView } = await import("./ShareTaskList");
  const { me, other, published, task } = await import("./shareTask.fixture");
  type Commands = Parameters<typeof ShareTaskListView>[0]["commands"];

  type Call = { verb: string; args: unknown[] };

  /** Commands that record what the list sent and answer from `answers`. */
  function fakeCommands(answers: Partial<Record<string, string | null>> = {}) {
    const calls: Call[] = [];
    const answer = (verb: string) => answers[verb] ?? null;
    const commands: Commands = {
      create: async (...args) => {
        calls.push({ verb: "create", args });
        return answer("create");
      },
      offer: async (...args) => {
        calls.push({ verb: "offer", args });
        return answer("offer");
      },
      change: async (target, row, field) => {
        calls.push({ verb: field, args: [target, row.id, row.revision] });
        return answer(field);
      },
    };
    return { commands, calls };
  }

  async function show(
    props: Partial<Parameters<typeof ShareTaskListView>[0]> & {
      commands: Commands;
    },
  ) {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    const draw = (patch: Partial<typeof props> = {}) =>
      act(async () => {
        root.render(
          h(ShareTaskListView, {
            published: published([task("t-aaaa1111")]),
            connectionId: "box",
            pending: new Map(),
            ...props,
            ...patch,
          }),
        );
      });
    await draw();
    const button = (label: string) =>
      [...document.body.querySelectorAll("button")].find(
        (b) =>
          b.getAttribute("aria-label") === label || b.textContent === label,
      );
    const click = (label: string) =>
      act(async () => {
        button(label)?.click();
      });
    const choose = async (select: HTMLSelectElement | null, value: string) => {
      const setter = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(select),
        "value",
      )?.set;
      await act(async () => {
        setter?.call(select, value);
        select?.dispatchEvent(new Event("change", { bubbles: true }));
      });
    };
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
    return {
      host,
      /** World publishes again while what is open stays open. */
      rerender: draw,
      button,
      click,
      choose,
      type,
      q: (selector: string) => host.querySelector<HTMLElement>(selector),
      close: () => {
        act(() => root.unmount());
        host.remove();
      },
    };
  }

  test("an owner is offered Offer and Remove; a teammate only Help", async () => {
    const { commands } = fakeCommands();
    const list = published([
      task("t-aaaa1111"),
      task("t-bbbb2222", { owner: other }),
    ]);
    const view = await show({ commands, published: list });
    const rows = view.host.querySelectorAll("li");
    expect(rows[0]?.textContent).toContain("Remove");
    expect(rows[0]?.textContent).not.toContain("Help");
    expect(rows[1]?.textContent).toContain("Help");
    expect(rows[1]?.textContent).not.toContain("Remove");
    view.close();
  });

  test("Offer needs a recipient the share already names, and says why when there is none", async () => {
    const { commands, calls } = fakeCommands();
    const alone = await show({ commands });
    expect(alone.host.textContent).toContain(
      "no one else appears in this share",
    );
    expect(alone.q("select")).toBeNull();
    alone.close();
    const list = published([task("t-aaaa1111", { helpers: [other] })]);
    const view = await show({ commands, published: list });
    expect(view.button("Offer")?.hasAttribute("disabled")).toBe(true);
    await view.choose(view.q("select") as HTMLSelectElement, other.world);
    await view.click("Offer");
    expect(calls).toEqual([
      {
        verb: "offer",
        args: [
          { connection_id: "box", generation: 4 },
          expect.objectContaining({ id: "t-aaaa1111", revision: 3 }),
          other,
        ],
      },
    ]);
    view.close();
  });

  test("a first handover can go to a person the share names, though no task does", async () => {
    const { commands, calls } = fakeCommands();
    const view = await show({
      commands,
      published: published([task("t-aaaa1111")]),
      members: [other],
    });
    await view.choose(view.q("select") as HTMLSelectElement, other.world);
    await view.click("Offer");
    expect(calls.map((c) => c.verb)).toEqual(["offer"]);
    view.close();
  });

  test("a handover offered to you can be accepted or declined; withdrawing is the owner's", async () => {
    const { commands, calls } = fakeCommands();
    const view = await show({
      commands,
      published: published([
        task("t-aaaa1111", { owner: other, offer: { to: me, at: 1 } }),
        task("t-bbbb2222", { offer: { to: other, at: 1 } }),
      ]),
    });
    await view.click("Accept “Task t-aaaa1111”");
    await view.click("Decline “Task t-aaaa1111”");
    await view.click("Withdraw offer “Task t-bbbb2222”");
    expect(calls.map((c) => [c.verb, c.args[1], c.args[2]])).toEqual([
      ["accept", "t-aaaa1111", 3],
      ["decline", "t-aaaa1111", 3],
      ["withdraw", "t-bbbb2222", 3],
    ]);
    view.close();
  });

  test("Remove asks first and sends nothing on Cancel", async () => {
    const { commands, calls } = fakeCommands();
    const view = await show({ commands });
    await view.click("Remove “Task t-aaaa1111”");
    expect(
      document.body.querySelector('[role="dialog"]')?.textContent,
    ).toContain("branch and worktree stay");
    await view.click("Cancel");
    expect(calls).toEqual([]);
    await view.click("Remove “Task t-aaaa1111”");
    await act(async () => {
      [
        ...document.body.querySelectorAll<HTMLButtonElement>(
          '[role="dialog"] button',
        ),
      ]
        .find((b) => b.textContent === "Remove")
        ?.click();
    });
    expect(calls.map((c) => c.verb)).toEqual(["remove"]);
    view.close();
  });

  test("a Remove confirmed after the container restarted, or the task went, goes nowhere", async () => {
    const { commands, calls } = fakeCommands();
    const view = await show({ commands });
    const confirm = () =>
      act(async () => {
        [
          ...document.body.querySelectorAll<HTMLButtonElement>(
            '[role="dialog"] button',
          ),
        ]
          .find((b) => b.textContent === "Remove")
          ?.click();
      });
    const restarted = published([task("t-aaaa1111")]);
    restarted.hosts[0]!.generation = 5;
    await view.click("Remove “Task t-aaaa1111”");
    await view.rerender({ published: restarted });
    await confirm();
    expect(calls).toEqual([]);
    expect(view.host.querySelector('[role="alert"]')?.textContent).toContain(
      "Nothing was removed",
    );
    // Chosen again on the restarted container, it goes there.
    await view.click("Remove “Task t-aaaa1111”");
    await confirm();
    expect(calls.map(({ verb, args }) => [verb, args[0]])).toEqual([
      ["remove", { connection_id: "box", generation: 5 }],
    ]);
    // A task that went since is not removed from either.
    calls.length = 0;
    await view.click("Remove “Task t-aaaa1111”");
    const other = published([task("t-bbbb2222")]);
    other.hosts[0]!.generation = 5;
    await view.rerender({ published: other });
    await confirm();
    expect(calls).toEqual([]);
    view.close();
  });

  test("the service's refusal is shown as it worded it", async () => {
    const { commands } = fakeCommands({
      help: "This task changed since you looked; look again.",
    });
    const view = await show({
      commands,
      published: published([task("t-aaaa1111", { owner: other })]),
    });
    await view.click("Help “Task t-aaaa1111”");
    expect(view.q("[role='alert']")?.textContent).toBe(
      "This task changed since you looked; look again.",
    );
    view.close();
  });

  test("a change in flight shows its words and locks that task", async () => {
    const { commands } = fakeCommands();
    const view = await show({
      commands,
      published: published([task("t-aaaa1111", { owner: other })]),
      pending: new Map([[JSON.stringify(["box", "t-aaaa1111"]), "Joining…"]]),
    });
    expect(view.host.textContent).toContain("Joining…");
    expect(
      view.button("Help “Task t-aaaa1111”")?.hasAttribute("disabled"),
    ).toBe(true);
    view.close();
  });

  test("a list that is not ready shows no actions and no New task", async () => {
    const { commands } = fakeCommands();
    const view = await show({
      commands,
      published: published([task("t-aaaa1111")], "unavailable"),
    });
    expect(view.host.textContent).toContain("The container is busy.");
    expect(view.button("New task…")).toBeUndefined();
    expect(view.button("Remove “Task t-aaaa1111”")).toBeUndefined();
    view.close();
  });

  test("New task checks the fields, sends the task and closes; a refusal keeps what was typed", async () => {
    const { commands, calls } = fakeCommands();
    const view = await show({ commands });
    await view.click("New task…");
    await view.click("Create task");
    expect(calls).toEqual([]);
    expect(view.host.textContent).toContain("Give the task a title");
    await view.type(view.q("input[aria-label='Task title']"), "Fix login");
    await view.type(view.q("input[aria-label='Repository folder']"), "app");
    await view.click("Create task");
    expect(calls).toEqual([
      {
        verb: "create",
        args: [
          { connection_id: "box", generation: 4 },
          { title: "Fix login", body: "", repository: "app" },
        ],
      },
    ]);
    expect(view.q("form")).toBeNull();
    view.close();

    const refusing = fakeCommands({
      create: "The repository is not in the container.",
    });
    const again = await show({ commands: refusing.commands });
    await again.click("New task…");
    await again.type(again.q("input[aria-label='Task title']"), "Fix login");
    await again.type(again.q("input[aria-label='Repository folder']"), "app");
    await again.click("Create task");
    expect(again.host.textContent).toContain(
      "The repository is not in the container.",
    );
    expect(
      (again.q("input[aria-label='Task title']") as HTMLInputElement).value,
    ).toBe("Fix login");
    again.close();
  });
}
