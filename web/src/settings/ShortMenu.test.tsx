import { expect, mock, test } from "bun:test";

if (process.env.SHORT_MENU_DOM !== "1") {
  test("the Menu's groups run in an isolated DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, SHORT_MENU_DOM: "1" },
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
    // Every case below ran in the child.
    expect(`${out}\n${err}`).toMatch(/\b3 pass\b/);
  }, 15_000);
} else {
  Object.defineProperty(globalThis, "HTMLButtonElement", {
    value: (window as unknown as Record<string, unknown>).HTMLButtonElement,
    configurable: true,
  });
  const { act } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { ShortMenu } = await import("./ShortMenu");

  const handlers = () => ({
    onSettings: mock<(target: string | null) => void>(() => {}),
    onFind: mock(() => {}),
    onAgentProfiles: mock(() => {}),
    onFocus: mock(() => {}),
    onZen: mock(() => {}),
    onUpdate: mock(() => {}),
    onDiscord: mock(() => {}),
    onDiscussions: mock(() => {}),
    onLogOut: mock(() => {}),
  });
  const render = async (
    props: Partial<Parameters<typeof ShortMenu>[0]> & { mobile: boolean },
  ) => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const on = handlers();
    await act(async () =>
      root.render(
        <ShortMenu
          zenMode={false}
          zenAvailable
          updateLabel={null}
          updateDisabled={false}
          updateNote={null}
          signedIn
          loggingOut={false}
          logoutError=""
          {...on}
          {...props}
        />,
      ),
    );
    // Each group's title and its rows' names, in the order shown.
    const groups = () =>
      Array.from(host.querySelectorAll(".config-menu-group"), (group) => [
        group.querySelector(".config-menu-group-title")?.textContent,
        ...Array.from(
          group.querySelectorAll("strong"),
          (row) => row.textContent,
        ),
      ]);
    const row = (name: string) =>
      Array.from(host.querySelectorAll("button")).find(
        (button) => button.querySelector("strong")?.textContent === name,
      )!;
    return {
      host,
      on,
      groups,
      row,
      async unmount() {
        await act(async () => root.unmount());
        host.remove();
      },
    };
  };

  const ORDER = [
    ["Agents and rooms", "Find or act", "Agent profiles"],
    ["Views", "Zen mode", "Focus", "Chimes"],
    [
      "Integrations and Settings",
      "Settings",
      "Integrations",
      "Add a device",
      "Log out",
    ],
    [
      "Help and community",
      "Help",
      "Tell us on Discord",
      "Tell us in Discussions",
    ],
  ];

  test("the Menu groups its rows by what people do, the same on desktop and phone (#1998)", async () => {
    for (const mobile of [false, true]) {
      const menu = await render({ mobile });
      try {
        expect(menu.groups()).toEqual(ORDER);
        // Each group is labelled by its own title.
        for (const group of menu.host.querySelectorAll(".config-menu-group"))
          expect(
            document.getElementById(group.getAttribute("aria-labelledby")!)
              ?.textContent,
          ).toBe(group.querySelector(".config-menu-group-title")?.textContent);
      } finally {
        await menu.unmount();
      }
    }
  });

  test("every row reaches its place: Integrations, Help, the Discord first and Discussions second", async () => {
    const menu = await render({ mobile: false });
    try {
      await act(async () => menu.row("Integrations").click());
      expect(menu.on.onSettings).toHaveBeenLastCalledWith("integrations.all");
      await act(async () => menu.row("Add a device").click());
      expect(menu.on.onSettings).toHaveBeenLastCalledWith("system.add-device");
      await act(async () => menu.row("Settings").click());
      expect(menu.on.onSettings).toHaveBeenLastCalledWith(null);
      await act(async () => menu.row("Help").click());
      expect(menu.on.onSettings).toHaveBeenLastCalledWith("help");
      await act(async () => menu.row("Agent profiles").click());
      expect(menu.on.onAgentProfiles).toHaveBeenCalledTimes(1);
      await act(async () => menu.row("Tell us on Discord").click());
      expect(menu.on.onDiscord).toHaveBeenCalledTimes(1);
      await act(async () => menu.row("Tell us in Discussions").click());
      expect(menu.on.onDiscussions).toHaveBeenCalledTimes(1);
      await act(async () => menu.row("Find or act").click());
      expect(menu.on.onFind).toHaveBeenCalledTimes(1);
    } finally {
      await menu.unmount();
    }
  });

  test("an update leads the Menu; rows a World lacks leave their group", async () => {
    const menu = await render({
      mobile: false,
      updateLabel: "Update to 9.9.9",
      zenAvailable: false,
      signedIn: false,
      onAgentProfiles: undefined,
    });
    try {
      expect(
        menu.host.querySelector(".config-short-menu > :first-child strong")
          ?.textContent,
      ).toBe("Update to 9.9.9");
      expect(menu.groups()).toEqual([
        ["Agents and rooms", "Find or act"],
        ["Views", "Focus", "Chimes"],
        ["Integrations and Settings", "Settings", "Integrations"],
        ORDER[3],
      ]);
    } finally {
      await menu.unmount();
    }
  });
}
