## ADDED Requirements

### Requirement: Harbour opens in place

The harbour (world-shipyard) SHALL open in place, as *Places that open in place* requires, with the harbour as its first level and a walked pier (world-shipyard, `Shipyard pier in Town`) as its second. The harbour's place, lanes and art at Town's normal zooms SHALL stay as they are.

#### Scenario: Harbour opens in place acceptance rules

- **WHEN** the harbour opens at either level
- **THEN** having no building, its first level SHALL fade no wall, and its second level SHALL widen the walked lane within the harbour's sea, narrowing the other lanes, instead of growing upward, so it never covers Town's lots or streets. The sea and its lanes SHALL stay undimmed. The location path SHALL read `Town › Shipyard`, then the walked repository.

#### Scenario: Open the harbour

- **WHEN** the user presses the Shipyard sign
- **THEN** Town's camera settles on the harbour, every pier shows its full board with **Walk the pier**, the harbour master hut offers **Read GitHub again**, and no place window opens

#### Scenario: Step out of a pier

- **WHEN** a pier is walked and the user presses Escape twice
- **THEN** the first press returns to the harbour with every lane at its normal width, and the second returns to Town with nothing dimmed
