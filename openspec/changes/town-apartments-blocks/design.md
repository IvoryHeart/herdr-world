## Context

Apartments (`world-surfaces/apartments`) keeps every agent that is not
running: up to 5,000 residents across hosts, found in harness histories, seen
ending, or retired by the bus. Today Town's building, the town center ring and
Board's hub open one list dialog. This change keeps the building's outside as
it is and turns its inside into a place in Town: a lobby and one block per
harness. Residents sleep in flats sorted by the day they moved in. One search
still reaches everyone.

Screens are from a prototype with synthetic residents. Its Town exterior is a
stand-in; the real exterior stays as today.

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
its sign or **Buildings → Apartments** in the town center ring settles the
camera on the building. The front wall then fades to show the lobby and
blocks, and the rest of Town stays visible and dimmed. Back, Escape and the
location path (Town › Apartments › The complex › Older floors › Claude block)
step out one level at a time.

Board's hub (**Past sessions**) keeps opening the residents in its window:
Board has no building to open. This replaces the Apartments rows of the
active `town-place-windows` change.

### D2. One block per harness

The service publishes, for each host-qualified harness, its resident count
and its counts by move-in day. Town draws one block per harness that has at
least one resident, in a fixed order: Claude Code, Codex, Pi, Oh My Pi, then
the others. Each block shows a plate with its name and count, for example
"Claude 2,431". The lobby's board repeats the counts.

| Harness | Moves in by | Block when it has residents | Resume in room |
| --- | --- | --- | --- |
| Claude Code | census, observed ending, bus | yes | yes (`claude --resume`) |
| Codex | census, observed ending, bus | yes | yes (`codex resume`) |
| Pi | census, observed ending, bus | yes | not supported: World has no resume mapping for Pi |
| Oh My Pi | census, observed ending, bus | yes | not supported: no resume mapping |
| Kimi, Grok, Muse, Antigravity | observed ending, bus (no census) | yes | not supported: no resume mapping |

A harness without residents has no block. When no harness has any, the
lobby says "No one lives here yet" and explains how agents move in.

### D3. Flats: the newest residents asleep

A block's two lowest floors are today and yesterday, each holding a fixed
number of flats (three on a wide screen). A flat shows one resident asleep:
it uses the resident's kept or fallback appearance from today's rules, drawn
in the close-up agent's sleep pose, under a blanket in its harness colour.
Its name tag shows the name and the time it moved in, and opening the tag
opens the resident.

A day with more residents than flats shows its newest, and its floor plate
says how many more it holds. A block therefore stays the same size at any
count. An empty flat is made up and dark.

### D4. The resident card

The tag opens today's resident detail as a card pinned to the flat, with the
same content and actions:
- facts (harness, project, room, host, moved in and why);
- the usage line (change `apartments-resident-usage`);
- summary, last report and linked work;
- **Resume in room**, with the room picker and the manual command;
- **Read history**;
- **Evict…** → **Evict** / **Keep**.

Today's refusals apply unchanged, for example "World cannot resume this
agent: …" and "Connect <host> to resume it there.". On a phone the card is a
sheet with the building above it.

### D5. Older floors grow upward

Each block's plate offers **older floors**. Pressing it grows that block
upward with one floor per day, the newest days nearest the ground. The
other blocks dim, and their plates stay pressable. Each floor's plate reads,
for example, "Fri 27 Nov · 20 moved in · +17 more". Pressing the plate lists
all of that day's residents, newest first, and each row opens the resident.

The **Directory** lists the block's days in pages ("Wed 25 Nov – Today ·
149 residents · floors 1–6"). Choosing a page brings those days down to the
lobby level. After the last page it shows how many earlier residents remain,
reachable by search. Growing never extends below the street or onto
neighbouring lots.

### D6. Search everyone

The concierge in the lobby opens today's search across every block: name,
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

The service already owns residents. The browser shows the published counts
and pages; it never counts, groups or sorts residents itself.

`world.apartments.list` gains:
- counts by harness and by move-in day for each host;
- a query by harness, day and page.

Both read today's `apartment_residents` store, through its `moved_out_at`
index and a harness filter. Search, resume and eviction stay on their RPCs.
Camera, the grown block and the open card are per-browser presentation.

### D9. Close-up art, phone and access

- **Art:** the inside follows the style guide's "Town art at every zoom"
  (#1534). Its pieces are the lobby, flats, beds and the concierge, plus the
  sleep and walk poses from `town-closeup-agents`.
- **Phone:** the lobby and one block fill the width. A block chooser names
  each block and its count, so no block is reachable only by panning or
  swiping.
- **Access:** every action is a focusable button with an accessible name. Tab
  order runs lobby, then blocks in order, then flats bottom up.
- **Reduced motion:** turns the walk, the growth and the drifting z's into
  still states.

## Storage

No new table, file or key. The new reads are aggregate and paged queries
over `apartment_residents`. If the harness filter needs an index, it is added
to that table's existing catalog entry.

## Risks / Trade-offs

- **Thousands of residents:** a fixed number of flats per floor and paged
  days keep drawing bounded. Counts come from one grouped query per refresh.
- **Fewer flats than residents:** the newest residents are seen first, and
  older ones need the day list, the directory or search. Search stays one
  press from the lobby on every level.
- **Board keeps a window:** the residents and actions are the same, so only
  the presentation differs.
