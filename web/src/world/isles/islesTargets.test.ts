import { describe, expect, test } from "bun:test";
import { PerspectiveCamera, Ray, Vector3 } from "three";
import { sceneOf } from "../testing/isles-scale/islesSceneFixture";
import { placeFigures } from "./islesActors";
import { applyIslesPose, ISLES_FOV } from "./islesCamera";
import {
  ISLES_LABEL_CAP,
  type IslesLabelFit,
  type IslesLabelSpot,
  islesTargetReads,
  islesVisibleLabels,
} from "./islesLabels";
import { deskSpot, islesBeaches, shoreWobble } from "./islesPlaces";
import { islesShapePick } from "./islesSight";
import { type IslesAgent, islesPublishedCounts } from "./islesModel";
import { islesHarbour } from "./islesHarbour";
import { shipyardLane } from "./islesHarbour.fixture";
import type { Quest } from "../agentQuests";
import type { OfficeAgent } from "../officeProjectionTypes";
import {
  CALM_PINS,
  islesPinMark,
  islesWork,
  islesWorkOf,
  type IslesTarget,
  islesDeliveryTargets,
  islesPick,
  islesSeatsAt,
  islesStopTargets,
  islesTargets,
} from "./islesTargets";
import { islesPreviewPose } from "./islesPreviewView";
import { islesYard } from "./islesYard";

/*
 * What the World view lets you reach (design D2, D11): the targets every
 * label, the list tree, keys, Next and One search read, in keyboard order
 * with their state in their names, and which labels show.
 */

function targetsOf(
  machines: Parameters<typeof sceneOf>[0],
  shown: (key: string) => boolean = () => true,
  seat?: Parameters<typeof islesTargets>[0]["seat"],
) {
  const { scene, office, layout } = sceneOf(machines);
  const beaches = islesBeaches(layout, scene.bridges);
  const byKey = new Map(layout.islands.map((island) => [island.key, island]));
  const figures = placeFigures(scene.agents, byKey, beaches, scene.plots);
  return islesTargets({
    layout,
    scene,
    office,
    beaches,
    figures,
    shown: (island) => island.home || shown(island.key),
    seat,
  });
}

