## ADDED Requirements

### Requirement: Town status light

As the sky darkens, Town SHALL light where agents are: a room SHALL be lit
while an agent sits at a desk there working or waiting on you, or while an
agent with a desk there is open, and SHALL be dark otherwise.

#### Scenario: Town status light acceptance rules

- **WHEN** Town is shown at dusk or night
- **THEN** each desk SHALL throw its seated agent's state colour (working,
  waiting on you, done), or a warm light for an idle agent you have open.
  An agent is open while World's open windows hold its terminal or agent
  window; Town SHALL read that from World's open-windows state and keep no
  copy of its own. A desk and its room SHALL light when the agent sits down
  and go dark when it stands up to leave. An agent's desk and room SHALL
  light as its window opens, by any route, without waiting for the agent to
  walk in, and SHALL go dark when that window closes and the agent is idle
  and not seated working or waiting. An open window SHALL NOT change the
  light of a working or waiting agent. Lights SHALL switch without an animated fade, under calm and reduced
  motion as otherwise. Day SHALL leave the town as painted.

#### Scenario: An idle agent you open lights its room

- **WHEN** at night you open an idle agent, by clicking it in Town or from
  any other view, in a room where no one else is working or waiting
- **THEN** the room and that desk light, warm, in the same frame as the
  window opens, before the agent walks in; they stay lit as it sits down,
  and both go dark again when you close its window
