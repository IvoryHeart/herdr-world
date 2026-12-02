## 1. Design (this change)

- [x] 1.1 Proposal, design, requirement deltas and screens in `openspec/changes/town-closeup-agents/`.
- [x] 1.2 Design approved (the spec merge counts as design approval, 2026-12-01).

## 2. Close-up agent

- [x] 2.1 Close-up painter beside `townCharacter`, in `web/src/world/town/townCloseup.ts` (`townSprites.ts` is near the file-size limit), from the same `TownLook`: face, five hair styles, five outfits, six accessories, blink.
- [x] 2.2 Poses stand, sit, scratch, carry, slump, the four-frame walking cycle and typing frames, read, hold a letter and sleep; front, back and right, left mirrored; same footprint, feet anchor and `TOWN_AGENT_SCALE`.
- [x] 2.3 Bounded frame cache keyed by look, pose, direction, frame and blink; on-screen-only generation and eviction.
- [x] 2.4 Unit test: every hair style, outfit and accessory renders at both sizes from one look; an identity-derived look keeps a shirt and no accessory.

## 3. Town

- [x] 3.1 Desk level switch at 2 canvas pixels per Town pixel (zoom × renderer resolution), back at 1.75, for seated, standing, walking, dragged and bus-riding agents, keeping seats, targets and paths.
- [x] 3.2 Crisp settle (nearest zoom with whole canvas pixels per art pixel, when in range) and smoothing while moving.
- [x] 3.3 Close-up portraits (today's character where shown below twice Town's character scale in device pixels) in the peek, reception entry, Inspector header, profile editor and Apartments resident card, drawn from the agent's resolved look (the one its Town character shows), not `townLookFor(key)`; no second look rule.
- [x] 3.4 Reduced and calm motion: the close-up holds still what today's character holds still.
- [x] 3.5 Frame budget cases (performance lane) zooming across the switch with a full room on 1x and 2x screens; web asset headroom checked.

## 4. Docs

- [x] 4.1 Town and appearance notes: code paths, the zoom switch and where close-ups appear.
