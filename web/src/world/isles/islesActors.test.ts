import { describe, expect, test } from "bun:test";
import {
  Color,
  type InstancedMesh,
  Matrix4,
  type Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Vector3,
} from "three";
import { townLookFor } from "../spatial/look";
import { IslesActors, islesHeadPose, type PlacedFigure } from "./islesActors";
import type { IslesAgent } from "./islesModel";

const agent = (over: Partial<IslesAgent>): IslesAgent =>
  ({
    key: "a",
    island: "i",
    plot: "p",
    desk: 0,
    seat: 0,
    place: { kind: "desk", cue: null },
    status: "working",
    mark: null,
    grey: false,
    actionable: true,
    viewOnly: null,
    look: townLookFor("a"),
    ...over,
  }) as unknown as IslesAgent;

const figure = (over: Partial<IslesAgent>, seated = true): PlacedFigure => ({
  agent: agent(over),
  spot: { x: 0, y: 0, z: 0, face: Math.PI / 2 },
  seated,
  enclosed: false,
});

const PARTS = ["body", "head", "hair", "eyes", "lantern"];
const instanced = (actors: IslesActors) =>
  PARTS.map(
    (name) =>
      actors.group.getObjectByName(`isles-figure-${name}`) as InstancedMesh,
  );

const camera = (distance: number) => {
  const c = new PerspectiveCamera(40, 1, 0.1, 100);
  c.position.set(0, distance, distance);
  c.lookAt(0, 0, 0);
  c.updateMatrixWorld();
  return c;
};

describe("the World view's agents", () => {
  test("a new agent on its walk waits at the University's door, walks its way facing where it goes, is never a close-up, and sits at its desk once there (owner try 5, item 7)", () => {
    const actors = new IslesActors(new MeshStandardMaterial());
    const desk = { x: 20, y: 1.04, z: 5, face: -Math.PI / 2 };
    actors.setFigures([{ ...figure({ key: "new" }), spot: desk }]);
    const body = () => {
      const m = new Matrix4();
      instanced(actors)[0]!.getMatrixAt(0, m);
      return new Vector3().setFromMatrixPosition(m);
    };
    actors.setWalks([
      {
        key: "new",
        path: [
          { x: 0, y: 0.9, z: 0 },
          { x: 10, y: 0.9, z: 0 },
          { x: 10, y: 0.9, z: 5 },
        ],
        begin: 1000,
        end: 2500,
      },
    ]);
    // Waiting its turn: at the door, still on its way.
    expect(actors.walk(500)).toBe(true);
    expect(body().x).toBeCloseTo(0);
    expect(body().z).toBeCloseTo(0);
    // A third of the way (5 of 15 m): along the first street.
    const stats = { walkers: 0 };
    expect(actors.walk(1500, stats)).toBe(true);
    expect(stats.walkers).toBe(1);
    expect(body().x).toBeCloseTo(5);
    // On the ground, standing: its body as high over it as a standing
    // figure's over its spot.
    const standing = new IslesActors(new MeshStandardMaterial());
    standing.setFigures([figure({ key: "s" }, false)]);
    const m = new Matrix4();
    instanced(standing)[0]!.getMatrixAt(0, m);
    const over = new Vector3().setFromMatrixPosition(m).y;
    standing.dispose();
    expect(body().y).toBeCloseTo(0.9 + over);
    // Close up it stays a peg on its way.
    actors.frame(camera(1), 900, 40);
    expect(actors.closeupCount).toBe(0);
    // There: at its desk as placed, nothing left to draw for.
    expect(actors.walk(2600, stats)).toBe(false);
    expect(stats.walkers).toBe(0);
    expect(body().x).toBeCloseTo(20);
    expect(body().z).toBeCloseTo(5);
    expect(actors.walk(2700)).toBe(false);
    actors.dispose();
  });

  test("each agent is the prototype's peg figure in its look's colours: body, head, hair and two eyes, with its lantern", () => {
    const actors = new IslesActors(new MeshStandardMaterial());
    const one = figure({ mark: "blocked" });
    actors.setFigures([one, figure({ key: "b" })]);
    const meshes = instanced(actors);
    // Body, head, hair, two eyes each, and lanterns.
    expect(meshes.map((mesh) => mesh.count)).toEqual([2, 2, 2, 4, 2]);
    // Instance colours are stored linear; read them back as the look's hex.
    const colour = (mesh: InstancedMesh, index: number) =>
      `#${new Color().fromArray(mesh.instanceColor!.array, index * 3).getHexString()}`;
    expect(colour(meshes[0]!, 0)).toBe(one.agent.look.shirt.toLowerCase());
    expect(colour(meshes[1]!, 0)).toBe(one.agent.look.skin.toLowerCase());
    expect(colour(meshes[2]!, 0)).toBe(one.agent.look.hair.toLowerCase());
    // A seated figure's head sits on its chair, the prototype's 0.26 up, at
    // our half scale; its lantern 1.32 over its feet.
    const at = (mesh: InstancedMesh, index: number) =>
      new Vector3().setFromMatrixPosition(
        (() => {
          const m = new Matrix4();
          mesh.getMatrixAt(index, m);
          return m;
        })(),
      );
    expect(at(meshes[1]!, 0).y).toBeCloseTo((0.86 + 0.26) * 0.5, 5);
    expect(at(meshes[4]!, 0).y).toBeCloseTo((1.32 + 0.26) * 0.5, 5);
    // Without a mark, no lantern.
    expect(
      new Vector3()
        .setFromMatrixScale(
          (() => {
            const m = new Matrix4();
            meshes[4]!.getMatrixAt(1, m);
            return m;
          })(),
        )
        .length(),
    ).toBe(0);
    actors.dispose();
  });

  test("a figure whose pin carries its mark (needs you, asks, fuel, done) has no lantern over it: one badge (port-55)", () => {
    const actors = new IslesActors(new MeshStandardMaterial());
    const marks = [
      "done",
      "blocked",
      "ask",
      "fuel",
      "quiet",
      "unknown",
    ] as const;
    actors.setFigures(
      marks.map((mark, index) => figure({ key: `a${index}`, mark })),
    );
    const lantern = instanced(actors)[4]!;
    const lit = marks.map((_, index) => {
      const m = new Matrix4();
      lantern.getMatrixAt(index, m);
      return new Vector3().setFromMatrixScale(m).length() > 0;
    });
    expect(lit).toEqual([false, false, false, false, true, true]);
    actors.dispose();
  });

  test("close up, a figure becomes the prototype's close-up in its pose, baked into one mesh, and its peg hides", () => {
    const actors = new IslesActors(new MeshStandardMaterial());
    actors.setFigures([
      figure({ key: "typing" }),
      figure({ key: "sitting", status: "idle" }),
      figure({ key: "standing" }, false),
    ]);
    expect(actors.frame(camera(40), 900, 40)).toBe(false);
    expect(actors.closeupCount).toBe(0);
    expect(actors.frame(camera(2), 900, 40)).toBe(true);
    expect(actors.closeupCount).toBe(3);
    const closeups = actors.group.children.filter((child) =>
      child.name.startsWith("isles-closeup:"),
    ) as Mesh[];
    expect(closeups).toHaveLength(3);
    // A pose is its own shape: typing, sitting and standing differ.
    const shapes = new Set(closeups.map((mesh) => mesh.geometry));
    expect(shapes.size).toBe(3);
    // The pegs behind them are folded away.
    const head = instanced(actors)[1]!;
    const m = new Matrix4();
    head.getMatrixAt(0, m);
    expect(new Vector3().setFromMatrixScale(m).length()).toBe(0);
    // And come back as the camera leaves.
    expect(actors.frame(camera(40), 900, 40)).toBe(true);
    expect(actors.closeupCount).toBe(0);
    head.getMatrixAt(0, m);
    expect(new Vector3().setFromMatrixScale(m).length()).toBeGreaterThan(0);
    actors.dispose();
  });
});

