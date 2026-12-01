## Context

Town draws every agent with `townCharacter` in
`web/src/world/town/townSprites.ts`: a 12 × 18 pixel character (a 14 × 20
frame with its outline), painted in the browser from a `TownLook` and cached
by look, direction, frame, pose and blink. Town scales it to
`TOWN_AGENT_SCALE` (1.4) Town pixels per character pixel
(`web/src/world/town/townLayout.ts`), and hit-testing uses the same scale.

The look an agent shows is resolved once, on the service, by the shared
resolver in `shared/worldAppearance.ts`: its chosen avatar
(`shared/appearance.ts`), else its profile's look (`AgentLook` in
`shared/agentProfile.ts`: skin, hair, `hair_style`, outfit, shirt, pants,
accessory). `world.snapshot` publishes it per terminal (`world-one-object`
task 3.1), and Town draws it through `createTownLookResolver` in
`web/src/world/town/townAppearance.ts`, else the look derived from the
agent's identity (`townLookFor`). An Apartments resident shows the look World
resolved for it (`shown_look`, drawn by `ResidentAvatar` in
`web/src/world/apartments/ApartmentsDialog.tsx`).

Poses today are stand, sit, scratch, carry and slump, facing down, up, left
and right; walking is a four-frame cycle (feet up on frames 1 and 3). A
seated agent types with frames 0 and 1, and an overflow agent napping on the
lobby floor is the standing frame turned on its side with its eyes closed.
Portraits (`townPortrait`) are the standing frame, used in peeks, reception
entries and the Inspector header with the Town skin; they draw the identity's
look (`townLookFor(key)`), so a profiled agent's portrait differs from its
desk today. `ProfileSprite.tsx` draws the character in profile editors and
Apartments resident cards.

Town's levels are town, overview, room and desk (`townLevel` in
`web/src/world/town/townCamera.ts`). The desk level starts at a zoom of 1.3
on wide Towns and 1.05 on narrow ones, and zoom reaches 5 and 4. The renderer
draws at `min(2, devicePixelRatio)` canvas pixels per CSS pixel, nearest
neighbour.

At the desk level, and inside places that open in place (Town requirement
*Places that open in place*, from `agent-university`), the camera is close
enough that one character pixel covers several screen pixels. The style
guide section "Town art at every zoom" (#1534) sets the rule: close-ups get
their own, more detailed art; exteriors keep today's art. This change is that
rule for agents.

## Goals and non-goals

Goals: one close-up agent used everywhere an agent is seen up close; the same
look gives the same agent at every zoom and in every view; crisp at rest;
within the frame and asset budgets.

Non-goals: no new appearance fields, avatar choices, look rules or uploads; no
change to far-zoom Town art, building exteriors, marks, colours or targets; no
per-building art (each building's change owns its inside, including which
poses it uses).

## Screens

| File | Shows |
| --- | --- |
| [1-closeup-agent-poses.webp](screens/1-closeup-agent-poses.webp) | Left: today's character enlarged four times. Middle: the same look as a close-up. Right: standing, walking, sitting, reading, holding a letter and sleeping. |
| [2-desk-level.webp](screens/2-desk-level.webp) | The close-up agent art at the desk level, today and with close-up agents. It shows the agent art only: its desks and tables are arranged differently from Town, and its layout is not a requirement. |

The screens come from a browser prototype with synthetic looks. The
prototype's agents use two hair styles World does not have (curly, bob); the
build uses only World's five.

Only the agents change. Town keeps its current desk and table layout at every
level; screen 2's desk and table arrangement is the prototype's, not a target,
and no layout code changes for it.

## Decisions

### D1. One close-up, from the look the agent already shows

The close-up is a second painter beside `townCharacter`, taking the same
`TownLook` and the same direction, frame, pose and blink. It paints at four
art pixels per character pixel:

- **Face:** eyes with a highlight, brows in a darker hair tone, a mouth,
  cheeks, a nose shade, ears; a blink frame closes the eyes.
- **Hair:** World's five styles (short, long, bun, cap, shaved), with a
  lighter and a darker tone of the hair colour.
- **Outfit:** shirt (collar, pocket), hoodie (hood, strings, pocket), coat
  (lapels, buttons, long hem), dress (waist, flare) and captain (jacket, two
  rows of buttons, epaulettes, cap), shaded left and right.
- **Accessory:** glasses, headset (band, ear cup, microphone), scarf, badge
  and pencil.

Every field already exists in `AgentLook`/`TownLook`, so nothing is stored and
no appearance record changes. The close-up adds no look rule: it takes the
look the agent's Town character shows, the one `world.snapshot` publishes
(`createTownLookResolver`). Portraits move
from the identity's look to that resolved look, so a peek matches the desk.
An identity-derived look still has a shirt and no accessory, as today. Tab
colour stays quiet identity on desks, tables and tags; it never recolours the
body.

**Rejected:** a separate close-up avatar set (two appearance authorities), a
second look rule for portraits, and a hair-style field beyond the five (it
would need a stored field and a catalog entry for little gain).

### D2. Poses and directions

The close-up has every pose of today's character (stand, sit, scratch, carry,
slump), the same four-frame walking cycle and the two typing frames, and three
poses for building insides: **read** (seated with an open book), **hold a
letter** (standing with an envelope) and **sleep** (lying under a blanket with
its eyes closed). The envelope's and blanket's colours are the inside's
choice. It faces front, back and right; left mirrors right, as today. A
napping overflow agent stays the standing frame turned on its side with its
eyes closed. Footprint and feet anchor match today's frame at four times the
resolution (56 × 80 art pixels for a standing agent), drawn at the same
`TOWN_AGENT_SCALE`, so seats, hit areas and walking paths are unchanged. A
place's inside may draw it larger for its own scene.

