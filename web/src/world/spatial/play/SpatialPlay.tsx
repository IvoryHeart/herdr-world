/**
 * Find then act, in every spatial view (Town, the World view): the keys, the
 * selection's card and what they show, on top of a view that only says where
 * things are and moves its camera (playPorts.ts). Every find selects; the
 * card, its keys and Cmd+K act on what is selected.
 */

import {
  lazy,
  type RefObject,
  Suspense,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { clock } from "../../../clock";
import { openCommandBox } from "../../../commandBoxKey";
import { ContextFillBar } from "../../../components/ContextFillBar";
import { useLayer } from "../../../layerStack";
import { useLayoutPreferences } from "../../../layoutPreferences";
import type { ShortcutId, ShortcutNumber } from "../../../shortcutBindings";
import { putInBin } from "../../bin/putInBin";
import { useWorldBin } from "../../bin/useWorldBin";
import { sharedDeskStore } from "../../deskStateStore";
import { openRoomShell } from "../../floatShell";
import { openNeedsYou } from "../../needsYou";
import { townFuelGauges, townLimits, useTownLimits } from "../../places/limits";
import { markReviewed, useReviewedWork } from "../../useReviewedWork";
import { useWorldProfiles } from "../../useWorldProfiles";
import { useWorldNeedsYou } from "../../useWorldNeedsYou";
import { useWorldAsks } from "../../worldAsks";
import type { WorldSearchResult } from "../../worldSearch";
import {
  type SpatialQueue,
  spatialQueues,
  type TownNextCursor,
  townNextLabel,
  townNextStep,
} from "../next";
import { townStatusText } from "../peek/TownPeek";
import { PlayCard, usePlayKeyText } from "./PlayCard";
import { PlayFinder } from "./PlayFinder";
import { keepsFocus } from "./keys";
import { hintKey } from "./playHints";
import type { PlayKey } from "./playKey";
import { type PlaySearch, playSearch } from "./playSearch";
import { getShortcutSnapshot } from "../../../shortcutPreferences";
import { playLetterPlaces, playLetters, playLetterTyped } from "./playLetters";
import { playNearest } from "./playNearest";
import { playNumber, playNumbers } from "./playNumbers";
import { PlayGoMenu, type PlayLetterSpot, PlayLetters } from "./PlayOverlays";
import type { PlayPorts, PlaySpot } from "./playPorts";
import { type PlayAction, type PlayActionId, playActions } from "./playTable";
import {
  liveSelection,
  type SpatialRef,
  spatialRef,
  spatialSelection,
} from "./selection";
import { usePlayAnswer } from "./usePlayAnswer";
import { useKeysShown, usePlayKeys } from "./usePlayKeys";
import { usePlaySubject } from "./usePlaySubject";

const CheatSheet = lazy(() =>
  import("../../../components/ShortcutCheatSheet").then((module) => ({
    default: module.ShortcutCheatSheet,
  })),
);

const spotKey = ({ kind, key }: Pick<SpatialRef, "kind" | "key">) =>
  `${kind}:${key}`;
const QUEUE_OF = {
  "town.next": ["needs", 1],
  "town.previous": ["needs", -1],
  "play.finished": ["finished", 1],
  "play.quiet": ["quiet", 1],
  "play.busy": ["busy", 1],
} as const satisfies Partial<
  Record<ShortcutId, readonly [SpatialQueue, 1 | -1]>
>;
const EMPTY: Record<SpatialQueue, string> = {
  needs: "Nothing needs you",
  finished: "No finished work to review",
  quiet: "No quiet agents",
  busy: "Nobody is busy",
};
const NOTHING = "Select something first";

type Letters = {
  spots: readonly (PlayLetterSpot & { ref: SpatialRef })[];
  labels: ReadonlyMap<string, string>;
  places: ReadonlyMap<string, { x: number; y: number }>;
  typed: string;
};

/**
 * The selection as one step of Escape and Back. It is made anew with each
 * selection, so it stands above the camera step or building that came with
 * it: letting go comes first, then going back out. A desktop's browser Back is
 * the agent window's, not the selection's, and a phone's window over the map
 * is left before what is selected under it.
 */
function SelectionLayer({
  root,
  covered,
  onEnd,
}: {
  root: RefObject<HTMLDivElement | null>;
  covered: boolean;
  onEnd(): void;
}) {
  useLayer(!covered, onEnd, {
    element: () => root.current,
    stays: true,
    fromFields: false,
    phoneBackOnly: true,
  });
  return null;
}

/**
 * Moves the focus to the card, or to the field its answer is written in;
 * never out of a field, a terminal or a dialog.
 */
function focusPlayCard(root: HTMLElement | null) {
  if (keepsFocus(document.activeElement)) return;
  (
    root?.querySelector<HTMLElement>(".play-card .play-answer input") ??
    root?.querySelector<HTMLElement>(".play-card[tabindex]")
  )?.focus({ preventScroll: true });
}

export default function SpatialPlay({ ports }: { ports: PlayPorts }) {
  const { world, office } = ports;
  const { mobile: phone } = useLayoutPreferences();
  /** Windows over the map: a phone's cover it. */
  const covering = phone ? ports.windowsOpen : 0;
  const asks = useWorldAsks();
  const published = useWorldNeedsYou();
  // A stop noticed or reviewed moves work between the lists.
  useReviewedWork();
  const queues = spatialQueues(world, asks, useWorldBin());
  const [askId, setAskId] = useState<string | null>(null);
  const now = usePlaySubject({ ports, queues, asks, published, askId });
  const { ref, subject, agent, room, leaf } = now;
  const selected = ref ? spotKey(ref) : null;
  /** The open building; selected itself, it and its selection are one step. */
  const inside = ports.inside ? spotKey(ports.inside) : null;
  const name =
    agent?.displayLabel ??
    room?.displayLabel ??
    (subject?.kind === "place" ? subject.name : "");
  const keyText = usePlayKeyText();
  /** The agent given the Town Master role, if any. */
  const holder = useWorldProfiles().town_master;
  const root = useRef<HTMLDivElement>(null);

  /* ---------- What is said for a moment ---------- */
  const [said, setSaid] = useState("");
  const saidTimer = useRef<number | null>(null);
  const say = (text: string) => {
    setSaid(text);
    if (saidTimer.current !== null) clock.clearTimeout(saidTimer.current);
    saidTimer.current = clock.setTimeout(() => setSaid(""), 2_600);
  };
  useEffect(
    () => () => {
      if (saidTimer.current !== null) clock.clearTimeout(saidTimer.current);
    },
    [],
  );

  /* ---------- Finding ---------- */
  const cursors = useRef<Partial<Record<SpatialQueue, TownNextCursor>>>({});
  const select = (next: SpatialRef | null) =>
    spatialSelection.set(next ? [next] : []);
  /**
   * What finds a thing or opens a question on its card moves the focus to the
   * card: it is read out, and the next Enter is the card's, not that of the
   * button pressed last. Asked by the press itself and done in that same
   * draw, so a later update never takes the focus from where it went since.
   */
  const [toCard, setToCard] = useState(0);
  const focusCard = () => setToCard((asked) => asked + 1);
  useEffect(() => {
    if (toCard && !phone) focusPlayCard(root.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toCard]);
  const pick = (next: SpatialRef) => {
    select(next);
    focusCard();
  };
  const agentRef = (leafId: string | null): SpatialRef | null => {
    const at = office.roster.find(({ agent }) => agent.key === leafId)?.agent;
    return at
      ? {
          kind: "agent",
          key: at.key,
          connectionId: at.currentPaneRef.connectionId,
          generation: at.currentPaneRef.generation,
        }
      : null;
  };
  const step = (queue: SpatialQueue, direction: 1 | -1) => {
    const order = queues[queue];
    const at = townNextStep(
      order.map(({ key }) => key),
      cursors.current[queue] ?? null,
      direction,
    );
    cursors.current[queue] = at;
    if (!at) return say(EMPTY[queue]);
    const item = order[at.index]!;
    const found = agentRef(item.leafId);
    setAskId(item.key.startsWith("ask:") ? item.key.slice(4) : null);
    if (found) {
      pick(found);
      ports.goTo(found);
    }
    // Its agent isn't on the map: the question itself is in Needs you.
    else {
      select(null);
      openNeedsYou(item.key);
    }
    const id = (
      Object.entries(QUEUE_OF) as [
        ShortcutId,
        readonly [SpatialQueue, 1 | -1],
      ][]
    ).find(([, [of, way]]) => of === queue && way === 1)![0];
    say(
      townNextLabel(at.index, order.length, phone ? "" : (keyText(id) ?? "")),
    );
  };

  /* ---------- Acting ---------- */
  const [answering, setAnswering] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [hint, setHint] = useState<{ label: string; key: string } | null>(null);
  const answer = usePlayAnswer({
    leaf,
    ask: now.ask,
    prompt: now.report.conversation?.pending_prompt ?? null,
    reread: now.report.retry,
  });
  const answerOpen = selected !== null && answering === selected;
  const confirmOpen = selected !== null && confirming === selected;
  const closeAnswer = () => {
    setAnswering(null);
    answer.clear();
  };
  const send = () => {
    if (!answer.ready) {
      if (answer.question && !answer.question.elsewhere)
        say("Choose an answer first");
      return;
    }
    const to = selected;
    void answer.send().then((sent) => {
      const [at] = spatialSelection.get();
      if (sent === null) {
        // Moved on since: its own card says why, on the way back to it.
        if (!at || spotKey(at) !== to)
          ports.toast("error", `Your answer to ${name} wasn't taken`);
        return;
      }
      // Another one's question may be open by now.
      setAnswering((open) => (open === to ? null : open));
      say(`Sent “${sent}” to ${name}`);
    });
  };
  const actions = subject ? playActions(subject) : [];
  const run: Record<PlayActionId, () => void> = {
    answer: () => {
      setConfirming(null);
      setAnswering(selected);
      focusCard();
    },
    chat: () => {
      if (agent) ports.openChat(agent.key);
      else if (room) ports.openRoom(room.key);
      else if (ref) ports.openPlace(ref.key);
    },
    terminal: () => {
      if (agent) return void ports.openTerminal(agent.nodeId);
      if (now.shell)
        openRoomShell(now.shell).catch((cause: unknown) =>
          ports.toast(
            "error",
            cause instanceof Error ? cause.message : String(cause),
          ),
        );
    },
    move: () => agent && ports.move(agent.key),
    newAgent: () => ports.newAgent(agent?.roomKey ?? room?.key ?? null),
    details: () => agent && ports.details(agent.key),
    done: () =>
      void now.report.markShown(
        (leaf, stop) => markReviewed(sharedDeskStore(), leaf, stop),
        name,
        ports.toast,
      ),
    team: () => agent?.deskKey && ports.team(agent.deskKey),
    bin: () => {
      setAnswering(null);
      setConfirming(selected);
      focusCard();
    },
  };
  const act = (action: PlayAction, byPointer: boolean) => {
    if (action.why) return say(`${action.label}: ${action.why}`);
    // A finish is marked by the report it was read from.
    if (action.id === "done" && !now.report.review.ready)
      return say("Still reading its report");
    const key = keyText(action.shortcut);
    setHint(
      byPointer && !phone && key && hintKey(action.id)
        ? { label: action.label, key }
        : null,
    );
    run[action.id]();
  };
  const bin = () => {
    setConfirming(null);
    if (leaf)
      void putInBin(leaf, ports.view).then((held) => {
        if (held) select(null);
      });
  };
  // A phone's window opens over the map and takes over from the card, so one
  // Back returns to the plain map and the next leaves it. What is chosen under
  // a window, in the search, stays.
  const covered = useRef(0);
  useEffect(() => {
    if (covering > covered.current) spatialSelection.set([]);
    covered.current = covering;
  }, [covering]);
  // Closed, the open building is let go of with the same step.
  const opened = useRef(inside);
  useEffect(() => {
    const was = opened.current;
    opened.current = inside;
    if (was && was !== inside && was === selected) select(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inside]);
  // An open answer, a waiting confirm and a hint belong to the selection
  // they were opened on: coming back to it starts afresh.
  useEffect(() => {
    setHint(null);
    setAnswering(null);
    setConfirming(null);
    answer.unmark();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  /* ---------- Letters ---------- */
  const [letters, setLetters] = useState<Letters | null>(null);
  const latestPorts = useRef(ports);
  latestPorts.current = ports;
  /** What is in view now, from the corner the letters are placed from. */
  const inView = () => {
    const box = root.current?.getBoundingClientRect();
    if (!box) return null;
    const spots = latestPorts.current.spots().map((spot) => ({
      ref: spot.ref,
      key: spotKey(spot.ref),
      label: spot.label,
      x: spot.x - box.left,
      y: spot.y - box.top,
    }));
    return { box, spots };
  };
  const showLetters = () => {
    if (letters) return setLetters(null);
    const seen = inView();
    if (!seen?.spots.length) return say("Nothing in view");
    const { box, spots } = seen;
    const labels = playLetters(
      spots,
      { x: box.width / 2, y: box.height / 2 },
      getShortcutSnapshot().preset.bindings["play.letters"],
    );
    setLetters({
      spots,
      labels,
      places: playLetterPlaces(spots, labels, box),
      typed: "",
    });
  };
  // They stand where things were: a camera that moves puts them away. Not
  // between a code's two letters, where the least scroll, or Town making room,
  // would lose the first and leave the second to the map: those that can still
  // be meant go along with their things.
  const lettered = letters !== null;
  useEffect(
    () =>
      lettered
        ? latestPorts.current.onCamera(() =>
            setLetters((held) => {
              const seen = held?.typed ? inView() : null;
              if (!held || !seen) return null;
              return {
                ...held,
                // One out of view now can still be typed.
                places: playLetterPlaces(seen.spots, held.labels, seen.box),
                spots: held.spots.map(
                  (spot) =>
                    seen.spots.find(({ key }) => key === spot.key) ?? spot,
                ),
              };
            }),
          )
        : undefined,
    [lettered],
  );
  const typeLetter = (letter: string) => {
    if (!letters) return;
    const typed = letters.typed + letter;
    const hit = playLetterTyped(letters.labels, typed);
    if (hit === "more") {
      const labels = new Map(
        [...letters.labels].filter(([, label]) => label.startsWith(typed)),
      );
      const spots = letters.spots.filter(({ key }) => labels.has(key));
      return setLetters({ ...letters, spots, labels, typed });
    }
    setLetters(null);
    if (hit === "none") return say(`Nothing at ${typed}`);
    const at = letters.spots.find(({ key }) => key === hit.key)?.ref;
    if (!at) return;
    // As it is now: it may have ended, or run anew, since the letters showed.
    const now = at.kind === "place" ? at : spatialRef(office, at.kind, at.key);
    if (now) pick(now);
    else say(`Nothing at ${typed}: it has ended`);
  };

  /* ---------- Numbers ---------- */
  const recall = (number: ShortcutNumber) => {
    const held = playNumber(
      number,
      playNumbers.get(),
      (one) => liveSelection([one], office).length > 0,
    );
    if (held.kind === "empty") return say(`${number} is empty: it has ended`);
    if (held.kind === "island") {
      if (!ports.goIsland(held.index)) say(`There is no island ${number}`);
      return;
    }
    // The second press flies there.
    if (spotKey(held.selection) === selected) return ports.goTo(held.selection);
    pick(held.selection);
  };
  const assign = (number: ShortcutNumber) => {
    if (!ref) return say(NOTHING);
    playNumbers.assign(number, ref);
    say(`${name} is number ${number}`);
  };

  /* ---------- Keys ---------- */
  const [help, setHelp] = useState(false);
  const arrow = (direction: Parameters<typeof playNearest>[2]) => {
    const spots = ports.spots();
    const box = root.current?.getBoundingClientRect();
    if (!box || !spots.length) return false;
    const flat = spots.map((spot: PlaySpot) => ({
      key: spotKey(spot.ref),
      x: spot.x,
      y: spot.y,
    }));
    const from = flat.find(({ key }) => key === selected) ?? {
      key: null,
      x: box.left + box.width / 2,
      y: box.top + box.height / 2,
    };
    const hit = playNearest(flat, from, direction);
    const found = spots.find((spot) => spotKey(spot.ref) === hit);
    if (found) pick(found.ref);
    return true;
  };
  const shortcut = (id: ShortcutId): boolean => {
    const find = QUEUE_OF[id as keyof typeof QUEUE_OF];
    if (find) {
      step(find[0], find[1]);
      return true;
    }
    const told = (why: string | null) => {
      if (why) say(why);
      return true;
    };
    const number = /^play\.(number|assign)([1-9])$/.exec(id);
    if (number) {
      const n = Number(number[2]) as ShortcutNumber;
      if (number[1] === "number") recall(n);
      else assign(n);
      return true;
    }
    if (id.startsWith("stage.") || id.startsWith("go.")) {
      const island = /^stage\.island([1-9])$/.exec(id);
      if (island) {
        const n = Number(island[1]);
        return told(ports.goIsland(n - 1) ? null : `There is no island ${n}`);
      }
      if (id === "go.townMaster") {
        const master = world.leaves.find(
          (one) =>
            holder !== null &&
            one.connectionId === holder.connection_id &&
            one.terminalId === holder.terminal_id,
        );
        const found = agentRef(master?.id ?? null);
        if (!found) return told("The Town Master isn't here now");
        pick(found);
        ports.goTo(found);
        return true;
      }
      return told(id.startsWith("go.") ? ports.goPlace(id) : ports.stage(id));
    }
    if (id === "play.letters") showLetters();
    else if (id === "play.help") setHelp(true);
    else {
      const action = actions.find((one) => one.shortcut === id);
      if (action) act(action, false);
      else if (id === "play.newAgent") ports.newAgent(null);
      // Enter with nothing selected is the page's own.
      else if (id === "play.chat") return false;
      else say(NOTHING);
    }
    return true;
  };
  const onKey = (key: Exclude<PlayKey, { kind: "leader" }>) => {
    switch (key.kind) {
      case "shortcut":
        return shortcut(key.id);
      case "letter":
        typeLetter(key.letter);
        return true;
      case "choice":
        if (!confirmOpen) answer.mark(key.number);
        return true;
      case "send":
        if (confirmOpen) bin();
        else send();
        return true;
      case "arrow":
        return arrow(key.direction);
      default:
        return true;
    }
  };
  const { menu, endLeader } = usePlayKeys({
    off: phone,
    mode: letters ? "letters" : answerOpen || confirmOpen ? "answer" : "map",
    map: ports.map,
    onKey,
  });
  const keysShown = useKeysShown() && !phone;
  useEffect(() => {
    const element = document.querySelector(ports.map);
    if (!keysShown || !element) return;
    element.toggleAttribute("data-play-keys", true);
    return () => void element.toggleAttribute("data-play-keys", false);
  }, [keysShown, ports.map]);

  /* ---------- The one search ---------- */
  const refOf = ({ kind, nodeId, id }: WorldSearchResult) =>
    kind === "room" ? spatialRef(office, "room", id) : agentRef(nodeId);
  const finder: PlaySearch = {
    takes: (result) => refOf(result) !== null,
    look(result) {
      const found = refOf(result);
      if (found) ports.goTo(found);
    },
    choose(result) {
      const found = refOf(result);
      if (!found) return;
      // The search box hands its focus on as it closes (`focus`).
      select(found);
      ports.goTo(found);
    },
    next: (direction) => step("needs", direction),
    focus() {
      if (phone || !root.current?.querySelector(".play-card[tabindex]"))
        return false;
      focusPlayCard(root.current);
      return true;
    },
    selected: () =>
      subject
        ? {
            name,
            actions: actions.map((action) => ({
              id: action.id,
              label: action.label,
              shortcut: action.shortcut,
              why: action.why,
              run: () => act(action, false),
            })),
          }
        : null,
  };
  const latestFinder = useRef(finder);
  latestFinder.current = finder;
  useEffect(
    () =>
      playSearch.offer({
        takes: (result) => latestFinder.current.takes(result),
        look: (result) => latestFinder.current.look(result),
        choose: (result) => latestFinder.current.choose(result),
        next: (direction) => latestFinder.current.next(direction),
        focus: () => latestFinder.current.focus(),
        selected: () => latestFinder.current.selected(),
      }),
    [],
  );

  /* ---------- Escape and Back, one step at a time ---------- */
  const stays = { element: () => root.current, stays: true, fromFields: false };
  // Typing the answer's words is this layer's own field.
  useLayer(answerOpen, closeAnswer, { ...stays, fromFields: true });
  useLayer(confirmOpen, () => setConfirming(null), stays);
  useLayer(letters !== null, () => setLetters(null), {
    element: () => root.current?.querySelector(".play-letters") ?? null,
  });
  useLayer(menu !== null, endLeader, {
    element: () => root.current?.querySelector(".play-menu") ?? null,
  });

  /* ---------- Its fuel ---------- */
  const gauges = townFuelGauges(townLimits(useTownLimits()), clock.now());
  const mine = agent
    ? gauges.filter(({ harness, stale }) => harness === agent.harness && !stale)
    : [];
  // Several accounts of one harness: which is this agent's isn't known here.
  const fuel = mine.length === 1 ? mine[0]! : null;

  return (
    <div ref={root} className="spatial-play" data-play-view={ports.view}>
      {selected && selected !== inside ? (
        <SelectionLayer
          key={selected}
          root={root}
          covered={covering > 0}
          onEnd={() => select(null)}
        />
      ) : null}
      {letters ? (
        <PlayLetters
          spots={letters.spots}
          labels={letters.labels}
          places={letters.places}
          typed={letters.typed}
        />
      ) : null}
      {menu ? (
        <PlayGoMenu
          leader={menu}
          islands={ports.islands()}
          onPick={(id) => {
            endLeader();
            shortcut(id);
          }}
        />
      ) : null}
      <p className="play-said" role="status">
        {said}
      </p>
      {subject ? (
        <PlayCard
          phone={phone}
          small={selected === inside}
          under={ports.choosing}
          name={name}
          status={agent?.semanticStatus ?? subject.kind}
          state={
            agent
              ? townStatusText(agent)
              : subject.kind === "room"
                ? "Room"
                : "Building"
          }
          where={
            agent
              ? (office.rooms.find(({ key }) => key === agent.roomKey)
                  ?.displayLabel ?? "")
              : ""
          }
          bars={
            agent ? (
              <span className="play-card-bars">
                {now.fill && !agent.stale ? (
                  <ContextFillBar fill={now.fill} variant="inline" />
                ) : null}
                {agent.usageStop ? (
                  <span className="play-fuel" data-level="out">
                    Out of fuel
                  </span>
                ) : fuel ? (
                  <span
                    className="play-fuel"
                    data-level={fuel.lowest.left <= 20 ? "low" : "ok"}
                    role="img"
                    aria-label={`Fuel: ${Math.round(fuel.lowest.left)}% left, ${fuel.lowest.label}`}
                  >
                    <i style={{ width: `${fuel.lowest.left}%` }} />
                  </span>
                ) : null}
              </span>
            ) : null
          }
          actions={actions}
          answer={{
            ...answer,
            open: answerOpen,
            mark: (number, byPointer) => {
              answer.mark(number);
              if (byPointer) focusCard();
            },
            // Blocked, and its prompt isn't one World can read whole.
            unreadable:
              agent?.semanticStatus === "blocked" &&
              (now.report.conversation !== null || now.report.failed),
            reading: !now.report.conversation && !now.report.failed,
            send,
            cancel: closeAnswer,
          }}
          confirm={
            confirmOpen
              ? {
                  text: `Put ${name} in the bin?`,
                  label: "Put in bin",
                  run: bin,
                  cancel: () => setConfirming(null),
                }
              : null
          }
          hint={hint}
          onAction={act}
          onNext={() => step("needs", 1)}
          onClose={() => select(null)}
        />
      ) : phone ? null : (
        <PlayFinder
          queues={queues}
          onStep={(queue) => step(queue, 1)}
          onNewAgent={() => ports.newAgent(null)}
          onFind={() => openCommandBox()}
        />
      )}
      {help
        ? createPortal(
            <Suspense fallback={null}>
              <CheatSheet onClose={() => setHelp(false)} />
            </Suspense>,
            document.body,
          )
        : null}
    </div>
  );
}