describe("targets", () => {
  test("an island's line reads World's published figures: its hosts' working counts and its Needs you entries, never the reception queue (O-1)", () => {
    const machines = [
      {
        name: "home",
        rooms: [
          ["working", "working"],
          ["done", "idle"],
        ],
      },
      { name: "far", rooms: [["working", "done", "done"]] },
    ];
    const first = sceneOf(machines);
    const far = first.connections[1]!.connectionId;
    const published = islesPublishedCounts(first.world.hosts, {
      byConnection: { [far]: { asks: 1, blocked: 1 } },
    });
    const { scene, office, layout } = sceneOf(machines, { published });
    const beaches = islesBeaches(layout, scene.bridges);
    const byKey = new Map(layout.islands.map((island) => [island.key, island]));
    const targets = islesTargets({
      layout,
      scene,
      office,
      beaches,
      figures: placeFigures(scene.agents, byKey, beaches, scene.plots),
      shown: () => true,
    });
    const line = (home: boolean) =>
      targets.find(
        (target) =>
          target.kind === "island" &&
          layout.islands.find((one) => one.key === target.island)?.home ===
            home,
      )!.line!;
    const working = (id: string) =>
      first.world.hosts.find((host) => host.connection.connectionId === id)!
        .coverage.status.working;
    expect(line(true)).toMatchObject({
      busy: working(first.connections[0]!.connectionId),
      needs: 0,
    });
    // Two finished agents wait at its reception; World's Needs you has two
    // entries for it, and the line says so.
    expect(line(false)).toMatchObject({ busy: working(far), needs: 2 });
    expect(working(far)).toBe(1);
  });

  test("place names outrank house names at island distance, and an island's name stands on its front beach", () => {
    const targets = targetsOf([
      { name: "home", rooms: [["working"], ["idle"]] },
    ]);
    const place = targets.find((target) => target.kind === "place")!;
    const house = targets.find((target) => target.kind === "house")!;
    expect(place.priority).toBeLessThan(house.priority);
    const { layout } = sceneOf([{ name: "home", rooms: [["working"]] }]);
    const island = layout.islands[0]!;
    const named = targetsOf([{ name: "home", rooms: [["working"]] }]).find(
      (target) => target.kind === "island",
    )!;
    // Toward the camera's start (+z), clear of the plot at the middle.
    expect(named.z - island.z).toBeGreaterThan(island.radius * 0.8);
    expect(named.x).toBe(island.x);
  });

  test("the keyboard order: islands home first, each island's gate, reception, houses and agents, then places", () => {
    const targets = targetsOf([
      { name: "home", rooms: [["working"]] },
      { name: "far", rooms: [["blocked", "idle"], ["working"]] },
    ]);
    const kinds = targets.map((target) => target.kind);
    // Places come last, after every island's own targets.
    const firstPlace = kinds.indexOf("place");
    expect(kinds.slice(firstPlace).every((kind) => kind === "place")).toBe(
      true,
    );
    expect(targets.slice(firstPlace).map((target) => target.text)).toContain(
      "Library",
    );
    // Home first; within an island, in order.
    const islands = targets.filter((target) => target.kind === "island");
    expect(islands[0]!.text).toBe("home");
    const far = targets.filter(
      (target) => target.island === islands[1]!.island,
    );
    // A desk whose agent is away (needing you at reception, resting in
    // the lounge) follows its house, named as Town names it.
    const rank = {
      island: 0,
      gate: 1,
      reception: 2,
      house: 3,
      desk: 3,
      agent: 4,
    };
    const ranks = far.map((target) => rank[target.kind as keyof typeof rank]);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(far.map((target) => target.kind)).toEqual([
      "island",
      "gate",
      "reception",
      "house",
      "desk",
      "desk",
      "house",
      "agent",
      "agent",
      "agent",
    ]);
  });

  test("names carry state: counts, the gate, an agent's mark and where it is", () => {
    const targets = targetsOf([
      { name: "home", rooms: [["working"]] },
      { name: "far", rooms: [["blocked", "idle"]], runtime: "connecting" },
    ]);
    const far = targets.find(
      (target) => target.kind === "island" && target.text === "far",
    )!;
    expect(far.name).toContain("1 room");
    expect(far.name).toContain("2 agents");
    expect(far.name).toContain("gate half open");
    const gate = targets.find(
      (target) => target.kind === "gate" && target.island === far.island,
    )!;
    expect(gate.name).toContain("herdr connecting");
    const waiting = targets.find(
      (target) => target.kind === "agent" && target.name.includes("waiting"),
    )!;
    expect(waiting.name).toMatch(/waiting for you, (at reception|in )/);
    // Its pin outranks every name; an agent with nothing to say has no pin,
    // and its name plate comes after the houses' (read close up only).
    expect(waiting.priority).toBe(0);
    const working = targets.find(
      (target) => target.kind === "agent" && target.name.includes("Working"),
    )!;
    expect(working.mark).toBeUndefined();
    expect(working.priority).toBeGreaterThan(
      targets.find((target) => target.kind === "house")!.priority,
    );
  });

  test("a desk's bubble leans away from its room's middle, as the prototype's, so neighbours' bubbles stand apart", () => {
    const targets = targetsOf([
      { name: "home", rooms: [["working", "working", "working", "working"]] },
    ]);
    const agents = targets.filter(
      (target) => target.kind === "agent" && target.plot,
    );
    expect(agents).toHaveLength(4);
    const middle = targets.find(
      (target) => target.kind === "house" && target.plot === agents[0]!.plot,
    )!.x;
    for (const agent of agents)
      expect(agent.lean).toBe(agent.x < middle ? "left" : "right");
    expect(new Set(agents.map((agent) => agent.lean))).toEqual(
      new Set(["left", "right"]),
    );
  });

  test("a desk no agent sits at is reached at the desk and opens its terminal; an agent's desk is reached through its agent", () => {
    const { scene, office } = sceneOf([
      { name: "home", rooms: [["working", "shell"]] },
    ]);
    const targets = targetsOf([
      { name: "home", rooms: [["working", "shell"]] },
    ]);
    const desks = targets.filter((target) => target.kind === "desk");
    const room = office.rooms.find((one) => one.desks.length === 2)!;
    // Only the shell's desk: the agent's desk is its agent's target.
    expect(desks.map((desk) => desk.item)).toEqual([room.desks[1]!.key]);
    const [desk] = desks;
    expect(desk!.plot).toBe(room.key);
    expect(desk!.name).toBe(
      `Desk ${room.desks[1]!.displayLabel} in ${room.displayLabel}: opens its terminal`,
    );
    // Inside its house, beside the agent's desk, named with the desks.
    const house = targets.find((target) => target.key === `house:${room.key}`)!;
    expect(Math.abs(desk!.x - house.x)).toBeLessThan(2);
    expect(Math.abs(desk!.z - house.z)).toBeLessThan(2);
    expect(desk!.y).toBeLessThan(house.y);
    const agent = targets.find((target) => target.kind === "agent")!;
    expect(desk!.priority).toBe(agent.priority);
    expect(scene.agents).toHaveLength(1);
    // In the keyboard order, after its house.
    expect(targets.indexOf(desk!)).toBeGreaterThan(targets.indexOf(house));
  });

  test("several agents in one tab sit each at its own terminal's desk, the shell's desk beside them, and a press on each reaches that one", () => {
    const machines = [
      { name: "home", rooms: [["working+working+working+shell", "working"]] },
    ];
    const { office } = sceneOf(machines);
    const targets = targetsOf(machines);
    const room = office.rooms.find((one) => one.desks.length === 2)!;
    const desk = room.desks[0]!;
    expect(desk.paneDevices).toHaveLength(4);
    const at = targets.filter(
      (target) =>
        target.kind === "agent" &&
        office.roster.find((x) => x.agent.key === target.agent)?.agent
          .deskKey === desk.key,
    );
    // Every agent working in the tab, the shell aside: three figures.
    expect(at).toHaveLength(3);
    // A desk for each of the tab's four terminals, then the other tab's.
    const { scene } = sceneOf(machines);
    expect(scene.plots.get(room.key)!.units.map((unit) => unit.desk)).toEqual([
      0, 0, 0, 0, 1,
    ]);
    expect(
      scene.agents
        .filter((agent) => agent.desk === 0)
        .map((agent) => agent.unit)
        .sort(),
    ).toEqual([0, 1, 2]);
    // Each at its own desk: apart, and none's desk overlaps another's.
    const shapes = at.map((target) => target.shape!);
    for (let a = 0; a < at.length; a++)
      for (let b = a + 1; b < at.length; b++) {
        expect(
          Math.hypot(at[a]!.x - at[b]!.x, at[a]!.z - at[b]!.z),
        ).toBeGreaterThan(0.5);
        const [p, q] = [shapes[a]!, shapes[b]!];
        expect(
          p.x1 <= q.x0 || q.x1 <= p.x0 || p.z1 <= q.z0 || q.z1 <= p.z0,
        ).toBe(true);
      }
    // A press straight down on each figure, the houses open, reaches it.
    for (const target of at) {
      const ray = new Ray(
        new Vector3(target.x, 40, target.z),
        new Vector3(0, -1, 0),
      );
      expect(
        islesShapePick(at, new Map(), ray, {
          ghosts: new Set(),
          open: true,
        }),
      ).toBe(target);
    }
  });

  test("a room's + stands where Town shows one, named for its launcher and why it can't start", () => {
    const machines = [{ name: "home", rooms: [["working"], ["idle"]] }];
    const { office } = sceneOf(machines);
    const [first, second] = office.rooms;
    // Town shows no + (a view-only room): none here.
    expect(
      targetsOf(machines, undefined, () => null).filter(
        (target) => target.kind === "seat",
      ),
    ).toEqual([]);
    const seats = targetsOf(machines, undefined, (room) =>
      room === first!.key
        ? { enabled: true, reason: null }
        : { enabled: false, reason: "The host is reconnecting." },
    ).filter((target) => target.kind === "seat");
    expect(seats.map((seat) => [seat.plot, seat.name, seat.text])).toEqual([
      [first!.key, `New agent or terminal in ${first!.displayLabel}`, "+ New"],
      [
        second!.key,
        `New agent or terminal in ${second!.displayLabel}: The host is reconnecting.`,
        "+ New",
      ],
    ]);
  });

  test("only the room the camera was brought to shows its +; the houses behind keep theirs in the list, unlabelled and unpressed", () => {
    const machines = [{ name: "home", rooms: [["working"], ["idle"]] }];
    const { office } = sceneOf(machines);
    const [first, second] = office.rooms;
    const all = targetsOf(machines, undefined, () => ({
      enabled: true,
      reason: null,
    }));
    const shown = islesSeatsAt(all, new Set([first!.key]));
    const seat = (room: string) =>
      shown.find((target) => target.key === `seat:${room}`)!;
    // Both stay in the list; only the current room's has a label.
    expect(Number.isFinite(seat(first!.key).priority)).toBe(true);
    expect(seat(second!.key).priority).toBe(Number.POSITIVE_INFINITY);
    // Nothing else changes.
    expect(shown.filter((target) => target.kind !== "seat")).toEqual(
      all.filter((target) => target.kind !== "seat"),
    );
    // A press where the other's + stands means its house.
    const behind = { ...seat(second!.key), key: "seat" };
    const house = at("house", "house", 400, 300);
    const spots = new Map([
      ["seat", { key: "seat", x: 402, y: 300, front: true }],
      ["house", house.spot],
    ]);
    expect(
      islesPick(
        [house.target, behind],
        (target) => spots.get(target.key)!,
        402,
        300,
      )?.key,
    ).toBe("house");
  });

  test("the Hosts filter leaves out an island's targets but never the places", () => {
    const all = targetsOf([
      { name: "home", rooms: [["working"]] },
      { name: "far", rooms: [["working"]] },
    ]);
    const far = all.find(
      (target) => target.kind === "island" && target.text === "far",
    )!.island;
    const filtered = targetsOf(
      [
        { name: "home", rooms: [["working"]] },
        { name: "far", rooms: [["working"]] },
      ],
      (key) => key !== far,
    );
    expect(filtered.some((target) => target.island === far)).toBe(false);
    expect(filtered.filter((target) => target.kind === "place")).toEqual(
      all.filter((target) => target.kind === "place"),
    );
  });
});

