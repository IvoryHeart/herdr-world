## ADDED Requirements

### Requirement: A share is a separate container, never a person's own island

A share SHALL be a new container (pair-box) with its own herdr-core session. World SHALL NOT share a person's own host, runtime, socket, home folder, stores or Vault. A share SHALL be created only by the sharer's explicit action in their own World.

#### Scenario: Dev A shares a project

- **WHEN** Dev A shares the `checkout-api` project with Dev B
- **THEN** World starts pair-box with its own herdr-core session and copies in only the items Dev A chose
- **AND** neither Dev A's other hosts nor any of their rooms, terminals, files or secrets are copied or mounted into pair-box or opened to Dev B's World by World

#### Scenario: Programs inside have no network by default

- **WHEN** Dev A shares a container without choosing a network, and a program in it connects to the internet, to the sharer's computer or to its local network
- **THEN** the connection fails, because the container has no network
- **AND** the share dialog says so before the container starts, that installing packages and using a git remote do not work there, and that the person invited asks the sharer to copy in what they need

#### Scenario: Internet access is chosen per share

- **WHEN** Dev A chooses "Internet access" in Share… and a program in the container makes an HTTPS or HTTP request through the proxy its environment names
- **THEN** the engine's network of the container is still none and it publishes no port; Dev A's World resolves the name, refuses it unless every address it has is public and none is Dev A's computer's own, and connects to the address it checked
- **AND** a connection to Dev A's computer, its local network, its tailnet, the engine's bridge or host name, or any other private, link-local, shared, multicast or reserved address is refused with 403, and nothing is dialled
- **AND** the dialog says before the container starts that traffic leaves from the sharer's internet address, is not scanned, and that git over SSH and programs that ignore the proxy setting do not work
- **AND** the setting is recorded with the share, published in `world.snapshot` for every view and `herdr-world ls`, and each running container's relay ends as soon as its share says no network

#### Scenario: The invited person sees the network before accepting

- **WHEN** Dev B opens or pastes Dev A's invitation link
- **THEN** the dialog shows the container's network as the link carries it, with what it means, before Dev B presses Accept
- **AND** Dev A's World takes the join only with that network: if Dev A changed it meanwhile, the join is refused and Dev B is told to ask for a new invitation, and neither World records the share

#### Scenario: Changing the network needs a new start

- **WHEN** Dev A changes an active share's network from the value their view shows
- **THEN** World records the change in history, ends the logins and calls admitted under the old setting, and stops the container
- **AND** when Dev A starts it again, World makes it anew from its own record with only the network changed, keeping its workspace and SSH host key, so a container started with internet access is never started again as one with none, or the reverse
- **AND** Dev B's World takes up the new setting at its next check and records it in its own history

#### Scenario: A container with the earlier open network

- **WHEN** Dev A presses Start on a stopped container that an older World made with an open network
- **THEN** World does not start it, names its network as the difference, and says to remove it and share again, and that its workspace is kept

#### Scenario: Starting a stopped container again

- **WHEN** Dev A presses Start on a shared container that was stopped by World, the engine or a reboot
- **THEN** World starts that same container, with the limits and login keys it was made with and the same host key, only after the engine's record of it agrees with every option World would start it with now
- **AND** a container that differs in any of them is refused with what differs, and stays stopped
- **AND** nothing starts a stopped container by itself

#### Scenario: The image is not built yet

- **WHEN** the chosen engine answers and does not have the shared container's image, in an installed release as in a source checkout
- **THEN** World says what building it downloads and offers Build image, and builds nothing until Dev A presses it
- **AND** one build runs at a time, Dev A can cancel it, a failed one shows its last lines, and how it ended is in World's history

#### Scenario: What a container can fill

- **WHEN** World starts a shared container with Docker or Podman
- **THEN** the engine keeps at most 20 MB of the container's log
- **AND** the share dialog says, beside the sentence about the network, that the workspace has no size limit and can fill this computer's disk

#### Scenario: Sharing an existing island is not offered

- **WHEN** Dev A opens the share action on their host atlas
- **THEN** World offers to share chosen items from atlas into a new shared container, and never offers atlas's runtime or connection itself

### Requirement: Sharing is off until the owner turns it on

World SHALL keep sharing off until the owner turns it on through a World command; the switch SHALL be one World setting published in `world.snapshot`. While it is off, no view SHALL look at a container engine, and the service SHALL refuse to invite a person, accept an invitation, or start, build or copy into a shared container, before calling any engine; stopping or removing a container and ending a share SHALL still work.

#### Scenario: Someone who never shares opens Integrations

- **WHEN** a person who never turned sharing on opens Integrations, on All or on Containers
- **THEN** World lists no engine and arms no watch, and neither Invite a person nor Accept an invitation is offered
- **AND** Containers says sharing is off, what turning it on does, and offers to turn it on

#### Scenario: Sharing is turned on

