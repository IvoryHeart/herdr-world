## Context

Apartments (`world-surfaces/apartments`) keeps every agent that is not
running: up to 5,000 residents across hosts, found in harness histories, seen
ending, retired by the bus, or moved in as an away agent's conversation after
a runtime restart (`world-agent-identity`). Today Town's building, the town center ring and
Board's hub open one list dialog. This change keeps the building's outside as
it is and turns its inside into a place in Town: a lobby and one block per
harness. Residents sleep in flats sorted by the day they moved in. One search
still reaches everyone.

Screens are from a prototype with synthetic residents. Its Town exterior is a
stand-in; the real exterior stays as today, with the rest of Town dimmed
around it. Its plate and path labels ("Claude", "The complex") are the
prototype's; the build uses the names in D1 and D2.

| Screen | Shows |
| --- | --- |
| ![Lobby and blocks](screens/1-lobby.webp) | The lobby with its concierge and resident board, and four harness blocks. Each block shows its newest residents asleep, with today on the bottom floor and yesterday above. Name tags show name and time moved in. |
| ![Older floors](screens/2-older-floors.webp) | The Claude block grown upward by day. Each day plate names its day, how many moved in and how many more it holds. The other blocks dim. |
| ![Resident](screens/3-resident.webp) | A resident's card pinned to its flat: facts, summary, last report, linked work, Resume in room, Read history and Evict. |
| ![Search everyone](screens/4-search.webp) | The concierge's search across every block. |
| ![Directory](screens/5-directory.webp) | A block's directory: days in pages, with residents and floor numbers. |
| ![Phone](screens/6-phone.webp) | A phone: the lobby and one block fill the width. |

## Goals / Non-Goals

**Goals:** see residents in Town where they live; find any of thousands
quickly; keep every rule Apartments has today.

**Non-goals:**
- New admission, census or resume rules.
- New stores.
- Changing the exterior.
- Changing Board's hub, which keeps its window.

## Decisions

### D1. The exterior stays; the inside opens in place

The building, its green sign, its place left (or right) of the plaza, the bus
arrivals and the sign's count are unchanged. In Town, pressing the building,
its sign or **Buildings → Apartments** in the town center ring opens it in
place. The levels, dimming, way out, keyboard controls and reduced motion are
the Town requirement *Places that open in place* (from `agent-university`);
this design says only what the levels hold:

- **First level:** the lobby, with its away line and **Resume agents** when
  agents are away (D10), and the harness blocks (D2, D3). The building does
  not grow.
- **Second level:** one block's older floors (D5), which grow that block
  upward.

The location path reads Town › Apartments › Claude Code older floors.

Board's hub (**Past sessions**) keeps opening the residents in its window,
with its away line and **Resume agents**: Board has no building to open. A town too small for the building (the lot
code returns none) has nothing to open in place, so there the ring keeps the
window too. Elsewhere this replaces the Apartments rows of the place-window
requirements (`town-place-windows`, and the phone sheet of
`town-phone-civic-buildings`), in those changes' deltas or in the Town spec
once they are archived.

### D2. One block per harness

The service publishes each harness's resident count, summed over every host,
with its counts for today and yesterday (D8). Town draws one block per
harness that has at least one resident, in a fixed order: Claude Code, Codex,
Pi, Oh My Pi, then the others by name. A resident whose harness is not
recorded (the store allows it) lives in an **Other** block, so every resident
has a block. Each block shows a plate with the harness's product name from
`shared/harnessLabels.ts` (its ID when it has none) and its count, for
example "Claude Code 2,431". The lobby's board repeats the counts.

| Harness | Moves in by | Block when it has residents | Resume in room |
| --- | --- | --- | --- |
| Claude Code | census, observed ending, bus | yes | yes (`claude --resume`) |
| Codex | census, observed ending, bus | yes | yes (`codex resume`) |
| Pi | census, observed ending, bus | yes | not supported: World has no resume mapping for Pi |
| Oh My Pi | census, observed ending, bus | yes | not supported: no resume mapping |
| Kimi, Grok, Muse, Antigravity and any other harness Herdr detects (OpenCode, Cursor, …) | observed ending, bus (no census) | yes | not supported: no resume mapping |