/** A target at screen (x, y), in front of the camera. */
const at = (
  key: string,
  kind: IslesTarget["kind"],
  x: number,
  y: number,
  priority = kind === "agent" ? 0 : 1,
) => ({
  target: {
    key,
    kind,
    island: "i",
    name: key,
    text: key,
    x: 0,
    y: 0,
    z: 0,
    radius: 1,
    priority,
    // An agent's label here is its pin.
    ...(kind === "agent" ? { mark: "ask" as const } : {}),
  } satisfies IslesTarget,
  spot: { key, x, y, front: true } as IslesLabelSpot,
});

function visible(
  items: ReturnType<typeof at>[],
  distance = 50,
  focused: string | null = null,
  cap?: number,
) {
  return islesVisibleLabels(
    items.map(({ target }) => target),
    new Map(items.map(({ spot }) => [spot.key, spot])),
    { width: 800, height: 600, distance },
    focused,
    cap,
  );
}

describe("delivery", () => {
  test("trucks and piers follow the places; their names carry the bay, its reason and main's failing runs", () => {
    const { layout } = sceneOf([{ name: "home", rooms: [["a1"]] }]);
    const yard = islesYard(
      layout,
      {
        status: "open",
        parcels: [
          {
            key: "github:example-org/project-1#7",
            number: 7,
            title: "Change 7",
            repo: "example-org/project-1",
            bay: "failing",
            why: "Build failed",
            unknown: true,
            state: "failing",
            author: null,
            roles: [],
            checks: null as never,
            updatedAt: 0,
            createdAt: null,
          },
        ],
        counts: { ready: 0, failing: 1, waiting: 0, unknown: 1, draft: 0 },
        stale: false,
      },
      () => "#4f7cc9",
    );
    const harbour = islesHarbour(layout, [shipyardLane(1, "fail", 2)]);
    const [truck, shipyard, pier] = islesDeliveryTargets("home", yard, harbour);
    expect(truck!.kind).toBe("truck");
    // The harbour opens in place, before its piers in the keyboard order.
    expect(shipyard!.key).toBe("place:shipyard");
    expect(shipyard!.name).toBe("Shipyard: 1 project");
    // The prototype's yard line: its piers and what waits to ship.
    expect(shipyard!.sign).toBe("1 pier · 2 waiting to ship");
    // Every project counts, those past the drawn piers too.
    const busy = islesHarbour(
      layout,
      Array.from({ length: 8 }, (_, n) => shipyardLane(n + 1, "pass", n)),
    )!;
    expect([busy.piers.length, busy.more, busy.waiting]).toEqual([6, 2, 28]);
    expect(islesDeliveryTargets("home", yard, busy)[1]!.sign).toBe(
      "8 piers · 28 waiting to ship",
    );
    expect(truck!.name).toContain("Build failed");
    // A truck's label shows only while the keyboard is on it.
    expect(truck!.priority).toBe(Number.POSITIVE_INFINITY);
    expect(pier!.kind).toBe("pier");
    expect(pier!.name).toContain("main failing: Build");
    expect(pier!.name).toContain("2 waiting");
    // Signed out or GitHub off: no harbour, no piers.
    expect(
      islesDeliveryTargets("home", yard, null).map((one) => one.kind),
    ).toEqual(["truck"]);
    // GitHub closed: the quay stands empty, its label the Warehouse's sign.
    const empty = islesHarbour(layout, [])!;
    const [, quay, ...rest] = islesDeliveryTargets(
      "home",
      yard,
      empty,
      "Closed · connect GitHub in Integrations",
    );
    expect(quay!.key).toBe("place:shipyard");
    // The label says where to go in a sign short enough to read whole.
    expect(quay!.text).toBe("Shipyard");
    expect(quay!.sign).toBe("connect GitHub");
    expect(quay!.name).toBe(
      "Shipyard: Closed · connect GitHub in Integrations",
    );
    expect(rest).toEqual([]);
  });

  test("a truck that wants you is tagged on the road with its number, as the prototype's: green ready or your review, red failing", () => {
    const { layout } = sceneOf([{ name: "home", rooms: [["a1"]] }]);
    const parcel = (
      n: number,
      bay: "ready" | "your_review" | "failing" | "waiting",
    ) => ({
      key: `github:example-org/project-1#${n}`,
      number: n,
      title: `Change ${n}`,
      repo: "example-org/project-1",
      bay,
      why: bay,
      unknown: false,
      state: bay,
      author: null,
      roles: [],
      checks: null as never,
      updatedAt: 0,
      createdAt: null,
    });
    const yard = islesYard(
      layout,
      {
        status: "open",
        parcels: [
          parcel(7, "failing"),
          parcel(8, "ready"),
          parcel(9, "your_review"),
          parcel(10, "waiting"),
        ],
        counts: { ready: 1, failing: 1, waiting: 1, unknown: 0, draft: 0 },
        stale: false,
      } as never,
      () => "#4f7cc9",
    );
    const trucks = islesDeliveryTargets("home", yard, null);
    const by = new Map(trucks.map((truck) => [truck.text, truck]));
    expect(by.get("#7")!.tone).toBe("fail");
    expect(by.get("#8")!.tone).toBe("pass");
    expect(by.get("#9")!.tone).toBe("pass");
    // A waiting truck carries no tag: its label stays close up and last.
    const waiting = trucks.find((truck) => !truck.tone)!;
    expect(waiting.text).toBe("#10 Change 10");
    expect(waiting.priority).toBe(Number.POSITIVE_INFINITY);
    // A tag reads from anywhere, the whole world's zoom included, as the
    // prototype's do and the agents' pins do, after the places.
    const place = { kind: "place" } as IslesTarget;
    const post = { kind: "place", look: "post" } as IslesTarget;
    const tagged = by.get("#7")!;
    const view = { height: 600, distance: 0 };
    for (const distance of [20, 60, 120, 400]) {
      view.distance = distance;
      expect(islesTargetReads(tagged, view)).toBe(true);
      expect(islesTargetReads(post, view)).toBe(true);
    }
    // Past the farthest a place still reads, the tag and the POST board
    // read on, where an untagged truck and the other places do not.
    let far = 1;
    while (islesTargetReads(place, { height: 600, distance: far + 1 })) far++;
    view.distance = far + 1;
    expect(islesTargetReads(place, view)).toBe(false);
    expect(islesTargetReads(tagged, view)).toBe(true);
    expect(islesTargetReads(post, view)).toBe(true);
    expect(islesTargetReads(waiting, view)).toBe(false);
    expect(tagged.priority).toBeGreaterThan(2);
    expect(tagged.priority).toBeLessThan(3);
  });
});

