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

### Requirement: A share belongs to the seat it was admitted for

World SHALL admit a share for the exact runtime generation and the agent seated
in that terminal before it opens any file, and SHALL save it only if that
runtime and agent still hold once the files are copied; otherwise it SHALL
refuse and keep no record and no copy. `share ls` and Share to Chat SHALL use
the same admission.

#### Scenario: A stale generation

- **WHEN** the caller's runtime generation is no longer current
- **THEN** World refuses before it opens any file

#### Scenario: The seat changes while World copies

- **WHEN** the runtime reconnects or another agent takes the terminal before the share is saved
- **THEN** World refuses, publishes nothing and removes the copies it made

### Requirement: Only named regular files are shared

A folder, a symbolic link (the file itself or any folder in its path), a
missing file, a non-regular file or a file over the size limit SHALL be refused
with a plain reason, and nothing SHALL be copied. World SHALL open the named
path without following a link in any part of it, so a folder or file replaced
while it is opened cannot redirect the copy. The source file SHALL NOT be
changed or removed, also when its copy expires.

#### Scenario: A refused file

- **WHEN** a named path is a folder, a symbolic link or inside a linked folder, missing or over the size limit
- **THEN** World refuses the whole share with a plain reason and copies nothing

#### Scenario: A folder swapped while World opens the path

- **WHEN** a folder in the path is replaced with a link after World opened it
- **THEN** the copy holds the named file's bytes, not the link target's

### Requirement: The CLI names the file the path reads

The CLI SHALL resolve a relative path, and any linked folder or `..` in it, as
the system reads that path, never by tidying its text. A path ending in `/`,
`.` or `..` names a folder: the CLI SHALL refuse it, and a harness's own
send-file call naming one SHALL offer no file to share. A refusal SHALL be one
line, whatever the name holds.

#### Scenario: A `..` after a linked folder

- **WHEN** an agent shares `link/../report.txt` and `link` is a linked folder
- **THEN** World copies the `report.txt` a program reading that path finds, in the link target's parent, never one beside `link`

#### Scenario: A file named as a folder

- **WHEN** an agent shares or sends `report.txt/` or `report.txt/.`
- **THEN** nothing is offered or shared, and `report.txt` is never copied

### Requirement: Only the copy World made is served

Only an explicitly shared copy SHALL be served, by its ID, on the World origin
behind the login, with no folder listing. World SHALL serve only the very file
it copied: reached without a link, with the identity recorded at the copy, and
streamed from the file it opened for the request, never from a second lookup.

#### Scenario: A copy swapped after sharing

- **WHEN** the copy's folder becomes a link, or another file takes the copy's place
- **THEN** its address answers that it is no longer available and serves neither

### Requirement: Shared copies expire on World's clock

World SHALL publish whether it still serves each copy, by its own clock, and
SHALL publish the change when a copy expires. World SHALL remove expired copies
on its own schedule, at start and periodically, whether or not any runtime
uploads. Chat SHALL follow the published state, never the browser's clock.

#### Scenario: An expired copy

- **WHEN** a shared copy has passed its expiry
- **THEN** Chat shows an **Expired** card without fetching it, the copy's address answers that it expired, World removes the copy, and the source file is unchanged

#### Scenario: A copy expires while Chat is open

- **WHEN** World's clock passes a copy's expiry while its Chat, or its viewer, is open
- **THEN** the card and the viewer say it expired and offer nothing to download, whatever the browser's own clock says; a picture, text or PDF they already showed stays readable while Chat stays open, and a file not yet shown offers nothing to open

#### Scenario: World restarts with no runtime connected

- **WHEN** World starts after a copy's expiry and no runtime uploads anything
- **THEN** World removes the expired copy

### Requirement: One record of shared files

Each share SHALL be saved on the sharing World agent and published once in
`world.snapshot`. Every view's Chat and `herdr-world share ls` SHALL read that
one record; no view SHALL keep its own list.

#### Scenario: Two browsers and the CLI

- **WHEN** an agent shares a file
- **THEN** its Chat in two browsers and its `share ls` list the same file under the same agent

### Requirement: Shares are bounded per agent

World SHALL keep and publish each live agent's records, at most 50 per agent.
Past that only expired records SHALL go, oldest first; a share that would need
a live record to go SHALL be refused with a plain reason.

#### Scenario: A busy agent and a quiet one

- **WHEN** one agent has 50 live shares and another has one
- **THEN** both agents' Chats and `share ls` list all of them, and the busy agent's next share is refused until older ones expire

### Requirement: Shared file cards

Chat SHALL show a shared picture inline, full size on tap; Markdown, text and
PDF in place (below); HTML with **Open**, in a viewer on the World origin, and
**Download**; other files with name, size, type and **Download**. Files shared together SHALL be one card with their caption. The
cards and the viewer SHALL fit a phone without sideways scrolling, with tap
targets at least 36 pixels. The cards SHALL show also when the agent's
conversation can't be read, and once in it when it can.

#### Scenario: A PDF on a phone

- **WHEN** the owner opens a shared PDF from Chat on a phone
- **THEN** it shows in place at the phone's width, Open shows it full size, and Close returns to the conversation

#### Scenario: A conversation World can't read

- **WHEN** a seated agent shared a file and its transcript is missing or its harness isn't supported
- **THEN** Chat shows the file and its caption beside the reason, and once the conversation loads, shows it there exactly once

#### Scenario: A live picture that does not load

- **WHEN** a live shared picture cannot be shown
- **THEN** its card says the preview is unavailable and offers Retry and Download, not Expired

### Requirement: Shared text and PDFs show in place

Chat SHALL show a shared Markdown file rendered, a text or code file as text
and a PDF in place, through Files' own viewers, without a download; **Open**
SHALL show it full size and **Download** SHALL stay a secondary action. World
SHALL decide when it copies a file whether its text is shown: valid UTF-8
without NUL bytes, at most 512 KiB. A picture a shared Markdown file names
SHALL show only from an HTTPS address, never from the agent's folder.

#### Scenario: A Markdown report on a phone

- **WHEN** an agent shares `notes.md` and the owner opens its Chat on a phone
- **THEN** the note shows rendered in place, headings and lists as in Files, without downloading, and fits the phone's width

#### Scenario: The agent's folder changes

- **WHEN** the agent moves to another folder or changes the file after sharing it
- **THEN** Chat keeps showing the copy World made, unchanged

### Requirement: Shared pages stay sealed

A shared HTML page SHALL open with no script, an origin of its own and no
request outside it, in Chat's viewer and when opened on its own. It MAY use
its own inline styles and embedded pictures, fonts and media.

#### Scenario: A shared page that tries to reach out

- **WHEN** a shared page links an outside stylesheet or picture or carries a script
- **THEN** it renders its own content and inline styles, runs no script and requests nothing outside
