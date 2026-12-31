import { expect, test } from "bun:test";

if (process.env.TOWN_BUILDINGS_DOM !== "1") {
  test("the Buildings ring's places in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, TOWN_BUILDINGS_DOM: "1" },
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
  }, 30_000);
} else {
  const browser = globalThis.window as unknown as typeof globalThis;
  for (const [key, value] of Object.entries({
    HTMLButtonElement: browser.HTMLButtonElement,
    CustomEvent: browser.CustomEvent,
    MouseEvent: browser.MouseEvent,
    location: browser.location,
    history: browser.history,
    localStorage: browser.localStorage,
    getComputedStyle: browser.getComputedStyle.bind(browser),
    requestAnimationFrame: browser.requestAnimationFrame.bind(browser),
    cancelAnimationFrame: browser.cancelAnimationFrame.bind(browser),
  }))
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true,
    });
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { bridge } = await import("../../api");
  // The service is never reached.
  bridge.call = (async () => {
    throw new Error("no service in this test");
  }) as typeof bridge.call;
  const { fixtureApartmentsClient } = await import(
    "../testing/apartmentsFixture"
  );
  const { setApartmentsClient } = await import(
    "../places/apartments/useApartments"
  );
  setApartmentsClient(fixtureApartmentsClient(Date.now()));
  const { WORLD_APARTMENTS_EVENT } = await import(
    "../places/apartments/apartmentsStore"
  );
  const { layoutTown } = await import("./townLayout");
  const { TOWN_SHAPES } = await import("./townShape");
  const { townObservatoryLot } = await import("./townObservatoryLot");
  const { TownObservatory } = await import("./TownObservatory");
  const { TownApartments } = await import("./TownApartments");
  const { TownInPlaceContext, TownInPlaceController } = await import(
    "./TownInPlaceLayer"
  );
  const { TownPlaces } = await import("./townPlaces");
  const { TownPlacesContext } = await import("./useTownPlace");
  const { townCenterBuildings } = await import(
    "../spatial/center/centerBuildings"
  );

  const town = (shape: (typeof TOWN_SHAPES)[keyof typeof TOWN_SHAPES]) =>
    layoutTown(
      {
        hosts: [{ key: "a", displayOrder: 0 }],
        rooms: [{ key: "a/0", hostKey: "a", order: 0, deskKeys: ["a/0/0"] }],
      },
      shape,
    ).layout;

  test("a phone's observatory opens in place from its sign and the Buildings ring", async () => {
    const layout = town(TOWN_SHAPES.phone);
    // A phone stands the observatory as a building, as a wide town does (#1351).
    const lot = townObservatoryLot(layout);
    expect(lot.x).toBeGreaterThan(layout.center.x + layout.center.w);
    const entered: string[] = [];
    const controller = new TownInPlaceController({ current: null });
    const enter = controller.enter.bind(controller);
    controller.enter = (key, entry) => {
      entered.push(`${key}:${entry.from}`);
      return enter(key, entry);
    };
    let opened = 0;
    const onApartments = () => {
      opened += 1;
    };
    window.addEventListener(WORLD_APARTMENTS_EVENT, onApartments);
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const places = new TownPlaces();
    await act(async () =>
      root.render(
        createElement(
          TownPlacesContext.Provider,
          { value: places },
          createElement(
            TownInPlaceContext.Provider,
            { value: controller },
            createElement(TownObservatory, {
              layout,
              agents: new Map(),
              rooms: new Map(),
            }),
            createElement(TownApartments, { layout }),
          ),
        ),
      ),
    );
    const ring = townCenterBuildings(places);
    expect(ring.map((action) => action.id)).toEqual([
      "apartments",
      "observatory",
    ]);
    // The ring's entry and the building's sign open the same place.
    ring.find((action) => action.id === "observatory")!.run();
    host.querySelector<HTMLButtonElement>(".town-observatory-sign")!.click();
    expect(entered).toEqual(["observatory:ring", "observatory:sign"]);
    expect(controller.state.open?.place.name).toBe("Observatory");
    // With Town's in-place layer, the ring opens Apartments in place too
    // (#1608), not the Apartments window.
    await act(async () =>
      ring.find((action) => action.id === "apartments")!.run(),
    );
    expect(entered).toEqual([
      "observatory:ring",
      "observatory:sign",
      "apartments:ring",
    ]);
    expect(controller.state.open?.place.name).toBe("Apartments");
    expect(opened).toBe(0);
    window.removeEventListener(WORLD_APARTMENTS_EVENT, onApartments);
    await act(async () => root.unmount());
    host.remove();
  });

  test("Apartments' sign says still reading while World's first census reads, then its count", async () => {
    const layout = town(TOWN_SHAPES.phone);
    const sign = async () => {
      const host = document.createElement("div");
      document.body.append(host);
      const root = createRoot(host);
      await act(async () =>
        root.render(
          createElement(
            TownPlacesContext.Provider,
            { value: new TownPlaces() },
            createElement(TownApartments, { layout }),
          ),
        ),
      );
      const button = host.querySelector<HTMLButtonElement>(
        ".town-apartments-sign",
      )!;
      const shown = {
        text: button.querySelector(".town-apartments-count")!.textContent,
        label: button.getAttribute("aria-label"),
        reading: button.hasAttribute("data-reading"),
      };
      await act(async () => root.unmount());
      host.remove();
      return shown;
    };
    setApartmentsClient(
      fixtureApartmentsClient(Date.now(), [], [], { reading: true }),
    );
    expect(await sign()).toEqual({
      text: "Still reading…",
      label: "Apartments: still reading past agents. Open Apartments",
      reading: true,
    });
    setApartmentsClient(fixtureApartmentsClient(Date.now()));
    expect(await sign()).toMatchObject({
      text: "6 residents",
      reading: false,
    });
  });
}