describe("labels", () => {
  test("every civic place and the Shipyard is named at home, the Warehouse's sign and all; from the overview the islands' names stand for them", () => {
    // The preview's shape: Studio (this machine) with three rooms beside
    // the civic places, and three more machines; GitHub closed.
    const machines = [
      { name: "studio", rooms: [["working", "asking"], ["working"], ["idle"]] },
      { name: "atlas", rooms: [["working"], ["done"]] },
      { name: "buildbox", rooms: [["working"], ["asking"], ["done"]] },
      { name: "edge", rooms: [["idle"]] },
    ];
    const { scene, office, layout } = sceneOf(machines);
    const beaches = islesBeaches(layout, scene.bridges);
    const byKey = new Map(layout.islands.map((island) => [island.key, island]));
    const sign = "Closed · connect GitHub in Integrations";
    const home = layout.islands.find((island) => island.home)!.key;
    const yard = islesYard(
      layout,
      { status: "closed", detail: sign },
      () => "#4f7cc9",
    );
    const targets = [
      ...islesTargets({
        layout,
        scene,
        office,
        beaches,
        figures: placeFigures(scene.agents, byKey, beaches, scene.plots),
        shown: () => true,
      }).map((target) =>
        target.key === "place:warehouse" ? { ...target, sign } : target,
      ),
      ...islesDeliveryTargets(home, yard, islesHarbour(layout, [])!, sign),
    ];
    const places = targets
      .filter((target) => target.kind === "place")
      .map((target) => target.key);
    // The seven civic places, the Shipyard and the Bus depot.
    expect([...places].sort()).toEqual([
      "place:apartments",
      "place:bus-depot",
      "place:library",
      "place:observatory",
      "place:post-office",
      "place:shipyard",
      "place:town-centre",
      "place:university",
      "place:warehouse",
    ]);
    const width = 1440;
    const height = 900;
    for (const kind of ["home", "overview"] as const) {
      const pose = islesPreviewPose(
        { kind },
        layout,
        width / height,
        () => undefined,
      )!;
      const camera = new PerspectiveCamera(
        ISLES_FOV,
        width / height,
        0.5,
        4000,
      );
      applyIslesPose(camera, pose);
      camera.updateMatrixWorld();
      const spots = new Map<string, IslesLabelSpot>(
        targets.map((target) => {
          const point = new Vector3(target.x, target.y, target.z).project(
            camera,
          );
          return [
            target.key,
            {
              key: target.key,
              x: ((point.x + 1) / 2) * width,
              y: ((1 - point.y) / 2) * height,
              front: point.z > -1 && point.z < 1,
            },
          ];
        }),
      );
      const shown = islesVisibleLabels(targets, spots, {
        width,
        height,
        distance: pose.distance,
      });
      if (kind === "home")
        expect(places.filter((key) => !shown.has(key))).toEqual([]);
      else {
        expect(places.filter((key) => shown.has(key))).toEqual([]);
        expect(
          layout.islands
            .map((island) => `island:${island.key}`)
            .filter((key) => !shown.has(key)),
        ).toEqual([]);
      }
    }
  });

  test("a place's label moves at most one label to clear another or the screen's edge, and otherwise hides", () => {
    // Its anchor just above the top: the label stands over the edge, so it
    // moves down one label into view.
    expect([...visible([at("place:edge", "place", 400, -4, 2)])]).toEqual([
      "place:edge",
    ]);
    // Two names over a third, stacked a label apart above and below it: the
    // third moves beside its building.
    const crowded = [
      at("place:a", "place", 400, 274, 2),
      at("place:b", "place", 400, 326, 2),
      at("place:c", "place", 400, 300, 2),
    ];
    expect([...visible(crowded)].sort()).toEqual([
      "place:a",
      "place:b",
      "place:c",
    ]);
    // Walled in on every side one label away, it hides rather than stray.
    const walled = [
      ...crowded.slice(0, 2),
      at("place:w", "place", 340, 300, 2),
      at("place:e", "place", 460, 300, 2),
      at("place:c", "place", 400, 300, 2),
    ];
    expect(visible(walled).has("place:c")).toBe(false);
  });

  test("a pin outranks a name it would overlap: the name steps one label aside; off-screen or behind labels never show", () => {
    const items = [
      at("island", "island", 400, 300),
      at("pin", "agent", 402, 302),
      at("off", "island", 900, 300),
      {
        ...at("behind", "island", 100, 100),
        spot: { key: "behind", x: 100, y: 100, front: false },
      },
    ];
    const fits = new Map<string, IslesLabelFit>();
    const shown = islesVisibleLabels(
      items.map(({ target }) => target),
      new Map(items.map(({ spot }) => [spot.key, spot])),
      { width: 800, height: 600, distance: 50 },
      null,
      undefined,
      fits,
    );
    expect([...shown]).toEqual(["pin", "island"]);
    // The pin stands where it is, named, as the prototype's.
    expect(fits.get("pin")).toEqual({
      dx: 0,
      dy: 0,
      signed: false,
      named: true,
    });
    const moved = fits.get("island")!;
    expect(Math.abs(moved.dx) + Math.abs(moved.dy)).toBeGreaterThan(0);
    expect(Math.abs(moved.dy)).toBeLessThanOrEqual(26);
  });

  test("names give way to the zoom: houses read only near, islands until their houses read big, rooms until their desks are named", () => {
    const items = [
      at("home", "island", 100, 100),
      at("house", "house", 400, 400),
    ];
    expect([...visible(items, 60)].sort()).toEqual(["home", "house"]);
    expect([...visible(items, 400)]).toEqual(["home"]);
    // 600 pixels tall: 24 pixels a unit at about 23, 33 (the desks named) at about 17.
    expect([...visible(items, 20)]).toEqual(["house"]);
    expect([...visible(items, 7)]).toEqual([]);
  });

  test("a big room's plate gives way to its name alone where its dots would cover another room's, then moves one label up", () => {
    const room = (key: string, x: number, desks: number) => {
      const one = at(key, "house", x, 300);
      return {
        ...one,
        target: {
          ...one.target,
          dots: Array.from({ length: desks }, () => null),
        },
      };
    };
    const place = (items: ReturnType<typeof room>[]) => {
      const fits = new Map<string, IslesLabelFit>();
      const shown = islesVisibleLabels(
        items.map(({ target }) => target),
        new Map(items.map(({ spot }) => [spot.key, spot])),
        { width: 800, height: 600, distance: 50 },
        null,
        undefined,
        fits,
      );
      return { shown, fits };
    };
    // Fifteen desks fold into a count, which stands beside a small room.
    const counted = place([
      room("alpha", 300, 1),
      room("TownControls", 440, 15),
    ]);
    expect(counted.fits.get("TownControls")).toEqual({
      dx: 0,
      dy: 0,
      signed: false,
    });
    // Nearer, the count would reach over it; the name fits.
    const beside = place([
      room("alpha", 300, 1),
      room("TownControls", 395, 15),
    ]);
    expect([...beside.shown]).toEqual(["alpha", "TownControls"]);
    expect(beside.fits.get("alpha")).toEqual({ dx: 0, dy: 0, signed: false });
    expect(beside.fits.get("TownControls")).toEqual({
      dx: 0,
      dy: 0,
      signed: false,
      plain: true,
    });
    // Closer still, even the name would cover it: it stands one label up.
    const close = place([room("alpha", 300, 1), room("TownControls", 360, 15)]);
    expect([...close.shown]).toEqual(["alpha", "TownControls"]);
    expect(close.fits.get("TownControls")).toEqual({
      dx: 0,
      dy: -26,
      signed: false,
      plain: true,
    });
    // With room to spare it keeps its dots.
    const apart = place([room("alpha", 100, 1), room("TownControls", 500, 15)]);
    expect(apart.fits.get("TownControls")?.plain).toBeUndefined();
  });

  test("an agent without a pin is named only close up, where the houses open", () => {
    const quiet = at("quiet", "agent", 400, 300);
    const items = [{ ...quiet, target: { ...quiet.target, mark: undefined } }];
    expect(visible(items, 60).has("quiet")).toBe(false);
    expect(visible(items, 10).has("quiet")).toBe(true);
  });

  test("a pin is its mark alone from afar and names its agent once the houses read", () => {
    const pin = [at("pin", "agent", 400, 300)];
    const fitAt = (distance: number) => {
      const fits = new Map<string, IslesLabelFit>();
      islesVisibleLabels(
        pin.map(({ target }) => target),
        new Map(pin.map(({ spot }) => [spot.key, spot])),
        { width: 800, height: 600, distance },
        null,
        undefined,
        fits,
      );
      return fits.get("pin")?.named === true;
    };
    expect(fitAt(200)).toBe(false);
    expect(fitAt(40)).toBe(true);
  });

  test("the keyboard's target always shows, even over another", () => {
    const items = [
      at("pin", "agent", 400, 300),
      at("house", "house", 401, 301),
    ];
    expect(visible(items, 400, "house").has("house")).toBe(true);
  });

  test(`at most ${ISLES_LABEL_CAP} labels show`, () => {
    const many = Array.from({ length: 300 }, (_, n) =>
      at(`pin${n}`, "agent", (n % 30) * 30 + 15, Math.floor(n / 30) * 40 + 30),
    );
    const shown = visible(many, 50, null, ISLES_LABEL_CAP);
    expect(shown.size).toBe(ISLES_LABEL_CAP);
  });
});

