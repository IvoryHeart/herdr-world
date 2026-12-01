## ADDED Requirements

### Requirement: Close-up agent art

World SHALL draw an agent seen up close as one detailed character at four art
pixels per pixel of its Town character, from the look its Town character
shows: its chosen avatar, its profile's look or the look derived from its
identity, or for an Apartments resident the look it kept. The close-up SHALL
add no look rule of its own, so the same agent shows the same close-up in
every view. It SHALL need no new appearance field and SHALL accept no uploaded
art.

#### Scenario: Close-up agent art acceptance rules

- **WHEN** World draws an agent's close-up character
- **THEN** it SHALL use the look's skin, hair colour, hair style (short, long,
  bun, cap, shaved), outfit (shirt, hoodie, coat, dress, captain), shirt and
  pants colours and accessory (none, glasses, headset, scarf, badge, pencil),
  and facing front show a face with eyes, brows, mouth and cheeks. A look
  missing optional fields SHALL fall back as today's character does (shirt,
  no accessory).

  It SHALL offer every pose Town's character has (stand, sit, scratch, carry,
  slump), the same four-frame walking cycle and typing frames, and three poses
  for building insides: read, hold a letter and sleep. It SHALL face front,
  back, left and right, the left frame mirroring the right, with a blink
  frame. Its footprint and feet anchor SHALL match today's character.

  Its frames SHALL be generated in the browser from the look, with no binary
  assets, and cached by look, pose, direction, frame and blink within a bounded
  cache. A tab's colour SHALL stay quiet identity and SHALL NOT recolour the
  character's body.

#### Scenario: One look, one close-up

- **WHEN** an agent with a profile whose look is long hair, a coat and
  glasses is shown up close at a desk, then in its peek
- **THEN** both show the same long-haired agent in a coat with glasses

#### Scenario: No profile

- **WHEN** an agent without a profile or avatar is shown up close
- **THEN** its close-up uses the look derived from its identity, with a shirt
  and no accessory, and keeps it when the agent moves desks

#### Scenario: A resident's card

- **WHEN** a finished agent whose kept look has a bun and a hoodie is shown in
  its Apartments resident card
- **THEN** the card shows its close-up portrait with the bun and the hoodie,
  the same character it had at its desk
