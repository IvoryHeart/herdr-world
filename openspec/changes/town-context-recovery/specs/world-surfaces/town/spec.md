## ADDED Requirements

### Requirement: Town survives a lost GPU context

Town SHALL draw its map again, without a page reload, after the browser loses
its GPU context, whether the browser restores the context or not. While the
context is lost, Town SHALL show its ground colour, never a white or blank
page, and its signs, labels and controls SHALL stay usable.

#### Scenario: Context restored

- **WHEN** Town's GPU context is lost and the browser restores it
- **THEN** Town SHALL draw its map again on the same canvas.

#### Scenario: Context never restored

- **WHEN** Town's GPU context is lost, for example evicted because too many
  WebGL contexts are active across tabs, and is not restored within two
  seconds
- **THEN** Town SHALL replace its canvas and renderer and draw its map again
  where the camera was.

#### Scenario: Context lost in a hidden tab

- **WHEN** Town's GPU context is lost while its tab is hidden
- **THEN** Town SHALL build nothing while hidden, and SHALL draw its map
  again as soon as the tab is shown, replacing its renderer if the context
  is still lost.