describe("a press on the stage", () => {
  const pick = (items: ReturnType<typeof at>[], x: number, y: number) => {
    const spots = new Map(items.map(({ spot }) => [spot.key, spot]));
    return islesPick(
      items.map(({ target }) => target),
      (target) => spots.get(target.key)!,
      x,
      y,
    )?.key;
  };

  test("an agent near the press wins over the island around it", () => {
    const items = [
      at("island", "island", 400, 300),
      at("a", "agent", 420, 300),
    ];
    // Nearer the island's anchor, yet within the agent's reach.
    expect(pick(items, 405, 300)).toBe("a");
    // Away from the agent, the island is what was meant.
    expect(pick(items, 370, 300)).toBe("island");
  });

  test("a desk or a room's + is pressed only where its label reads; further off the press means its house", () => {
    const items = [
      at("house", "house", 400, 300),
      at("desk", "desk", 404, 300),
      at("seat", "seat", 396, 300),
    ];
    const targets = items.map(({ target }) => target);
    const spots = new Map(items.map(({ spot }) => [spot.key, spot]));
    const press = (reads: boolean) =>
      islesPick(
        targets,
        (target) => spots.get(target.key)!,
        403,
        300,
        () => reads,
      )?.key;
    expect(press(true)).toBe("desk");
    expect(press(false)).toBe("house");
  });

  test("nothing within reach, or only behind the camera, picks nothing", () => {
    const behind = {
      ...at("b", "agent", 100, 100),
      spot: { key: "b", x: 100, y: 100, front: false },
    };
    expect(
      pick([at("a", "agent", 400, 300), behind], 100, 100),
    ).toBeUndefined();
    expect(pick([at("a", "agent", 400, 300)], 600, 500)).toBeUndefined();
  });
});

