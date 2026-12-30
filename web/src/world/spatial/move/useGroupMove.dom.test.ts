import { expect, test } from "bun:test";

/*
 * Moving a selection: who goes is read before anything is sent, then each
 * agent has its own result.
 */
if (process.env.GROUP_MOVE_DOM !== "1") {
  test("a group move in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../../testing/reactDomPreload.ts", import.meta.url)
          .pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, GROUP_MOVE_DOM: "1" },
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
  }, 20_000);
} else {
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { moveModel } = await import("./moveModel.fixture");
  const { useGroupMove } = await import("./useGroupMove");
  type Input = Parameters<typeof useGroupMove>[0];
  type Outcome = Awaited<ReturnType<Input["send"]>>;

  const office = () =>
    moveModel({
      atlas: {
        desks: [
          { key: "d1", agents: ["writer"] },
          { key: "d2", agents: ["tester"] },
          { key: "d3", agents: ["critic"] },
          { key: "d4", shells: 1 },
        ],
      },
      borealis: { desks: [{ key: "d5", agents: ["pilot"] }] },
    });
  const moved = { status: "moved", tab_id: "t", workspace_id: "w" } as Outcome;

  const open = async (answers: (Outcome | Error | Promise<Outcome>)[]) => {
    const sent: unknown[] = [];
    const refused: string[] = [];
    let group!: ReturnType<typeof useGroupMove>;
    function Probe() {
      group = useGroupMove({
        model: office(),
        busy: false,
        send: async (command) => {
          const answer = answers[sent.push(command) - 1]!;
          if (answer instanceof Error) throw answer;
          return answer;
        },
        setMovingKey: () => undefined,
        refuse: (reason) => void refused.push(reason),
      });
      return group.dialog;
    }
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(Probe)));
    const button = (name: string) =>
      [...host.querySelectorAll("button")].find(
        ({ textContent }) => textContent === name,
      );
    return {
      sent,
      refused,
      host,
      button,
      rows: () =>
        [...host.querySelectorAll("li")].map(({ textContent }) => textContent),
      ask: (keys: string[], room: string) =>
        act(async () => void group.ask(keys, room)),
      press: (name: string) => act(async () => button(name)!.click()),
      close: async () => {
        await act(async () => root.unmount());
        host.remove();
      },
    };
  };
  const three = ["writer", "tester", "critic"];

  test("three agents are named first, nothing is sent before the press, and each has a result", async () => {
    const view = await open([moved, moved, moved]);
    await view.ask(three, "borealis");
    expect(view.rows()).toEqual(three);
    expect(view.sent).toEqual([]);
    expect(document.activeElement).toBe(
      view.button("Move 3 agents to borealis")!,
    );
    await view.press("Move 3 agents to borealis");
    expect(view.sent).toHaveLength(3);
    expect(view.rows()).toEqual(three.map((name) => `${name}Moved`));
    await view.press("Close");
    expect(view.host.querySelector('[role="dialog"]')).toBeNull();
    await view.close();
  });

  test("a lost answer is not called moved, and the rest are not tried", async () => {
    const view = await open([moved, new Error("connection lost"), moved]);
    await view.ask(three, "borealis");
    await view.press("Move 3 agents to borealis");
    expect(view.sent).toHaveLength(2);
    const [writer, tester, critic] = view.rows();
    expect(writer).toBe("writerMoved");
    expect(tester).toStartWith("testerMay not have moved");
    expect(critic).toStartWith("criticNot tried");
    await view.close();
  });

  test("leaving the view after the first move sends no other", async () => {
    const first = Promise.withResolvers<Outcome>();
    const view = await open([first.promise, moved, moved]);
    await view.ask(three, "borealis");
    await view.press("Move 3 agents to borealis");
    expect(view.sent).toHaveLength(1);
    await view.close();
    await act(async () => first.resolve(moved));
    expect(view.sent).toHaveLength(1);
  });

  test("Cancel and Escape send nothing; a set that can't go says why", async () => {
    const view = await open([]);
    await view.ask(three, "borealis");
    await view.press("Cancel");
    await view.ask(three, "borealis");
    await act(async () => {
      view.host
        .querySelector('[role="dialog"]')!
        .dispatchEvent(
          new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        );
    });
    expect(view.host.querySelector('[role="dialog"]')).toBeNull();
    await view.ask(["pilot"], "borealis");
    expect(view.refused).toEqual(["It is already in borealis"]);
    expect(view.sent).toEqual([]);
    await view.close();
  });
}