- **WHEN** the owner turns sharing on in one browser
- **THEN** World records the change in history and publishes it, every browser and the CLI show it, and the Containers tab lists the engines once

#### Scenario: No engine is ready

- **WHEN** sharing is on and neither Docker nor Podman is ready
- **THEN** the Containers tab says so once, with a way to look again, and still offers Accept an invitation

### Requirement: The direct-connection library is installed separately and checked before it loads

World SHALL NOT bundle iroh: production code SHALL only import its types. World SHALL load the native library only from `HERDR_WORLD_IROH_LIB` or, when that is unset, from `lib/iroh-<version>/` in its data folder, and only when the file's SHA-256 is the pinned one. World SHALL publish the library's status in `world.snapshot`.

#### Scenario: A computer with a build

- **WHEN** sharing is on and the library is not installed
- **THEN** every browser and `herdr-world share-net status` show it as not installed, with Install and how to install it by hand
- **AND** Install records the change in history, every view shows it installing, then ready, and the history entry says it was installed

#### Scenario: A computer with no build

- **WHEN** World runs on an Intel Mac or on Linux with musl
- **THEN** every view says direct connections aren't available on this computer, and nothing offers an install

#### Scenario: A file that isn't the pinned one

- **WHEN** the file in the data folder, or the one `HERDR_WORLD_IROH_LIB` names, has another SHA-256, or a download is not the pinned tarball
- **THEN** World does not load it or keep it, and every view says why

### Requirement: Installing the direct-connection library is a recorded World command

Installing the library SHALL be a World command, recorded in history and refused while sharing is off. An install SHALL download only the pinned tarball, over HTTPS, within byte limits; it SHALL check the tarball's sha512 and the file's SHA-256 before it keeps anything, and SHALL write the file privately before renaming it into place. The installers SHALL download it by default and SHALL skip it when asked; a failed download SHALL NOT fail the install.

#### Scenario: Sharing is off

- **WHEN** someone asks World to install the library while sharing is off
- **THEN** World refuses, records nothing and downloads nothing

#### Scenario: Installing World

- **WHEN** a person runs the installer without `--no-direct-connections`
- **THEN** it downloads the library into World's data folder after World is installed, and a failed download leaves World installed and says how to install it later

### Requirement: Placement, engine and access mode are chosen by the user

