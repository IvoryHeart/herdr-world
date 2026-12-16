/** Each scenario already owns a fresh Board; keep native journeys bounded. */
export const boardJourneys = {
  layout: [
    "renders, places and drags",
    "selects, opens and lists panes",
    "folds and unfolds",
    "tidies and undoes",
    "overview",
    "a small board fits one screen",
  ],
  work: [
    "Work stays labelled and note actions survive mobile overflow",
    "work lens shows pull requests and tickets and jumps to the agent",
    "a pull request card shows readiness and acts only after its sheet confirms",
    "starts from a workspace",
  ],
  appearance: [
    "a host's colour tints its zone and is saved under the host",
    "colours",
    "Settings change the open Board",
  ],
  groups: [
    "teams: spawned cards are strung and tabs group magnetically",
    "drags a tab onto another workspace",
    "drags an agent's card onto the bin",
    "Board's hub stands with the bin, clear of Board's controls",
    "tidy carries strung notes",
    "follows another client's changes",
    "tidy moves notes off cards",
  ],
  notes: [
    "notes and strings: pin, string, cut, send, reload, restart, close, start",
    "concurrent note edits",
    "late absent check",
    "witness follows terminals",
  ],
  drawings: ["drawings"],
  lifecycle: [
    "pulses",
    "event trace",
    "stale host Send targets",
    "live herdr-core host",
    "Board follow-ups",
  ],
} as const;

/** Files own bounded partitions; every independent scenario gets its own case. */
export const boardJourneyParts = {
  layout: { family: "layout", from: 0, to: 3 },
  arrangement: { family: "layout", from: 3, to: 6 },
  work: { family: "work", from: 0, to: 4 },
  appearance: { family: "appearance", from: 0, to: 3 },
  groups: { family: "groups", from: 0, to: 4 },
  sharing: { family: "groups", from: 4, to: 7 },
  notes: { family: "notes", from: 0, to: 4 },
  drawings: { family: "drawings", from: 0, to: 1 },
  lifecycle: { family: "lifecycle", from: 0, to: 4 },
  followups: { family: "lifecycle", from: 4, to: 5 },
} as const;

export function scenariosForBoardPart(part: keyof typeof boardJourneyParts) {
  const { family, from, to } = boardJourneyParts[part];
  return boardJourneys[family].slice(from, to);
}
