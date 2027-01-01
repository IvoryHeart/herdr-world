// One agent at their desk, as a piece. The Office draws each desk on show
// with it, so news about one agent redraws that desk alone, and it stands
// alone in a block, tab or window as
// `{mod: "world", props: {piece: "agent", agent: "<World's key>"}}`.
import { v_flex } from "gpui-base";
import { opened, seatingNow } from "../desks.js";
import { LS, harness, town } from "../facts.js";
import { frameOf, framed, quiet } from "../kit.js";
import { deskOf } from "../office.js";
import { agentRef } from "../play/act.js";
import { memory, selected } from "../play/memory.js";
import { dragging } from "../play/move.js";
import { sameRef } from "../play/selection.js";

export class AgentPiece {
  /** The selection frames its desk in gold. */
  follows = true;

  /** `agent`: World's key for the agent; `nested`: drawn inside another piece. */
  constructor({ agent, nested } = {}) {
    this.key = agent ?? null;
    this.nested = nested === true;
  }

  feeds() {
    return [LS];
  }

  agent() {
    return town()?.people.find((one) => one.key === this.key) ?? null;
  }

  /**
   * What it draws from World: the agent and its harness's colour, and its
   * frame when it stands alone. The selection, a slide and the dock come
   * with their own redraw.
   */
  shape() {
    const agent = this.agent();
    return JSON.stringify([
      this.nested ? null : frameOf([LS]),
      agent,
      agent && harness(agent.harness).colour,
    ]);
  }

  desk() {
    const agent = this.agent();
    if (!agent) return quiet("World has no such agent now.");
    const now = selected();
    return deskOf(agent, {
      picked: Boolean(now && sameRef(now, agentRef(agent))),
      open: !memory.moving && opened().has(seatingNow()(agent)),
    });
  }

  render() {
    if (this.nested) return this.desk();
    // Standing alone, its desk may be dragged onto a room another block shows.
    return framed(
      dragging(v_flex().size_full().p(14)),
      { needs: [LS], feeds: [LS] },
      () => this.desk(),
    );
  }
}
