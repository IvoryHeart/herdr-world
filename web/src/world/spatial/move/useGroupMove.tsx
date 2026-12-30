import { useEffect, useRef, useState } from "react";
import {
  groupMoveRows,
  type GroupMovePlan,
  type GroupMoveRow,
  type GroupMoveState,
  groupMoveSummary,
  planGroupMove,
  runGroupMove,
} from "./groupMove";
import type { TownDropModel } from "./townDropRules";
import type { townMoveActions } from "./townMoveActions";
import "../peek/townPeek.css";
import "./groupMove.css";

const WORDS: Record<GroupMoveState, string> = {
  waiting: "",
  moving: "Moving…",
  moved: "Moved",
  stays: "Already there",
  refused: "Not moved",
  unknown: "May not have moved",
  skipped: "Not tried",
};

/**
 * Moving the selected agents to one room, for every view that selects
 * several (groupMove.ts): who would move, the button that starts it, then a
 * result for each. One agent goes at once, as a drop does.
 */
export function useGroupMove({
  model,
  busy,
  send,
  setMovingKey,
  refuse,
}: {
  /** The office as the move rules read it, now. */
  model: TownDropModel;
  /** A move is under way: a group waits for it. */
  busy: boolean;
  send: ReturnType<typeof townMoveActions>["sendGroupStep"];
  setMovingKey(key: string | null): void;
  /** Says why a set can't go together. */
  refuse(reason: string): void;
}) {
  const [plan, setPlan] = useState<GroupMovePlan | null>(null);
  const [rows, setRows] = useState<readonly GroupMoveRow[] | null>(null);
  const [running, setRunning] = useState(false);
  // Each move reads World and sends as the view last rendered it.
  const latest = useRef({ model, send });
  latest.current = { model, send };
  // Leaving the view stops the group: its agents could no longer be checked
  // against World as it is, nor their results be seen.
  const left = useRef(false);
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
    };
  }, []);
  /** Show who would move to `roomKey`; false when they can't go together. */
  const ask = (keys: readonly string[], roomKey: string) => {
    if (running) return false;
    if (busy) {
      refuse("Another move is under way");
      return false;
    }
    const next = planGroupMove(keys, roomKey, model);
    if ("reason" in next) {
      refuse(next.reason);
      return false;
    }
    setPlan(next);
    setRows(null);
    return true;
  };
  const start = async () => {
    if (!plan || running || rows) return;
    setRunning(true);
    setRows(groupMoveRows(plan));
    setMovingKey(`group:${plan.roomKey}`);
    try {
      await runGroupMove(plan, {
        model: () => latest.current.model,
        send: (command) => latest.current.send(command),
        onRows: setRows,
        left: () => left.current,
      });
    } finally {
      setMovingKey(null);
      setRunning(false);
    }
  };
  const close = () => {
    if (!running) setPlan(null);
  };
  return {
    ask,
    dialog: plan ? (
      <GroupMoveDialog
        title={plan.title}
        rows={rows ?? groupMoveRows(plan)}
        running={running}
        done={rows !== null && !running}
        onStart={() => void start()}
        onClose={close}
      />
    ) : null,
  };
}

/** @internal exported for its test. */
export function GroupMoveDialog({
  title,
  rows,
  running,
  done,
  onStart,
  onClose,
}: {
  title: string;
  rows: readonly GroupMoveRow[];
  running: boolean;
  done: boolean;
  onStart(): void;
  onClose(): void;
}) {
  const action = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  // The button to press next: Move, then Close once every agent has a result.
  useEffect(() => {
    if (!running) action.current?.focus({ preventScroll: true });
  }, [running]);
  return (
    <div
      className="town-peek town-peek-sheet town-group-move"
      role="dialog"
      aria-label={title}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <div className="town-peek-head">
        <b>{title}</b>
      </div>
      <ul>
        {rows.map((row) => (
          <li key={row.key} data-state={row.state}>
            <span>{row.label}</span>
            <small>
              {row.detail
                ? `${WORDS[row.state]}: ${row.detail}`
                : WORDS[row.state]}
            </small>
          </li>
        ))}
      </ul>
      <p role="status">{done ? groupMoveSummary(rows) : ""}</p>
      <div className="town-group-move-actions">
        {done ? (
          <button ref={action} type="button" onClick={onClose}>
            Close
          </button>
        ) : (
          <>
            <button type="button" disabled={running} onClick={onClose}>
              Cancel
            </button>
            <button
              ref={action}
              type="button"
              className="town-group-move-go"
              disabled={running}
              onClick={onStart}
            >
              {running ? "Moving…" : title}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
