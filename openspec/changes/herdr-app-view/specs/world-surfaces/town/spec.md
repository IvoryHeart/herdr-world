## ADDED Requirements

### Requirement: One arrangement of the town

World SHALL keep one arrangement of the town's places: its rows from the top down, each row's places from left to right, what stands at a row's right end, and what lies along the town's right edge. A wide browser Town SHALL stand its places in that arrangement, and `herdr-world ls --json` SHALL publish it as `town`, where `hosts` stands for the hosts' buildings in World's host order. Sizes, distances and where a long row wraps SHALL stay each view's own.

#### Scenario: Browser and command line agree

- **WHEN** a wide browser Town is laid out for any number of hosts
- **THEN** its places stand in the order, rows and sides that `herdr-world ls --json` publishes

#### Scenario: The arrangement changes

- **WHEN** a release changes the arrangement
- **THEN** a view that draws the town outside the browser follows it without a change of its own

### Requirement: Town's buildings on the command line

`herdr-world ls --json` SHALL publish in `town` the browser Town's buildings, each with the runtimes drawn in it, and how many agents Town counts at work and finished. "Group runtimes" and shared endpoints SHALL decide both alike.

#### Scenario: Runtimes are grouped the other way

- **WHEN** "Group runtimes" changes, or two connections view one runtime
- **THEN** the browser Town and `ls` name the same buildings with the same runtimes, and no runtime twice

#### Scenario: Every question on the command line

- **WHEN** World counts open questions, one asked from a plain terminal or placed on no pane among them
- **THEN** `ls --json` lists each in `asks`, oldest first, with when it was asked and the pane World placed it on, if any, so `asks` and the blocked agents in `reception` are as many as `needs_you`

#### Scenario: What needs you in each room and building

- **WHEN** World counts questions placed on a room's terminals, several from one terminal among them, and blocked agents there
- **THEN** `ls --json` gives each room its `needs_you`, every placed question and blocked agent in it counted once each, and each town building its `needs_you` and `unreachable_rooms`, the rooms of its runtimes World cannot reach now, so a view shows these counts without counting them itself

#### Scenario: An agent at work asks something

- **WHEN** an agent World calls working also has an open question
- **THEN** it counts as working and as needing the operator
