## ADDED Requirements

### Requirement: The City expenses billboard fits its text

Town's City expenses billboard SHALL be as wide as its text, keeping its
title, toggle, figures and caveat line each on one line inside its frame at
real lengths, on a wide screen and a phone, and SHALL open clear of a top
bar that floats over Town.

#### Scenario: Long figures and every caveat

- **WHEN** the city's figures are long (hundreds of millions of tokens, no
  price table) and its caveat line lists every caveat
- **THEN** no text SHALL run past the billboard's frame or be cut short, and
  the billboard SHALL keep within the height Town's camera keeps for it

#### Scenario: A top bar over Town

- **WHEN** Town opens while the top bar floats over it (Zen, or a view's
  Back)
- **THEN** the camera SHALL keep the bar's height clear at the top and the
  billboard SHALL open below the bar