### D3. When Town uses it

| Where | Art |
| --- | --- |
| Town, overview and room levels | today's character |
| Desk level, once one Town pixel covers 2 or more canvas pixels (zoom × the renderer's resolution ≥ 2) | close-up; back to today's below 1.75 (no flicker while pinching) |
| Inside a place that opens in place | close-up |
| Peek, reception entry, Inspector header (Town skin), profile editor, Apartments resident card | close-up portrait, facing front, where it is shown large enough; else today's character |

The switch counts canvas pixels, not CSS zoom: the renderer draws at
`min(2, devicePixelRatio)` canvas pixels per CSS pixel, so on a 1x screen it
comes at zoom 2 and on a 2x screen (a phone, a high-density laptop) at zoom
1. A phone's desk level (zoom about 1.26) shows close-ups; at resolution 2
every desk-level zoom does, and the switch lies at room level. The frame
cache holds there: at most 181 close-up frames on a 2x laptop's screen
(1512 × 982), within its 256, so desk level needs no separate switch on
narrow Towns.

A portrait follows the same rule for its own size: it shows the close-up
once one of today's character pixels covers 2.8 device pixels or more
(`2 × TOWN_AGENT_SCALE`, as Town's switch), and today's character, drawn
pixelated, below that. A 24 × 34 marquee face or a 28 × 40 reception entry on
a 1x screen keeps today's character: shrinking the 56 × 80 close-up to it
would drop every other art pixel, eyes included. On a 2x screen they show the
close-up.

Every place Town draws an agent follows the table: seated agents, standing
and walking agents, agents being dragged and bus riders. Marks, status text
and accessible names stay as they are: art never carries status alone.

### D4. Crisp at rest, smooth in motion

One art pixel covers `1.4 × zoom / 4` CSS pixels, times the renderer's
resolution in canvas pixels. A close-up view settles at the nearest zoom where
one art pixel covers a whole number of canvas pixels, when such a zoom lies
within the view's allowed range and within 15% of where the camera rests;
the art is then drawn without smoothing. With today's scale that is a zoom of
20/7 (about 2.86) at resolution 1, and 10/7 (about 1.43) or 20/7 at
resolution 2, within the range of wide and narrow Towns. Crisp zooms lie 2.86 apart at resolution 1, so without the 15% reach a
zoom out from 2.86 to 2.2 would settle straight back. While the camera moves
the art is drawn smoothed. At rest where no such zoom fits, it is drawn
smoothed only as it shrinks below 2 canvas pixels per art pixel, so it never
drops rows of pixels and nearest does not draw them uneven; from 2 canvas
pixels per art pixel it is drawn sharp, as smoothing would blur the outline
(the wide desk step rests at zoom 3.6, 2.52 canvas pixels per art pixel at
resolution 2, with no crisp zoom close by). Far zooms keep today's
nearest-neighbour Town art.

### D5. Generating and caching frames

Frames are painted into canvases in the browser, as Town's art is today, and
uploaded as textures. A standing frame is 56 × 80 art pixels (about 18 KB of
texture). Frames are generated only for agents on screen at a close-up zoom,
cached by look, pose, direction, frame and blink, and evicted when no longer
shown; the cache is bounded (256 frames, about 4.5 MB). No binary
assets ship, so the web asset budget grows only by the painter's code. The
frame budget's close-up cases (`web/src/world/town/TownFrameBudget.browser.test.ts`,
in the performance lane) cover zooming across the switch on a 1x laptop
screen and on a 2x phone.

### D6. Motion

Close-ups follow Town's reduced-motion and calm rules exactly as today's
character does: under reduced motion agents reach their destination at once
instead of walking; under reduced or calm motion ambient animation (blinking,
scratching, grumbling) holds still, as it does today. The close-up adds no
animation of its own.

## Risks

- **Texture memory at a busy desk level.** Bounded cache and on-screen-only
  generation; measured in the frame budget.
- **A visible switch at the threshold.** Hysteresis (2 canvas pixels per Town
  pixel up, 1.75 down) and the
  same anchor and footprint make the switch a gain in detail, not a jump.
- **A settle the user did not ask for.** Settling moves the zoom after a
  pinch; it eases to the nearest crisp zoom and is skipped when none fits
  (out of range or more than 15% away).
- **Looks that read differently up close.** Both painters take the same look
  fields; a test renders every hair style, outfit and accessory at both sizes.

## Sources

- `web/src/world/town/townSprites.ts` (`townCharacter`, `TownLook`,
  `townLookFor`), `web/src/world/town/townAppearance.ts`
  (`createTownLookResolver`), `web/src/world/town/townLayout.ts`
  (`TOWN_AGENT_SCALE`), `web/src/world/town/townCamera.ts` (levels and zoom
  limits), `web/src/world/ProfileSprite.tsx`.
- `shared/worldAppearance.ts` (the one look resolver, published in
  `world.snapshot`), `shared/agentProfile.ts` (`AgentLook`, hair styles,
  outfits, accessories), `shared/appearance.ts` (avatar choices), `shown_look`
  (`shared/apartments.ts`) and `ResidentAvatar`
  (`web/src/world/apartments/ApartmentsDialog.tsx`; residents keep a look).
- `openspec/changes/world-one-object` task 3.1 (resolved look in the snapshot).
- Built: `web/src/world/town/townCloseup.ts` (painter, crisp zoom, frame
  cache, portraits), `web/src/world/town/townRendererCloseup.ts` (switch,
  sampling, settle).
- Town requirement *Places that open in place* (`agent-university`).
- Style guide "Town art at every zoom" (#1534).
