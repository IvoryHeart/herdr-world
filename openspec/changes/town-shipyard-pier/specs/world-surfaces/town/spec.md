## ADDED Requirements

### Requirement: Harbour opens in place

The harbour (world-shipyard) SHALL open in place, as *Places that open in place* requires, with the harbour as its first level and a walked pier (world-shipyard, `Shipyard pier in Town`) as its second. The harbour's place, lanes and art at Town's normal zooms SHALL stay as they are.

#### Scenario: Harbour opens in place acceptance rules

- **WHEN** the harbour opens at either level
- **THEN** having no building, its first level SHALL fade no wall and grow nothing. Its second level SHALL grow the walked pier upward from its lowest berth row, over the harbour's sea and the sign and lanes above it, never over Town's lots or streets, and fold it back when the user leaves it. The sea and its lanes, being the place, SHALL stay undimmed, and a walked pier SHALL draw no water of its own: Town's sea shows around it, and Town's lanes and sign under it are hidden while it stands. The location path SHALL read `Town › Shipyard`, then the walked repository.

#### Scenario: Open the harbour

- **WHEN** the user presses the Shipyard sign
- **THEN** Town's camera settles on the harbour, one line over its sign says what each pier shows (releases, what waits since the last release, main's checks and running Worlds), every pier shows its full board with **Walk the pier**, the harbour master hut offers **Read GitHub again**, and no place window opens

#### Scenario: Open the harbour on a phone

- **WHEN** the user presses the Shipyard sign on a phone and the harbour holds more lanes than fit the screen's height
- **THEN** the camera settles on the harbour's top at its full width, each full board lies over its own lane and reads whole without clipping, the user pans to the lanes below, and every board, the hut and **Another repository…** take presses over at least 44 × 44 px apart from each other

#### Scenario: A pier moves while it is walked

- **WHEN** a pier is walked and lanes arriving later move it
- **THEN** the camera settles on where the pier now stands, so it stays in view

#### Scenario: Step out of a pier

- **WHEN** a pier is walked and the user presses Escape twice
- **THEN** the first press folds the pier back to the harbour with every lane as it was, and the second returns to Town with nothing dimmed
