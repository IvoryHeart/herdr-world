## 1. Design (this change)

- [x] 1.1 Proposal, design, requirement deltas and screens in `openspec/changes/town-observatory-inside/`.
- [x] 1.2 Check whether the gemini token reader covers agy logs and update the D6 table (it does not: `shared/usageHarnesses.ts` has readers for claude, codex, pi and gemini only).
- [ ] 1.3 Design approved.

## 2. Usage read

- [ ] 2.1 Pace, run items, fixer rounds, run flags and hourly runs at once in the usage analytics read (`server/src/usage/`, `shared/usageAnalytics.ts`); move the derivations out of `web/src/world/usage/usageModel.ts` and `UsageLens.tsx`.
- [ ] 2.2 Print them in the CLI `usage` read; cover them in unit tests and the cross-view test.

## 3. Town

- [ ] 3.1 Open the observatory in place (*Places that open in place*) from the building, sign and town center ring; take it out of the place window and out of the place-window scenarios of `town-place-windows` and `town-phone-civic-buildings`; keep the exterior, sign and lit windows' art unchanged.
- [ ] 3.2 Close-up dome art: tower chamber, telescope, a gauge per harness with numerals, even-use mark and name plate, with percents, reset and name as text; covered gauge; agents at work as close-up characters.
- [ ] 3.3 Gauge tags, budget card and run card.
- [ ] 3.4 The sky chart: growth, stars, fixer lines, flag rings, Stars by, constellation cards, horizon skyline with harness switch.
- [ ] 3.5 Table, By role and What World can read cards.
- [ ] 3.6 Agent peek and resident usage lines open the sky chart; retire the Usage lens.
- [ ] 3.7 Phone layout, still stars under reduced motion, keyboard order, frame budget and web asset budget.

## 4. Docs

- [ ] 4.1 `town` and `world-usage` notes: code paths, controls and edge cases.
