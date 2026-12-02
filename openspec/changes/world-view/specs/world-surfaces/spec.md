## ADDED Requirements

### Requirement: Places share one model across views

Each place that opens in place SHALL have one model shared by every view
that shows it: its contents, the World facts each part shows and how they are
worded, its actions and refusals, and its cards and panels. Each view SHALL
draw its own art from that model. The open place, level, selection and card
SHALL be shared presentation, so switching views lands in the same place. A
change to a place SHALL update every view that shows it.

#### Scenario: Switch views in a place

- **WHEN** the user has the Library open at All shelves with a book card open in Town and switches to the World view
- **THEN** the World view opens the Library at All shelves with the same book card open

#### Scenario: A place change

- **WHEN** Town and the World view show the Warehouse's docked card
- **THEN** both mount the same card component with the same props from the shared place model, so a field added to it appears in both

#### Scenario: A view's own art

- **WHEN** Town draws the Apartments as pixel art and the World view draws them in 3D
- **THEN** both show the same blocks, floors, residents, counts, tags and actions