describe("an agent's pin", () => {
  const agent = (over: Partial<IslesAgent>): IslesAgent =>
    ({
      key: "a",
      island: "i",
      plot: "p",
      desk: 0,
      seat: 0,
      place: { kind: "desk" },
      status: "working",
      mark: null,
      grey: false,
      actionable: true,
      viewOnly: null,
      look: null,
      ...over,
    }) as unknown as IslesAgent;

  test("attention first, then the prototype's calm chips: no signal or offline, idle", () => {
    expect(islesPinMark(agent({ mark: "blocked" }))).toBe("blocked");
    expect(islesPinMark(agent({ mark: "done", grey: true }))).toBe("done");
    expect(islesPinMark(agent({ grey: true, status: "idle" }))).toBe("stale");
    expect(islesPinMark(agent({ mark: "unknown", status: "unknown" }))).toBe(
      "stale",
    );
    expect(islesPinMark(agent({ status: "idle" }))).toBe("idle");
    // Working, or working without progress, raises no pin.
    expect(islesPinMark(agent({}))).toBeNull();
    expect(islesPinMark(agent({ mark: "quiet" }))).toBeNull();
    for (const calm of ["stale", "idle"] as const)
      expect(CALM_PINS.has(calm)).toBe(true);
    expect(CALM_PINS.has("blocked")).toBe(false);
  });
});

