## ADDED Requirements

### Requirement: Town close-up agents

Town SHALL show an agent as its close-up character whenever it is seen up
close: at the desk level once one Town pixel covers two or more of Town's
canvas pixels (zoom times the renderer's resolution), inside a place that opens in place (requirement *Places that open in
place*), and in agent portraits. Farther zooms SHALL keep today's character.
Building exteriors SHALL keep today's art.

#### Scenario: Town close-up agents acceptance rules

- **WHEN** Town draws agents at any zoom
- **THEN** it SHALL use the close-up character for seated, standing, walking,
  dragged and bus-riding agents once one Town pixel covers two or more of
  Town's canvas pixels, so a phone's desk level shows them, and return to
  today's character below 1.75, so the switch does not
  flicker during a pinch or scroll. A close-up SHALL keep the character's
  scale, seat, feet anchor, hit area and direction, so desks, targets and
  walking paths do not move. Inside a place that opens in place, the place's
  design MAY draw it at a larger size suited to its scene.

  Portraits of an agent (its peek, reception entry, Inspector header with the
  Town skin, profile editor and Apartments resident card) SHALL use the
  close-up character facing front, in the same look as at its desk, where
  the portrait is shown at least twice Town's character scale in device
  pixels; a smaller portrait SHALL show today's character in that look, so
  no art pixels are dropped.

  When the camera settles at a close-up zoom, Town SHALL settle at the nearest
  zoom where one art pixel covers a whole number of Town's canvas pixels when
  that zoom is within the view's allowed range and close to where the camera
  rests, so a settle never undoes a zoom out; while moving, and when no such
  zoom fits and one art pixel covers fewer than two canvas pixels, the
  shrinking art SHALL be smoothed rather than drop pixels. At rest with two or
  more canvas pixels per art pixel the art SHALL be drawn sharp, not smoothed.
  Status SHALL stay conveyed by marks, text and accessible names, never by the
  character alone.

  Close-ups SHALL stay within Town's frame budget and the web asset budget,
  generate frames only for agents on screen, and evict frames no longer shown.
  They SHALL follow Town's reduced-motion and calm rules as today's character
  does, and add no animation of their own.

#### Scenario: Zoom into a room

- **WHEN** the user zooms into Orbit until its desks fill the screen
- **THEN** Builder, Reviewer and FirstMate show their faces, hair and outfits
  at their desks, in the same seats and with the same marks as before

#### Scenario: Zoom back out

- **WHEN** the user zooms out to see every building
- **THEN** the agents return to today's character and nothing jumps

#### Scenario: Reduced motion

- **WHEN** reduced motion is on and an agent walks to its desk at a close zoom
- **THEN** it appears at its desk in its seated close-up without walking frames

#### Scenario: Peek

- **WHEN** the user opens the peek of Designer, whose profile gives it a cap
  and a headset
- **THEN** the peek shows Designer's portrait with the cap and the headset,
  the same look as at its desk: its close-up on a 2x screen, today's
  character on a 1x screen, where the close-up would drop art pixels
