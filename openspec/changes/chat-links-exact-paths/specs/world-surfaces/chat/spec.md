## ADDED Requirements

### Requirement: Agent file paths open exactly as written

Wherever World renders agent text (Chat, History, Ranger answers, Needs you,
the Library, desktop and phone), a full file path SHALL open exactly that file,
at its line when one follows, and SHALL never be rewritten against another
folder. A relative path SHALL open only from the folder published with the text.
A path World can't open SHALL stay plain text with a short reason on hover, and
every link SHALL say on hover what it opens.

#### Scenario: A full path

- **WHEN** an agent writes `/srv/example/project/.agents/report.md:7` and the
  owner clicks it
- **THEN** that agent's Files shows exactly that file at line 7, whatever the
  agent's, workspace's or page's folder

#### Scenario: A relative path with no folder

- **WHEN** a relative path has no folder published with its text
- **THEN** it stays plain text, and its hover says to ask for the full path

#### Scenario: Agent text with no Files view

- **WHEN** agent text is shown where no view can open a file
- **THEN** its local paths stay plain text with a reason and never become a
  browser address on World's origin
