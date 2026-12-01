## ADDED Requirements

### Requirement: Harbour opens in place

Pressing the Shipyard sign or the harbour's sea SHALL open the harbour inside Town, not in the place window: Town's camera settles on the harbour, the rest of Town dims while the sea stays clear, and the location path reads `Town › Shipyard › The harbour`, then the walked repository. Back and Escape SHALL step out one level at a time. The harbour's place, lanes and art at Town's normal zooms SHALL stay as they are.

#### Scenario: Open the harbour

- **WHEN** the user presses the Shipyard sign
- **THEN** Town's camera settles on the harbour, every pier shows its full board with **Walk the pier**, the harbour master hut offers **Read GitHub again**, and no place window opens

#### Scenario: Step out of a pier

- **WHEN** a pier is walked and the user presses Escape twice
- **THEN** the first press returns to the harbour with every lane at its normal width, and the second returns to Town with nothing dimmed
