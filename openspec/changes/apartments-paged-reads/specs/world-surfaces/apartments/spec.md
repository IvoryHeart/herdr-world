## ADDED Requirements

### Requirement: Bounded Apartments pages

Views SHALL read Apartments counts only from `world.snapshot` and SHALL ask
`world.apartments.list` only for the page they show: a search's matches
from an offset, residents by ID, which of some terminals are listed, or the
away agents' residents. A page SHALL hold at most 200 residents and 256 KiB
of resident JSON, newest first, with the total and the number matching. No
view SHALL read every resident.

#### Scenario: Thousands of residents

- **WHEN** a Town tab opens with 5,500 residents listed
- **THEN** it reads the counts from `world.snapshot` and no Apartments reply
  holds more than one page

### Requirement: Apartments reads follow the revision

`world_apartments_changed` SHALL carry the service's revision. A view SHALL
ask again only when that revision passes the revision of the page it shows,
or its connection is new; no view SHALL read on connect.

#### Scenario: An agent finishes with Town open in several tabs

- **WHEN** an agent ends while three tabs show Town
- **THEN** each tab asks again only for the page it shows, if any

### Requirement: Apartments writes return their changes

A storage write SHALL return only the residents it changed, by slot, and
the service SHALL apply them to the list it holds without reading, copying
or comparing the whole list. Evict SHALL answer with the new revision only.

#### Scenario: An agent ends among 5,500 residents

- **WHEN** an agent's record ends while 5,500 residents are listed
- **THEN** the write returns that agent's residents only, and every other
  resident keeps its object in the service's list

## MODIFIED Requirements

### Requirement: Search and resident detail

Apartments SHALL list newest residents first, 200 at a time, with Newer and
Older to page through every resident. Search SHALL find residents by name,
harness, project/folder, room, host, summary/report, issue or PR number,
repository and run or move-in day. Detail SHALL show
facts, admission reason, summary, report and linked work. Read history SHALL
use Inspector's host-qualified transcript reading, with the latest 200
messages and expandable full messages, requiring the owning host connected.

#### Scenario: Find an older pull request

- **WHEN** the user searches `#42`, `PR 42`, a repository or a day such as `2026-11-19`
- **THEN** matching older residents remain discoverable beyond the first 200-row page

#### Scenario: Page through every resident

- **WHEN** 256 residents are listed
- **THEN** the window shows "1–200 shown, newest first", and Older shows the
  remaining 56
