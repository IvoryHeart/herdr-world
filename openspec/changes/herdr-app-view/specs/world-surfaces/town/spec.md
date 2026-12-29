## ADDED Requirements

### Requirement: One arrangement of the town

World SHALL keep one arrangement of the town's places: its rows from the top down, each row's places from left to right, what stands at a row's right end, and what lies along the town's right edge. A wide browser Town SHALL stand its places in that arrangement, and `herdr-world ls --json` SHALL publish it as `town`, where `hosts` stands for the hosts' buildings in World's host order. Sizes, distances and where a long row wraps SHALL stay each view's own.

#### Scenario: Browser and command line agree

- **WHEN** a wide browser Town is laid out for any number of hosts
- **THEN** its places stand in the order, rows and sides that `herdr-world ls --json` publishes

#### Scenario: The arrangement changes

- **WHEN** a release changes the arrangement
- **THEN** a view that draws the town outside the browser follows it without a change of its own
