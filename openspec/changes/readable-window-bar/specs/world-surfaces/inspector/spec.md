## ADDED Requirements

### Requirement: An agent window's name stays readable

An agent window's bar SHALL show its agent's name, as World publishes it, to
at least its first ten characters and an ellipsis, or all of it when
shorter, at every width where other controls can still give way. The view
labels, then the views (into the view menu), Back to chat (into ⋯) and
Maximize (into ⋯) SHALL give way before the name does; the full name stays
in its tooltip.

#### Scenario: A wide window with its view labels

- **WHEN** an agent window is wide enough for its labelled views but not
  for them beside a readable name
- **THEN** the views SHALL show icons only and the name SHALL stay readable

#### Scenario: Views give way to Back to chat

- **WHEN** an agent window on an inner view has room for Back to chat only
  with its views in the view menu
- **THEN** the views SHALL move into the view menu and Back to chat SHALL
  stay in the bar, however the window reached that width

#### Scenario: A phone's Terminal

- **WHEN** a phone shows an agent window on Terminal in a tab with several
  panes and its bar has no room for both Back to chat and the pane switcher
  glyph beside a readable name
- **THEN** the glyph SHALL give way and Back to chat SHALL stay in the bar;
  the pane strip SHALL still switch panes