An away agent's conversation moves in too, by the route
`world-agent-identity` already delivers (task 7.5): after a runtime restart,
an away agent's current conversation is listed from its agent record as a
found resident naming that agent (`away_agent_id`; `readApartments` lists
every conversation agent records hold, and the service hides what runs now),
for any harness whose conversation World knows. It lives in its harness's block like any resident (D10). This design
adds no route and changes none.

A harness without residents has no block. When no harness has any, the
lobby says "No one lives here yet" and explains how agents move in.

### D3. Flats: the newest residents asleep

A block's two lowest floors are today and yesterday, each holding a fixed
number of flats (three on a wide screen). A flat shows one resident asleep:
it uses the resident's kept or fallback look from today's rules, drawn as the
close-up character in its sleep pose (`town-closeup-agents`), under a blanket
in its kept colour (its terminal colour, else the plain tile). Its name tag
shows the name and the time it moved in, and opening the tag opens the
resident. The service returns each floor's newest residents (D8); the browser
does not pick them from a longer list.

A day with more residents than flats shows its newest, and its floor plate
says how many more it holds. A block therefore stays the same size at any
count. An empty flat is made up and dark.

### D4. The resident card

The tag opens today's resident detail as a card pinned to the flat, with the
same content and actions. Its portrait is the close-up character facing
front, as `town-closeup-agents` requires for the resident card.
- facts (harness, project, room, host, moved in and why, including "Away"
  for an away agent's conversation, D10);
- the usage line (change `apartments-resident-usage`);
- summary, last report and linked work;
- **Resume in room**, with the room picker and the manual command;
- **Read history**;
- **Evict…** → **Evict** / **Keep**.

Today's refusals apply unchanged, for example "World cannot resume this
agent: …" and "Connect <host> to resume it there.". On a phone the card is a
sheet with the building above it.

### D5. Older floors grow upward

Each block's plate offers **older floors**, the second level. Pressing it
grows that block upward with one floor per day, the newest days nearest the
ground, at most one directory page of days at a time (six on a wide screen),
so its height is bounded. The floors rise over dimmed Town above the
building and fold back when the level is left; no lot moves. The other
blocks dim, and their plates stay pressable. Each floor's plate reads,
for example, "Fri 27 Nov · 20 moved in · +17 more". Pressing the plate lists
all of that day's residents, newest first, and each row opens the resident.

The **Directory** lists the block's days in pages ("Wed 25 Nov – Today ·
149 residents · floors 1–6"). Choosing a page brings those days down to the
lobby level. After the last page it shows how many earlier residents remain,
reachable by search.

### D6. Search everyone

The concierge in the lobby opens today's search across every block, unchanged
(`searchApartments` in `shared/apartments.ts` over the listed residents): name,
harness, project or folder, room, host, summary or report, issue or PR
number, repository, and run or move-in day. It shows the newest 200 matches.
A result opens the resident, and the camera moves to its block and floor when
that floor is shown.

### D7. Resume walks the resident out

After the shared launcher confirms the start, the resident wakes. It climbs
out of bed, walks down to the lobby and out of the door toward its room. Its
flat empties, because a running session's resident is hidden (today's rule).
The new desk then lights in the room. A refused resume leaves the resident
asleep and shows the reason in its card. Under reduced motion, the flat
empties and the desk gets a still highlight.

### D8. One World object

The service already owns residents. Blocks, counts and floors come from it;
the browser never counts residents by harness or day, nor picks a floor's
residents, itself. The sign's and hub's counts move to the same published
total.

- **Published:** `world.snapshot` carries, for each harness, its resident
  count summed over hosts and its counts for today and yesterday, and the
  total. They are added to the cross-view test.