describe("a working agent's bubble", () => {
  const agent = (over: Partial<OfficeAgent>) =>
    ({
      semanticStatus: "working",
      stateLabels: {},
      stale: false,
      ...over,
    }) as OfficeAgent;
  const quest = (over: Partial<Quest>): Quest => ({
    quest_version: 1,
    source: "todo",
    tool: "TodoWrite",
    title: "Ship the board",
    status: "active",
    steps: [
      {
        id: "1",
        text: "Read the gateway middleware",
        status: "done",
        step_ids: [],
      },
      {
        id: "2",
        text: "Run the proration tests",
        status: "active",
        step_ids: [],
      },
    ],
    progress: { done: 1, total: 2 },
    started_at: "2026-12-08T10:00:00Z",
    updated_at: "2026-12-08T10:04:00Z",
    set_by: null,
    helpers: 0,
    ...over,
  });

  test("its quest's step under the quest's icon, with its progress as Town's pennant words it", () => {
    expect(islesWork(agent({}), quest({}))).toEqual({
      work: "Run the proration tests",
      workLine: "checklist · 1/2",
      workKind: "todo",
    });
    // A loop without steps reads its wake-ups; a goal its source alone.
    expect(
      islesWork(
        agent({}),
        quest({
          source: "loop",
          steps: [],
          progress: { done: 0, total: 0 },
          iterations: 3,
        }),
      ),
    ).toEqual({
      work: "Ship the board",
      workLine: "loop · Loop ×3",
      workKind: "loop",
    });
    expect(
      islesWork(
        agent({}),
        quest({ source: "goal", steps: [], progress: { done: 0, total: 0 } }),
      ),
    ).toEqual({ work: "Ship the board", workLine: "goal", workKind: "goal" });
  });

  test("else the task its runtime publishes with its state word; nothing while not working", () => {
    expect(
      islesWork(agent({ taskSummary: "Prorate invoices" }), undefined),
    ).toEqual({
      work: "Prorate invoices",
      workLine: "working",
      workKind: "task",
    });
    expect(islesWork(agent({}), undefined)).toEqual({});
    expect(
      islesWork(agent({ semanticStatus: "idle", taskSummary: "x" }), quest({})),
    ).toEqual({});
  });

  test("every agent with a quest flies Town's pennant in its status, working or not; one without has none (port-54)", () => {
    const { office, world } = sceneOf([
      { name: "home", rooms: [["working", "idle", "idle"]] },
    ]);
    const [busy, done, bare] = office.roster.map(({ agent }) => agent);
    const workOf = islesWorkOf(
      office,
      world,
      new Map([
        [busy!.key, quest({})],
        [done!.key, quest({ status: "done" })],
      ]),
    );
    expect(workOf(busy!.key)).toMatchObject({
      work: "Run the proration tests",
      quest: "active",
    });
    expect(workOf(done!.key)).toEqual({ quest: "done" });
    expect(workOf(bare!.key)).toEqual({});
  });
});

test("no label is placed under the view's furniture; an island's name stands beside it instead", () => {
  const items = [
    at("studio", "island", 120, 90),
    at("atlas", "island", 500, 300),
    at("café", "place", 60, 60),
  ];
  const card = { x0: 0, y0: 0, x1: 240, y1: 130 };
  const fits = new Map();
  const shown = islesVisibleLabels(
    items.map(({ target }) => target),
    new Map(items.map(({ spot }) => [spot.key, spot])),
    { width: 800, height: 600, distance: 50 },
    null,
    undefined,
    fits,
    [card],
  );
  expect([...shown].sort()).toEqual(["atlas", "studio"]);
  // Studio's name moved just clear of the card: right of it or below it.
  const fit = fits.get("studio")!;
  expect(fit.dx > 0 || fit.dy > 0).toBe(true);
  // Without it, all read in place.
  expect(visible(items).size).toBe(3);
});

test("a broken bridge carries its state on its gap, between its ends; a whole one has none (owner try 4)", () => {
  const targets = targetsOf([
    { name: "home", rooms: [["working"]] },
    { name: "gone", rooms: [["working"]], reach: "offline" },
    { name: "fine", rooms: [["working"]], reach: "live" },
  ]);
  const gaps = targets.filter((target) => target.key.startsWith("gap:"));
  expect(gaps).toHaveLength(1);
  const [gap] = gaps;
  expect(gap!.island).toContain("gone");
  expect(gap!.text).toBe("offline");
  expect(gap!.name).toContain("broken: offline");
  // Halfway between the home island and its own: over the water.
  const { layout } = sceneOf([
    { name: "home", rooms: [["working"]] },
    { name: "gone", rooms: [["working"]], reach: "offline" },
    { name: "fine", rooms: [["working"]], reach: "live" },
  ]);
  const own = layout.islands.find((island) => island.key === gap!.island)!;
  // Past its shore at that angle (an island round its garden and rooms is
  // not round, owner try 6, item 1).
  const angle = Math.atan2(gap!.z - own.z, gap!.x - own.x);
  expect(Math.hypot(gap!.x - own.x, gap!.z - own.z)).toBeGreaterThan(
    own.radius + shoreWobble(own)(angle),
  );
});

test('a bridge being built (World still reading its reach) carries "reading" on its planks (port-56)', () => {
  const targets = targetsOf([
    { name: "home", rooms: [["working"]] },
    { name: "new", rooms: [["working"]], reach: "reading" },
    { name: "fine", rooms: [["working"]], reach: "live" },
  ]);
  const gaps = targets.filter((target) => target.key.startsWith("gap:"));
  expect(gaps.map((gap) => [gap.text, gap.look])).toEqual([
    ["reading", "building"],
  ]);
  expect(gaps[0]!.island).toContain("new");
  expect(gaps[0]!.name).toContain("being built: reading");
});

