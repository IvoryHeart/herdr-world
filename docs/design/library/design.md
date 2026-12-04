# The Library: Lamplight

A design proposal for the Town Library (#1593), made from a blank page: from the
Library's purpose and requirements, not from any earlier Library art.

- Prototype: `prototype.html`. It is one file with no external fetches, served on port 8814.
- Screenshots: `shots/`.
- All data is synthetic: hosts atlas and nova, made-up agents and projects.

## The concept in one line

**The Library is a lamplit reading hall where light shows who reads what.** Choose
a reader and the books they read light up on the shelves. Open a book and the
lamps light on the tables of the agents who read it.

## Three concepts explored

### A. Lamplight hall (chosen)

```
 ┌──────────── painted hall: arched windows · bookcases · hanging lamps ───────────┐
 │ Town › Library · atlas ▾                      [LIBRARY]                 Close × │
 ├─────────────────────────────────────────────────────────────────────────────────┤
 │ [🔍 Search books, lines and readers          /]   All 15 · world · harbor · … │  ← circulation desk
 ├──────────────────┬──────────────────────────────┬───────────────────────────────┤
 │ READING ROOM     │ STACKS                       │ DESK                          │
 │ ▔▔▔▔ world ▔ 💡💡│ ┌ YOURS ───────────────────┐ │ notice board (Made by agents) │
 │ ☺ Builder  I2 R5 M4│ │▌▌ CLAUDE.md   at start  │ │  or reader's card             │
 │ ☺ Scout    I2 –  – │ │▌▌ tone.md ✦ lit         │ │  or results                   │
 │ ▔▔▔▔ harbor ▔ 💡 │ └──────────────────────────┘ │  or the open book             │
 │ visitors' book   │ ┌ WORLD ▾ ┐ ┌ AGENTS ▾ ┐    │                               │
 └──────────────────┴──────────────────────────────┴───────────────────────────────┘
```

The room's own furniture is the interface. The circulation desk is the search.
Reading tables are the readers, with one banker's lamp for each seat. Bookcases
are the sources. The desk on the right holds whatever you picked up: a reader's
card, a results slip or an open book. Light is the only relation the user has to
learn. It reads as a library at once, and the reading room, shelves and open book
all stay on screen at the same time.

### B. Card catalogue

```
 ┌─ catalogue cabinet ─────────────────────┐   ┌ borrower's card ┐
 │ [YOURS] [WORLD] [HARBOR] [LUMEN] [MORE] │   │ Builder  I2 R5 M4│
 │ ▭ drawer ▭ drawer ▭ drawer ▭ drawer     │   │ stamped list     │
 └─────────────────────────────────────────┘   └──────────────────┘
```

A wall of oak drawers, one for each scope. Pulling a drawer fans out its index
cards, one for each file. Agents carry borrower's cards stamped with what they
read. It handles scale very well and keeps text first. But it hides the agents:
you look through drawers instead of seeing readers, and it feels like an office.
Kept from it: the reader's card and the stamped Past reader mark.

### C. Rotunda

```
            shelves ring
        ╭───────────────────╮
       │  desk   desk   desk │   radial desks = projects
       │     ( search )      │   central desk = search
       │  desk   desk   desk │
        ╰───────────────────╯
```

A round reading room seen from above. Search sits at the central desk, projects
are desks on spokes, and the outer ring is shelves. It is the most beautiful of
the three. But a radial layout does not fit a phone, it breaks with 60 agents,
and long lists cannot scroll in a circle. Kept from it: the central place for
search.

**Why A:** it was the only concept that kept all five main tasks one press away
on desktop and phone, and stayed calm with 3 agents and with 60. The lamps give
the art a job, which is the "extremely convenient" part: the picture answers
"who reads this?" and "what does this agent read?" with no extra screen.

## The five main tasks: presses after opening

The search field has focus as soon as the Library opens. Typing a character
anywhere in the Library goes into it, and `/` returns to it.

| Task | Desktop | Phone |
| --- | --- | --- |
| Find something ("privacy") | type, then **1** press on a result line to open the book at that line | the same; results replace the Readers tab |
| See what an agent reads | **1**: press its name. The reader's card opens, its books light up and the rest dim. | **1**: a bottom sheet |
| Open one list (Memory 4) | **1**: press the count on the name tag | **1**: the "M4" chip |
| Open and read a source | **1**: press the book row | **1** on the Shelves tab: a sheet |
| See who reads a book | 0 more: the open book lists "Read by", and those readers' lamps light on the tables | 0 more: "Read by" in the sheet |
| Compare two agents | **2**: press A's name, then pick B in "Compare with…". Books show A, B or AB marks, and the card lists Only A, Only B and Both. | the same |
| Change a file | **2**: Edit, then Save. A stale revision refuses, and Load latest keeps your text. | the same |
| Past readers | **1**: a name in the Visitors' book | **1** |
| Close | **1**: Close, `Esc` or Back. `Esc` closes the top layer first: edit, then book, then card, then search text, then the light, then the Library. | **1**: "‹ Town" at the top left |

## How it scales

- **3 agents:** every bookcase is open and the tables are short. Nothing is hidden.
- **15 agents:** tables are grouped by project, with sticky table plaques while
  you scroll. Bookcases start open.
- **60 agents and 10 projects:** the first 5 projects are chips and the rest are
  in a "More projects" menu. Bookcases after Yours and the first project start
  shut, with their counts on the plaque, and "Open all cases" opens them. Each
  table's art draws at most 12 lamps and then an ellipsis. The rows below always
  list every reader, in a scrolling area. Search narrows the readers, books and
  lines together. When a reader is chosen, "Only Builder's books" hides
  everything else.
- Lists scroll inside the place with a themed oak scrollbar, the wheel, touch
  and keys. The panes have `tabindex=0`, so arrow and page keys work.
  Search results respond to ↑/↓ and Enter.

## Accessibility

- Names, counts, paths, badges and actions are real text and buttons over the
  art. The canvas art is `aria-hidden`.
- State is never shown by colour alone. Lit books carry a lamp icon and the
  reader's load badge. Compare uses the letters A and B as well as gold and
  blue. Search hits carry a "match" badge. A kind always shows its word
  (Instructions, Rules, Memory) next to its spine colour.
- A harness without a kind shows "Rules –" as a disabled control. Its label
  says "Codex has no rules files", so it is never presented as zero.
- Text is never smaller than 11 px. Pixelify Sans is used only for plaques and
  headings of 14 px and up, because it is hard to read smaller.
- Phone: every control has a 44 px target, as the style guide requires. That is
  stricter than the brief's 24 px. Back sits at the top left, cards are bottom
  sheets, nothing needs a swipe, and project chips also scroll with the wheel.
- Focus rings are visible on every control. Contrast is AA in both lights,
  including the paper cards, which keep dark ink in night mode.
- Reduced motion: no animation at all. With motion on there are only two:
  the 190 ms rise when the Library opens and the 190 ms rise of a sheet. Nothing
  loops. Light and search hits are static marks.

## How it maps to the requirements

What the design keeps:

- It opens in place over a dimmed Town from the building or its sign. Zoom and
  pan never close it. Close, `Esc` and Back close it.
- The search field shows and has focus as soon as the Library opens. Matching
  books get a static gold mark and a "match" badge, and the results list
  `privacy.md:1`. Pressing a line opens the book at that line.
- Agents sit at one table per project. Each name tag shows Instructions, Rules
  and Memory counts, and each count opens its list in one press. The name opens
  the full reader's card.
- In "Counts for one agent", Builder shows I2 R5 M4. "Not counted" lists the
  hidden `AGENTS.md` (hidden by CLAUDE.md), and the empty and refused files.
- Past readers are listed newest first in the Visitors' book.
  - When the project is still live, the past reader's shelves light up and can
    be edited.
  - When the project is gone, only the user's shelves show, with a note that
    the project's shelves return when an agent with memory runs there.
- The shared shelves are Yours and one bookcase for each project, each with
  file and reader counts. Named subagent memory goes in an Agents bookcase.
- Shelf cards list files with load badges. Rows open the book. "Create
  AGENTS.md" appears for a missing managed file, and "Add a note" or "Add the
  first note" for a memory folder.
- Books keep Edit, Save, Delete with confirmation, a stale revision that
  refuses, Load latest, read-only `.mdc` and refused files over the limit.
- The host picker sits in the location path.
- Made by agents is a cork notice board. It is on the desk while nothing is
  open, and under the Made tab on phones.

**Changes I propose, with reasons:**

1. **No upstairs "All shelves" level.** The Stacks stand on the same level as
   the reading room. Reaching a shelf is the second most common task. A floor
   change costs a press and hides the readers, and the readers are what make
   the light useful. Bookcases that are shut do the job a floor did for scale.
   The "grows upward" idea stays in the art: tall bookcases in the hall.
2. **All readers are listed, not "at most 12, then + N more".** A cap hides
   agents the user is looking for. The table art keeps the 12-lamp limit, while
   the list scrolls and search and the project filter narrow it.
3. **Compare is new.** It uses only data the catalog already has per agent. No
   new store is needed.
4. **Day light is a parchment-and-oak variant.** Night uses Town's glass
   palette exactly. Town has daylight now, and a dark panel in midday Town
   looked heavy. This touches the style guide's Town skin, so it needs
   approval.
5. **Typing anywhere goes into search,** so search is ready even when focus
   has moved.

Data rules stay as they are:

- Counts by kind and Past readers come from the service, and every view reads
  the same reply. The prototype's `readsOf()` only stands in for that reply.
- Nothing new is persisted. Shut cases, the lit reader, the compare choice and
  "Only X's books" are view state for the session. If a later version remembers
  shut cases, they need an entry in `server/src/storage/catalog.ts`.

## Art rules for the builder

- **Palette.** Use only Town's painter colours:
  - Wood: `#3a2f2b`, `#5b4535`, `#7a6250` and `#8a7058`.
  - Brass: `#80693c` and `#e3aa3a`.
  - Lamp: `#ffd166` and `#fff3c4`.
  - Kinds use carpet colours: Instructions `#4e5e95`, Rules `#8b4e4e`, Memory
    `#4d7f56`, subagent memory `#7a4f80` and `.mdc` `#5c7a8c`.
  - Day sky: `#8fd0f2` to `#c8eaf9`. Night sky: `#141a33` to `#2b3560`.
  - Paper: `#efe4c8` and `#e6d8b5`. Ink: `#2b2118`. Red rule: `#8a2f2f`.
  - UI surfaces come from tokens: night is the Town glass and window palette,
    and day is the proposed remap.
- **Pixel grid.** Integer scales only, with `image-rendering: pixelated`:
  - the hall band at 3 screen px per art px on desktop and 2 on phones;
  - shelves at 3 on desktop and 2 on phones;
  - tables and readers at 2.

  Redraw the art for its size rather than stretching it. The hall is redrawn on
  every resize at the same scale.
- **Close-up readers.** Each reader is a 20 × 20 bust in the read pose: eyes
  down, both hands on an open book. It has a 1 px outline in `#1a120d` and is
  built only from the agent's look: skin, hair style and colour, outfit, and an
  accessory (glasses, scarf or band). These are Town's close-up characters as
  the style guide describes them, drawn at the size this scene needs. Past
  readers are shown in grey.
- **Light.** Light is a dithered checkerboard of lamp gold, at 45–55% in the
  shelves and 16% for hall lamps at night. Never use smooth gradients on pixel
  art. A lit spine is drawn 25% lighter. A lamp is green when off and bright
  when lit, with a pale bulb.
- **Zoom.** Town's exterior and sign stay as they are. Port 8814 shows a
  stand-in Town. Opening the Library places the hall over a dimmed Town at
  screen size. Town zoom and pan go on underneath and never close it.
- **Motion.** A 190 ms ease-out rise on open and for sheets. Hover and press
  feedback take 120 ms. No loops, no idle animation and no blinking lamps.
  Reduced motion turns all of it off.
- **Type.**
  - Pixelify Sans 700 for the plaque and headings of 14 px and up.
  - The UI face for everything else: 13/700 for names and 11–12 for meta.
  - Mono for file names, paths and book text.
  - Nothing smaller than 11 px.

## Prototype controls

Prototype controls sit in the dashed box at the bottom left. They are not part
of the design:

- agents: 3, 15 or 60;
- light: Day or Night;
- layout: Auto or a phone frame;
- motion: On or Reduced.

URL parameters for screenshots: `agents`, `theme`, `layout=phone`, `open=0`,
`q`, `reader`, `tab`, `compare`, `book=name@project`, `line`, `seg` and
`sheet=0`. The host picker switches between atlas and nova. "Simulate an edit
made elsewhere" in a book shows the stale-revision refusal.

## Screenshots (`shots/`)

| File | Shows |
| --- | --- |
| 01 | Town before opening, in day light (stand-in Town) |
| 02 | Desktop, day, 3 agents, on opening |
| 03 | Desktop, night, 15 agents: Builder chosen, Memory 4, books lit |
| 04 | Desktop, night: `privacy.md` open, Read by, lamps lit on the tables |
| 05 | Desktop, day: Builder compared with Scout (A, B and both) |
| 06 | Desktop, night, 60 agents: search "privacy" |
| 07 | Desktop, day, 60 agents: overview, with More projects |
| 08 | Past reader whose project is gone (Juniper) |
| 09–14 | Phone: readers, lit shelves, search, book sheet, reader's card sheet, Made board |
| 15 | Narrow laptop (1024 px): the book floats over the stacks |