- **Queried:** `world.apartments.list` gains a query by harness, day and page
  that returns each day's count and its newest residents, and the
  directory's pages of days. Rows keep their host (connection ID and label),
  so a card still acts on the resident's own host.

A resident's move-in day is the calendar day of its `moved_out_at` (for a
found resident, its transcript's last write) in the service's local time;
"today" and "yesterday" follow the same clock. Both read the residents from
World's agent store (the `apartment*` facts `readApartments` lists, since
`world-agent-identity` task 7.5 retired `apartment_residents`), with a harness
filter. Search, resume and eviction stay on their RPCs. Camera, the open
level, the grown block and the open card are per-browser presentation.

### D9. Close-up art, phone and access

- **Art:** the inside follows the style guide's "Town art at every zoom"
  (#1534): new close-up art at four art pixels per Town pixel, never the
  exterior enlarged. Its pieces are the lobby, flats, beds, plates and the
  concierge. Residents are close-up characters (`town-closeup-agents`) in
  its sleep and walk poses, which this design may draw larger for its scene.
  Names, counts and actions are text and buttons over the art; painted
  plates carry only short lettering.
- **Phone:** the lobby and one block fill the width. A block chooser names
  each block and its count, so no block is reachable only by panning or
  swiping.
- **Phone:** the away line and **Resume agents** (D10) sit at the top of the
  lobby, above the block chooser.
- **Access:** beyond the shared rule, Tab order runs lobby (the away line's
  **Resume agents** first), then blocks in order, then flats bottom up.
- **Motion:** the walk-out becomes a still state under reduced motion (D7).
  The drifting z's are ambient animation and hold still under reduced or calm
  motion, as Town's ambient animation does.

### D10. Away agents after a runtime restart

`world-agent-identity` already brings agents back after a runtime restart
(tasks 7.5 and 9.2; `ResumeAgents` in `web/src/world/apartments/` on that
change's branch). The new inside keeps it whole and changes none of its
identity or resume rules:

- **The away line.** When any away agent can be resumed, the lobby shows
  "N agents are away" with **Resume agents**, before the blocks, on every
  screen size. Which resident is resumed for each away agent (its newest),
  the room (the one it last ran in while that room is still there, else the
  host's first), the launch through `world.launch` with `resume_resident`,
  and World binding the same agent to the new terminal from its own resume
  result are that change's rules, used as they are. Each confirmed agent
  walks out as in D7; a refused one stays asleep and the line keeps that
  change's reason per agent.
- **Away conversations stay reachable.** An away agent's residents sleep in
  their harness's block on their move-in day, and their name tags say
  "away". The day list, the directory and the concierge's search reach them
  like any resident. Their card keeps the line "Away: its terminal is gone;
  Resume agents brings it back" and the single **Resume in room**, which
  binds the same way.
- **Harnesses World cannot resume.** Their away agents stay listed as
  residents of their block and are not counted on the line; they can be
  started by hand and confirmed with "Same agent as …?", as that change
  says.
- **From the service.** The lobby no longer holds every resident, so the
  Apartments query also returns each resident that names an away agent,
  whatever floors are shown, and the line works from those. The browser
  does not search the floors for them.

## Storage

No new table, file or key. The new reads are aggregate and paged queries
over the agent store's `apartment*` facts. If the harness filter needs an
index, it is added to the `facts` table's existing catalog entry.

## Risks / Trade-offs

- **Thousands of residents:** a fixed number of flats per floor and paged
  days keep drawing bounded. Counts come from one grouped query per refresh.
- **Fewer flats than residents:** the newest residents are seen first, and
  older ones need the day list, the directory or search. Search stays one
  press from the lobby on every level.
- **Board keeps a window:** the residents and actions are the same, so only
  the presentation differs.
- **Away agents not on a shown floor:** the away line comes from the service's
  away residents (D10), not from the floors, so an agent away since an older
  day still counts and resumes.
