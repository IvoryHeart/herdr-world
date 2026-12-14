## ADDED Requirements

### Requirement: Agents share files into Chat

`herdr-world share FILE… [--caption TEXT]` SHALL copy up to 10 named regular
files into World's upload store, under the answer attachments' size limit and
expiry, and SHALL show them in the sharing agent's Chat with the caption. Only
a caller World verifies as an agent terminal on World's own computer SHALL be
able to share; any other caller SHALL be refused in one plain line.

#### Scenario: A picture reaches the phone

- **WHEN** an agent on World's computer runs `herdr-world share shot.png --caption "Before vs after"`
- **THEN** its Chat on every browser shows the picture inline with the caption, and tapping it opens the picture full size

#### Scenario: A remote or unverified caller

- **WHEN** `share` runs where World cannot verify an agent terminal on its own computer
- **THEN** World refuses with a plain reason and copies nothing

### Requirement: Only named regular files are shared

A folder, a symbolic link, a missing file, a non-regular file or a file over
the size limit SHALL be refused with a plain reason, and nothing SHALL be
copied. Only an explicitly shared copy SHALL be served, by its ID, on the World
origin behind the login, with no folder listing. The source file SHALL NOT be
changed or removed, also when its copy expires.

#### Scenario: A refused file

- **WHEN** a named path is a folder, a symbolic link, missing or over the size limit
- **THEN** World refuses the whole share with a plain reason and copies nothing

#### Scenario: An expired copy

- **WHEN** a shared copy has passed its expiry
- **THEN** Chat shows an **Expired** card without fetching it, the copy's address answers that it expired, and the source file is unchanged

### Requirement: One record of shared files

Each share SHALL be saved on the sharing World agent and published once in
`world.snapshot`. Every view's Chat and `herdr-world share ls` SHALL read that
one record; no view SHALL keep its own list.

#### Scenario: Two browsers and the CLI

- **WHEN** an agent shares a file
- **THEN** its Chat in two browsers and its `share ls` list the same file under the same agent

### Requirement: Shared file cards

Chat SHALL show a shared picture inline, opening full size on tap; a PDF or
HTML file with **Open**, showing it in a viewer on the World origin, and
**Download**; any other file as a card with its name, size, type and
**Download**. Files shared together SHALL be one card with their caption. The
cards and the viewer SHALL fit a phone without sideways scrolling, with tap
targets at least 36 pixels.

#### Scenario: A PDF on a phone

- **WHEN** the owner opens a shared PDF from Chat on a phone
- **THEN** it opens in the viewer at the phone's width, and Close returns to the conversation
