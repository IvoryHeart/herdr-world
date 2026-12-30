import { useEffect, useMemo, useRef, useState } from "react";
import type { OfficeAgent } from "../officeProjectionTypes";
import { useAgentPeek } from "../spatial/peek/useAgentPeek";
import type { WorldAsk } from "../worldAsks";
import type { WorldObject } from "../worldObject";
import { ISLES_LAMP_UP } from "./islesRoomLightMeshes";
import type { IslesRoomLight } from "./islesRoofSigns";
import type { IslesStageHandle } from "./islesStage";
import "./islesRoomQuestions.css";

/** Screen pixels a metre covers before a question is shown to be read. */
const READS = 24;
/** The most shown at once, those nearest the middle of the view first. */
const MOST = 3;
/** How much room one takes over its lamp, in CSS pixels. */
const SIZE = { w: 232, h: 76, gap: 22 };

type Point = { x: number; y: number };
type Stage = Pick<IslesStageHandle, "onView" | "project" | "size">;

/**
 * Which lights' questions are read from here, and where each stands: near
 * enough, on screen, nearest the middle first, none over another.
 * @internal exported for its test
 */
export function islesQuestionsShown(
  lights: readonly IslesRoomLight[],
  stage: Pick<Stage, "project" | "size">,
): { light: IslesRoomLight; at: Point }[] {
  const { width, height } = stage.size;
  const near = lights
    .flatMap((light) => {
      const y = light.y + ISLES_LAMP_UP;
      const lamp = stage.project(light.x, y, light.z);
      const up = stage.project(light.x, y + 1, light.z);
      const across = stage.project(light.x + 1, y, light.z);
      const metre = Math.max(
        Math.hypot(up.x - lamp.x, up.y - lamp.y),
        Math.hypot(across.x - lamp.x, across.y - lamp.y),
      );
      const seen =
        lamp.front &&
        lamp.x > 0 &&
        lamp.x < width &&
        lamp.y > SIZE.h &&
        lamp.y < height;
      return seen && metre >= READS
        ? [
            {
              light,
              // Kept whole at the sides of a narrow screen.
              at: {
                x: Math.min(
                  width - SIZE.w / 2 - 8,
                  Math.max(SIZE.w / 2 + 8, lamp.x),
                ),
                y: lamp.y - SIZE.gap,
              },
              off: Math.hypot(lamp.x - width / 2, lamp.y - height / 2),
            },
          ]
        : [];
    })
    .sort((a, b) => a.off - b.off);
  const shown: { light: IslesRoomLight; at: Point }[] = [];
  for (const { light, at } of near) {
    if (shown.length === MOST) break;
    const clear = shown.every(
      (other) =>
        Math.abs(other.at.x - at.x) >= SIZE.w ||
        Math.abs(other.at.y - at.y) >= SIZE.h,
    );
    if (clear) shown.push({ light, at });
  }
  return shown;
}

/**
 * What the agents under the lights ask, beside each light once the camera is
 * near enough to read it; pressing one goes to its agent. The words are the
 * agent's own: its open question as World published it, or the one its
 * waiting screen shows, as the peek reads it.
 */
export function IslesRoomQuestions({
  stage,
  lights,
  world,
  agents,
  asks,
  onGo,
}: {
  stage: Stage | null;
  lights: readonly IslesRoomLight[];
  world: WorldObject;
  agents: ReadonlyMap<string, OfficeAgent>;
  /** Each asking agent's open question, by its node. */
  asks: ReadonlyMap<string, WorldAsk>;
  onGo(agentKey: string): void;
}) {
  const [keys, setKeys] = useState<readonly string[]>([]);
  const places = useRef(new Map<string, Point>());
  const elements = useRef(new Map<string, HTMLElement>());
  useEffect(() => {
    if (!stage) return;
    const place = () => {
      const shown = islesQuestionsShown(lights, stage);
      places.current = new Map(shown.map(({ light, at }) => [light.key, at]));
      for (const [key, element] of elements.current)
        stand(element, places.current.get(key));
      const next = shown.map(({ light }) => light.key).sort();
      setKeys((now) => (now.join("\n") === next.join("\n") ? now : next));
    };
    place();
    return stage.onView(place);
  }, [stage, lights]);
  const byKey = useMemo(
    () => new Map(lights.map((light) => [light.key, light])),
    [lights],
  );
  return (
    <div className="isles-room-questions">
      {keys.flatMap((key) => {
        const light = byKey.get(key);
        const agent = light && agents.get(light.agents[0]!);
        return agent
          ? [
              <RoomQuestion
                key={key}
                agent={agent}
                more={light.agents.length - 1}
                mark={light.mark}
                world={world}
                ask={asks.get(agent.nodeId)}
                onGo={onGo}
                place={(element) => {
                  if (element) {
                    elements.current.set(key, element);
                    stand(element, places.current.get(key));
                  } else elements.current.delete(key);
                }}
              />,
            ]
          : [];
      })}
    </div>
  );
}

/** Moves a question to its light, without a render. */
function stand(element: HTMLElement, at: Point | undefined) {
  if (at)
    element.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px) translate(-50%, -100%)`;
}

function RoomQuestion({
  agent,
  more,
  mark,
  world,
  ask,
  onGo,
  place,
}: {
  agent: OfficeAgent;
  /** How many more agents need you in this room. */
  more: number;
  mark: IslesRoomLight["mark"];
  world: WorldObject;
  ask: WorldAsk | undefined;
  onGo(agentKey: string): void;
  place(element: HTMLElement | null): void;
}) {
  // Its screen is read only while it waits with no question published.
  const peek = useAgentPeek(world, ask ? undefined : agent);
  const question = ask?.question ?? peek.question.join(" ").trim();
  return (
    <button
      ref={place}
      type="button"
      className="isles-room-question"
      data-mark={mark}
      onClick={() => onGo(agent.key)}
    >
      <b>
        {agent.displayLabel} {mark === "ask" ? "asks" : "needs you"}
        {more ? <small> +{more} more</small> : null}
      </b>
      {question ? <span>{question}</span> : null}
    </button>
  );
}
