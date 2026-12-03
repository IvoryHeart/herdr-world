## 1. Design (this change)

- [x] 1.1 Proposal, design, requirement deltas and screens in `openspec/changes/town-observatory-inside/`.
- [x] 1.2 Check whether the gemini token reader covers agy logs and update the D6 table (it does not: `shared/usageHarnesses.ts` has readers for claude, codex, pi and gemini only).
- [x] 1.3 Design approved.

## 2. Usage read

- [x] 2.1 Pace, run items, fixer rounds, run flags and hourly runs at once in the usage analytics read (`server/src/usage/`, `shared/usageAnalytics.ts`); move the derivations out of `web/src/world/usage/usageModel.ts` and `UsageLens.tsx`.
- [x] 2.2 Print them in the CLI `usage` read; cover them in unit tests and the cross-view test.
- [x] 2.3 Say per harness how far back the bounded reader read the window's logs (`logs` on each source, `runs.reach`), and print it in the CLI.

## 3. Town

- [x] 3.1 Open the observatory in place (*Places that open in place*) from the building, sign and town center ring; take it out of the place window and out of the place-window scenarios of `town-place-windows` and `town-phone-civic-buildings`; keep the exterior, sign and lit windows' art unchanged.
- [x] 3.2 Close-up dome art: tower chamber, telescope, a gauge per harness with numerals, even-use mark and name plate, with percents, reset and name as text; covered gauge; agents at work as close-up characters.
- [x] 3.3 Gauge tags, budget card and run card.
- [x] 3.4 The sky chart: growth, stars, fixer lines, flag rings, Stars by, constellation cards, horizon skyline with harness switch.
- [x] 3.5 Table, By role and What World can read cards.
- [x] 3.6 Agent peek and resident usage lines open the sky chart; retire the Usage lens.
- [x] 3.7 Phone layout, still stars under reduced motion, keyboard order, frame budget and web asset budget.
- [x] 3.8 Labels legible at the zoom the place opens at; the chart's one-line key, all seven days and the unread part of the week; a week-only reading leads its dial with the week; the framed constellation removed.

- [x] 3.9 Observatory v2 (`screens/v2/README.md`): Limits boards with the even-use line, verdicts and the Other harnesses board; agents on the floor; the plaque; This week with the Tokens / Time at work split, day bars, What used the most and runs-list cards; the dome gauges and sky chart (3.2, 3.4, 3.8's chart) removed; the `many` usage fixture.
- [x] 3.10 The service derives each harness's week tokens and time at work per day, its share and the unused harnesses; the CLI prints them; the cross-view test checks Limits, This week and the CLI agree.
- [x] 3.11 Panels scroll inside the place, built once in the shared in-place frame (`TownInPlaceScroll`): card and sheet bodies, the observatory's boards, Other harnesses (every row) and What used the most (every row; the whole This week board on a phone).

## 4. Docs

- [x] 4.1 `town` and `world-usage` notes: code paths, controls and edge cases.
