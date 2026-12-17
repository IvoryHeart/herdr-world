import { describe, expect, test } from "bun:test";
import {
  Box3,
  type Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
} from "three";
import { townLookFor } from "../spatial/look";
import { IslesActors } from "./islesActors";
import { Color } from "three";
import { islesBeanSoft } from "./islesBean";
import { islesBeanHead, islesFigure } from "./islesFigure";
import { IslesKit } from "./islesKit";
import type { IslesAgent } from "./islesModel";

const look = townLookFor("bean");
/** Its shoes: its trousers, darker (islesFigure.ts). */
const shoeOf = (pants: string) =>
  `#${new Color(pants).multiplyScalar(0.55).getHexString()}`;
const paints = (kit: IslesKit) => {
  const out: string[] = [];
  kit.root.traverse((o) => {
    const paint = o.userData.paint as { colour: string } | undefined;
    if (paint) out.push(String(paint.colour));
  });
  return out;
};
const height = (kit: IslesKit) => {
  kit.root.updateMatrixWorld(true);
  return new Box3().setFromObject(kit.root, true).max.y;
};

describe("the close-up bean (owner try 6, item 12)", () => {
  test("standing it is about 1.45 tall; seated it sits 0.44 up, its head under 1.62, in its look", () => {
    // Short hair in a shirt: nothing over its head.
    const plain = {
      ...look,
      style: 0,
      outfit: "shirt",
      accessory: "none",
    } as const;
    const standing = new IslesKit();
    islesFigure(standing, plain, "stand", { x: 0, y: 0, z: 0 });
    expect(height(standing)).toBeGreaterThan(1.4);
    expect(height(standing)).toBeLessThan(1.5);
    const seated = new IslesKit();
    islesFigure(seated, plain, "type", { x: 0, y: 0, z: 0 });
    expect(height(seated)).toBeLessThan(1.62);
    expect(paints(seated)).toContain(look.skin);
    expect(paints(seated)).toContain(look.hair);
  });

  test("it is one soft body on tiny stub feet, no legs (port-74, X36)", () => {
    for (const pose of ["stand", "type"] as const) {
      const kit = new IslesKit();
      const plain = { ...look, outfit: "shirt", accessory: "none" } as const;
      islesFigure(kit, plain, pose, { x: 0, y: 0, z: 0 });
      // In its trousers only its round bottom: one piece.
      expect(
        paints(kit).filter((c) => c === islesBeanSoft(look.pants)),
      ).toHaveLength(1);
      // Its feet: two stubs, each under 0.1 tall.
      kit.root.updateMatrixWorld(true);
      const feet: Box3[] = [];
      kit.root.traverse((o) => {
        const paint = o.userData.paint as { colour: string } | undefined;
        if (paint?.colour === shoeOf(look.pants))
          feet.push(new Box3().setFromObject(o, true));
      });
      expect(feet).toHaveLength(2);
      for (const foot of feet)
        expect(foot.max.y - foot.min.y).toBeLessThan(0.1);
    }
  });

  test("asleep its eyes are closed: no glint", () => {
    const awake = new IslesKit();
    islesBeanHead(awake, look, awake.root);
    const asleep = new IslesKit();
    islesBeanHead(asleep, look, asleep.root, { asleep: true });
    expect(paints(awake).filter((c) => c === "#ffffff")).toHaveLength(2);
    expect(paints(asleep)).not.toContain("#ffffff");
  });

  test("at a desk, a working agent's close-up keeps its head under its screen's status (port-54)", () => {
    const actors = new IslesActors(new MeshStandardMaterial());
    const seat = { x: 0, y: 1, z: 0, face: Math.PI / 2 };
    actors.setFigures([
      {
        agent: {
          key: "a",
          status: "working",
          grey: false,
          mark: null,
          place: { kind: "desk", cue: null },
          look,
        } as unknown as IslesAgent,
        spot: seat,
        seated: true,
        enclosed: false,
      },
    ]);
    const camera = new PerspectiveCamera(40, 1, 0.1, 100);
    camera.position.set(0, 2.5, -1.5);
    camera.lookAt(0, 1, 0);
    camera.updateMatrixWorld();
    actors.frame(camera, 900, 40);
    const closeup = actors.group.children.find((child) =>
      child.name.startsWith("isles-closeup:"),
    ) as Mesh;
    expect(closeup).toBeDefined();
    closeup.updateMatrixWorld(true);
    const top = new Box3().setFromObject(closeup, true).max.y;
    // The status band's foot: the screen's middle 0.69 over the seat, its
    // 0.28 height, the face's top 42 of 64 rows (islesDesks.test.ts).
    expect(top).toBeLessThan(seat.y + 0.69 + 0.14 - (42 / 64) * 0.28);
    actors.dispose();
  });
});