test("a bin bus stop's label says what it is and who waits; its name says a press opens the bin (owner try 4, step 8)", () => {
  const [empty, busy] = islesStopTargets(
    [
      { key: "a", at: { x: 1, z: 2 } },
      { key: "b", at: { x: 3, z: 4 } },
    ],
    new Map([["b", 2]]),
  );
  expect(empty).toMatchObject({
    key: "stop:a",
    kind: "stop",
    island: "a",
    text: "Bin bus stop",
    name: "Bin bus stop: open the bin, or drop an agent here",
    x: 1,
    z: 2,
  });
  expect(busy).toMatchObject({
    text: "Bin bus stop · 2 waiting",
    name: "Bin bus stop, 2 waiting: open the bin, or drop an agent here",
  });
  expect(Number.isFinite(busy!.priority)).toBe(true);
  // From afar (a one-island World's overview), a stop reads only while
  // someone waits there or a plate is carried to the bin (port-58), so a
  // waiting agent is seen and a drag has somewhere to drop it.
  const far = { height: 900, distance: 400 };
  expect(islesTargetReads(empty!, far)).toBe(false);
  expect(islesTargetReads(busy!, far)).toBe(true);
  const carried = islesStopTargets(
    [{ key: "a", at: { x: 1, z: 2 } }],
    new Map(),
    true,
  );
  expect(islesTargetReads(carried[0]!, far)).toBe(true);
});

test("a street corner's stop is its island's, never counts those waiting, and shows its plate only while an agent is carried to the bin (owner try 5, item 11)", () => {
  const corner = { key: "a#2", at: { x: 5, z: 6 }, corner: { island: "a" } };
  const [idle] = islesStopTargets([corner], new Map([["a", 3]]));
  expect(idle).toMatchObject({
    key: "stop:a#2",
    kind: "stop",
    island: "a",
    text: "Bin bus stop",
  });
  expect(idle!.count).toBeUndefined();
  expect(Number.isFinite(idle!.priority)).toBe(false);
  const [carried] = islesStopTargets([corner], new Map(), true);
  expect(carried!.beacon).toBe(true);
  expect(Number.isFinite(carried!.priority)).toBe(true);
});

test("a tab of two panes is one desk with one plate, under both its screens (port-55)", () => {
  const { scene, office, layout } = sceneOf([
    { name: "local", rooms: [["shell+shell", "shell"]] },
  ]);
  const beaches = islesBeaches(layout, scene.bridges);
  const byKey = new Map(layout.islands.map((island) => [island.key, island]));
  const targets = islesTargets({
    layout,
    scene,
    office,
    beaches,
    figures: placeFigures(scene.agents, byKey, beaches, scene.plots),
    shown: () => true,
  });
  const room = office.rooms[0]!;
  const island = layout.islands.find((one) =>
    one.plots.some((plot) => plot.key === room.key),
  )!;
  const plot = island.plots.find((one) => one.key === room.key)!;
  const plates = targets.filter(
    (target) => target.kind === "desk" && target.plot === room.key,
  );
  // One plate a tab: the two-pane tab and the single one.
  expect(plates.map((plate) => plate.item)).toEqual(
    room.desks.map((desk) => desk.key),
  );
  const [first, second] = [0, 1].map(
    (unit) => deskSpot(plot, unit, 3).seat.x + island.x,
  );
  expect(plates[0]!.x).toBeCloseTo((first! + second!) / 2, 5);
  // The single tab's plate stays at its own desk.
  expect(plates[1]!.x).toBeCloseTo(deskSpot(plot, 2, 3).seat.x + island.x, 5);
});

test("a room's label shows the marks the Room labels setting chooses, from World's agents: by default only who needs you and what is done; its desks counted either way (owner try 5, item 14)", () => {
  const { scene, office, layout } = sceneOf([
    { name: "local", rooms: [["working", "blocked", "idle"]] },
  ]);
  const beaches = islesBeaches(layout, scene.bridges);
  const byKey = new Map(layout.islands.map((island) => [island.key, island]));
  const house = (roomMarks?: "attention" | "all") =>
    islesTargets({
      layout,
      scene,
      office,
      beaches,
      figures: placeFigures(scene.agents, byKey, beaches, scene.plots),
      shown: () => true,
      ...(roomMarks ? { roomMarks } : {}),
    }).find((target) => target.kind === "house")!;
  expect(house("attention").dots).toEqual(["blocked"]);
  expect(house("attention").desks).toBe(3);
  expect(house("all").dots).toHaveLength(3);
  expect(house("all").desks).toBe(3);
  // A room with nothing to point at carries no marks at all.
  const calm = sceneOf([{ name: "local", rooms: [["working", "idle"]] }]);
  const calmHouse = islesTargets({
    layout: calm.layout,
    scene: calm.scene,
    office: calm.office,
    beaches: islesBeaches(calm.layout, calm.scene.bridges),
    figures: [],
    shown: () => true,
    roomMarks: "attention",
  }).find((target) => target.kind === "house")!;
  expect(calmHouse.dots).toBeUndefined();
});

test("in a tower a working agent's bubble stands under its plate, never over its desk's monitor; in a house it stands over the agent's head (port-65, O3)", () => {
  const { scene, office, layout } = sceneOf([
    {
      name: "local",
      rooms: [
        Array.from({ length: 14 }, () => "working"),
        ["working", "working"],
      ],
    },
  ]);
  const beaches = islesBeaches(layout, scene.bridges);
  const byKey = new Map(layout.islands.map((island) => [island.key, island]));
  const plots = new Map(
    layout.islands.flatMap((island) =>
      island.plots.map((plot) => [plot.key, plot.kind] as const),
    ),
  );
  const agents = islesTargets({
    layout,
    scene,
    office,
    beaches,
    figures: placeFigures(scene.agents, byKey, beaches, scene.plots),
    shown: () => true,
  }).filter((target) => target.kind === "agent" && target.lean);
  const inTower = agents.filter((agent) => plots.get(agent.plot!) === "tower");
  const inHouse = agents.filter((agent) => plots.get(agent.plot!) !== "tower");
  expect(inTower.length).toBeGreaterThan(0);
  expect(inHouse.length).toBeGreaterThan(0);
  expect(inTower.every((agent) => agent.under === true)).toBe(true);
  expect(inHouse.some((agent) => agent.under)).toBe(false);
});