describe("a peg figure's state", () => {
  test("it carries its state as the prototype's head pose: stale bows, tired droops, working looks down, waiting or done looks up", () => {
    expect(islesHeadPose(agent({ grey: true, mark: "blocked" }))).toBe(0.3);
    expect(islesHeadPose(agent({ mark: "fuel" }))).toBe(0.55);
    expect(islesHeadPose(agent({ mark: "blocked" }))).toBe(-0.12);
    expect(islesHeadPose(agent({ mark: "ask" }))).toBe(-0.12);
    expect(islesHeadPose(agent({ mark: "done" }))).toBe(-0.1);
    expect(islesHeadPose(agent({}))).toBe(0.12);
    expect(islesHeadPose(agent({ status: "idle" }))).toBe(0);
  });

  test("its head, hair and eyes nod together about its neck; its body stays upright", () => {
    const actors = new IslesActors(new MeshStandardMaterial());
    actors.setFigures([figure({ mark: "fuel" }, false)]);
    const [body, head, , eyes] = instanced(actors);
    const at = (mesh: InstancedMesh, index: number) => {
      const m = new Matrix4();
      mesh.getMatrixAt(index, m);
      return new Vector3().setFromMatrixPosition(m);
    };
    const upright = at(body!, 0);
    expect(upright.x).toBeCloseTo(0, 5);
    expect(upright.y).toBeCloseTo(0.38 * 0.5, 5);
    expect(upright.z).toBeCloseTo(0, 5);
    // The head turns about its own centre, at the neck: it stays put...
    expect(at(head!, 0).y).toBeCloseTo(0.86 * 0.5, 5);
    // ...while the eyes, in front of it, drop as it droops.
    expect(at(eyes!, 0).y).toBeLessThan(0.865 * 0.5 - 0.02);
    actors.dispose();
  });
});