pair-box SHALL be started through a placement (version 1: the sharer's own machine) and a container engine the user chose (Docker or Podman). The sharer SHALL choose an access mode per share: `shared-account` or `per-person`. The share dialog SHALL state what each mode means for a run's model access, and an unavailable placement or engine SHALL be listed with its reason.

#### Scenario: Choosing the shared-account mode

- **WHEN** Dev A chooses `shared-account`
- **THEN** the dialog states that both Worlds use one container account and that either side can change the other's work and spend the model access of the other's run while it goes on, labels the mode "trusted teammates only", and the shared island shows the mode

#### Scenario: Choosing the per-person mode

- **WHEN** Dev A chooses `per-person`
- **THEN** each person has their own Linux user in pair-box, runs start under the owner's user, and only that user's programs reach the run's model access

#### Scenario: No engine installed

- **WHEN** neither Docker nor Podman is found
- **THEN** the share action is unavailable with "No container engine found" and the choices to install one

#### Scenario: The engine changes while Start is confirmed

- **WHEN** a person confirms Start in a dialog that shows Docker, and another window makes Podman World's engine before the command arrives
- **THEN** the container is started on Docker or refused, never on Podman, and an action on a container names its engine and the engine's full container id, so it never reaches another engine or a container made again under the same name

### Requirement: The container inventory is one published value

World SHALL publish the shared containers it last read from the engines as one value in `world.snapshot`, from one queue of reads with a deadline, so that no older read is published after a newer one; it SHALL carry at most 200 containers in a fixed order with the count of the rest, and the kept volumes of removed containers with the command that removes each. Every browser window and `herdr-world ls` SHALL show only that value.

#### Scenario: A stale read

- **WHEN** a view's list read is slow and a Stop finishes and its read-back is published first
- **THEN** the slow read is never published over it, and every window and the CLI show the container stopped

#### Scenario: More than 200 containers

- **WHEN** the engines report 201 shared containers
- **THEN** every view and the CLI show the same first 200 and say that one more is not shown

### Requirement: Copy in once, push updates by hand from either side

At the share, World SHALL copy in only the chosen items: a git clone of a chosen repository and branch (committed work unless the sharer also picks uncommitted work), chosen Board cards into pair-box's tasks file, chosen memory and skill entries, and chosen files. Each item SHALL pass a secret scan before it enters. After the share, nothing SHALL sync by itself; either person MAY push a newer version of a shared item into pair-box, or pull one into their own World, after seeing the change.

#### Scenario: A secret in a chosen file

- **WHEN** a chosen file, or a tracked file on a chosen repository branch, contains what the scan recognizes as a key or token, or is named like an environment file or a private SSH key
- **THEN** World refuses that item with a reason that lists each file path and the kind of secret found, never the secret itself, sends nothing of that item into pair-box, and still copies the other chosen items, each with its own result

#### Scenario: Dev A copies a repository branch in

- **WHEN** Dev A copies the `main` branch of the `checkout-api` repository on their computer into a running pair-box
- **THEN** World packs that branch's current commit on Dev A's computer, creates it inside pair-box as `/workspace/checkout-api` without network access or credentials, leaves no remote pointing back, removes everything it staged on both sides, and records the copy in Dev A's World history
- **AND** only that commit enters pair-box, with the same commit id as on Dev A's computer: no older commit and no object reachable only from older commits (a key that was committed and later deleted is not there), and the copy is shallow at that commit
- **AND** the scan read the branch's tracked files at the commit that was copied, which is everything that entered; a branch too large to scan is refused rather than copied unscanned

#### Scenario: A replaced commit hides a secret

- **WHEN** Dev A's repository shows a clean stand-in for a commit or file that holds a secret (`git replace`), and Dev A copies or pushes that branch
- **THEN** World scans the objects that would really be sent, refuses the item naming the path and kind of secret, and sends nothing

#### Scenario: Copy once

- **WHEN** a chosen repository or file would land where something already is in pair-box
- **THEN** World refuses that item and replaces nothing; updating it is a push by hand

#### Scenario: A copy-in is cut off, or two run at once

- **WHEN** a repository copy-in is cut off half way, or two copy-ins of the same repository run at once
- **THEN** pair-box never shows a half-made repository under its name: after the first, the same copy-in can simply be repeated, and of the second, one is copied whole and the other refused as already there
- **AND** World removes only what its own copy staged, and what a cut-off copy left behind only once it is too old to be in use

#### Scenario: Items World never copies

- **WHEN** Dev A chooses a path in their home folder's hidden folders (directly or through a link), a link, a folder, a file over the size limit, a path that is not the top of a git work tree, or a branch that does not exist
- **THEN** World refuses that item with a plain reason, and refuses the whole copy when the named container is not one of World's own share containers or is not running

#### Scenario: Dev A pushes newer commits as a fast-forward

- **WHEN** Dev A previews a push of `checkout-api`'s `main` after committing on top of what pair-box has
- **THEN** World shows the container's commit, the new commit, the number of commits and the changed paths without changing anything; on Dev A's confirmation with those values it scans every file the new commits add, sends only those commits, moves pair-box's `main` forward, and records the push in Dev A's World history
- **AND** a branch on Dev A's computer that does not contain pair-box's commit is refused rather than forced
- **AND** new commits that merge in history older than pair-box's commit are refused, so older history never travels

#### Scenario: A push to a branch an agent works on

- **WHEN** Dev A pushes a branch that a task's worktree in pair-box has checked out
- **THEN** World moves the branch in that worktree, so its files and its branch stay together
- **AND** refuses, naming the folder and changing nothing, while that worktree has uncommitted changes or a file the push would overwrite

#### Scenario: A pull while work is uncommitted

- **WHEN** Dev A pulls a branch whose folder in pair-box holds uncommitted changes or new files
- **THEN** World says how many there are and in which folder, also when there are no new commits to pull

#### Scenario: A push refused because the shared copy moved

- **WHEN** pair-box's branch or shared file changed after Dev A's preview
- **THEN** World refuses the push with "pull first" and changes nothing in pair-box

#### Scenario: Dev A pulls a branch into a new ref only

- **WHEN** Dev A pulls pair-box's `main` into their own `checkout-api` work tree
- **THEN** World shows the change first, then saves the branch only as `share/<share-id>/main`, never touching Dev A's checked-out branch, working folder, index or other branches and running no hook; the pulled commits sit on Dev A's own history (their parent is the commit that was copied in), so they merge and push normally, and a repository that does not hold that commit is refused; a `share/<share-id>/main` that already holds commits pair-box lacks is refused, never overwritten, and a pulled file is written only as a new file

#### Scenario: A secret outside the files

- **WHEN** a commit that would travel (the copied tip, or any new commit of a push) holds a recognized key or token in its message or other text, or a path that would travel is named like a secret file or holds a token in its own name, also only in an intermediate commit, as a pure rename or as a second name for content pair-box already has
- **THEN** World refuses the item before anything is written in pair-box, naming the commit or path and the kind of secret, never the secret; a path whose own name holds the secret is named by a stand-in
- **AND** a scan that cannot read everything that would travel fails the item rather than passing it

#### Scenario: Archive formats World can't look inside

- **WHEN** a chosen file or a file on a branch is in an archive or container format World doesn't unpack (zip and the formats built on it, gzip, bzip2, xz, lzma, 7-Zip, zstd, RAR, cabinet, lz4, lzip, Unix compress, xar, squashfs, a Debian package)
- **THEN** World refuses it before it is sent, saying it can't look inside
- **AND** any other file, text or binary, is read as raw bytes and passes when nothing matches; World doesn't decompress streams inside media formats

#### Scenario: A file changes under the copy

- **WHEN** a folder on the way to a chosen file is swapped between World opening the file and checking its path, or the chosen file is a named pipe with no writer
- **THEN** World refuses the item before anything is staged or sent, and never waits for a writer

#### Scenario: A refused push preview

- **WHEN** a push preview is refused by the secret scan
- **THEN** the reply carries only the item, the status and the reason: no diff, line, path list or size, and the dialog shows none, also after an earlier valid preview of the same item

#### Scenario: Two pushes of one shared file at once

- **WHEN** Dev A and Dev B push different versions of the same shared file, both previewed from the same version
- **THEN** at most one replaces it; the other is refused with "pull first" and its version stays where it came from
- **AND** when someone edits the shared file in pair-box during the replace, outside World, the version replaced is kept next to it and the result says where

#### Scenario: A shared folder swapped for a link

- **WHEN** pair-box's shared folder is replaced by a link to another folder while World reads or replaces a shared file
- **THEN** World reads nothing from and writes nothing into the folder the link leads to, and refuses

#### Scenario: A branch switched at the moment of a push

- **WHEN** the folder that has the pushed branch checked out switches to another branch at the same commit, or a folder checks out a branch that no folder had, after World's last look and before it moves the branch
- **THEN** World refuses and no branch or file in pair-box moves

#### Scenario: A pull's history doesn't follow the copied commit

- **WHEN** the branch Dev A pulls has more than one starting commit (unrelated history merged in), claims a starting commit that isn't on Dev A's own history (no branch, remote branch or tag of the repository holds it), or brings commits that don't descend from Dev A's share ref
- **THEN** World refuses the preview and the pull, checked from the incoming objects themselves in a quarantine, before any ref or object changes in Dev A's repository; a valid descendant of the copied commit still imports

#### Scenario: The share ref moves during a pull

- **WHEN** Dev A's `share/<share-id>/main` moves (to an intermediate commit, or comes into being) after the preview, or a worktree checks it out, while the bundle is on its way
- **THEN** World refuses at the final write, which sets the ref only from the previewed value (absence included), and leaves the ref as it was moved

#### Scenario: How much of a pull was reviewed

- **WHEN** a pull's commits add and then remove a file tools run by themselves, or the review couldn't show every file's whole diff, or a file is flagged
- **THEN** the preview says its diffs are the net change over the commits, lists each path only commits in between change with its flags, and says what it couldn't show
- **AND** the pull waits for an explicit acknowledgment of those lines, and a new preview asks again

#### Scenario: Pulling a file into a folder

- **WHEN** World writes a pulled file into the chosen folder and something else takes the file's name meanwhile, the write fails, or this system can't create a file relative to the pinned folder
- **THEN** World leaves whatever has the name exactly as it is, removes only its own unfinished file, doesn't claim another file as the pull's, and on such a system refuses the pull rather than writing by path

#### Scenario: A large text file's preview

- **WHEN** a pushed or pulled text file has very many short lines
- **THEN** the preview counts a one-sided change exactly in one pass and shows its first lines, and a two-sided change too large to compare says only the sizes, never a guessed count

#### Scenario: Dev B pushes an updated task

- **WHEN** Dev B edits a shared task in their World and pushes it
- **THEN** World shows the change before sending, writes it to pair-box's tasks file, and both Worlds record the push in their history

#### Scenario: Copied skills and memory

- **WHEN** pair-box receives skill or memory entries from Dev A
- **THEN** Dev B's agents do not use them until Dev B has seen and accepted each entry

### Requirement: Shared facts belong to the container

Facts both Worlds must agree on (rooms, tasks and their owners, the driver lock, and the share's history of pushes, handovers and drives) SHALL be owned by pair-box: its runtime and its tasks file. Each World SHALL derive the shared island from them and publish it in its own `world.snapshot`. Per-person presentation (colour, pins, order) SHALL stay in each World.

#### Scenario: Both Worlds agree

- **WHEN** a task's owner changes in pair-box's tasks file
- **THEN** Dev A's World and Dev B's World publish the same owner at their next observation, and every view and the CLI in each World show it

### Requirement: Runs use the starter's own account, and only the owner starts runs

A run in pair-box SHALL use the token of the person whose World started it, kept in that person's Vault; that World SHALL make the run's model calls, and the token SHALL never enter the container. A run SHALL go on under its starter's own account, never the shared one, and its relay SHALL admit only that account's programs. Both people SHALL keep using the container meanwhile. Only a task's owner, or a helper who chose to help with their own token, SHALL start runs on it, one account at a time.

#### Scenario: The token is not in the container

- **WHEN** a run is going and a program of the shared account, or of the other person's run account, searches its processes, memory, files and core's records
- **THEN** it finds neither the token nor the run's placeholder; a program of the starter's own account finds at most the placeholder, which only that run's World accepts, only for the model calls the harness adapter lists, within the run's limits, and only until the run, the share or the login ends

#### Scenario: A run's allowance

- **WHEN** a run's call names a model its harness adapter does not list, can't be read for its model, would take the run past its allowance of output tokens, comes after the run's calls for the minute, or comes after the run's absolute time limit
- **THEN** World refuses it and sends nothing to the provider; the limits are counted on World's injected clock

#### Scenario: The other person's programs reach no relay

- **WHEN** Dev B is joined while Dev A's run is going, and a program Dev B starts in the container connects to the run's relay with the run's placeholder
- **THEN** the relay closes the connection before reading it, World's provider receives no call from it, and Dev B's terminals, messages and own runs go on meanwhile

#### Scenario: Every ordinary command holds no privilege

- **WHEN** World runs a command in the container through the engine or a login, as the shared account or a run account
- **THEN** it first gives up every Linux privilege and sets no-new-privileges, and refuses to start the command when it is root or still holds one; only the login server runs as root

#### Scenario: No way to the model

- **WHEN** World cannot open the run's way to its model inside the container
- **THEN** the run is refused with one plain sentence, its task is free again, and the token is not passed instead

#### Scenario: A call that is not the run's own

- **WHEN** a request carries another placeholder, names another path, method or address, is larger than the limit, or comes after the share was revoked
- **THEN** World refuses it and sends nothing to the provider

#### Scenario: Handover

- **WHEN** Dev A hands task 2 to Dev B and Dev B accepts
- **THEN** Dev A's running run on task 2 finishes or is stopped first, the owner becomes Dev B, and every later run on task 2 is started by Dev B's World with Dev B's token

#### Scenario: Handover not yet accepted

- **WHEN** Dev A has offered task 2 and Dev B has not accepted
- **THEN** Dev A stays the owner and Dev B's World starts no run on task 2

#### Scenario: Dev A is out of quota

- **WHEN** Dev A's run stops on a usage limit and Dev B chooses to help
- **THEN** Dev B's World starts the next run with Dev B's token, Dev A stays the owner, and both histories record "Dev B helped"

#### Scenario: Accept while a run is going

- **WHEN** Dev A has offered task 2 to Dev B and Dev A's run on task 2 is still going
- **THEN** World refuses Dev B's accept with "The current run must finish or be stopped first." and Dev A stays the owner

#### Scenario: A helper who has not chosen to help

- **WHEN** Dev B, not the owner of task 2, starts a run on it without choosing to help
- **THEN** World refuses and starts nothing; once Dev B chooses help, Dev B's run starts and is recorded as help

#### Scenario: Two runs at once

- **WHEN** Dev B's World tries to start a run on task 2 while Dev A's run on it is recorded
- **THEN** World refuses the second run, naming who is running the task

#### Scenario: A run ends on computers whose clocks differ

- **WHEN** Dev A's run is recorded and Dev B's computer's clock is a day ahead or behind
- **THEN** Dev B's World clears the run only after it has itself seen it for the grace period on its own clock and the run's terminal has left pair-box's core, and never compares the recorded start with its own time

#### Scenario: A live run whose terminal was not written down

- **WHEN** Dev A's World started a run but every write naming its terminal met another World's change
- **THEN** no World clears the run while its agent is live, and Dev A's World names the terminal on its next read

#### Scenario: A started run whose terminal has not shown yet

- **WHEN** Dev A's World has dispatched a run on task 2 and, past the grace period, neither World's view of pair-box's core shows its terminal
- **THEN** both Worlds keep Dev A's claim and refuse a second run; only Dev A's World gives it back, on evidence that nothing started, and a terminal that shows late is still Dev A's run

#### Scenario: A stale handover

- **WHEN** Dev B accepts from a view that showed task 2 before it changed
- **THEN** World refuses the accept and Dev B's views show the task as it now is

### Requirement: Work leaves through git

Each task SHALL have its own worktree and branch in pair-box. Code SHALL leave pair-box only through git; World SHALL NOT sync files back.

#### Scenario: Two tasks at once

- **WHEN** Dev A's agent works task 1 and Dev B's agent works task 2
- **THEN** each works in its own worktree and branch, and neither push conflicts with the other's branch

### Requirement: Grants, scopes and the driver lock

A share grant SHALL name the person and the scopes: `ask`, `join`, `drive:prompt` and `drive:approve`, each off unless granted. Only `join` SHALL open pair-box, whose shared account is full control of it; no other scope, alone or together, SHALL. Driving SHALL need the driver lock, held by one person at a time, and SHALL be allowed only into pair-box's plain shells or into an agent whose owner is present and agrees. Each driven input SHALL be recorded with the driver.

#### Scenario: Driving someone else's agent

- **WHEN** Dev B tries to type into Dev A's agent while Dev A has not agreed
- **THEN** World refuses and offers a handover to Dev B's own agent instead

#### Scenario: Every scope but join

- **WHEN** Dev B holds `ask` but not `join`
- **THEN** Dev A's World refuses to open pair-box for Dev B

#### Scenario: Driving beyond the grant

- **WHEN** Dev A agrees to Dev B driving Dev A's agent for a scope Dev B's grant lacks, or agrees to a person the container is not shared with
- **THEN** Dev A's World refuses and the drivers stay as they were

#### Scenario: Approve is separate

- **WHEN** Dev B holds `drive:prompt` but not `drive:approve`
- **THEN** Dev B can send prompts but a permission question waits for its owner

### Requirement: A scope is offered as what it does

The words for a scope SHALL say only what it does today: `join` is full control of pair-box, the model access of a run going on there included. The drive scopes SHALL be granted only together with `join`, SHALL go when it goes, and SHALL be described as taking turns, not as a lock. An accepted share's own status SHALL be readable whatever its scopes.

#### Scenario: A share without join

- **WHEN** Dev B accepts a share with `ask` only
- **THEN** Dev B's World adds no host for pair-box and says that Dev A has not let them open it, not that pair-box is broken

#### Scenario: Driving without join

- **WHEN** Dev A shares with, or changes the share to, a drive scope without `join`
- **THEN** Dev A's World refuses and the share stays as it was

### Requirement: Losing join ends what was started

When a person who could open pair-box loses `join` or leaves, World SHALL end their logins and stop pair-box, since nothing else ends what they started there. While a stop fails, the share SHALL say so, World SHALL try again, pair-box SHALL NOT be shared with anyone, and no run SHALL use a token there. The sharer SHALL be told before it stops.

#### Scenario: Dev A takes join away

- **WHEN** Dev A removes `join` from Dev B's grant
- **THEN** Dev B's logins end and pair-box is stopped with its workspace kept

#### Scenario: The stop fails

- **WHEN** the engine cannot stop pair-box after a revoke or a lost `join`
- **THEN** the share says what Dev B started may still run, and World tries again until it is stopped
- **AND** until then no run in pair-box makes a model call or starts, nobody logs in, `join` can't be given again and pair-box can't be shared again

#### Scenario: World restarts before the stop is done

- **WHEN** World stops after a revoke, a lost `join` or a leave and before the engine said pair-box stopped, or after it failed to
- **THEN** the restarted World holds everything refused as above from its start, and stops again exactly what it owed: a stop as a stop, a removal as a removal
- **AND** it acts only on the container that was running when the person was shut out; a container made again under its name meanwhile is left running, and World owes nothing more

### Requirement: An answer belongs to the grant it was asked under

Dev B's World SHALL bind a listed question to the share's revision, drop a reply read under an older one, and refuse an answer or dismissal from a view that shows an older one. Dev A's World SHALL list questions with its own revision of the share (its terms) and SHALL refuse an answer or dismissal that names other terms, checking again at the write that closes the question.

#### Scenario: The share changes while a question is open

- **WHEN** Dev A changes the share after Dev B's view showed a question
- **THEN** the old view's answer is refused, and the question is listed again if the new grant allows it

#### Scenario: Dev A changes another scope before Dev B's World looks again

- **WHEN** Dev A changes a scope and keeps `ask`, and Dev B answers or dismisses from the view before their World reads the share again
- **THEN** Dev A's World refuses it under the old terms and the question stays open; listed again, it closes

### Requirement: A shared question stays with its container instance

Dev A's World SHALL show and close, for the other person, only questions asked in the container instance the share's container runs as now. Its list SHALL come in pages that each fit the reply limit.

#### Scenario: A new container under the same name

- **WHEN** a question was left open in a container that was removed, and a new container under that name is shared
- **THEN** the new grant neither lists the old question nor closes it by its id; reconnecting the original container shows it again

#### Scenario: Many long questions

- **WHEN** sixty questions with long multilingual text are open
- **THEN** each page fits the reply limit and every question is reached

#### Scenario: A list that arrives late

- **WHEN** a list read before a newer one arrives after it
- **THEN** the newer list stays shown

### Requirement: An invitation names a container World would share now

World SHALL publish where an invitation can go: each container it would share now, with its connection, runtime generation and the engine's id of the running container. A share SHALL be created only for a target World still publishes, checked again after its direct endpoint is up and right before saving. A share's status SHALL read the same in every view and the CLI.

#### Scenario: The container changes while the dialog is open

- **WHEN** Dev A opens Invite, and the container is stopped, made again or reconnected in another window before Dev A sends it
- **THEN** no share or invitation is made, and the dialog says the container changed

#### Scenario: A share accepted without join

- **WHEN** Dev B accepted a share without `join`
- **THEN** Settings and `herdr-world ls` both say Dev A has not let Dev B open the container

### Requirement: The driver lock coordinates Worlds

Pair-box SHALL keep one driver per terminal, changed only with the revision the view showed. A lock SHALL lapse when its driver's World stops renewing it, without comparing two Worlds' clocks. World SHALL send input into a shared terminal only while its own person holds that lock with the scope the input needs. The lock is not a security boundary: whoever uses the share's account directly is outside it.

#### Scenario: Two people take one terminal

- **WHEN** Dev A drives a terminal and Dev B takes it, or both take it at once
- **THEN** one of them drives, the other is refused with the driver's name, and both Worlds show the same driver

#### Scenario: The driver's World vanishes

- **WHEN** Dev A's World stops while Dev A drives, and the two computers' clocks differ
- **THEN** Dev A's World may send nothing 60 seconds after its last renewal, and Dev B may take the terminal only after Dev B's World has itself seen the lock unrenewed for 120 seconds

#### Scenario: The owner withdraws

- **WHEN** Dev A withdraws the agreement while Dev B drives Dev A's agent
- **THEN** Dev B's World stops and releases the terminal on its next read, and Dev A cannot take it before that or before the lock lapses

#### Scenario: Typing without the lock

- **WHEN** Dev A types, answers a question or sends a message into a shared terminal they have not taken
- **THEN** World sends nothing and says to take the terminal first, or names who drives it

### Requirement: An invitation is a one-time link

Creating a share, or inviting again, SHALL answer once with an invitation link naming the share, the sharer's endpoint id, a one-time secret and the container's network. World SHALL send the link nowhere, and SHALL NOT publish it, record it in history or log it. The sharer's World SHALL keep only the secret's digest and an expiry 24 hours on, and a new invitation SHALL replace the last one.

#### Scenario: The link stays with the sharer

- **WHEN** Dev A creates a share and copies its link
- **THEN** no `world.snapshot`, history entry or log of either World holds the link or its secret

### Requirement: A grant is let in by the sharer

The first World that presents an invitation's secret SHALL bind it: it waits, with its verified endpoint id, its person and its login key, until the sharer allows or denies it through a World command, and its request SHALL lapse after 24 hours. A grant SHALL be live only once the sharer allowed it, while the share is active and both carry the same generation, and only for the endpoint id that was allowed.

#### Scenario: Dev B joins and Dev A allows

- **WHEN** Dev A shares the container `demo`, sends Dev B the link, Dev B opens it in their own World, and Dev A presses Allow
- **THEN** Dev A's views first show that Dev B (with their World's fingerprint) wants to join, then both Worlds publish the share with one id, the same scopes and their own role, and each history records the join and the Allow

#### Scenario: Dev A denies

- **WHEN** Dev A presses Deny
- **THEN** the invitation stops working, Dev B's World is told it wasn't let in when it next asks, and Dev A needs a new invitation to share again

#### Scenario: Someone else holds the link

- **WHEN** another World presents the link after Dev B's World joined with it, presents a wrong or expired secret, or calls about the share after Dev B's World was allowed
- **THEN** Dev A's World gives it the one refusal and the share stays as it was

### Requirement: Each World says who its person is

Joining a share SHALL carry each World's person, as tasks and drivers name them, to the other World, which SHALL publish it with the share. A World SHALL refuse a person that names itself, and SHALL NOT let the accepted World's identity change.

#### Scenario: Dev B's World claims to be Dev A's

- **WHEN** Dev B's World joins naming Dev A's World as its own
- **THEN** Dev A's World refuses and the share stays as it was

### Requirement: The person with join opens pair-box through the sharer's World

Dev A's World SHALL carry a login to pair-box only for a live grant with `join`, to one fixed command made from its own stored share. OpenSSH SHALL authenticate end to end: Dev B's World by its own public login key, given when joining and again whenever it changes, pair-box by the host key Dev B's World pinned from Dev A's. World SHALL send no private key or token. Both keys SHALL be published as fingerprints.

#### Scenario: Dev B opens pair-box

- **WHEN** Dev B holds `join`
- **THEN** pair-box is a host in Dev B's World with its share mark, reached through Dev A's World and never through Dev B's own container engine

#### Scenario: Nobody inside holds the login server's keys

- **WHEN** Dev B, an agent or any program of the container's account tries to read or replace pair-box's host key, login settings or login keys
- **THEN** it is refused, and it can't become root

#### Scenario: A new container has a new host key

- **WHEN** Dev A removes a shared container and shares again under the same name
- **THEN** the new container has another host key, and Dev B logs in to it only after joining with a new invitation

#### Scenario: Another container answers

- **WHEN** the login presents another host key than the pinned one, or Dev A's World sends another one later
- **THEN** Dev B's World does not log in and keeps the pinned key

#### Scenario: The share ends while a login is open

- **WHEN** Dev A revokes, lowers a scope or stops World, Dev B leaves, or Dev A's World stops taking direct connections
- **THEN** the login ends at once at both ends and its process on Dev A's computer is killed

#### Scenario: The grant changes while a login connects

- **WHEN** Dev A's World admitted a login and, before its connection is ready, the share is revoked, `join` is taken away, Dev B's login key changes or anything else of the grant is stored again
- **THEN** no login process starts, the connection closes and its place among the share's logins is free again

### Requirement: Each World logs in with its own key

Each World SHALL log in to share containers with its own ed25519 key, made when one is first needed, held only in World's own agent and never written to disk, so a World that starts again has a new key. Every `ssh` World runs to a share container SHALL offer that key alone: the person's SSH agent and key files SHALL NOT be used for it. Nobody SHALL need to paste a key; keys a sharer lists when sharing are optional extras.

#### Scenario: Dev B's World starts again

- **WHEN** Dev B's World, started again with a new key, opens pair-box
- **THEN** it first gives Dev A's World its new key with the share's `login_key` command, recorded in history, and logs in with that key alone

#### Scenario: Dev A's World logs in to its own container

- **WHEN** Dev A's World connects to the container it shares, at any start of World or of the container
- **THEN** it puts its current key into the container's login keys through the engine, in place of the key an earlier start made, and logs in with that key alone; the container's definition does not change, so Start again still finds it as it was made

#### Scenario: Nothing of the person's is offered

- **WHEN** the person's own SSH agent holds keys, or their `~/.ssh` has key files or a config
- **THEN** none of them is read or offered to a share container: World's route names World's own agent and key alone

### Requirement: Logins are bounded

Logins at once in a share, the time to start one, the time it may stay quiet and the bytes either World keeps for it SHALL be bounded, and a side that reads slowly SHALL slow the other down through the stream's own flow control.

#### Scenario: Dev B's computer stops reading

- **WHEN** pair-box sends more than Dev B's side takes
- **THEN** Dev A's World stops reading from pair-box until there is room

### Requirement: The invited person can leave

The invited person SHALL be able to leave a share. Their World SHALL let go first, whether or not the sharer's World can be told, and remove its host; the sharer's World SHALL then refuse them and leave the container as it is.

#### Scenario: Dev A's World is offline

- **WHEN** Dev B leaves while Dev A's World can't be reached
- **THEN** Dev B's World no longer has the host and says that Dev A still sees Dev B in the share until Dev A revokes it

### Requirement: A share that can't be reached says why

World SHALL publish, with the share, why its direct endpoint can't open or the sharer's World can't be reached, in plain words without an address or port.

#### Scenario: Direct connections aren't available

- **WHEN** Dev A's World can no longer take direct connections for an active share, as when its library is missing or it can't go online
- **THEN** every view of Dev A's World shows the reason on the share until it can

#### Scenario: A share made with Tailscale

- **WHEN** World upgrades over shares made under the earlier Tailscale route
- **THEN** each is revoked and kept, says "Made with Tailscale: share again." in every view and the CLI, and a container someone may have logged in to is stopped

### Requirement: Shares change only through World commands

Every create, new invitation, accept, allow, deny, change of scopes or network, login key, leave and revoke SHALL be a World command checked against the value its view showed, recorded in history before anything changes, and published in `world.snapshot` without any computer, address or port.
`world.snapshot` SHALL carry every live share and the 16 most recently revoked; older revoked shares SHALL stay stored, be counted in the snapshot and be read through `world.shares.revoked`.

#### Scenario: Many revoked shares

- **WHEN** a World has revoked more shares than the snapshot carries
- **THEN** every view and the CLI show the same recent ones and the count of the older ones, and every older one is still stored and listed by `world.shares.revoked`

#### Scenario: Scopes narrowed

- **WHEN** Dev A removes `ask` from Dev B's grant
- **THEN** Dev B's next question list is refused at once, and Dev B's World publishes the narrower scopes the next time it asks

### Requirement: Revoke

Revoking a share SHALL first store it as revoked with a raised generation, so every later call from the other World is refused, and end calls still open. The shared island SHALL be grey in the other World. The revoke dialog SHALL state that data the other person already pulled cannot be recalled.

#### Scenario: Dev A revokes

- **WHEN** Dev A revokes the share
- **THEN** Dev B's World can no longer reach pair-box, its shared island is grey and read-only, and both histories record the revoke

### Requirement: A revoke ends the container's logins

After a revoke is stored, World SHALL archive (stop, keeping the workspace) or destroy pair-box as the sharer chose, which ends logins open in it. Destroying SHALL need a separate confirmation. A container step that fails SHALL leave the share revoked and say so.

#### Scenario: The container engine fails during a revoke

- **WHEN** Dev A revokes the share and Docker cannot stop the container
- **THEN** Dev B's World is refused all the same, and Dev A is told the revoke is not complete, what may still run and where to end it
