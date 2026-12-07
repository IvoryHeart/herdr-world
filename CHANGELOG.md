# Changelog

This changelog records Herdr World releases and downstream changes. Current releases identify the
exact Roamgate source synchronization in [UPSTREAM.md](UPSTREAM.md); historical release entries
retain their original Herdr Web lineage. Unreleased entries describe user-facing changes; PR links
are optional because the merged PR history records their source. New entries arrive as
fragments under [changes/](changes/README.md) and are added here when a stable release is
prepared.

## [0.4.0](https://github.com/IvoryHeart/herdr-world/compare/v0.3.8-rc.1...v0.4.0) (2026-12-07)


### Features

* a check fails on new harness names in shared code, with a shrinking baseline ([#1771](https://github.com/IvoryHeart/herdr-world/issues/1771)) ([833041a](https://github.com/IvoryHeart/herdr-world/commit/833041aa9f1ae3bc929405176c8b171a9ebf0ea1))
* a World restart keeps herdr-core agents' finished and waiting state ([#1760](https://github.com/IvoryHeart/herdr-world/issues/1760)) ([843b2c6](https://github.com/IvoryHeart/herdr-world/commit/843b2c6708aa1430fba89d375f8d169d7d14e3f6))
* Apartments opens inside Town with a block per harness ([#1608](https://github.com/IvoryHeart/herdr-world/issues/1608)) ([26f30dd](https://github.com/IvoryHeart/herdr-world/commit/26f30dd938b988eabbafde271c5e2c7a57d342ac))
* edit and migrate the shared Herdr app layout ([#1506](https://github.com/IvoryHeart/herdr-world/issues/1506)) ([7cf66f4](https://github.com/IvoryHeart/herdr-world/commit/7cf66f43562ca3d5fba504210ea8abfe59be3332))
* finish World as one object (feature/owo integration) ([#1547](https://github.com/IvoryHeart/herdr-world/issues/1547)) ([20535f4](https://github.com/IvoryHeart/herdr-world/commit/20535f4262662ccd4f87aa6ca02b0dddb49d14e5))
* GitHub todo lists issues from chosen repositories, says showing X of Y ([#1680](https://github.com/IvoryHeart/herdr-world/issues/1680)) ([86133dd](https://github.com/IvoryHeart/herdr-world/commit/86133dd0866d489bf3c88d71b45e3c77f84dc097))
* guard CI file budgets and report daily regressions ([#1531](https://github.com/IvoryHeart/herdr-world/issues/1531)) ([4bb993c](https://github.com/IvoryHeart/herdr-world/commit/4bb993c7bf4fff3b3ecd9216cbed78c3f8c9190c))
* guard World reads and cross-view coverage ([#1701](https://github.com/IvoryHeart/herdr-world/issues/1701)) ([67a41b1](https://github.com/IvoryHeart/herdr-world/commit/67a41b18255b205efe1898a5642ed3ed83755af6))
* herdr-world open shows the owner any part of World ([#1672](https://github.com/IvoryHeart/herdr-world/issues/1672)) ([d6dc7e6](https://github.com/IvoryHeart/herdr-world/commit/d6dc7e61d4f9b2d5a6f11365da90cb4becb38d72))
* join the community Discord from Help, and post releases to its announcements channel ([#1788](https://github.com/IvoryHeart/herdr-world/issues/1788)) ([46068e2](https://github.com/IvoryHeart/herdr-world/commit/46068e243d40902e76f71c0de7163fff7496a6d0))
* one name per agent, desk and tab, derived once by World ([#1527](https://github.com/IvoryHeart/herdr-world/issues/1527)) ([e343cbe](https://github.com/IvoryHeart/herdr-world/commit/e343cbe9b0b68628c502a4f922f6b56343cc580e))
* one World record per agent on entities and facts ([#1489](https://github.com/IvoryHeart/herdr-world/issues/1489)) ([c3ada36](https://github.com/IvoryHeart/herdr-world/commit/c3ada3654c4f9dd8898f0bd8e2f766341bb47f8d))
* open agent windows immediately and consolidate Chat controls ([#1548](https://github.com/IvoryHeart/herdr-world/issues/1548)) ([f3b9640](https://github.com/IvoryHeart/herdr-world/commit/f3b9640c92389d7d2b9591222fe6f17e106541b8))
* read Herdr's shared app layout into World ([#1501](https://github.com/IvoryHeart/herdr-world/issues/1501)) ([eb81669](https://github.com/IvoryHeart/herdr-world/commit/eb8166949b04842839b4c877eb72314c8e944a46))
* read host files through their runtimes without Python ([#1779](https://github.com/IvoryHeart/herdr-world/issues/1779)) ([0097a38](https://github.com/IvoryHeart/herdr-world/commit/0097a384e3e2578062389bebd502b17596561292))
* Resume agents brings away agents back after a runtime restart, and Apartments lists their conversations (identity 9.2, 7.5 in part) ([#1573](https://github.com/IvoryHeart/herdr-world/issues/1573)) ([0f408b7](https://github.com/IvoryHeart/herdr-world/commit/0f408b7431bdc4497b369cd2e47c368f68cead2c))
* retry failed tests once and track recurring flakes ([#1429](https://github.com/IvoryHeart/herdr-world/issues/1429)) ([ab175f7](https://github.com/IvoryHeart/herdr-world/commit/ab175f7fb17b348031c2e5012f3bb41d16534b00))
* Spaces reads World's published host (OWO 10.1) ([#1555](https://github.com/IvoryHeart/herdr-world/issues/1555)) ([27328cf](https://github.com/IvoryHeart/herdr-world/commit/27328cf0f049c237042f2efafcf675ac5f7f01c6))
* sync Roamgate through v0.8.15 ([#1072](https://github.com/IvoryHeart/herdr-world/issues/1072)) ([2749244](https://github.com/IvoryHeart/herdr-world/commit/2749244ae45c926399c1988aa29dcb0b89ea67f8))
* Town agents up close show a drawn face, hair and outfit ([#1595](https://github.com/IvoryHeart/herdr-world/issues/1595)) ([a1b87eb](https://github.com/IvoryHeart/herdr-world/commit/a1b87ebdc928fe3e174fc6bd144797abcd1992b4))
* Town's fuel gauges and herdr-world usage read Claude's and Codex's limits through their own login ([#1685](https://github.com/IvoryHeart/herdr-world/issues/1685)) ([0a6be24](https://github.com/IvoryHeart/herdr-world/commit/0a6be248b43594e52089b320e4bdbe713fbf09c8))
* Town's observatory opens inside Town, with a budget gauge per harness and the week's runs as a sky of stars ([#1601](https://github.com/IvoryHeart/herdr-world/issues/1601)) ([147762c](https://github.com/IvoryHeart/herdr-world/commit/147762cd5bd2e7adf3acdd32591ca2b0df1be231))
* **town:** one shared way for places to open in place ([#1598](https://github.com/IvoryHeart/herdr-world/issues/1598)) ([4da2d8c](https://github.com/IvoryHeart/herdr-world/commit/4da2d8c7325254439d019b7696c097ec36c891b5))
* **town:** the harbour opens inside Town, and walking a pier shows that repository's checks, waiting changes and releases ([#1628](https://github.com/IvoryHeart/herdr-world/issues/1628)) ([6fbf8e6](https://github.com/IvoryHeart/herdr-world/commit/6fbf8e619285a4fa8534bf7c2228a3f0eae061aa))
* **town:** the Library opens inside Town, with search ready, agents at reading tables and every shelf readable ([#1609](https://github.com/IvoryHeart/herdr-world/issues/1609)) ([0d37d01](https://github.com/IvoryHeart/herdr-world/commit/0d37d01db69e675f470994aed84499651c459484))
* **town:** the Library, Observatory and Apartments open on one host's section, with section links and the layout test ([#1782](https://github.com/IvoryHeart/herdr-world/issues/1782)) ([f0dbc4e](https://github.com/IvoryHeart/herdr-world/commit/f0dbc4eddf7af2bfeb707eb468f2ec2970706c48))
* **town:** the University — hire saved agents, and profiles name their skills and MCP servers ([#1654](https://github.com/IvoryHeart/herdr-world/issues/1654)) ([4cfd7c9](https://github.com/IvoryHeart/herdr-world/commit/4cfd7c95f7dfbb5c216b291cbc67f632f972a823))
* **town:** the warehouse opens inside Town, with pull requests sorted into bays, a filter board and the top one docked ([#1600](https://github.com/IvoryHeart/herdr-world/issues/1600)) ([97bfb0e](https://github.com/IvoryHeart/herdr-world/commit/97bfb0e67b6111d16409cfdddaa47d24c39960df))
* wire feature-local CLI commands and Town panels ([#1536](https://github.com/IvoryHeart/herdr-world/issues/1536)) ([85da0c5](https://github.com/IvoryHeart/herdr-world/commit/85da0c59a200d242bd90ad77863d8bf2d392d558))
* World as one object foundation: one publication, World commands, one browser replica ([#1406](https://github.com/IvoryHeart/herdr-world/issues/1406)) ([981d081](https://github.com/IvoryHeart/herdr-world/commit/981d081182b0581520268490d3d0a98c994e3afa))
* World creates rooms and tabs, publishes PR summaries, and closes the creation verbs (OWO 10.2, 11.2, 14.1 in part) ([#1569](https://github.com/IvoryHeart/herdr-world/issues/1569)) ([1db847d](https://github.com/IvoryHeart/herdr-world/commit/1db847d38167da9e45e0c9b44d7f996481193589))
* World publishes reception order and finished agents for every view ([#1723](https://github.com/IvoryHeart/herdr-world/issues/1723)) ([4f83662](https://github.com/IvoryHeart/herdr-world/commit/4f83662d2df986690e0dfe4530d8835c2478082e))
* World runs every browser host action through world.act (OWO 14.1 in part) ([#1572](https://github.com/IvoryHeart/herdr-world/issues/1572)) ([0547763](https://github.com/IvoryHeart/herdr-world/commit/05477636506bea9c5d9750b4d1492cc1710b4104))
* World works out host grouping once and every view shows it ([#1408](https://github.com/IvoryHeart/herdr-world/issues/1408)) ([776b164](https://github.com/IvoryHeart/herdr-world/commit/776b164b8f2caac87b668db927258298dab3bb24))


### Bug Fixes

* a new Chat message forces no layout and keeps unchanged rows ([#1745](https://github.com/IvoryHeart/herdr-world/issues/1745)) ([a56c2df](https://github.com/IvoryHeart/herdr-world/commit/a56c2df9f881faa0bf72bfc0a25ea5838d4ceaec))
* a new Chat message repaints only what it shows and forces no layout ([#1752](https://github.com/IvoryHeart/herdr-world/issues/1752)) ([fcc3579](https://github.com/IvoryHeart/herdr-world/commit/fcc3579c5a45e21f0c675bcf55eb5d06668b1c34))
* accelerate CI units with timed parallel shards ([#1434](https://github.com/IvoryHeart/herdr-world/issues/1434)) ([466d348](https://github.com/IvoryHeart/herdr-world/commit/466d34854fcfd4dbd3b6fd71b92b55ca54331c78))
* accept Claude usage resets within the same window ([#1651](https://github.com/IvoryHeart/herdr-world/issues/1651)) ([f11986c](https://github.com/IvoryHeart/herdr-world/commit/f11986c53363727ee9a58c2867e91704a4429c56))
* align bounded stability evidence with the approved strategy ([8422693](https://github.com/IvoryHeart/herdr-world/commit/842269379f6914213eb7b4bedc2805856a63a123))
* an agent alone at a desk a person named takes the desk's name ([#1611](https://github.com/IvoryHeart/herdr-world/issues/1611)) ([19b43d0](https://github.com/IvoryHeart/herdr-world/commit/19b43d0f74adbd07428c710bb897c392880a7040))
* an agent that moves to another runtime takes its empty desk with it ([#1622](https://github.com/IvoryHeart/herdr-world/issues/1622)) ([9495800](https://github.com/IvoryHeart/herdr-world/commit/94958007dd9ffa71ed438965755f92ab9fb41efe))
* an agent window renders only itself, not the World view under it ([#1675](https://github.com/IvoryHeart/herdr-world/issues/1675)) ([d33d431](https://github.com/IvoryHeart/herdr-world/commit/d33d43147f318172a19749f3bcf8267fa3e4c7e2))
* an OpenSpec archive PR may repair links into the change folders it moves ([#1715](https://github.com/IvoryHeart/herdr-world/issues/1715)) ([e510da6](https://github.com/IvoryHeart/herdr-world/commit/e510da67a169836da62e773ec98129cae6e0c838))
* Apartments views read bounded pages by revision, so an agent ending no longer re-downloads every resident ([#1744](https://github.com/IvoryHeart/herdr-world/issues/1744)) ([bd1ec28](https://github.com/IvoryHeart/herdr-world/commit/bd1ec28eb8ee0c2b032576a7065fa98b39a74761))
* await appearance fixture event stream before edits ([#1631](https://github.com/IvoryHeart/herdr-world/issues/1631)) ([7eae1ba](https://github.com/IvoryHeart/herdr-world/commit/7eae1babd65dc8a69ec86911878ab45cd5a675e6))
* backfill weekly harness usage across refreshes ([#1649](https://github.com/IvoryHeart/herdr-world/issues/1649)) ([2edb452](https://github.com/IvoryHeart/herdr-world/commit/2edb4526e0d55b6b392896dd3dd76bc7586e07ab))
* bind cancelled CI runs to their Delivery checkout tree ([#1550](https://github.com/IvoryHeart/herdr-world/issues/1550)) ([ec0533d](https://github.com/IvoryHeart/herdr-world/commit/ec0533d36ee785f884e86f2de34106d4e270c40e))
* bind PR body checks to the actual integration base ([#1637](https://github.com/IvoryHeart/herdr-world/issues/1637)) ([65c30e1](https://github.com/IvoryHeart/herdr-world/commit/65c30e1cdea957052b8c593889d48d33ef43a113))
* bind PR ratchets to the actual immutable merge base ([ee16d94](https://github.com/IvoryHeart/herdr-world/commit/ee16d94d6251f0a1ca99d2b25f7ebdc4a4886817))
* bound Board journeys and preserve admitted performance runs ([b53bcff](https://github.com/IvoryHeart/herdr-world/commit/b53bcff5ee5bea2544caaa2128b2e567ce00f76f))
* bound Town landscape fixture expansion ([#1753](https://github.com/IvoryHeart/herdr-world/issues/1753)) ([3f498a6](https://github.com/IvoryHeart/herdr-world/commit/3f498a6f0a9d492d2ac1f5c485fe82ecc8d1f80a))
* bound unit comparisons to affected deterministic boundaries ([c4b55e1](https://github.com/IvoryHeart/herdr-world/commit/c4b55e12f2aa7bd94e659cf2b184b2f3fd09472c))
* browser flakes round 4: the core Terminal, core shared state, uiScale configuration and the rest ([#1762](https://github.com/IvoryHeart/herdr-world/issues/1762)) ([33046a9](https://github.com/IvoryHeart/herdr-world/commit/33046a984464e7ee83f7f4df6f9367355eb4aab3))
* browser test flakes at their source (lighthouse, appearance, core shared state, source links) ([#1645](https://github.com/IvoryHeart/herdr-world/issues/1645)) ([99b89c6](https://github.com/IvoryHeart/herdr-world/commit/99b89c6194bfe88d3c4a51a2c8574df306ecb581))
* carry published names and conversations into moves and usage ([#1712](https://github.com/IvoryHeart/herdr-world/issues/1712)) ([3172e0e](https://github.com/IvoryHeart/herdr-world/commit/3172e0edd02d165929432017ed489577bcb1d952))
* Chat and the Inspector show World's published room name, tab name and status ([#1700](https://github.com/IvoryHeart/herdr-world/issues/1700)) ([22e12e3](https://github.com/IvoryHeart/herdr-world/commit/22e12e35545583c409865ad62ddf6b7b23331347))
* Chat reads the conversation World publishes, on every runtime ([#1642](https://github.com/IvoryHeart/herdr-world/issues/1642)) ([1be61da](https://github.com/IvoryHeart/herdr-world/commit/1be61daf82ff34794bba449e88c7f49e526059e6))
* Chat stays on the newest line when a new message finishes laying out late ([#1721](https://github.com/IvoryHeart/herdr-world/issues/1721)) ([d00a44c](https://github.com/IvoryHeart/herdr-world/commit/d00a44c92bbde02c0160630b9eedefc811d3f100))
* Chat stops following at any scroll up, and Read more opens a long message in place ([#1812](https://github.com/IvoryHeart/herdr-world/issues/1812)) ([d1bd6ff](https://github.com/IvoryHeart/herdr-world/commit/d1bd6ffcf6b89870c6f0f55531410c7dc3d581f6)), closes [#1810](https://github.com/IvoryHeart/herdr-world/issues/1810)
* Chat's message box arrives with the first messages of a long conversation ([#1801](https://github.com/IvoryHeart/herdr-world/issues/1801)) ([37e6bb1](https://github.com/IvoryHeart/herdr-world/commit/37e6bb1426a290b6438fbe9ecca78af58e31ea85))
* check commit identities for private email addresses ([#1553](https://github.com/IvoryHeart/herdr-world/issues/1553)) ([ab0e3d3](https://github.com/IvoryHeart/herdr-world/commit/ab0e3d3ba34f2acc944186a72f92984d427b94e8))
* close runtime and client mutation-test gaps ([#1281](https://github.com/IvoryHeart/herdr-world/issues/1281)) ([#1287](https://github.com/IvoryHeart/herdr-world/issues/1287)) ([f3ee769](https://github.com/IvoryHeart/herdr-world/commit/f3ee769c502c12f1565581b6fe085516dbfa9043))
* Code names a host restart, Try again restarts a stopped IDE server, and the bar clears Zen's dock ([#1759](https://github.com/IvoryHeart/herdr-world/issues/1759)) ([577a82d](https://github.com/IvoryHeart/herdr-world/commit/577a82d05482f6730e31a574bbb2fad740a3fc9f))
* combine bounded CI scheduling and deterministic test execution ([#1486](https://github.com/IvoryHeart/herdr-world/issues/1486)) ([5855c26](https://github.com/IvoryHeart/herdr-world/commit/5855c269f5f20a1787e3327b32acc86aa3c7251d))
* cover World's remaining write-path mutation gaps ([#1733](https://github.com/IvoryHeart/herdr-world/issues/1733)) ([4862ed8](https://github.com/IvoryHeart/herdr-world/commit/4862ed851855802c6ef64992dcf928e9204848db))
* **deps:** bump the application group across 1 directory with 30 updates ([#1537](https://github.com/IvoryHeart/herdr-world/issues/1537)) ([5208509](https://github.com/IvoryHeart/herdr-world/commit/5208509ad5af5103c653cf999e5ffcec71b8616e))
* **deps:** override shipped cross-spawn to 7.1.2 for GHSA-ghv9-86vm-4v8m ([#1581](https://github.com/IvoryHeart/herdr-world/issues/1581)) ([0d6c55c](https://github.com/IvoryHeart/herdr-world/commit/0d6c55c1a5cb3097742a1b300d1ccfcc692c33a3))
* design shared Herdr app layout ownership ([#1436](https://github.com/IvoryHeart/herdr-world/issues/1436)) ([683a4ec](https://github.com/IvoryHeart/herdr-world/commit/683a4ec6444d10f93f0ab8827789952ca99c7a88))
* dispatch release PR checks through CI only ([#1798](https://github.com/IvoryHeart/herdr-world/issues/1798)) ([bbf8019](https://github.com/IvoryHeart/herdr-world/commit/bbf8019ce9b6ef1d0bd1302941653af0764c7f85))
* docs, notes and the agent guide match main since v0.3.8, with a Town master section ([#1763](https://github.com/IvoryHeart/herdr-world/issues/1763)) ([f66e3a9](https://github.com/IvoryHeart/herdr-world/commit/f66e3a9269b45bbe99c617e1e5f9f252d3068320))
* exclude published main from stale PR privacy ranges ([bbba970](https://github.com/IvoryHeart/herdr-world/commit/bbba97051eb375e54e59c07df422e06f7a7401fb))
* finish killed-file runs and bound grouping schedules ([#1717](https://github.com/IvoryHeart/herdr-world/issues/1717)) ([ea74997](https://github.com/IvoryHeart/herdr-world/commit/ea749975585f2aa217c3726dc9966663081047ac))
* flatten PR CI dependencies without dropping checks ([#1426](https://github.com/IvoryHeart/herdr-world/issues/1426)) ([f782f25](https://github.com/IvoryHeart/herdr-world/commit/f782f25abf16a54f95410c5b0be737a17a65758c))
* fold validated model cache hits into CI scope ([#1739](https://github.com/IvoryHeart/herdr-world/issues/1739)) ([477f684](https://github.com/IvoryHeart/herdr-world/commit/477f6843d57b1041e2d547ddec33c72dcaff7e85))
* follow each Codex agent's current thread, not every thread it holds ([#1587](https://github.com/IvoryHeart/herdr-world/issues/1587)) ([020e9cb](https://github.com/IvoryHeart/herdr-world/commit/020e9cbf725280d78741412340f21c49c0918356))
* gate core adapter PRs on real release smoke ([#1515](https://github.com/IvoryHeart/herdr-world/issues/1515)) ([e5932ff](https://github.com/IvoryHeart/herdr-world/commit/e5932ff893f15301e5a51e8d5111129d43165d85))
* guard test service registry isolation ([#1504](https://github.com/IvoryHeart/herdr-world/issues/1504)) ([54aeb74](https://github.com/IvoryHeart/herdr-world/commit/54aeb74404a2cc1bf810f4b2605af3f8f3a36d4a))
* hold audio only while a chime sounds, and keep every notification silent with Sounds off ([#1742](https://github.com/IvoryHeart/herdr-world/issues/1742)) ([f54eb80](https://github.com/IvoryHeart/herdr-world/commit/f54eb80f2881d4f67cc38d42130e55bd12e440b0))
* isolate native budgets and measure workload CPU admission ([a3d1020](https://github.com/IvoryHeart/herdr-world/commit/a3d102001cf9ecb98474a5c61c3661cbbffea8f2))
* keep a core terminal inside Town's docked window and say when it scrolls ([#1661](https://github.com/IvoryHeart/herdr-world/issues/1661)) ([49cfda2](https://github.com/IvoryHeart/herdr-world/commit/49cfda2f8696e3a42b53a1cb820112ced37a8018))
* keep browser failure evidence in CI; fix the uiScale tooltip and Town in-place phone flakes at their source ([#1720](https://github.com/IvoryHeart/herdr-world/issues/1720)) ([478a561](https://github.com/IvoryHeart/herdr-world/commit/478a561c184af502cf09bf06763bf664adc48af0))
* keep core terminal columns reachable and place cards on screen ([#1499](https://github.com/IvoryHeart/herdr-world/issues/1499)) ([ad47107](https://github.com/IvoryHeart/herdr-world/commit/ad47107e624d56e9a8343dabdc03ea439a7bf99b))
* keep delivery timing snapshots advisory behind child results ([c8bf4c2](https://github.com/IvoryHeart/herdr-world/commit/c8bf4c2a48dc8255d7c61ddad3894a10d910a4f5))
* keep each World's login on a shared host and return to the page after login ([#1427](https://github.com/IvoryHeart/herdr-world/issues/1427)) ([8ff58e2](https://github.com/IvoryHeart/herdr-world/commit/8ff58e2a18e9ec96f2eef84873872be8536de95b))
* keep nonterminal discovery out of release-walk launch telemetry ([#1809](https://github.com/IvoryHeart/herdr-world/issues/1809)) ([e33ea81](https://github.com/IvoryHeart/herdr-world/commit/e33ea81cbd30298742c1e5436ebdb912c07f82d7))
* keep World agent text out of shells and busy tools ([#1438](https://github.com/IvoryHeart/herdr-world/issues/1438)) ([cf13b62](https://github.com/IvoryHeart/herdr-world/commit/cf13b62f47acba7adebd6ea94bfdb4084720b8ef))
* keep World's pages light while many agents finish, and measure it ([#1754](https://github.com/IvoryHeart/herdr-world/issues/1754)) ([79972d5](https://github.com/IvoryHeart/herdr-world/commit/79972d506791380b535d01f04b797b57ff5c1f61))
* kill the medium-risk mutants in connections, SSH, uploads, storage and the client ([#1738](https://github.com/IvoryHeart/herdr-world/issues/1738)) ([2ecbd0f](https://github.com/IvoryHeart/herdr-world/commit/2ecbd0f97779333947f82493b994720bb3ced06d))
* land application and Actions dependency groups ([#1732](https://github.com/IvoryHeart/herdr-world/issues/1732)) ([8bf8f89](https://github.com/IvoryHeart/herdr-world/commit/8bf8f8921c479f73f524b83289d5b50155c4a767))
* let the privacy check accept a squash-merged Roamgate sync ([#1529](https://github.com/IvoryHeart/herdr-world/issues/1529)) ([7fcb70e](https://github.com/IvoryHeart/herdr-world/commit/7fcb70e7f75642ee1f316a2199b116598ad87c11))
* light a Town room at night when you open its seated agent ([#1523](https://github.com/IvoryHeart/herdr-world/issues/1523)) ([d036466](https://github.com/IvoryHeart/herdr-world/commit/d0364664126567959942e1ed463cc351f5d6dba3))
* load Desk, Groups, Apartments and the worktree dialog on first open ([#1485](https://github.com/IvoryHeart/herdr-world/issues/1485)) ([745af05](https://github.com/IvoryHeart/herdr-world/commit/745af05fd72dcb64a9832c2b93780f863934cad0))
* make flaky test boundaries deterministic and sealed ([944f027](https://github.com/IvoryHeart/herdr-world/commit/944f027d27eda158a8346a37a524ba00d19ee195))
* make flaky test boundaries deterministic and sealed ([9e50cf4](https://github.com/IvoryHeart/herdr-world/commit/9e50cf4661718c1ff49802f3d169ed16ad7b27b3))
* make Town interactive sooner on a cold load ([#1678](https://github.com/IvoryHeart/herdr-world/issues/1678)) ([2ca1209](https://github.com/IvoryHeart/herdr-world/commit/2ca1209d80ed6d663f8aff72d7fe7a8f24afa5df))
* name moved callers by their current runtime location ([#1432](https://github.com/IvoryHeart/herdr-world/issues/1432)) ([152efbb](https://github.com/IvoryHeart/herdr-world/commit/152efbb1b9ec06ad8363946b9633b024026d4e17))
* near the end of Chat, a new message always scrolls to the bottom ([#1787](https://github.com/IvoryHeart/herdr-world/issues/1787)) ([7470227](https://github.com/IvoryHeart/herdr-world/commit/747022790e1fada5887e83332fc47ffb9175ca6a))
* nested test runners join system tool directories instead of linking every binary ([#1582](https://github.com/IvoryHeart/herdr-world/issues/1582)) ([d9335c5](https://github.com/IvoryHeart/herdr-world/commit/d9335c5a2185e8a8f828400efd0ef2a1cf046fdc))
* new-agent dialog closes once the agent is created ([#1634](https://github.com/IvoryHeart/herdr-world/issues/1634)) ([940fcbe](https://github.com/IvoryHeart/herdr-world/commit/940fcbe72ce5ff920dfeb25a51188400003e92d7)), closes [#1633](https://github.com/IvoryHeart/herdr-world/issues/1633)
* normalize Windows startup chunk paths ([#1682](https://github.com/IvoryHeart/herdr-world/issues/1682)) ([ae48910](https://github.com/IvoryHeart/herdr-world/commit/ae489100c0ee3d03377b55a64ba7d41a20b634c2))
* one display name and one colour per harness in every view ([#1702](https://github.com/IvoryHeart/herdr-world/issues/1702)) ([e5d4e10](https://github.com/IvoryHeart/herdr-world/commit/e5d4e1047f697f3d8c6c76eab990d30e43f88d87))
* open agent file links across host worktrees and repos ([#1535](https://github.com/IvoryHeart/herdr-world/issues/1535)) ([d3a5b12](https://github.com/IvoryHeart/herdr-world/commit/d3a5b125eb5a2c930eef20752177a04df6f33e1d))
* open Chat file links in Files, read host files for agents without a worktree, and preview or explain media ([#1793](https://github.com/IvoryHeart/herdr-world/issues/1793)) ([b750f13](https://github.com/IvoryHeart/herdr-world/commit/b750f13dda3f5048f2df7b13b4bedd7fc973ae72))
* pass test-file budget check when a scoped run selects no tests ([#1571](https://github.com/IvoryHeart/herdr-world/issues/1571)) ([5833162](https://github.com/IvoryHeart/herdr-world/commit/58331626ff2d681c2a3dc7e1148fecd453938c6b))
* patch ws and minimatch security advisories ([#1615](https://github.com/IvoryHeart/herdr-world/issues/1615)) ([bef75d2](https://github.com/IvoryHeart/herdr-world/commit/bef75d20e7457265d8b82ba91bc8322f277b4c4d))
* pin Herdr observation baseline tests to Q04 ([#1777](https://github.com/IvoryHeart/herdr-world/issues/1777)) ([410abfe](https://github.com/IvoryHeart/herdr-world/commit/410abfec0be8bbdfa728a14b430f2ebd8dfb0c35))
* preserve CI evidence and bound local verification ([#1503](https://github.com/IvoryHeart/herdr-world/issues/1503)) ([0bc9903](https://github.com/IvoryHeart/herdr-world/commit/0bc9903cd8c7158de15fb443fe1245b245c4a638))
* preserve passing CI evidence behind entirely skipped runs ([#1516](https://github.com/IvoryHeart/herdr-world/issues/1516)) ([ef5440c](https://github.com/IvoryHeart/herdr-world/commit/ef5440cce6ac43cfec0b751813585e8f94b975a4))
* preserve passing same-tree CI evidence on main ([#1621](https://github.com/IvoryHeart/herdr-world/issues/1621)) ([4beaabd](https://github.com/IvoryHeart/herdr-world/commit/4beaabd0f72f4b24fca603541b9eb1bb7779c8b3))
* quiet tests and tidy repository names and history ([#1676](https://github.com/IvoryHeart/herdr-world/issues/1676)) ([a2f2095](https://github.com/IvoryHeart/herdr-world/commit/a2f209544a45c76ada75eb8628a2fec7ff7e90a2))
* read large, growing agent transcripts without freezing the service ([#1684](https://github.com/IvoryHeart/herdr-world/issues/1684)) ([6eacb72](https://github.com/IvoryHeart/herdr-world/commit/6eacb72ba439b67123c2f01d87d1f278266fd602))
* read remote hosts' usage and limits through the runtime's API, with limits per host ([#1743](https://github.com/IvoryHeart/herdr-world/issues/1743)) ([6f63285](https://github.com/IvoryHeart/herdr-world/commit/6f63285071cf7474682c554fd4b19819be4d6310))
* redraw only the tool blocks a live Chat update changed ([#1425](https://github.com/IvoryHeart/herdr-world/issues/1425)) ([503d389](https://github.com/IvoryHeart/herdr-world/commit/503d389ddbe9d457f6a7114af0d1a51231a173b6))
* remove Desk and appearance RPC context wrappers ([#1533](https://github.com/IvoryHeart/herdr-world/issues/1533)) ([a03d5a4](https://github.com/IvoryHeart/herdr-world/commit/a03d5a40e764b12be7fb367bf7fbdba9e9d521de))
* remove unused code and repair stale doc paths ([#1776](https://github.com/IvoryHeart/herdr-world/issues/1776)) ([009ed5c](https://github.com/IvoryHeart/herdr-world/commit/009ed5cb868ad16f8624a65165d0a30e08675c04))
* render browser test scenes on demand ([#1532](https://github.com/IvoryHeart/herdr-world/issues/1532)) ([69de22f](https://github.com/IvoryHeart/herdr-world/commit/69de22fcc77d37c750022f292b3dd31e22c74f36))
* repair census, model-key, deadline and archive flake fixtures ([#1674](https://github.com/IvoryHeart/herdr-world/issues/1674)) ([5856a10](https://github.com/IvoryHeart/herdr-world/commit/5856a107af53649ac15fdd92d589ea0c89d9ab08))
* resolve older chat file links from their recorded folder ([#1567](https://github.com/IvoryHeart/herdr-world/issues/1567)) ([3c12c46](https://github.com/IvoryHeart/herdr-world/commit/3c12c4637d1fd648c80b142147fab6e03700fc21))
* resolve Windows test preload module paths ([#1660](https://github.com/IvoryHeart/herdr-world/issues/1660)) ([7732537](https://github.com/IvoryHeart/herdr-world/commit/7732537a9aa465e948a576cc37a78e01c63b682c))
* restore herdr-core 0.1.22 release smoke ([#1416](https://github.com/IvoryHeart/herdr-world/issues/1416)) ([c7ae2b6](https://github.com/IvoryHeart/herdr-world/commit/c7ae2b6188d6fc08307ef090fd1b4be16f8c14cf))
* restore nightly native upgrade and walk acceptance ([#1713](https://github.com/IvoryHeart/herdr-world/issues/1713)) ([cc5dc3c](https://github.com/IvoryHeart/herdr-world/commit/cc5dc3c368be60ebca37ac1a1d62219eef45218d))
* reuse model evidence and split four-CPU model checks ([#1450](https://github.com/IvoryHeart/herdr-world/issues/1450)) ([9d32577](https://github.com/IvoryHeart/herdr-world/commit/9d3257716760dcec0626679c623a5af025878d79))
* ride out a busy service without reconnecting or blanking Chat ([#1699](https://github.com/IvoryHeart/herdr-world/issues/1699)) ([cea9897](https://github.com/IvoryHeart/herdr-world/commit/cea9897025c15adce2daed0f04e163ad5cac11f2))
* run static checks concurrently ([#1448](https://github.com/IvoryHeart/herdr-world/issues/1448)) ([3fdbd44](https://github.com/IvoryHeart/herdr-world/commit/3fdbd44e5b0d01fce12cb2064a51d7eb4f879efa))
* run the Town golden without user namespaces and keep the Inspector chat tab on World ([#1673](https://github.com/IvoryHeart/herdr-world/issues/1673)) ([e0e29f2](https://github.com/IvoryHeart/herdr-world/commit/e0e29f2809fa98adc984bd378ae50ab0ba4a493c))
* say when a close-first move's desk details stayed behind ([#1441](https://github.com/IvoryHeart/herdr-world/issues/1441)) ([1ce1889](https://github.com/IvoryHeart/herdr-world/commit/1ce1889d039c2a20e5e5e34ded446e086fae582c))
* scope CI assets and report run timings ([#1449](https://github.com/IvoryHeart/herdr-world/issues/1449)) ([88363df](https://github.com/IvoryHeart/herdr-world/commit/88363dffda73357aa46fe6cc0a6979ccb91df6ae))
* scope PR body checks to the current base branch ([#1629](https://github.com/IvoryHeart/herdr-world/issues/1629)) ([c8e2697](https://github.com/IvoryHeart/herdr-world/commit/c8e2697eb0bff63a2f4d840b42559079ab2f5b29))
* share dense topology in snapshot board storage tests ([#1630](https://github.com/IvoryHeart/herdr-world/issues/1630)) ([4c82cff](https://github.com/IvoryHeart/herdr-world/commit/4c82cffe6c417f45d8f7831c687358ecabc1fc59))
* shorten CI discovery and distribute comparison pairs ([#1670](https://github.com/IvoryHeart/herdr-world/issues/1670)) ([39f9c13](https://github.com/IvoryHeart/herdr-world/commit/39f9c1364ff016bb86f94ce5b37b81c5e645cdc9))
* show World's published room and tab names in all views ([#1722](https://github.com/IvoryHeart/herdr-world/issues/1722)) ([31a715d](https://github.com/IvoryHeart/herdr-world/commit/31a715d6f472439845dd461fa98a991209675f8b))
* six flaky scripts/ and server/ tests fixed at their source ([#1644](https://github.com/IvoryHeart/herdr-world/issues/1644)) ([c4d77fa](https://github.com/IvoryHeart/herdr-world/commit/c4d77fad26a88adb68e72f484d24fa6bcc71e615))
* size the local verification deadline for the full workload ([#1505](https://github.com/IvoryHeart/herdr-world/issues/1505)) ([d5ae2a8](https://github.com/IvoryHeart/herdr-world/commit/d5ae2a80ed70264bfb1b7ad5b1bfb9ec02532114))
* split App and TerminalView along their seams, and propose a session-bound agent summary to Herdr ([#1724](https://github.com/IvoryHeart/herdr-world/issues/1724)) ([c016d33](https://github.com/IvoryHeart/herdr-world/commit/c016d3317b8b0db7a34ba609990eebf4df4a1605))
* split the uiScale and ConcurrentContexts browser files to fit the file budget, and run the phone Menu drags in their own case ([#1780](https://github.com/IvoryHeart/herdr-world/issues/1780)) ([2bf0124](https://github.com/IvoryHeart/herdr-world/commit/2bf01246b829c1d1995a1e46b06ee4695e9a25a6))
* start each Town golden negative-control child in its own browser session ([#1686](https://github.com/IvoryHeart/herdr-world/issues/1686)) ([ab6e11f](https://github.com/IvoryHeart/herdr-world/commit/ab6e11f4e68fefbe8b4cb3150aa6b963b73ecac8))
* stat settled transcripts instead of rereading them on desk reads ([#1613](https://github.com/IvoryHeart/herdr-world/issues/1613)) ([49a5e51](https://github.com/IvoryHeart/herdr-world/commit/49a5e514303c754ef413cc10ed590e636ca2abe2))
* step an agent window's Back to Chat before closing it ([#1640](https://github.com/IvoryHeart/herdr-world/issues/1640)) ([74ca449](https://github.com/IvoryHeart/herdr-world/commit/74ca4496377e1970a000a0f3c1ef787f49e026e2))
* stop shipping the unselected Pierre highlights diff backend and its Zed themes ([#1731](https://github.com/IvoryHeart/herdr-world/issues/1731)) ([0f25d28](https://github.com/IvoryHeart/herdr-world/commit/0f25d28ea8fddb794b0da8dbbdaadc0ef704b1dc))
* **test:** plain case tasks no longer warm Chrome in CI runners ([#1586](https://github.com/IvoryHeart/herdr-world/issues/1586)) ([98d7fcf](https://github.com/IvoryHeart/herdr-world/commit/98d7fcf6df06932e5c97b78d0ab766ce036ba4b4))
* tests react instead of waiting — timing table, six slowest unit files, fixed-sleep check ([#1423](https://github.com/IvoryHeart/herdr-world/issues/1423)) ([786ecd8](https://github.com/IvoryHeart/herdr-world/commit/786ecd822e410d69e718fded119cd7e606abe67e))
* the Chat minimap jumps a mark or two instead of gliding, so a new message redraws the page once ([#1796](https://github.com/IvoryHeart/herdr-world/issues/1796)) ([1b469b6](https://github.com/IvoryHeart/herdr-world/commit/1b469b6c39540fc08185176ebe2036faf0de5665))
* the current OpenSpec specs include the 37 finished changes, now archived ([#1716](https://github.com/IvoryHeart/herdr-world/issues/1716)) ([53e6973](https://github.com/IvoryHeart/herdr-world/commit/53e6973d1e8cf1174f165905f8163c87ccfdcc2e))
* the Observatory's lights, its boards and herdr-world usage show World's one count of agents at work ([#1704](https://github.com/IvoryHeart/herdr-world/issues/1704)) ([638aa10](https://github.com/IvoryHeart/herdr-world/commit/638aa10d3a8592e6a954e2cdc387be83ddb5c7cd))
* the Spaces sidebar opens empty in Zen (desktop rail and phone list) ([#1792](https://github.com/IvoryHeart/herdr-world/issues/1792)) ([d647539](https://github.com/IvoryHeart/herdr-world/commit/d64753992c287985bf9a00106a8171c3a67e1b30))
* Town board fits the visible Town and scrolls when taller ([#1612](https://github.com/IvoryHeart/herdr-world/issues/1612)) ([aac4d9f](https://github.com/IvoryHeart/herdr-world/commit/aac4d9fd5d86987893b2bf52ffd642569733f321))
* Town close-up bun hair is a round knot, not a flat band ([#1617](https://github.com/IvoryHeart/herdr-world/issues/1617)) ([098771d](https://github.com/IvoryHeart/herdr-world/commit/098771d794e41fcc022c3a7a4cdbb0a38085d9c7))
* Town close-up captain's carrying arm reads against the navy jacket from the side ([#1618](https://github.com/IvoryHeart/herdr-world/issues/1618)) ([0f893a6](https://github.com/IvoryHeart/herdr-world/commit/0f893a6d842cbae65b08a7cf32633c9c63c20fe3))
* Town close-up shaved hair reads as short stubble, not a dotted net ([#1623](https://github.com/IvoryHeart/herdr-world/issues/1623)) ([e7dbb3c](https://github.com/IvoryHeart/herdr-world/commit/e7dbb3c62a5bc63ada4dc54b4b961ac22144565c))
* Town desk-level bubble of a top seat sits beside the head, clear of the labels above ([#1635](https://github.com/IvoryHeart/herdr-world/issues/1635)) ([4888234](https://github.com/IvoryHeart/herdr-world/commit/4888234b7aefc3c07b8059d8af095159efbcb96b))
* Town keeps an open building open until it is closed, with a Close button ([#1671](https://github.com/IvoryHeart/herdr-world/issues/1671)) ([a74df46](https://github.com/IvoryHeart/herdr-world/commit/a74df460fa66c0b3897e2e0e95bfc2cb47ca7cc0))
* **town:** count each shown frame once in the frame budget ([#1412](https://github.com/IvoryHeart/herdr-world/issues/1412)) ([7beb5a0](https://github.com/IvoryHeart/herdr-world/commit/7beb5a0d6a08aff7f3d5272f7ccc3c4ee2360a3c))
* **town:** one harness list for all of World; the University lists every installed harness with plain controls ([#1785](https://github.com/IvoryHeart/herdr-world/issues/1785)) ([69eb261](https://github.com/IvoryHeart/herdr-world/commit/69eb261eaf7103c0578033d2a27d781df864a782))
* **town:** the open building's × stands just outside it, clear of the zoom controls, without forcing layout in Town's frames ([#1806](https://github.com/IvoryHeart/herdr-world/issues/1806)) ([ada8d76](https://github.com/IvoryHeart/herdr-world/commit/ada8d76c81bb6de50782b21dec26c5a97968a4a4))
* **town:** the open building's × stands on the building and follows it as Town pans and zooms ([#1794](https://github.com/IvoryHeart/herdr-world/issues/1794)) ([fc32745](https://github.com/IvoryHeart/herdr-world/commit/fc32745a2e81728b2d5a921c15001d90376b9ccd))
* **town:** the open Harbour and pier keep their 44 px targets on a phone; the camera group tucks away to More while a building is open there ([#1817](https://github.com/IvoryHeart/herdr-world/issues/1817)) ([63110ef](https://github.com/IvoryHeart/herdr-world/commit/63110efbad497b8b6e9fb1992a09597321219e54))
* tutorial steps for the buildings that open in place, the one finder and the fuel gauges ([#1735](https://github.com/IvoryHeart/herdr-world/issues/1735)) ([10843b2](https://github.com/IvoryHeart/herdr-world/commit/10843b2ea24fb509f7613a56a8d63d67d8cb0a69))
* upgrade OpenSpec to 2.1.1 ([#1424](https://github.com/IvoryHeart/herdr-world/issues/1424)) ([ac0e160](https://github.com/IvoryHeart/herdr-world/commit/ac0e160afd158d59bcaf28f2b5ed4e5dc94fc51e))
* **usage:** list harness folders that keep months of logs and read a busy week in one refresh ([#1687](https://github.com/IvoryHeart/herdr-world/issues/1687)) ([bdc7f34](https://github.com/IvoryHeart/herdr-world/commit/bdc7f34f502389a2013bdc19efa13dba36f25920))
* **usage:** World publishes needs_sign_in on every usage limit; views and the CLI read the flag, not the reason's text ([#1703](https://github.com/IvoryHeart/herdr-world/issues/1703)) ([50cbd54](https://github.com/IvoryHeart/herdr-world/commit/50cbd5484d9e0be21c7615cc2faeabc6258ea171))
* validate Dependabot PRs without manual impact lines ([#1417](https://github.com/IvoryHeart/herdr-world/issues/1417)) ([357396d](https://github.com/IvoryHeart/herdr-world/commit/357396d99298ecd955e3566ce826267861c3bf20))
* verify macOS CLI callers and preserve ask refusals ([#1493](https://github.com/IvoryHeart/herdr-world/issues/1493)) ([9beb4b4](https://github.com/IvoryHeart/herdr-world/commit/9beb4b4f6eb8df1e3072a363a23ebe13479079cb))
* views show World's published status, never the runtime's agent_status ([#1718](https://github.com/IvoryHeart/herdr-world/issues/1718)) ([62f548d](https://github.com/IvoryHeart/herdr-world/commit/62f548d6b50af20fb9a161992bf7e39777f33644))
* wire Desk and appearance through web feature hosts ([#1502](https://github.com/IvoryHeart/herdr-world/issues/1502)) ([86c8ea5](https://github.com/IvoryHeart/herdr-world/commit/86c8ea5f81f9e0f3e166fa8879aeab36dc628b62))
* World browser runner starts exclusive cases first, so shared cases never queue behind them ([#1577](https://github.com/IvoryHeart/herdr-world/issues/1577)) ([2005742](https://github.com/IvoryHeart/herdr-world/commit/20057422deb7bf1ba13e18ed65999f1899a556d5))
* World reads Grok, Antigravity, Pi and Muse conversations by the agent's folder; Chat drops its own search ([#1650](https://github.com/IvoryHeart/herdr-world/issues/1650)) ([70afdd5](https://github.com/IvoryHeart/herdr-world/commit/70afdd5ee3b27ac882e6fccefa222c5dde8ed964))
* World shows the conversation of agents on herdr-core ([#1632](https://github.com/IvoryHeart/herdr-world/issues/1632)) ([87e01d6](https://github.com/IvoryHeart/herdr-world/commit/87e01d60de15cc009c25f8dbeb7302b02ac791ac))

## [0.3.8-rc.1](https://github.com/IvoryHeart/herdr-world/compare/v0.3.7...v0.3.8-rc.1) (2026-11-26)


### Features

* **cli:** list own questions and refuse command-word asks ([#1368](https://github.com/IvoryHeart/herdr-world/issues/1368)) ([8515273](https://github.com/IvoryHeart/herdr-world/commit/85152730350a2bcf8275480d525ea0e8ecdd7399)), closes [#1362](https://github.com/IvoryHeart/herdr-world/issues/1362)
* Library keeps what agents made on a host whose agents have all stopped ([#1350](https://github.com/IvoryHeart/herdr-world/issues/1350)) ([28ffd87](https://github.com/IvoryHeart/herdr-world/commit/28ffd8714a05698e7c018e414d3e5e846af951fb)), closes [#1342](https://github.com/IvoryHeart/herdr-world/issues/1342)
* move agents between Herdr TUI and herdr-core from Town and Board ([#1184](https://github.com/IvoryHeart/herdr-world/issues/1184)) ([9e2b74d](https://github.com/IvoryHeart/herdr-world/commit/9e2b74d553a9b642d4772e6ad4760b29fbcfb385)), closes [#1172](https://github.com/IvoryHeart/herdr-world/issues/1172)
* one search: /, Ctrl+F and Cmd+K open the same finder; choosing goes to the thing ([#1364](https://github.com/IvoryHeart/herdr-world/issues/1364)) ([6b018eb](https://github.com/IvoryHeart/herdr-world/commit/6b018eb53c176e398cd7718872569892c138d9ce)), closes [#1355](https://github.com/IvoryHeart/herdr-world/issues/1355)
* **spaces:** click into and switch between herdr-core terminals ([#1396](https://github.com/IvoryHeart/herdr-world/issues/1396)) ([4e8c333](https://github.com/IvoryHeart/herdr-world/commit/4e8c333dab884f4808c39536dfc1ec719e2421b9)), closes [#1390](https://github.com/IvoryHeart/herdr-world/issues/1390)
* **town:** civic buildings stand as buildings on a phone, not folded signs ([#1354](https://github.com/IvoryHeart/herdr-world/issues/1354)) ([cf14ab2](https://github.com/IvoryHeart/herdr-world/commit/cf14ab29a1c6568993095fe9f9c8a0eb436d3ca1)), closes [#1351](https://github.com/IvoryHeart/herdr-world/issues/1351)


### Bug Fixes

* brew upgrade keeps World running; lean release and merge pipelines ([#1374](https://github.com/IvoryHeart/herdr-world/issues/1374)) ([b5a9ca1](https://github.com/IvoryHeart/herdr-world/commit/b5a9ca1ee31c737d628c0eee379bb08e124a46cf))
* honor release_as and validate merge queue commits ([#1405](https://github.com/IvoryHeart/herdr-world/issues/1405)) ([98ab6a2](https://github.com/IvoryHeart/herdr-world/commit/98ab6a21500109cd356dded21896e650e40f0e4c))
* **inspector:** the narrow window's view chip opens the views ([#1369](https://github.com/IvoryHeart/herdr-world/issues/1369)) ([496f200](https://github.com/IvoryHeart/herdr-world/commit/496f200660a3e1b55950bd1e7e142bdbc7667eaa)), closes [#1361](https://github.com/IvoryHeart/herdr-world/issues/1361)
* **privacy:** scan commit messages and PR metadata ([#1370](https://github.com/IvoryHeart/herdr-world/issues/1370)) ([0d98499](https://github.com/IvoryHeart/herdr-world/commit/0d98499afb23d04740da452e6f98abf9b3ac68c9)), closes [#1367](https://github.com/IvoryHeart/herdr-world/issues/1367)
* **world:** Cmd+K opens a found agent's window in the current view, never switching view ([#1378](https://github.com/IvoryHeart/herdr-world/issues/1378)) ([888b900](https://github.com/IvoryHeart/herdr-world/commit/888b9003a8b4ee21278592af00d08179e43fcb90)), closes [#1356](https://github.com/IvoryHeart/herdr-world/issues/1356)

## [Unreleased]

## [0.3.7] - 2026-11-24

0.3.6 was tagged but never published; 0.3.7 ships all of it.

### Added

- Apartments: every agent not running now lives in a Town building (Board's **Past sessions**); search them, read their history, resume Claude and Codex agents into a room, or evict them.
- Code view: the VS Code installed on a project's computer, locally or over SSH, inside World; its server keeps running when you close the view or World restarts.
- Library: see, edit and delete what each agent and project remembers, browse memory sources of 14 more harnesses such as OpenCode and Cursor, and find the reports, pages and links agents made under **Made by agents**.
- Usage: Town's observatory shows each harness's 5-hour and weekly budget and opens Usage, with time at work, time waiting on you, tokens and cost per agent, project and day.
- A fuller Town: weather and a Sky panel, a harbour with each project's checks and releases, pull requests as crates at the warehouse, questions as letters at the post office, and an hourglass on a working agent quiet for 10 minutes.
- Focus sessions hold chimes, notifications and badge counts on every device for 25, 45 or 90 minutes, then give one chime and a recap.
- Draw on Board: pen, shapes, text and arrows that attach to cards and notes, saved with the board.
- **What can I do here?** gives help on every screen, with a picture and **Try** for each entry, and one **Integrations** screen lists runtimes, GitHub, Jira, usage, agent skills and the vault.
- API and CLI access to usage, weather, memory, Shipyard releases and Board references.

### Changed

- One Settings home with its own search replaces the Configuration dialog; Cmd+K (Ctrl+K) changes settings and finds any agent on every host and runtime, and Enter opens its terminal.
- Town shows one building per machine with as many rooms per row as you choose; the Hosts filter lists one row per machine, and **Group runtimes** groups its Herdr TUI and herdr-core the same way in Town, Desk, Board and the navigator.
- Town pans and zooms at the display's full frame rate, and World's web files load compressed and cached.
- Town's places open in one window from their building or sign, the town center's ring groups them under **Buildings**, and the Town board folds into a status chip.
- Tapping a Town table opens its default pane, and New room offers the host's recent folders.
- Town's bus lives at Apartments and calls at each stop with an agent waiting; the bin's countdown comes from its route, the same in every view.
- Needs you shows questions another World on the same runtime holds, and connection CLI edits apply without a restart.

### Fixed

- herdr-core agents start with your shell's environment (bun, nvm), open on the first click and move between desks and rooms in Town; a new Codex agent shows ready, not done, and core questions alert you when core is the default host.
- Claude starts again from **New agent** in Unix Herdr TUI rooms.
- The Code view keeps VS Code loaded behind other views, says why an IDE didn't open, and shows Markdown previews and extension panels in VS Code and OpenVSCode Server.
- Typing in Chat no longer lags with many agents open, and releases verify every channel before publishing.
- Many smaller Town, Board, Bin, Needs you and release-check fixes.
- Releases publish with their native CI walk; a signed-in agent walk is optional.

### Known issues

- Concurrent offline connection edits can lose an addition (#1084); live CLI and Settings edits go through the service's queue.
- A Claude limits tap suspended across stale-lock recovery can overwrite a newer reading (#1086).
- Codex on Linux core stays unknown when core supplies no native status.
- Microsoft's VS Code in the Code view needs World on HTTPS or localhost.

Every 0.3.7 change is listed in [docs/changelog/v0.3.7.md](docs/changelog/v0.3.7.md).

## [0.3.5] - 2026-11-18

### Added

- Use herdr-core as World's runtime, beside or instead of the Herdr TUI: locally, over Unix or Windows SSH, or on the same Windows computer.
- Install herdr-core from the installer, Homebrew's first launch or **Manage connections** when no runtime is present; it starts now and at login.
- See core agents in Town, Board, Desk and Needs you, and start, chat with, answer and stop them as you do Herdr agents.
- Open core agents in the same Inspector with Chat, Terminal, Files and Changes; watching never resizes a terminal.
- Share the pin and seen state with Herdr's apps for core agents.
- Open a core room's shared shell from its agent's peek.
- Warn when a Linux core host stops its programs at logout, with the command that fixes it.
- Give Town a time of day: rooms with work are lit, idle rooms are dark and a reception waiting on you glows amber.
- Add sun and cloud shadows, street lamps and fireflies to Town; nothing moves under reduced motion.
- Open every pull request from the post office in Board's Work lens.

### Changed

- Colour is quiet identity; status is the only loud colour, and amber marks only what needs you.
- Town stays readable with hundreds of agents: compact receptions, slim room labels and thinner bubbles when zoomed out.
- Town's panels, peeks and toasts share one style, and Board matches Town's night look on a dark theme.
- On a phone, Town shows rooms three to a row.
- Pinned agents come first in Town, Board and pickers; reorder pinned desks by dragging.
- On a computer with only herdr-core, Town shows just the herdr-core building.

### Fixed

- Harness title spinners no longer refresh Chat or mark hosts stale.
- Hidden World tabs no longer show a notification sync error after an update.
- The Town board's gauges stay inside its border, and every junction has a bus stop drawn at street level.
- herdr-core installs retry a dropped connection, and core hosts appear in the Hosts menu and New room.
- Many core terminal, Chat and answer fixes from testing on real hosts.
- Update dependencies to fix security advisories.

## [0.3.0] - 2026-11-09

### Added

- Find agents, rooms and actions from one command box with Ctrl+K or Cmd+K.
- Gather questions, blocked agents and finished work in the shared Needs you tab.
- Answer questions with attachments and check saved-answer delivery in the Outbox.
- Get question alerts and attention counts on browser tabs and supported app icons.
- Return to a Since you left recap and an optional Town Master greeting.
- See each agent's current step in Town bubbles and Board cards.
- Plan work with subscription fuel gauges, reset times and agent context indicators.
- Track estimated spending by host, room and agent on expense boards.
- Explore Town and Board through idle time, spending, pull request, quest and harness lenses.
- Keep open pull requests visible at Town's post office after their agents leave.
- Move and tidy Town rooms, and choose which agents wait at reception.
- Clear finished agents through the bin and Town bus, with Put back before closing.
- Start agents from Town's town center or Board's hub and watch them arrive at their desks.
- Follow Town's arrows and Next shortcuts to agents that need attention.
- Manage Teams and Pods, their roles, shared focus and linked pull requests.
- Use Board's Next control, agent previews, room actions and whiteboard or blackboard surfaces.
- Answer more Claude and Codex questions, trust prompts and command menus directly in Chat.
- Read agent replies aloud and preview PDFs on phones without a native viewer.
- Minimize windows into phone chips or fit them beside your work on desktop.
- Switch panes through a window's split-layout map or move a pane to another tab.
- Search panes across hosts and choose where repository worktrees are created.
- Manage World skills in Configuration → Integrations or from the command line.
- Set up skills and Claude usage readings automatically on installs and updates, with an opt-out.
- Give each World instance its own data folder with HERDR_WORLD_DATA_DIR.

### Changed

- Keep questions, answers, results, review marks and more workspace settings across restarts.
- Share review marks, keyboard shortcuts and more preferences across browsers.
- Keep terminal profiles and the Town master consistent across connected Worlds.
- Show clearer host headings, agent counts, usage and limit summaries on Board.
- Give Chat a roomier desktop layout and consistent Town styling.
- Match search words in any order, highlight results and keep search easy to reach on phones.
- Show clearer agent startup progress and open Terminal until Chat is ready.
- Offer Reload when an upgrade leaves an old browser tab open.
- Restart the matching managed service on Linux and macOS after standalone upgrades.
- Report installed, updated and already-current integrations clearly.
- Reuse existing local installations and offer setup when none is ready.
- Load World faster and reduce background work and phone battery use.

### Fixed

- Keep Claude limit readings from moving backwards while several sessions run.
- Keep large Towns and Boards responsive, complete and stable during refreshes.
- Keep Town dragging, grouping, zooming and touch controls aligned with what is visible.
- Resize rooms when desks close and keep boards, labels and bus queues readable.
- Preserve terminal sizes and split layouts when opening Chat or another viewer.
- Keep Chat drafts, uploads and controls usable through reconnects and worktree changes.
- Show complete questions and warnings, and keep Chat replies aimed at the right conversation.
- Keep saved answers and review marks from following a replacement agent.
- Preserve appearance edits and Group drafts when changes arrive from another device.
- Keep pull request status visible during refresh failures and busy merge history.
- Recover local connections automatically and keep SSH commands responsive.
- Keep usage totals, expenses and stale-data notices consistent across views.
- Restore quest badges and reliable browser startup with saved questions.
- Refresh integration settings after restarts and use the selected connection.
- Harden Markdown links and update security dependencies.

### Documentation

- Refresh the website, screenshots and feature guide for 0.3.0.
- Shorten the tutorial into practical steps for delegating, reviewing and using World on a phone.

## [0.2.7] - 2026-10-26

### Added

- Add a Chat tab to the Inspector, replacing History. Chat shows an agent's
  conversation from its transcript, never the terminal, and replies with
  Herdr's agent prompt only to a session Herdr ties to the pane. The service
  pushes a change notice when the transcript, title or status changes, so the
  browser never polls. Unavailable conversations explain why and offer the
  matching action. The service offers one conversation read model
  (`agent_conversation.get`, `.latest`, `.send`, `.watch`), and
  `bun scripts/chat-conformance.ts` checks the readers against this machine's
  real transcripts.
- Installing or updating Herdr World now installs or upgrades Herdr to the release
  that World version verified, in Herdr's default location, and installs the Herdr
  integrations for the Codex, Claude and Pi harnesses present on the machine. The
  standalone installer and `herdr-world update` run the new
  `herdr-world herdr upgrade`. In the browser, a World update follows up with a
  visible Herdr step, and **Runtime → Upgrade Herdr** (or **Update Herdr
  integrations**) appears whenever something is behind. The upgrade verifies
  checksums and versions before replacing anything, keeps the old binary for
  rollback, and never downgrades. It hands a running server's panes to the new
  version only when it can prove nothing supervises that server (Linux);
  otherwise it says that a restart is needed. A GitHub-installed Herdr World plugin is pinned to the
  matching release tag. Windows uses Herdr's own installer and moves a Herdr that
  older World releases installed to Herdr's default location. The Homebrew Formula
  installs Herdr too, using the verified prebuilt binary on Intel Macs. Set
  `HERDR_WORLD_SKIP_HERDR=1` to install World alone.
- Choose Watching, Muted or Focused for each agent from the button beside its
  name in the Inspector. Chimes follow it: a muted agent stays silent but still
  reaches reception, and while a focused agent is reachable only focused agents and the
  Town master's needs-you chime. World keeps the choice for the agent's
  terminal on every device and drops it once the terminal closes, including
  closes missed while disconnected, retrying if settings change during the
  listing. The control works in Town, Board and
  Spaces, and reports a failed save so it can be retried.
- Agent profiles: name, home room, role, colour, harness and model, Codex
  reasoning effort, permission mode, skills, tools, a starting brief and a
  Town look (skin, hair, outfit including a dress, colours and an accessory)
  with a live preview. Reviewer, Builder, Designer and FirstMate are editable
  starters. Open them from Menu → Agent profiles, the Actions menu, the launcher
  or Board.
- **New agent** (in the Actions menu, on each Town room's plaque including on
  phones, beside **+** in Spaces, and in Board's New tab dialog) starts an
  agent in a new tab from a profile in one tap, or any agent kind the host's
  Herdr supports. A profile becomes the
  harness's own configuration at launch (a Claude Code subagent definition, or
  Codex options and developer instructions), the tab takes its colour and the
  agent wears its look in Town.
- The launcher shows whether each harness is installed and logged in, using the
  harness's own status command, and **Log in** opens a small tab and shows the
  harness's own login command to run there. World never sees or stores
  credentials.
- Show each agent's quest: read without a model from its own todo list
  (Claude Code `TodoWrite` and tasks, Codex `update_plan`, Kimi
  `SetTodoList`), approved plan, Codex goal or `/loop`. Chat shows a foldable
  quest log above the conversation, Town shows a progress flag over a seated
  agent, and Board shows a progress chip on the agent's card. The new
  `agent_quest.list` RPC returns quests for many panes at once.
- The agent-settings popover (click an agent window's icon) links to the
  agent's profile: **Edit profile** for the profile it was launched from, or
  **Profiles…** to open the editor.
- Group agents that know each other. An agent stamped as spawned by another
  (`herdr-world stamp CHILD PARENT`, or Board's Start an agent from a note
  strung to a pane) is joined to it automatically: a wall and connector in
  Town, a string in Board, and its parent's colour unless it has its own. Rest
  a dragged Town table on another table until it snaps, or drop a Board tab on
  another tab (or use **Group…**), to group them; Town also seats the tab
  beside its teammate in Herdr; **M** on a focused Town table offers
  **Group with…** and **Leave the team** too. World keeps the groups and the
  last spawn claims it saw, shown stale while their host is offline, and drops
  them once their agents have closed.
- Chat shows compact pull request cards beneath an agent's known PR announcement
  or current work claim. Open the details to inspect CI and reviews; **Ask the
  author to fix** sends a `↳ #N` message when this conversation owns the claim.
- Chat's Now status uses a small state circle, with its status word available
  to screen readers and on hover; reduced motion keeps the working dot still.
- Chat now uses the full shared Compose editor, attachments and harness command
  palette, opened by typing `/` or from the **⋮** controls menu. A paperclip
  attaches files. The paper-plane button, Ctrl+Enter or Cmd+Enter sends;
  the enabled Send button has a yellow background. Enter adds a line, with
  drafts kept per conversation. Slash commands have honest unchecked receipts, and native
  working-state sends show queued bubbles until their transcript receipt.
- The current quest takes one slim title/progress row inside the conversation;
  expand it for objectives without adding a fixed toolbar.
- While reading back in Chat, the existing catch-up button counts new agent
  messages and clears at the bottom. Own messages and queued bubbles do not count.
- **Chat text** in Configuration sets Chat's text size. It follows the
  terminal font size until set on its own, and Chat's text is a step larger
  than before (13px).
- Chat loads earlier messages as you scroll back past the latest 200, a page
  at a time, keeping your place; **Load earlier messages** does the same.
- **Chimes.** World plays its own chime for a change that needs you: a sound
  for who (the Town master, the crew or the agent's profile) and a pattern for
  why (needs you, for you, finished), with a toast that says both. **Menu →
  Sounds** sets this device's chimes, the shared sounds and patterns, and the
  Town master, whose needs-you chime breaks Focus. Profiles get a **Chime**.
  Bursts share one chime; World's notifications go silent while it chimes.
  Queued sounds follow current settings, intentional silence stays silent
  during OS fallback, and device mute silences push while World is open.
  First-install notification control works without reloading; unknown senders
  keep the crew sound through the server relay.
- Show per-host running Herdr version, protocol, compatibility and expiring
  check time in Manage connections, with an explicit retry. Keep installed-binary
  identity separate and unverified upgrades explicitly unavailable.
- Chat answers an agent's own permission prompt. For Claude Code's permission
  box and Codex's approval menu, Chat shows the complete request, the question
  and each option; picking one (or its number, with the card focused) presses
  that key in the agent's pane after checking the prompt, session and state
  have not changed, and Chat shows what it sent. It says "You answered" only
  when Herdr shows the agent moved on, and otherwise why it cannot confirm.
  Herdr cannot hold a prompt between the check and the key, and the card says
  so. Any other prompt offers the Terminal instead of a guess.
- Chat answers Claude Code's own questions as well as its permission prompts.
  A question form's choices (with the description under each), each tab of a
  multi-question form and its review, and plan approval appear on the ask
  card, and a digit picks one. Options that open a text box, and unnumbered
  menus, stay in the Terminal. The same checks, receipts and known issue
  (#284) apply as for permission prompts.
- Chat shows what an agent is doing now: a Now bar with its status, the task
  from its terminal title and the time since it changed, and the tool call
  running now with its command and its own timer. Stop, or Esc pressed twice,
  interrupts Claude Code, Codex or Pi; Chat never stops an agent by itself.
- Chat's tool rows show what each call did: a plain label ("Run reconnect
  tests", "Edit reconnect.ts"), how long it took, and a pass or fail badge for
  a test run. A run whose tests failed reads as failed, and a call cut off
  without a result reads as interrupted. Opening a row shows the edit's diff,
  a green or red test strip with the first failing test, or the end of its
  output, with credentials redacted.
- Workspaces and hosts have their own colours, saved with terminal colours.
  Pick a workspace's colour from the swatch beside its room's name in Town, its
  card in Board or its menu in the Spaces sidebar: it colours the Town carpet,
  the Board card and a dot in Spaces, and the workspace's tabs without a
  colour of their own. Pick a host's colour on its Town reception board, its
  Board zone label or its Spaces header: it colours the building's roof, the
  Board zone and the header, and is not passed on to tabs.
- Pin a desk in Town from the agent window's **⋯ → Pin desk in Town** menu
  on desktop or phone, or a card on Board with **Pin** in its selected bar.
  A pinned desk or card shows a pin and keeps its place through reorders, room
  growth, Tidy and settling. Town applies a saved pin only while its tab is
  admitted by the room's native-order visible prefix; expand to reveal a hidden
  pinned desk. Agents at a pinned
  desk never go to the lounge: they visit reception only when they need you or
  finish, and walk straight back once seen. Pins are saved on the World
  service, so every device sees them.
- Town summary: the Town board's **Summary** button (on a phone, its counts
  chip) opens a window listing who needs you, unreviewed finishes and when
  each was last active, every host and room with its counts, and spend per
  model. Open questions use the reception tray's answer cards; the sign,
  chip, tray and window share one needs-you count of blocked agents plus
  open questions.
- Agents can change World themselves with the `herdr-world` CLI;
  `herdr-world --skill` prints the agent guide. Agents colour, pin, move and
  group Board cards, reorder Town desks (`--herdr`, through Herdr's tab
  order), stamp their own spawn (`spawned-by`), report task results
  (`result`) and ask the owner questions (`ask … --wait`), which appear first
  in Town's **Needs you** list for an answer. World checks that a caller runs
  in the pane it names, records every change with its actor and time
  (`history`), and can undo World-side changes (`undo`). JSON output when
  piped and stable exit codes.
- Your open pull requests get a card in Work with CI on the head, each rev
  agent's latest result and your merge rules (not a draft, findings confirmed,
  CI green, mergeable, screenshots for UI changes), each ✓, ✗ or unknown.
- Merge (a merge commit pinned to the head you saw), close and mark ready from
  the card, each behind a sheet that says exactly what happens; GitHub's
  answer shows on the card. World never bypasses branch protection: while a
  review is required it offers Open on GitHub and the merge command instead.
- Tap a pull request's badge on a Town desk to open the same card.
- Cards say **Ready to merge** when every rule holds, and **Stalled** when CI
  failed on the head and its agent is idle.
- Show GitHub pull requests and Jira tickets beside your agents, built in and
  on by default. Board's new **Work** lens lays pull requests out from review
  through fixing, green and ready to merge to merged, and tickets by status;
  each card names the agents working on it. Town desks show the badge of their
  agent's pull request or ticket (`#123 ✓`). GitHub uses the service user's
  `gh` sign-in; Jira Cloud takes a site, email and API token in **Settings →
  Sources**, where each source can be switched off. The token stays in private
  service storage, never reaches the browser and is removed when the site or
  email changes.

### Changed

- Show a terminal's colour as a swatch beside its name in the terminal's
  header on desktop and phones, and offer the same picker under **Colour** in
  the terminal window's menu and in the Town peek's header. All pickers are
  one component with **Default colour**.
- Show attachment uploads in every composer that attaches files: the phone
  Composer, Spaces, the Town peek and Inspector Chat (which can now attach).
  Each file has a chip with byte progress, then done or failed with Retry and
  Remove; Send waits for uploads, a file picked again while it uploads is not
  uploaded twice, picking a failed file again retries it, and a path that
  finishes after its composer closed joins the draft when it opens again.
- The Town peek shows the agent's latest message from Chat's conversation read
  model, rendered as Chat renders it, instead of terminal text, and has **Open
  terminal** in its header, and refreshes when the conversation changes rather
  than polling. Tapping an agent's table opens its peek too, and opening an
  agent brings it back to its desk until its status changes. **Menu → Town
  opens** chooses Chat (the default) or Terminal for these taps; neither marks
  finished work reviewed.
- Town tables follow Herdr's tab order, so moving a tab in Spaces or Herdr
  moves its table. Drag a table onto another in its room (or press **M**) to
  reorder it: Town sends Herdr's `tab.move` the way Spaces does and shows the
  order Herdr reports. World now listens for Herdr's `tab.moved` event, so a
  reorder made anywhere updates every view.
- Give every terminal one colour, shown as its tab in Spaces, its table in
  Town and its card in Board. Tabs start with a stable default; a colour chosen
  from the Spaces tab menu, a Town peek or Board is saved by the World service
  for every device and can be reset. A tab moved to another room keeps the
  colour it showed.
  Town's table nameplates now sit on the table's front edge, and agents are
  drawn larger.

- Reject pending Ranger follow-ups after their chat changes and deduplicate
  concurrent queue retries after scope capture. Remote Codex History and session
  linking no longer require Python 3 on Unix SSH hosts.

- Refresh Roamgate source through `1a81c5da` after v0.8.7: add History chat and
  shared conversation minimaps, workspace PR/MR status, Inspector refresh and
  commit navigation, explicit Codex session linking and remote transcript lookup,
  and mobile notification banners. Retain World runtime ownership and navigation.

- Refresh Roamgate source through main `57327a0d` after v0.8.6: add Ranger
  Steer/Queue messages, collapsible model reasoning and selection-safe terminal
  repaint focus, plus clearer Message/Direct switching and shortcut visibility.
  Queued questions retain their selected runtime and hold on replacement.

- Synchronize the Roamgate v0.8.6 source: add login-token help, symlinked user
  config roots, pane dragging across tabs, tab-strip overflow controls, and
  repository comparison branches. Keep World's qualified terminals, mobile app
  bar and managed-window tabs. Update the optional Herdr setup target to 0.9.5
  with verified release checksums; terminal protocol remains 22.
- Each agent has one window. Tapping an agent or its table in Town (or
  activating it, the needs-you list, **N** and **Next**) opens its Inspector on
  **Chat**, the existing Chat view with the full conversation, **Jump to
  latest** and its composer, instead of a separate peek chat window; a hover
  card stays as a preview. Town's Inspector docks right by default (**Inspector
  opening** now defaults to Snap right) and keeps the dock each window was left
  with. The top selector puts Chat first and follows the window's own width:
  labelled, then icons, then the active view with the others under ⋯. The Town
  master's chat (**Menu → Town master**, `firstmate` by default) opens docked
  on wide screens. On a phone the Chat view no longer shows the terminal key
  bar.
- Rework the website film around today's World: Town is the hero (rooms and
  nameplated desks, reception with ✓ and ?, the lounge), an agent's peek and its
  chat, docked beside Town, answer it, Board shows the same terminals as cards and
  strings, and the phone scene replies in Chat. The film paints Town with the
  app's own Town code instead of the retired Office's Claw-Empire sprites, adds a
  text version and spoken captions, and with reduced motion cuts instead of moving
  the camera. Full screen turns a phone to landscape where it can, and fills the
  window on iPhone. New poster image.
- The film page now plays a video recorded from the live film (WebM VP9 with an
  MP4 fallback and WebVTT captions, about 7 MiB, never autoplaying), so phones no
  longer wait for the canvas to draw. "Watch it drawn live" keeps the interactive
  film. `bun run film:render` records it, and the Pages deploy renders it.
- The pull request card recognises named reviewer seats such as `rev-opus` and
  `rev-astra` on a RESULT post's `Reviewer:` line, as well as numbered ones
  like `rev2`.
- An agent window's header no longer has a separate colour swatch: the agent's
  icon sits on its terminal colour, and clicking it opens the agent's settings,
  starting with the colour. This saves space in the bar.
- An agent window's header names the agent `<name>-<harness>` (for example
  `otter-claude`), shortened in the middle past 14 characters with the full
  name in its tooltip, and shows its state as a badge on the agent's icon (a
  tick when done, a spinner while working, **!** when it needs you, a grey dot
  when idle) instead of a word, which stays in the tooltip.
- Opening an agent works the same in Town, Board and Desk: it opens the agent's
  Chat when Chat can read its harness, and its terminal otherwise; a plain shell
  opens its terminal. **Menu → Agents open** (formerly **Town opens**) chooses
  Terminal instead for every view.
- Town's hover card no longer has an **Inspector** button: **Open chat** and
  **Open terminal** open the agent's window, whose Files and Changes views
  hold the rest.
- In Chat's composer, Enter starts a new line, as in the terminal composer;
  **Send** or `Ctrl+Enter` (`Cmd+Enter` on a Mac) sends.
- Local checks from parallel worktrees share one machine-wide queue: one World
  browser lane and one behavioral verification at a time, at most two static or
  unit lanes, with a "waiting for" message naming the holder. A pre-push that only
  merges `origin/main` runs static checks only (`bun run check:static`); CI stays
  the full gate.
- `HERDR_WORLD_TEST_GPU=1` renders WebGL in local World browser suites on the GPU
  (hardware ANGLE over Vulkan), cutting their CPU use, with an automatic fallback
  to SwiftShader. CI keeps SwiftShader.
- A `herdr notification show` with no sound is now a message for you rather
  than a finished task; with `--sound done` it is still a finish.
- Store Teams and Pods in one persistent Group model. Existing magnetic groups
  migrate automatically; Pod membership uses stable agent addresses, with explicit
  role transfers and bounded recent edit attribution.
- Local development uses less disk.
  - Behavioral verification's checker is downloaded once per user and shared by
    every worktree, and each worktree keeps only its newest verification runs.
  - Test runs, including a direct `bun test`, remove their temporary and test
    Chrome directories (and any Chrome still using them) however they end.
  - `bun run agent:worktree -- prune` removes merged, clean agent worktrees, or
    only their build output while an agent still works in them.
  - Heavy checks refuse to start below 3 GB of free space.
- Give every window one bar: identity, the view selector and **⋯**,
  maximize and close share a single row at every width. Minimize, snap and
  float move into **⋯**; the location line under the name opens branch and PR
  status, replacing the repository row and the PR card above Changes and
  Commits. In Town the window takes the Town prototype's dark look, in light
  and dark themes alike, with **‹ Back**,
  and on a phone it fills the screen like the terminal, with the views and the
  other agents and terminals under **⋯**. Pixelify Sans and JetBrains Mono now
  ship with World instead of falling back to system fonts.
- Town's docked agent window now opens 520px wide (at most half the screen)
  instead of taking half of a large screen, so Town stays in view and Chat
  lines stay readable. Drag its left edge to resize it; Town remembers the
  width. **Right half** in the window menu still takes half.
- Picking up a Town table or agent now feels physical: it lifts off, follows
  the pointer on a spring and leans into the motion, and a carried agent kicks
  its legs. Every confirmed move, in a room or to another room, lands with a
  bounce and a puff of dust; a refused move shakes and springs back. Calm and
  reduced motion keep the carry under the pointer and end with a short fade.
- Town rooms extend to fit: a room grows to its screen's width (eight tables
  on wide screens, six on portrait and half-width ones, four on phones) and
  then adds rows as more tables are revealed. Repeated expansion can show
  every observed tab without a fixed expanded ceiling. Desks keep their native
  tab order rather than promoting the newest or busiest agents.
- Town lays out buildings for its container: one column of rooms on phones,
  two on portrait and half-width screens, three on wide ones. A growing room
  moves only the rooms below it, waits while you hold, scroll or zoom the
  town, and keeps the room you are looking at in place. Zooming into a very
  large room, from its card or with Zoom in, opens at its first tables, and a
  table or agent held near the edge of the view scrolls the town toward rooms
  out of sight.
- Town's quest marker is now a swallowtail pennant beside a seated agent,
  in the quest's status colour and the same size at every zoom, so it no
  longer looks like a pin. Hover or tap it to see **Quest**, the title and
  its progress. A Loop or goal quest, which has no steps, used to show only
  a tiny gold square.
- Town room plates show active/total agents: working or waiting on you, out of
  all reported agents. Hover the count for the working/waiting breakdown;
  plain terminals and open asks do not add to this agent count.
- Keep folded Town desks in the same tab order as Spaces: show the first 24,
  with red needs-you and green unreviewed-completion icons on the bottom-right
  **» +N** tile for hidden desks. Selection, pins, activity and open questions
  do not promote later tabs across the fold boundary.
- Reveal up to 20 more desks per Expand click until the whole room is shown,
  with a separate Fold action available immediately after the first expansion.
- Open Town in Zen mode, full-bleed, with its own Zen choice. Zen now works on
  phones too, hiding the top bar and bottom navigation on Town, Board and Desk.
  While Zen is on, a view picker (beside Exit Zen on desktop, a corner button on
  phones) switches between Town, Board, Desk and Spaces.
- Board's **Work** lens now shows every pull request you opened that was
  merged in the last 7 days, not just the latest 20, grouped by the day it
  merged with today open; Done tickets group by the day they were resolved.
  Change the window, from 1 to 90 days, in **Settings → Sources**.
- Every World view now opens in Zen by default, not just Town: Board, Desk and
  Spaces show the floating view picker instead of the bars, on desktop and on
  phones. On a phone this includes Spaces' list, while an open terminal keeps
  its own bar with Back. One Zen choice covers all views, and **Zen mode** in
  the settings menu still turns it off.

### Fixed

- Close menus, dropdowns, pickers and the phone's workspace list top first.
  Tapping the terminal now closes a dropdown on phones; Escape closes a menu
  even while the terminal has focus; on-screen Back closes the workspace list
  opened from a terminal's title instead of leaving it over the scene; and
  focus returns to the terminal. One layer stack handles Escape, outside
  presses and Back for all of them: Escape and Back close the top layer,
  and a tap outside all of them closes them all.
- Chat no longer reports a message as sent to the conversation it shows when
  Herdr delivered it to another session. Herdr's prompt cannot be made
  conditional, so Chat shows a sent message as not yet seen until its own
  session's transcript has the same words after the send, and then marks it
  matched by its words, never delivered. A red notice names the other
  session, and pauses Send, only on evidence of a switch after the send, and
  Chat says when it can no longer check, or cannot tell. Slash commands use the
  same session-qualified prompt, with a **sent, not checked** receipt until the
  literal command appears in that session's transcript; this confirms text was
  seen, not that the command had its intended effect. Claude Code's `!` and `#`
  terminal input modes still require Terminal.

- History and Chat no longer show Codex repository instructions and environment
  blocks, Claude Code local-command caveats, task notifications, compaction
  summaries, subagent sidechains or rewound prompts as user messages. Remote
  Grok Build and Antigravity paths are no longer read from this machine.

- History shows Codex 0.157+ conversations again. With Thread ID added to the
  Codex title (`/title`), History reads which conversation a pane shows from its
  title, follows thread switches, and shows nothing rather than guess.

- Successful uploads from the desktop Message editor stay in its draft without
  reporting an input failure; uploads from desktop terminal output still use Direct.
- Notify once per available World release version and keep the menu attention dot
  and Upgrade action after dismissal, including a retry after failed upgrades.
- Preserve native Ctrl+Shift+V terminal text paste on plain-HTTP LAN addresses
  in Windows/Linux browsers, while keeping async image paste over HTTPS or
  localhost. Use Ctrl+V or drag and drop for images on plain HTTP. Custom paste
  shortcuts now explain the native paste, drag-and-drop and HTTPS alternatives
  when clipboard reads are unavailable.
- Keep terminal URL links usable in Town and Board Inspectors when adjacent
  progress rows repaint. Preserve a freshly verified OSC 8 target across repeated
  hover callbacks during desktop window activation, while changed targets and
  frames still require validation. Desktop modifier-click and phone Open link
  remain available with Composer open.
- Board Send asks again if a previously captured agent session disappears,
  even when the pane, terminal and foreground process group stay the same.
  Session loss during submission is reported as uncertain delivery instead
  of success; inspect the pane before sending again.
- An explicit Board **Send to** confirmation targets only the chosen agent,
  even if the original recipient returns before submission. Missing-session
  guidance distinguishes unavailable identity from a known replacement.
- Let native plugin compatibility checks wait for transient filesystem locks,
  while keeping persistent cleanup failures and original assertion errors visible.
- Notification 'Open agent' follows **Agents open**: Chat by default when
  supported, or Terminal when selected or when Chat is unavailable. Spaces opens
  the notified agent on its owning host and keeps the current Inspector if the
  notification is refused. Newer notification destinations stay selected when
  older lookups finish. Refused successors restore the original Inspector even
  when an older notification had already closed it, without replacing a newer
  user-selected Inspector.
- Chat and History can read Claude Code conversations on Unix SSH hosts when
  Herdr reports the session UUID. Lookup uses the selected host's transcript
  files, refuses ambiguous matches and never falls back to a local conversation.
  Readable, bound conversations support the existing session-checked Chat Send.
- Symlinked remote projects roots are resolved on their host. Discovered paths
  and stat results must retain the requested session and project-root binding.
- Files panel no longer crashes when an agent worktree file reference becomes
  stale. The affected preview offers recovery while Chat and the rest of the
  window stay open.
- Agents go by the name Herdr gives them (`firstmate`, `rev1`) instead of
  their harness (`claude`, `codex`) in Town (hover, nameplates, reception, call rail and
  pane labels), in window and Inspector titles, in Spaces agent rows, the
  command palette and the terminal's message prompt. Titles put the name
  first: `firstmate · claude`. Agents without a Herdr name keep showing their
  harness.
- Starting Claude or Codex from Board, or any new agent, no longer leaves a
  plain shell: World waits for the new tab's shell before starting the agent,
  gives the agent a name Herdr accepts, and reports at once when the harness
  exits or stops on a question (#219).
- Make Board's Work control a labelled leading pill, with phone-sized tap
  targets and single-row overflow. Keep Needs a home as a distinct note action,
  including an empty tray reachable from the menu when its count is zero.
- Restored Chat typing, Send and attachment uploads in the full app while
  keeping drafts isolated by host, runtime and conversation.
- Agent Files and Changes now share an evidenced worktree target rather than
  silently using the launch checkout. The location popover shows sources and
  alternate worktrees; stale or ambiguous evidence requires a current choice.
  Unreadable transcript evidence does not hide a usable live worktree, replaced
  bindings retire pending previews, and agent windows omit unrelated launch-tree
  Changes counts.
- Files and Changes refresh their worktree evidence when Herdr reports a changed
  foreground directory; the chooser clarifies that viewing a tree does not move
  the agent's terminal.
- Chat's overflow menu follows the shared Back/Escape layer stack so closing it
  preserves the underlying window and the unsent draft.
- Repeated scrolling while an earlier Chat page is loading keeps one request
  in flight, including when new messages move the recent-history window.
- A docked Chat window restored on page load, for an agent on a host the page
  had not opened yet, no longer stays blank until the agent is clicked, even
  when the connection comes up after the window mounts.
- Chat no longer runs off the right edge on phones: a long path, command,
  link or title wraps or scrolls inside its own bubble, and wide tables
  scroll instead of squeezing every cell to one letter a line.
- A message sent from Chat with an attachment is no longer left as "Sent; not
  yet seen" when Claude Code records the image as `[Image #N]`.
- A message sent from Chat over several lines no longer stays "Sent; not yet
  seen" or shows twice with its `pasted_content` tags: Chat reads Claude
  Code's paste wrapper and shows the words marked **Pasted**. When the harness
  rewrites a send, only a compatible later turn can match it by order; an
  unrelated prompt from another client leaves the send waiting.
- A sent message waiting for a busy agent sits at its send time as
  "Delivered · waiting for <agent>", never below replies written since.
- A loop the agent scheduled once (`ScheduleWakeup`) no longer shows as in
  progress after its wake-up has run and no further one was scheduled.
- An agent's window header shows the name given with `herdr agent rename`
  instead of the harness name, as Board and Desk do.
- Chat's message bubbles keep to about 75 characters a line in wide windows.
- Chat in an agent's window no longer runs past the window: the conversation
  scrolls inside it and the composer stays at the bottom, docked or floating,
  on phones and on large screens. Reopening, docking or undocking the window
  keeps the conversation instead of showing it empty.
- Chat stays responsive on long, busy transcripts. It now shows History's
  window (bubbles and collapsed tool cards that load their text when opened)
  and reads only what changed on each update, instead of rereading and
  redrawing the whole conversation.
- The Town master setting finds an agent by its Herdr name (`herdr agent
  rename`), not only by the label Town shows.
- Keep Codex Chat and History readable after Codex compresses older session
  rollouts, including SSH and archived sessions. Original transcript downloads
  preserve the compressed file.
- Read Codex conversations from a shared daemon when exactly one pane and one
  loaded thread match their directory and recent activity. Inferred conversations
  stay read-only; conflicting reports and ambiguous matches show no conversation.
- Keep desktop terminal arrow keys and Ctrl combinations working when the
  phone-only Message composer remains open in the background. Preserve drafts
  and the phone's explicit Direct input control.

- Keep the phone's Direct terminal button visible while editing an expanded
  Message draft, and distinguish `/ Commands` from Direct terminal typing.

- Restore side-by-side Composer / Direct mode controls for terminal input,
  keeping command suggestions separate and preserving the draft in Direct mode.

- Use adjacent keyboard / terminal icons for Composer / Direct and keep special
  keys visible in both modes, with the draft field shown only in Composer.

- Put mobile Inspector view switching in its header dropdown and move Watching,
  Muted and Focused to the window's ellipsis menu.

- Put the desk pin first in mobile window menus and keep it in the desktop
  window menu. Order primary Inspector views Chat, Terminal, Files, Changes.
- Keep failed or unsupported harness readiness checks unknown instead of
  reporting the harness missing or logged out. Show safe check details and
  retry guidance while keeping supported harnesses available.
- Keep Inspectors, terminal output, split layouts and unsent Message drafts through
  mobile backgrounding and browser network interruptions. Reconnect to the same
  runtime without replaying input; terminal recovery now offers local retry and
  explicit app reload instead of automatically reloading the page.

- Keep cached Files and Changes content while the same worktree is being
  readmitted after reconnect, and preserve other Inspectors' Message drafts
  until a fresh catalogue confirms their runtime was replaced or removed.
  Keep the stale Inspector notice above the phone Message editor so retained
  drafts remain visible.
- Retire cached PR-detail readiness and open merge sheets at the original expiry
  deadline, including idle cards that have not received another source poll.

- Label cached pull request detail with its own freshness and read time after
  failed or expired reads, retain useful evidence links, and require fresh
  head-qualified detail before World dispatches a merge.
- Keep formal review and comment RESULT evidence visible on pull request cards,
  including source links for unknown reviewers, and reject ambiguous reviewer or
  commit claims and contradictory finding counts when computing readiness.
  Historical evidence SHAs no longer contradict the declared reviewed head.
- Keep Spaces responsive when a host repeatedly returns a stale tab layout,
  while retrying for the selected pane on its original host.
- Mark failed-host Town buildings, receptions, agents and Board cards stale,
  keep live actions disabled, and offer an explicit Reconnect control.
- Continue automatic recovery from transient SSH tunnel failures with capped
  backoff, including initial remote HOME discovery, instead of leaving a
  reachable host permanently failed after six tries.
- Show Town building signs when their DOM first mounts or returns after camera
  culling, including the failed-host Reconnect control at roof level.
- Keep Board card resize observers attached during status refreshes to avoid
  redundant layout and drawing work while typing in a terminal.
- Phones show the Town board again: a compact chip under the search bar
  counts agents working, needing you and done, and opens the full board with
  spend.
- Apply Town Fold and Expand immediately after a tap instead of waiting for the background layout quiet period.
- Town room nameplates stay within their rooms, truncate only long names, and
  reveal Rename and Close below on hover, focus or touch. The dashed **+** seat
  opens that room's agent launcher, with Terminal first for a plain shell tab.
  A removed room or replaced host runtime requires a fresh room choice instead
  of silently sending creation to another host.
- Town Summary room and host counts follow the observed agent roster when raw
  coverage includes additional agents.
- Keep Town responsive during dense status refreshes by reusing prepared room
  totals and qualified attention lookups for Summary and desk admission.
- Windows: installing or upgrading the Herdr plugin no longer reports a failure
  when the installer cannot yet delete its temporary copy of the new binary
  (for example while an antivirus scan holds it). The folder is removed by a
  later install; a real install failure is still reported as one.
- Let `agent:worktree -- prune` remove eligible worktrees when unrelated processes
  use the filesystem root, ancestor directories or similarly prefixed sibling
  paths, while retaining worktrees referenced by Docker mounts or shell commands
  and when process inspection is unavailable.

## [0.2.6] - 2026-10-21

### Documentation

- Refresh the shared Files, Changes and History screenshots with Board behind
  the Inspector, and update their captions and capture provenance.

- Focus the README, tutorial, feature guide and website on Town, Board, Desk and
  Spaces, with current Town/Board layouts and desktop/mobile captures. Identify
  Office, Tree and Graph as retired views with redirects to Town and Board. Show
  a readable mobile Board close-up and describe Send's recipient identity checks.

### Added

- Add Board, a pin board view. Hosts are zones,
  workspaces are cards and tabs sit around their workspace. Cards are springy
  while you move them and settle within about a second; a workspace carries its
  tabs, folds into a stack and opens into free space; Tidy works on a workspace
  or the whole board and can be undone. Zooming out shows each workspace's tabs
  as status squares (hollow for plain terminals). A tab with several panes lists
  them as rows you can select or open on their own, and a tab of plain shells
  looks like a small terminal. Tabs pulse in their most urgent agent's status
  colour, which the view's ⋯ menu can turn off. Double-tap the board for a
  sticky note and drag a card's red dot to string a note to a workspace, tab or
  exact pane; click a string to cut it. Notes, strings and the board's layout
  are saved by the World service and appear on every device. A note strung to an
  agent's pane can be sent once to that agent after World checks the runtime,
  witnessed pane/terminal IDs and that the same agent is still there. After Herdr
  restarts, Board asks
  before trusting strings whose terminals changed; strings whose target closed
  wait in a Needs a home tray instead of attaching to the wrong card. A note
  offers Start an agent in a chosen workspace; choosing Claude or Codex currently
  opens a shell rather than launching the selected agent
  ([issue #219](https://github.com/IvoryHeart/herdr-world/issues/219)). Drag a tab
  onto another workspace to move it there (Board asks first, with "Don't ask
  again"); strings follow the moved panes. On phones Board is in the bottom
  navigation.

### Changed

- Town and Board read touch and mouse input through one shared gesture
  machine. On phones, Board now asks you to hold a card still before dragging
  it, as Town does for tables and agents, so a quick swipe across a card pans.
  A second finger always turns a drag into a pinch without dropping it. Board's
  frames pause their settling while you type in a terminal.

- Board's event trace, and the renderer counters behind `?officeDebug=1`, are
  now development-only tools: release builds contain none of them. Development
  builds keep Board's trace, add one for Town (settings menu, `?debug=town`), and
  replace `?officeDebug=1` with `?debug=town`.

### Removed

- Retire the Office, Tree and Graph views. Town and Board replace them: old
  `/office` addresses and saved Office views open Town, and `/graph` and `/tree`
  open Board, replacing the history entry. The Inspector opening preference and
  Town's calm motion keep their saved values; Office's room alignment and
  long-title settings are gone. The optional Prometheus cost metrics now appear
  on the Town board. The web build drops about 1.6 MiB.

### Fixed

- Board's New tab dialog, and its other dialogs, now open above open terminal
  windows instead of behind them.
- A terminal created while another terminal is selected now opens. A snapshot
  taken while Herdr was still creating the tab no longer cancels the opening with
  "Tab created, but Inspector focus failed". This was most noticeable on phones.
- Board stays responsive on a large World: at 64 hosts and about 1,500 tabs,
  typed input had waited up to 20 seconds behind Board's rendering.
- On a phone, long-pressing a link in a terminal offers **Open link** again
  while an agent keeps repainting (its spinner withdrew it before it appeared),
  and in Town, whose terminals open with the Composer up and refused selection.
- Board's Send goes only to the agent the note was strung to. If another agent
  now holds the pane, even in the same terminal, nothing is sent: Board names it
  and sends to it only when you choose to. A change during sending is reported
  as possibly delivered elsewhere, never as sent.
- Board keeps a tab and a workspace apart when they share a native ID, opens a
  card from the keyboard or assistive technology, shows search results, and
  marks the selected card for assistive technology.
- When a Town move finishes, the dragged table or agent fades or springs home
  from where it was waiting on the target, instead of jumping back to where it
  was dropped first.

## [0.2.5] - 2026-10-18

### Added

- Add Town, a new view next to Office. Each host is a building along a road,
  each workspace a room on a carpet and each tab a team table with one seat per
  pane (a solo desk for one pane, a small face-to-face table for two), with up
  to 19 desks per room. Plain terminals show a green prompt instead of an
  agent's laptop. A desk with more panes than seats shows how many more and
  lists every pane on tap. Agents that need you walk to their host's
  reception and queue oldest first. Finished agents join them with their work
  left on the desk until you open their terminal or mark it reviewed, then take
  a break in the lounge with idle agents. Speech bubbles show questions,
  finished work and typing, and desks and seats carry their tab, agent and
  terminal names.
- Town lists agents that need you in a needs-you rail (a bottom tray on phones).
  Hover or tap an agent for a peek with its recent messages (from its session
  history, or its screen when it has none), its question in a
  highlighted box, one-tap answers and a reply line with 📎 attachments. On phones the reply line
  opens World's composer (keys, attachments, Insert and Send) right in the
  peek; Inspector opens the agent's files, changes and history. Answers and finished agents show short notices.
- Town's + and − buttons, centred on the right edge (with the More menu on
  phones), step between the whole town, one building, one room and
  one desk. Tap a room to zoom in; very large towns open at roof level. Phones stack the
  buildings in one column. A Town calm motion setting reduces ambient motion.
- Move Town desks and agents: drag a desk onto another room of the same host,
  or an agent onto another desk (hold, then drag on phones; press M on a
  focused desk or agent from the keyboard). The live panes move, so agents keep
  running; a failed move is rolled back, and moving a room's last desk asks
  first because the room closes.

### Changed

- Refresh the tutorial and feature guide for Town, Office, Desk and Graph,
  including Town replies and mobile navigation. Require relevant documentation
  updates alongside significant changes. Add desktop/mobile Town source-preview
  screenshots to Pages and show the latest stable release with an updating badge.
- Town is now the default World view: the World root, unknown routes and
  invalid view values open Town. Office stays one tap away at `/office`.
- On phones, the on-screen Back in a terminal returns to the view at once,
  even with the Composer open; the phone's own Back still closes the Composer
  first.

### Fixed

- Town closes up a room when a desk closes, instead of leaving an empty gap.
- Remove the upstream demo from the public website, clarify Town copy, and keep
  release details together. Stop featuring Tree in the website showcase.
  Version built CSS and JavaScript URLs to prevent
  older cached assets from breaking a newly deployed page.
- The phone's Back closes open layers one at a time (Composer, then the
  terminal) instead of leaving the page on the second press in Chrome, which
  skips history entries a page adds without a tap.

## [0.2.4] - 2026-10-16

### Fixed

- Retry transient Windows installer-test cleanup locks within a bounded window,
  while keeping persistent cleanup failures visible to the required gate.

- Keep terminal IME positioning correct when the terminal cursor is hidden.

- Quote compile-time environment filters so native Windows source and release
  builds pass literal patterns to Bun instead of failing shell glob expansion.

- Honor native TLS and managed credentials in plugin URLs and panels, and verify
  Windows plugin downloads without relying on PowerShell hash cmdlet discovery.

- Diagnose the saved default Herdr connection, preserve package/plugin and preview
  update ownership, and refresh generated service paths when restarting the plugin.

- Bind upstream approval to the reviewed World base, reject obsolete source
  baselines, preserve integration evidence in PR descriptions, and keep failure
  blockers effective when unrelated issues share their title.

- Show the resolved build version in the application menu instead of the
  development manifest placeholder.

- Keep a visible Back action in the mobile app bar while a visual Inspector is
  open. Return to Office, Desk, Tree or Graph without terminating terminal
  sessions or expanding the ellipsis controls. Hide the logo and product name
  from the mobile app bar to give its navigation controls more space. Keep the
  view switcher at the left beside Back, including while an Inspector is open.

- Mobile terminals in Office, Desk, Tree and Graph open the shared Spaces
  Composer/Direct input panel. Inspector title and resource bars collapse while
  viewing a mobile terminal; existing mobile navigation keeps resource and window
  controls available. The keyboard launcher opens the visible terminal directly;
  concurrent Inspector drafts and attachments survive input-panel reopening and
  focused-host changes without admitting retired runtime work.

- Keep retained unavailable Ranger workspace permissions visible and individually
  revocable without clearing unrelated grants.
- Reject Ranger history and Git diff reads on Windows SSH runtimes before calling
  Unix-only helpers, while preserving native status and terminal reads.

- Preserve terminal shortcut key identity and modifiers, and prevent duplicate
  input composition finalization.
- Surface specific Ranger task errors and retain runtime generations when editing
  tasks with saved mentions.

### Added

- Synchronize Roamgate v0.8.5: searchable desktop shortcut cheat sheet and readable
  workspace/worktree suggestions, retaining World’s qualified creation flow.
- Accept login passwords from 8 to 1024 Unicode characters; warn below the
  recommended 15 characters for access beyond a trusted private network.

- Require native installer checks before merge: build release-shaped candidates,
  test fresh installs and upgrades from the latest stable release on six platforms,
  and verify credentials, settings, cached plugin actions and failed-download recovery.

- Install released Herdr World plugins on Unix and Windows without external Bun,
  preserving cached plugin actions, verified World releases and service ownership.

- Synchronize Roamgate v0.8.4 source: installation-management commands, worktree
  pull-request badges, safer File Explorer mutations, mobile terminal shortcuts,
  and Ranger provider fixes. Preserve World packaging and qualified runtime ownership.

- Upstream synchronization records every incoming commit and revisits deferred work;
  new deferrals and intentional divergences require human approval.

- Opt-in hourly Roamgate source synchronization with Codex integration,
  independent agent review, one bounded repair pass and protected auto-merge.
  Agent sessions run locally using Codex subscription sign-in, without an API key.
  Changes to delivery and verification controls retain human approval.

- Maintained Quint development tooling, implementation-connected lifecycle,
  observation, protocol, creation and Ranger models, a reconciled 43-area evidence
  inventory and candidate CI/contributor guidance. Independently accepted bounded evidence is required by local and protected CI delivery gates.
  Startup currency fences now have independent fault controls, and failed
  verification runs retain bounded diagnostic artifacts for reproduction. Checker
  startup waits for protocol readiness before invoking Quint. Canonical verification
  runs independent cases in a bounded parallel pool with complete aggregate evidence.
  Models/adapters live in top-level `quint/`; Linux CI enforces and measures an
  aggregate memory/CPU envelope while retaining existing consumer/platform tests.
  Cancellation is rejected after resource accounting and final cleanup, with
  required deterministic real-cgroup regressions for both post-exit boundaries.
  Canonical/focused publication and private-checker teardown also reject late
  cancellation, retaining incomplete evidence and failure diagnostics.
- SSH profiles can connect to Windows Herdr 0.9.1+ sessions through Windows
  PowerShell, with optional executable and session selection. Unix-only remote
  file, Git and history tools explain their limitations.
- Ranger can propose task updates, pause/resume, cancellation/deletion, and closing
  agents, panes or workspaces using captured identities and confirmation policy.

- Ranger workspace and agent mentions, quick model and thinking controls, custom
  thinking effort, and explicit all-workspace consent for High permission mode.
- Optional `HERDR_WORLD_PIN` login for private networks, with separate failure
  limits and password/token recovery. Session cookies use independent private
  signing state and expire when configured credentials change.
- Ranger can offer Open worktree for existing workspaces not opened as worktrees.

### Changed

- Follow phone platform conventions on mobile. Office, Graph, Desk and Spaces
  switch from a bottom navigation bar, replacing the view switcher. Terminal
  screens show Back, the terminal's name as a workspace switcher, Tabs and a ⋮
  menu that holds the former floating controls. A Message bar below the output
  raises the keyboard in Composer with one tap, beside a Direct button. Tabs
  lists the visible terminal's workspace, and choosing one opens its terminal.
  The phone's Back gesture closes the topmost menu, sheet, Composer or
  terminal, one per press, before leaving the scene.

- Remove the mobile Office targets row and visible title-bar summary counts to
  give the Office scene more room. Canvas controls and search remain available.
- Ranger settings and chat history use clearer sections; compact conversations
  put the minimap below the messages.

- Synchronize Roamgate through `d1a22cb4` (v0.8.2), preserving World
  connection ownership, React 18, browser regressions and distribution tooling.
- Pin Bun 1.4.3 and its types, and include Bun's native type checker in validation.

- Organize the World shell, Inspector coordination, Office drawing and visual-view
  styles into focused modules while preserving connection ownership, presentation
  and the existing responsive CSS cascade.

### Known issues

- Intermittent input-latency budget failures in dense synthetic browser tests
  remain under investigation for the next release; keep existing budgets unchanged.
  See [issue #202](https://github.com/IvoryHeart/herdr-world/issues/202).

## [0.2.3] - 2026-10-08

### Added

- Ranger workspace chat, proposed actions, background and scheduled tasks, and
  monitoring alerts, scoped to permitted local and SSH workspaces.
- Git commit history, file-preview tabs, tab pinning and reordering, pane movement,
  terminal font and input controls, file uploads, and instance title settings.

### Fixed

- Verify the selected GitHub credential on older CLIs even when another saved
  account has an expired token.
- Use a framed view icon for World view selection, distinct from Ranger settings
  and window arrangement.
- Restore the floating mobile workspace navigator and hide it on desktop.
  Office redraws after returning from Ranger or another hidden workspace surface.
- Integrations and repository settings stop loading when their selected host is
  unavailable, and repository refreshes wait for pending requests to settle.
- Recognize authenticated older GitHub CLIs that do not support `--active`.
  Keep repository status and source controls in an Inspector header popover.
- Confirmed Ranger task actions recheck workspace permission and cancellation at
  dispatch, preventing writes after permission revocation, task stop or disposal.
- World browser tests give cold Chrome startup a separate bounded allowance,
  preserving fixture deadlines and responsiveness assertions.
- The compact Inspector browser test waits for its Files back action and explorer
  layout before checking visibility.

### Changed

- Synchronize Roamgate through `d703e6f6` (6 October 2026), retaining World's visual
  views, connection ownership, service packaging and browser responsiveness.
- Require login on every listener, including localhost. Configured passwords must
  contain 15–1024 characters; otherwise World creates a persistent login token.
  Login attempts are throttled.

- Test files run in bounded parallel workers. Isolated browser acceptance cases also run concurrently, with lower concurrency in CI.
- World browser acceptance suites reuse immutable bundles and run across eight isolated CI shards, preserving scenario coverage and responsiveness budgets. CI artifacts retain input timings for responsiveness investigations.
- Release validation uses the same isolated World browser shards as PR CI and waits
  for every shard before packaging. Release and Prepare Release cap test files to
  one worker to prevent browser contention.
- Opt-in browser lifecycle comparisons retain baseline and candidate evidence for
  CI timeout investigations.

## [0.2.2] - 2026-10-05

### Fixed

- Office is the default view. New seat and New room prepare the correct browser-owned
  source terminal, including cold workspaces, inactive hosts and mobile. Office,
  Desk, Tree and Graph share New workspace and New tab actions and open created
  terminals without switching views. Rooms retain eight displayed desks while
  allowing additional tabs. Spaces reuses the same terminal owners and creation path.
  Pending creation retains its source through pane selection and zoom changes,
  and completion follows the current Spaces or visual view.

### Changed

- Inspectors and arranged Spaces windows now share stable snapping, all-edge resizing,
  minimize/window switching, maximize/restore and tile dividers. Opening or focusing
  another window preserves existing placements. Tree uses the same window surface,
  and the Office Docked preference becomes Snap right. Closing a Spaces window
  dismisses its presentation while leaving the Herdr tab running. Desktop window
  switching and arrangement controls are always reachable from the top bar.
  Resizing a scrolled tile preserves its canvas position, and Open all restores
  dismissed or minimized windows even when Grid cannot fit the work area.
  Snap and maximize previews match the visible work area in scrolled layouts,
  while dragging and resizing retain the full canvas bounds.
- Mobile keeps the ellipsis menu floating, uses the second-row Tabs menu for tab
  actions and window restoration with Arrange beside it, removes the duplicate list
  icon and tab strip, and measures World shell height once for terminal and keyboard sizing. Desktop
  placements survive compact views. Roamgate terminal and pane ownership remain intact.
  Selecting a tab opens its terminal Inspector in every visual view, including
  before any Inspector is selected and when its panes need loading.

- Default update checks read the release version from GitHub API metadata. The
  manifest remains part of the verified update installation.

## [0.2.1] - 2026-10-04

### Breaking Changes

- Hosts now filters an aggregate Desk, Office, Tree and Graph view instead of selecting
  one operational host. Manage connections remains separate. Open Inspectors,
  terminals and resources retain their qualified host across filter and focus
  changes; global creation confirms a single destination.

### Added

- Added the Desk, now the default view, with triage across filtered hosts and
  connection-qualified receipt and screen reads. It sorts agents into Needs you, To review,
  and In flight. Each card shows the agent's question, report, or live terminal
  line, and the turn's request, duration, and edited files. The cards support
  keyboard triage. Agents and Reviewed modes, one search across them, and Undo
  after marking keep every agent and reviewed stop one step away. On wide
  screens, agents open in a docked reading pane beside a one-column queue.

- Concurrent local/SSH terminal and Inspector contexts over one World origin,
  host-local retirement, qualified notification reveal, fair bounded multi-host
  projection and observation, full-observation paged search, honest coverage and
  cross-host window arrangements with independent restore baselines.

- Added "Promoted to CEO", a 62-second animated film about Herdr World, to the website.
  It plays in the browser with a synthesized soundtrack and no video download.

- Added `agent:await` for foreground agent commands with bounded output, private
  logs and preserved exit codes, plus repo-local Herdr Workflows operating guidance.

### Changed

- Office reuses unchanged rooms and cached static artwork, prepares graphics in
  bounded tasks, and retains semantic controls and keyboard focus across topology
  refreshes. State paints continue during uninterrupted terminal typing.
  PixiJS 8.22 keeps animation, selection and scrolling responsive while preserving
  the established scene. Decorative motion yields briefly to terminal typing;
  hidden, idle and reduced-motion scenes stop autonomous paints. Shared furniture
  geometry and stable selection projections further reduce refresh work. Graph
  physics runs in a worker with spatial queries, cached drawing and a shared
  visibility/input-aware frame scheduler. Office and Graph input regression budgets are
  tightened to p95 below 150 ms and worst case below 450 ms.

- Worktree resource requests expire after twenty-five seconds and are cancelled when their
  owner is discarded. Retrying Files or Changes preserves the already-open checkout
  without repeating its opened hook. Qualified workspace reads discard remembered
  targets that have closed, so the checkout can reopen on the next attempt. Workspace
  list failures report the failed read without implying a checkout reopen was attempted.
- Upgrading to the aggregate multi-host Desk resets existing browser-local Desk
  review marks once because their storage scope and receipt identities change.

- Worktree Files and Changes open the owning visual Inspector without switching
  unrelated Spaces focus. Temporary-workspace removal retains cleanup failures.

- Status-only agent updates retain confirmed session identity for notification
  targets; reported session replacements wait for confirmation. Removed host
  priority hints no longer block healthy snapshots, and overlapping clients
  preserve queued host priority.
- Qualified workspace commands retain visible failure feedback and Git pull
  progress/output. Git mutation uncertainty remains visible with its original
  host after retirement, without replay or replacement-context refresh.

- Desk receipt and screen queues run independently by host and share bounded
  read capacity across equally urgent hosts, so slow hosts leave healthy agents
  available for review and live observation.

- Inspector tab shortcuts restore the destination tab's selected pane and refresh
  unobserved panes. File preview and Changes cache invalidation follows runtime
  generations even when browser transport epochs differ. Mutations whose response
  is withheld after runtime retirement retain an uncertain-outcome notice naming
  the owning host even if the browser has already observed retirement; retirement
  after successful response decoding remains a stale-context error.

- Mobile top-bar controls use icons for Hosts, view selection, Actions and Menu,
  with a distinct compass for view selection, a host-count badge that counts
  matching runtime endpoints once, and
  aggregate status text hidden.

- Spaces sidebar selections activate the terminal's owning host. Workspaces with
  shell terminals can expand in the host navigator even when no agent is running.
- Host groups and terminal rows keep their established order when selection,
  focus or agent status changes.
- Office keeps admitted workspace rooms, desks, pane devices and standing agents
  in a stable order when terminals are selected. Graph retains readable node
  labels when Fit zooms out.
- Hosts adds collapsible groups around the existing workspace navigator, retaining
  its agent layouts, worktrees and context menus. The host filter opens above the
  toolbar with connection management. Workspace/room selections open Files;
  agent, pane and tab selections open terminals on their owning host even before
  its first operational refresh finishes.
- Terminal input with a lost acknowledgement reports its original host and an
  uncertain outcome, with refresh-before-retry guidance and no replay.
- Large aggregate updates share the World socket in bounded reply chunks, and
  dense scene controls render progressively to keep host input responsive.
- Saved Hosts filters survive the initial connection handshake until a valid
  catalogue arrives. Large snapshots decode off the browser's main thread;
  unchanged terminal surfaces and offscreen scenes avoid redundant drawing.
- Dense aggregate indexing yields between bounded batches and preserves complete
  coverage totals. Office limits reception painting to the visible horizontal
  region while retaining every host in its semantic overview. Streaming output
  preserves another terminal's keyboard focus.
- Dense host construction also yields and cancels within a host. Office reuses
  qualified pane devices across its scene and complete roster, and newer
  Inspector control focus supersedes queued terminal refocusing.
  Expired aggregate observations yield between hosts to admit terminal input.
  Snapshot decoding admits one host payload at a time so socket acknowledgements
  can interleave with observation work.
  Negotiated snapshot transport waits for browser admission after each bounded
  chunk batch, preventing bulk replies from queuing ahead of terminal input.
  Progressive Tree admission reuses unchanged spaces instead of rendering
  every admitted subtree again on each batch.
- Graph overview keeps every node and semantic target while deferring unreadably
  small canvas text until zoomed in.
- Office constructs and paints its visible scene across cancellable task turns,
  admitting matching layout controls through ordinary tasks after painting.
  Its canvas and text textures follow the visible viewport and device resolution
  while retaining the complete layout and two-axis navigation.
- Removed the homepage film introduction so the video leads directly from the
  navigation into the product content.
- Removed CEO Mode from the homepage navigation and added a full-screen film
  control. The film now shows the full website URL and a one-shot npm command.
- Styled the homepage, film, and social preview cards as Herdr.World.
- Put the "Promoted to CEO" film first on the homepage, with a Home navigation
  link. Its play overlay and controls now clear during playback.
- Turned the product hero screenshot into a carousel of the six showcase views.
- Moved installation closer to the top of the homepage and showed Homebrew,
  npm, and standalone commands together.
- Refreshed the website and README screenshots with the 0.2.0 interface, including
  readable Files, Changes, and agent History examples.

### Fixed

- Kept Inspector terminals in sync with keyboard tab navigation and creation,
  and revealed qualified notification targets omitted from the host overview.
- Preserved refresh support on the declared browser baseline. Interrupted file
  mutation responses now report uncertain outcomes and refresh the owning
  directory; healthy iOS downloads retain their fallback when native sharing fails.

- Preserved server error details for rejected resource requests and showed failed
  file and session downloads without reopening them on another path.
- Kept worktree results focused through metadata refreshes while respecting newer
  browser selections, and prevented duplicate workspace creation submissions.
- Reported observed watch counts when another filtered host is unavailable.
- Prevented Office animation from starving large aggregate refreshes while
  another host remains interactive. Removed redundant transport and decoder
  timer turns while preserving bounded batches and one-host admission.
- Kept the film's 16:9 picture from stretching in portrait fullscreen playback.

## [0.2.0] - 2026-10-02

### Highlights since 0.1.1

- Explore agent work in Office, Tree, Graph, and Spaces, with terminal, files,
  changes, and history available from the selected agent in every view.
- Keep multiple Inspectors open and arrange, move, resize, or dock them while
  preserving each live conversation. Graph can arrange or rotate its layout.
- Connect to local and OpenSSH Herdr hosts through one World service. Select the
  host you want to work on while other connected hosts remain visible in the
  background.
- Follow agent progress with task summaries, checkout context, pane pins,
  notifications, and optional Office metrics. Visual Actions take you to the
  selected agent's details or workspace.
- Install the same release through six desktop archives, the standalone
  installer, npm, Homebrew, or the Herdr plugin. The responsive PWA provides a
  mobile view when World is reachable.

### Breaking Changes

- Replaced the 0.1.1 app with a new World service and responsive Web/PWA.
  Recreate connection profiles after upgrading; old bridge profiles and browser
  preferences are not imported. The native Android package is retired.
  [Herdr World PR #93](https://github.com/IvoryHeart/herdr-world/pull/93)
- Task summaries now follow the current pane session and expire automatically.
  Hooks using `herdr-world task-summary --clear` must be updated; the command
  no longer accepts `--clear`.
  [Herdr World PR #105](https://github.com/IvoryHeart/herdr-world/pull/105)

### Added

- Prepared the project website and tutorial for `herdr.world`, including search,
  social preview and Homebrew homepage metadata.

- Added Tutorial, Features and shortcuts, Troubleshooting, and Report an issue
  links to the application menu. Restored native HTTPS, Web Push, compatibility,
  logging, and Pane Search guidance; corrected inherited documentation links
  and website attribution. Stable release publication now requests a Pages
  deployment while retaining the live installer guard.

- Restored the npm and Homebrew installation channels for the new foundation.
  npm now installs one platform binary through optional dependencies; Homebrew
  installs the same checksum-pinned release archive. Both serve the one World
  service and require Herdr as a separate runtime. Release candidates use all six
  platform archives, npm's `next` tag and a separate Homebrew RC Formula.
- Added a clickable pane-count laptop on each Office desk and up to three surrounding monitors so
  split-pane agents keep exact terminal targets after leaving their work room. Done agents now join
  input-needed agents at their host's reception with distinct `✔` and `?` cues; extra agents stand
  nearby before entering the roster. Up to four additional working agents can gather around the
  same desk without covering each other's faces or its pane screens. The compact Office chooser
  pages longer rosters so every admitted pane remains reachable.
- Added accessible maximize and resize controls across Office Inspector windows,
  focus-based window stacking, and Close all terminal windows in Arrange and
  Actions. Close all preserves Herdr tabs and sessions; Spaces keeps each
  workspace suspended until explicit tab selection or arrangement. Graph can
  rotate left or right in quarter turns while keeping labels upright. Floating
  Inspectors no longer stop at five. Grid and Rows scroll vertically, while
  Columns scroll horizontally, keeping large window sets usable with nearby
  terminal views mounted. Cascade repeats its overlapping pattern in scrollable
  stages when another offset would make windows too small. Open all terminal
  windows in Arrange and Actions presents every available terminal tab on the
  selected host. Arranged Inspectors have prominent scroll controls at fixed
  stage edges, and switching layouts keeps windows visible; scrolled windows
  stay clipped inside the stage.
  [Herdr World PR #123](https://github.com/IvoryHeart/herdr-world/pull/123)
- Added an Arrange graph control beside Fit in Graph view. Arrange spreads visible
  nodes into a readable hierarchy, wraps multiple hosts, and recenters the camera
  after manual pan while preserving zoom when possible. Arranged positions stay
  fixed through graph revisits and topology updates, and nodes remain draggable.
  Fit remains a separate viewport action; both controls are visible whenever the
  Graph canvas is shown at narrower desktop widths.
  [Herdr World PR #116](https://github.com/IvoryHeart/herdr-world/pull/116)
- Added shared tab-bar arrangements for existing Spaces tabs and open visual
  Inspectors: Single, Cascade, Columns, Rows, Grid, and Restore positions. Split
  panes remain inside one tab window, docked and Tree inline Inspectors can join
  an arrangement, Cascade uses the default floating-window size, and Columns and
  Rows shrink evenly for additional windows while keeping controls usable. Layouts
  that cannot fit explain their size limits. The desktop layout button sits at
  the tab bar's right edge and mobile places it in the ellipsis-expanded controls.
  The same placements are available through the original shell Actions command
  menu in every view; keyboard shortcuts can be assigned in preferences and
  are unassigned by default. Compact visual views keep desktop placements
  across arrangement and resize input for return to desktop, and tiled Inspector
  headers keep their controls reachable.
  [Herdr World PR #111](https://github.com/IvoryHeart/herdr-world/pull/111)
- Added connection- and generation-qualified Actions to Office, Tree and Graph.
  Actions capture the visible selected entity, reopen its existing Inspector
  resources or focus it before entering Spaces, and reject retired selections
  without using hidden Spaces focus. They provide no terminal injection, task
  assignment or agent lifecycle controls.
  [Herdr World PR #108](https://github.com/IvoryHeart/herdr-world/pull/108)
- Added `herdr-world agent-checkout` and a read-only Agent checkout Inspector
  scope. Harnesses report a bounded, session-fingerprinted checkout once; World
  reads its branch and changed files on the same qualified connection, offers an
  explicit Workspace changes scope, and labels unverified links as Reported PR.
  Reports have no TTL, renewal hook, Clear command, or agent-path Git mutations.
  [Herdr World PR #107](https://github.com/IvoryHeart/herdr-world/pull/107)
- Added a bounded service-memory watchlist for exact qualified agent and terminal
  panes. Office, Tree and Graph share Pin/Unpin updates across browser windows;
  watched topology is reserved within World observation bounds and unavailable
  records never enable operational actions.
  [Herdr World PR #106](https://github.com/IvoryHeart/herdr-world/pull/106)
- Added short, expiring task summaries for the active agent session. A harness
  can publish a summary without starting the World service, and World hides it
  when the session changes.
  [Herdr World PR #105](https://github.com/IvoryHeart/herdr-world/pull/105)
- Added Herdr semantic task notifications, plugin popup panes, terminal font
  sizing independent of interface scale, and File Explorer path drag into terminals
  from the Roamgate source merge.
  [Herdr World PR #103](https://github.com/IvoryHeart/herdr-world/pull/103)
- Added in-app setup for local and OpenSSH Herdr connections, with clear retry
  and failure states in one World application.
  [Herdr World PR #93](https://github.com/IvoryHeart/herdr-world/pull/93)
- Added a view of several connected Herdr hosts while keeping actions scoped to
  the selected host and unavailable hosts read-only.
  [Herdr World PR #93](https://github.com/IvoryHeart/herdr-world/pull/93)
- Added Office, Tree, Graph, and Spaces with shared navigation to terminals,
  Files, Changes, and Agent History.
  [Herdr World PR #93](https://github.com/IvoryHeart/herdr-world/pull/93)
- Added optional Office Economy metrics with in-app configuration and a clear
  provider status; core views and terminals work without them.
  [Herdr World PR #93](https://github.com/IvoryHeart/herdr-world/pull/93)
- Added standalone archives, an installer, service management, and a Herdr
  plugin for Linux, macOS, and Windows.
  [Herdr World PR #93](https://github.com/IvoryHeart/herdr-world/pull/93)

### Changed

- Improved file links in Windows terminals and recognition of wrapped links with
  Herdr 0.9.1 through the Roamgate v0.7.11 update.
- Kept the selected host responsive when another host is slow or unavailable.
  Delayed results can refresh its view later, while stale information cannot
  enable actions.
  [PR #104](https://github.com/IvoryHeart/herdr-world/pull/104)
- Updated file diffs, worktree navigation, and notification behavior from
  Roamgate v0.7.10 while retaining World's separate Herdr connections.
  [Herdr World PR #103](https://github.com/IvoryHeart/herdr-world/pull/103)
- Updated sign-in, session handling, terminal transport, notifications, file
  previews, and diff navigation from Roamgate v0.7.9.
  [Herdr World PR #97](https://github.com/IvoryHeart/herdr-world/pull/97)
- Rebuilt the application on the Roamgate foundation while keeping Herdr as the
  separately installed runtime.
  [Herdr World PR #93](https://github.com/IvoryHeart/herdr-world/pull/93)
- Restored the retained Pixi Office as the primary World surface and placed the
  machine selector, Office/Spaces/Tree/Graph selector, selected-host/runtime
  summary, Actions and Menu in that order in the existing application top bar,
  removed the separate Visual Control Plane header, and retained the Spaces
  workspace navigator, focused tabs and annotations as the common frame around
  every view instead of duplicating Graph navigation. The shared workspace
  navigator can now be hidden and restored from its stage-edge controls; Zen
  mode removes it from the stage layout and reveals it as an overlay from a thin
  left-edge target, parallel to the top bar.
  [Herdr World PR #93](https://github.com/IvoryHeart/herdr-world/pull/93)
- Unified selected-agent identity with the shared Inspector in Office, Tree,
  Graph and Spaces; placed Terminal first and made it the default for each new
  terminal-capable selection, with one docked and up to five independently
  movable/resizable full Inspectors that retain their own tabs and resources.
  Office now defaults new installations to separate cascaded floating Inspectors,
  persists a user's docked or floating choice in the common Menu, and keeps room
  alignment, long-title and observability settings there instead of reserving
  Office or Zen scene space. Tree now expands the exact selected leaf as its inline
  Inspector and transfers the complete conversation through Dock out and Dock in.
  Explicit docking actions remain available without rearranging existing
  conversations.
  [Herdr World PR #93](https://github.com/IvoryHeart/herdr-world/pull/93)
- Made the release version consistent in the application, archives, plugin,
  and update information so an installed build is easy to identify.
  [Herdr World PR #93](https://github.com/IvoryHeart/herdr-world/pull/93)
- Kept qualified multi-host observation in the service and browser store while
  making Office, Tree, Graph, their counts, and search show only the browser's
  selected operational host. Search now occupies one shared top-bar control slot,
  with Graph Fit and zoom beside it instead of a duplicate stage header.
  [Herdr World PR #93](https://github.com/IvoryHeart/herdr-world/pull/93)

### Fixed

- Release candidates now check for newer candidates in their own version line,
  while package-managed installations avoid in-app binary replacement.

- macOS service installation now reports an occupied port instead of claiming
  success while the new World service repeatedly fails to start.

- Plugin actions and panel now launch from the Herdr server without requiring Bun
  on its `PATH`; Bun is needed only to install or build the plugin.

- An occupied World listener now explains how to keep the existing process and
  choose a persistent alternate port during an upgrade.

- Kept a partly clipped Inspector stationary when pointer focus raises it during
  Columns arrangement, while keyboard focus still scrolls it into view.
- Opened terminal file links in the originating Office, Tree or Graph Inspector's Files tab,
  focused the exact selected pane when activating a visual terminal window, and opened a newly
  created Office desk's terminal as soon as its pane was admitted.
- Kept a dragged or resized Inspector from moving focus to its Terminal input
  and scrolling a partly clipped arranged window into view.
- Kept browser-local Office creation ready without first visiting Spaces or
  opening an Inspector, unified seat, room and tab-strip availability feedback,
  and preserved the prior Inspector while bounded exact focus reports failures.
  [Herdr World PR #114](https://github.com/IvoryHeart/herdr-world/pull/114)
- Kept open floating Inspectors visible through failed, stale or bounded World
  observations and through focused tab lists fetched before a new Inspector opens.
  [Herdr World PR #111](https://github.com/IvoryHeart/herdr-world/pull/111)
- Reconciled Android terminal textarea replacements as tail edits so mobile
  autocorrection, deletion and revised text no longer resend accumulated input
  or lose corrections.
  [Herdr World PR #96](https://github.com/IvoryHeart/herdr-world/pull/96)
- Kept Inspector windows responsive while docking, swapping, or changing agents,
  and removed duplicate controls that obscured the selected agent.
  [Herdr World PR #93](https://github.com/IvoryHeart/herdr-world/pull/93)
- Made host navigation and tab selection reopen the matching Inspector without
  switching to the wrong conversation or unexpectedly moving a docked window.
  Office room and seat controls now become available when the scene is ready.
  [Herdr World PR #93](https://github.com/IvoryHeart/herdr-world/pull/93)
- Preserved live terminal and resource tabs while moving between Office, Tree,
  Graph, and Spaces. Floating Inspectors remain movable and resizable on desktop
  and touch devices; compact views keep their resource controls visible.
  [Herdr World PR #93](https://github.com/IvoryHeart/herdr-world/pull/93)
- Kept important agents visible in dense hosts and reported when view limits
  hide other agents. Slow observations no longer block the selected host's view.
  [Herdr World PR #93](https://github.com/IvoryHeart/herdr-world/pull/93)
- Closed an Inspector when its terminal was retired and kept Office room and
  seat controls visible during temporary connection delays.
  [Herdr World PR #93](https://github.com/IvoryHeart/herdr-world/pull/93)
- Restricted privileged browser traffic to the World service, kept disconnected
  hosts read-only, and displayed the release version in the application.
  [Herdr World PR #93](https://github.com/IvoryHeart/herdr-world/pull/93)

### Removed

- Removed browser-to-bridge federation, remote World installations and the former
  Host, Origin and cross-origin CSP configuration workflow.
  [Herdr World PR #93](https://github.com/IvoryHeart/herdr-world/pull/93)
- Removed the Rust bridge, vendored Herdr compatibility crate, native Capacitor
  Android build and inherited legacy service/preference migration paths.
  [Herdr World PR #93](https://github.com/IvoryHeart/herdr-world/pull/93)

## [0.1.1] - 2026-09-01

> **Herdr Web baseline:** Derived from v0.5.0 plus the JetBrains Mono Nerd Font fallback merged in upstream PR #74 at
> [`4384c884`](https://github.com/kcosr/herdr-web/commit/4384c884da418ea3f3fb75954da5347b2e12f063).

### Added

- Added an accessible live Graph theme with bounded project/space and attached-terminal topology,
  detected agent or empty-shell identity, stable force layout, search, collapse, pan/zoom/fit
  controls, semantic navigation, connected live terminal overlays, and explicit Open-in-Spaces
  handoff.
  [Herdr World PR #73](https://github.com/IvoryHeart/herdr-world/pull/73)

### Changed

- Made Office the default `/` experience, moved Spaces to `/spaces`, retained `/world` as a
  compatibility alias, replaced the Office tab with an Office/Graph World theme selector, made a
  settled fitted camera the Graph default while retaining explicit manual camera adjustments, and
  unified the initial Graph and Office terminal window footprint. Expanded the README and project
  site with privacy-safe Graph showcase captures and an accessible, reduced-motion-aware product
  carousel.
  [Herdr World PR #73](https://github.com/IvoryHeart/herdr-world/pull/73)

### Fixed

- Kept World terminal windows resizable and attached to the same live session across Office/Graph
  theme changes, retained a perceptible Graph node connector in desktop and compact layouts,
  including while its space is collapsed, prioritized detected agents at Graph presentation
  bounds, exposed complete terminal state and touch-sized bounded zoom controls accessibly,
  distinguished connecting and degraded retained snapshots from offline hosts, kept movable spaces
  clear of pinned nodes, composed compact theme navigation into one traversable history entry,
  bounded Graph projection preprocessing, skipped inactive Graph work so rapid runtime refreshes
  do not stall Office, and bounded terminal canvas refits and preference writes during rapid window
  resizing so neither World theme can saturate the browser tab.
  [Herdr World PR #73](https://github.com/IvoryHeart/herdr-world/pull/73)

## [0.1.0] - 2026-08-31

> **Herdr Web baseline:** Derived from v0.5.0 plus the JetBrains Mono Nerd Font fallback merged in upstream PR #74 at
> [`4384c884`](https://github.com/kcosr/herdr-web/commit/4384c884da418ea3f3fb75954da5347b2e12f063).

### Added

- Added `herdr-world task-summary` for agent harnesses to publish or clear bounded, expiring,
  session-qualified Office summaries through Herdr's existing pane-metadata contract.
  [Herdr World PR #61](https://github.com/IvoryHeart/herdr-world/pull/61)
- Added 48 CSS-pixel semantic Office targets and a compact Agents, Rooms, and Desks chooser so
  mobile users can select exact scene identities without relying on small pixel-art hit areas.
  [Herdr World PR #61](https://github.com/IvoryHeart/herdr-world/pull/61)
- Added a bundled JetBrainsMono Nerd Font Mono fallback for special terminal and LLM output glyphs
  on devices without an accessible Nerd Font.
  [PR #74](https://github.com/kcosr/herdr-web/pull/74), contributed by
  [Craig P. Motlin (@motlin)](https://github.com/motlin).
  [Herdr World PR #60](https://github.com/IvoryHeart/herdr-world/pull/60)

### Changed

- Made release preparation a reviewed pull-request change, correlated each World release with its
  exact Herdr Web baseline instead of duplicating the upstream changelog, and restricted the
  post-merge release command to verifying exact `main` and creating the immutable release tag.
  [Herdr World PR #63](https://github.com/IvoryHeart/herdr-world/pull/63)
- Replaced the reference-heavy README with a concise user guide covering installation, essential
  advanced usage, contribution and support paths, licensing, acknowledgements, and Pixel Office
  previews for desktop and mobile.
  [Herdr World PR #59](https://github.com/IvoryHeart/herdr-world/pull/59)

### Fixed

- Kept stable README and project-site installation instructions on the npm `latest` and Homebrew
  stable channels, removed release-candidate-only download labels, and made Pages validation aware
  of the selected release channel. Release preparation also keeps the changelog preamble outside
  the fresh empty `Unreleased` section so tag validation sees the intended release boundary.
  [Herdr World PR #64](https://github.com/IvoryHeart/herdr-world/pull/64)
- Stopped Office anchor updates from recursively rebuilding the Pixi scene while idle or resizing,
  keeping the interface responsive without increasing terminal resize traffic.
  [Herdr World PR #62](https://github.com/IvoryHeart/herdr-world/pull/62)
- Released scene-owned Pixi graphics contexts and text styles after each Office redraw so
  long-running sessions do not retain every discarded scene until the tab crashes.
  [Herdr World PR #62](https://github.com/IvoryHeart/herdr-world/pull/62)
- Preserved external Office focus across terminal connection retries so a late
  terminal autofocus cannot consume Escape instead of closing the topmost
  conversation window.
  [Issue #5](https://github.com/IvoryHeart/herdr-world/issues/5),
  [Herdr World PR #61](https://github.com/IvoryHeart/herdr-world/pull/61)

## [0.1.0-rc.15] - 2026-08-30

> **Herdr Web baseline:** Derived from v0.5.0 plus its next-development marker at
> [`e67537b6`](https://github.com/kcosr/herdr-web/commit/e67537b6bdd99fe489584252ba2f84ea070a3193).

### Changed

- Made release publication fail closed behind the exact unpublished npm payload's full Herdr plugin
  lifecycle and the generated Homebrew Formula lifecycle on Linux x86-64, macOS ARM64, and macOS
  x86-64. The explicit distribution preflight now exercises those same gates before any tag is cut.
  [Herdr World PR #57](https://github.com/IvoryHeart/herdr-world/pull/57)

### Fixed

- Kept release-smoke Herdr sockets below the macOS Unix-domain socket path limit instead of nesting
  them under the runner's long temporary directory.
  [Herdr World PR #57](https://github.com/IvoryHeart/herdr-world/pull/57)

## [0.1.0-rc.14] - 2026-08-30

> **Herdr Web baseline:** Derived from v0.5.0 plus its next-development marker at
> [`e67537b6`](https://github.com/kcosr/herdr-web/commit/e67537b6bdd99fe489584252ba2f84ea070a3193).

### Fixed

- Fixed macOS launchd startup to rely on the plist's `RunAtLoad` behavior, include the failing
  supervisor command in diagnostics, and safely unload a partially bootstrapped service after
  startup failure while retaining recovery state when cleanup cannot be verified.

## [0.1.0-rc.13] - 2026-08-29

> **Herdr Web baseline:** Derived from v0.5.0 plus its next-development marker at
> [`e67537b6`](https://github.com/kcosr/herdr-web/commit/e67537b6bdd99fe489584252ba2f84ea070a3193).

### Fixed

- Synchronized the Herdr plugin release smoke with asynchronous startup-hook completion on macOS.
  [Herdr World PR #55](https://github.com/IvoryHeart/herdr-world/pull/55)

## [0.1.0-rc.12] - 2026-08-29

> **Herdr Web baseline:** Derived from v0.5.0 plus its next-development marker at
> [`e67537b6`](https://github.com/kcosr/herdr-web/commit/e67537b6bdd99fe489584252ba2f84ea070a3193).

### Fixed

- Fixed the Herdr plugin doctor check to compare the active Node.js executable with the service record.
  [Herdr World PR #53](https://github.com/IvoryHeart/herdr-world/pull/53)

## [0.1.0-rc.11] - 2026-08-29

> **Herdr Web baseline:** Derived from v0.5.0 plus its next-development marker at
> [`e67537b6`](https://github.com/kcosr/herdr-web/commit/e67537b6bdd99fe489584252ba2f84ea070a3193).

### Fixed

- Made the Herdr plugin release smoke deterministic across asynchronous startup-hook execution.

## [0.1.0-rc.10] - 2026-08-29

> **Herdr Web baseline:** Derived from v0.5.0 plus its next-development marker at
> [`e67537b6`](https://github.com/kcosr/herdr-web/commit/e67537b6bdd99fe489584252ba2f84ea070a3193).

### Fixed

- Accepted GitHub's squash-merge suffix on protected release commit subjects so the release
  provenance gate matches the repository's PR merge strategy.
  [Herdr World PR #47](https://github.com/IvoryHeart/herdr-world/pull/47)

## [0.1.0-rc.9] - 2026-08-29

> **Herdr Web baseline:** Derived from v0.5.0 plus its next-development marker at
> [`e67537b6`](https://github.com/kcosr/herdr-web/commit/e67537b6bdd99fe489584252ba2f84ea070a3193).

### Added

- Added a Herdr-native startup hook that starts the plugin bridge on the next Herdr server restore,
  with documented install, crash-restart, and port-conflict behavior.
  [Herdr World PR #41](https://github.com/IvoryHeart/herdr-world/pull/41)

### Changed

- Updated the project site with tabbed npm, Homebrew, and Herdr plugin installation paths plus a
  concise CLI quick reference.
  [Herdr World PR #42](https://github.com/IvoryHeart/herdr-world/pull/42)
- Kept the primary install tabs to the two commands users need and moved archive and lifecycle
  commands into a collapsed advanced CLI section.
  [Herdr World PR #43](https://github.com/IvoryHeart/herdr-world/pull/43)
- Split the installation card into npm, Homebrew, Herdr plugin, and CLI archive tabs, with
  method-specific advanced instructions and preview/stable channel guidance.
  [Herdr World PR #44](https://github.com/IvoryHeart/herdr-world/pull/44)
- Renamed the user-facing archive tab to `CLI` while keeping archive details in the CLI panel.
  [Herdr World PR #45](https://github.com/IvoryHeart/herdr-world/pull/45)

## [0.1.0-rc.8] - 2026-08-29

> **Herdr Web baseline:** Derived from v0.5.0 plus its next-development marker at
> [`e67537b6`](https://github.com/kcosr/herdr-web/commit/e67537b6bdd99fe489584252ba2f84ea070a3193).

### Fixed

- Fixed RC npm publication to pass the downloaded package tarball as an explicit filesystem path.
  [Herdr World PR #39](https://github.com/IvoryHeart/herdr-world/pull/39); release correction:
  [Herdr World PR #40](https://github.com/IvoryHeart/herdr-world/pull/40)

## [0.1.0-rc.6] - 2026-08-29

> **Herdr Web baseline:** Derived from v0.5.0 plus its next-development marker at
> [`e67537b6`](https://github.com/kcosr/herdr-web/commit/e67537b6bdd99fe489584252ba2f84ea070a3193).

### Added

- Added the Herdr World plugin manifest and lifecycle controller. Herdr can install the exact
  release-matched npm payload privately, supervise one loopback bridge per session, and expose
  start/stop/restart/status/open/doctor actions without changing the standalone npm, Homebrew,
  desktop, or Android distributions.
  [Herdr World PR #36](https://github.com/IvoryHeart/herdr-world/pull/36)

### Fixed

- Allowed npm release publication to wait for publish-time malware scanning before verifying the
  immutable version, integrity, and channel pointer.
  [Herdr World PR #34](https://github.com/IvoryHeart/herdr-world/pull/34)

## [0.1.0-rc.5] - 2026-08-29

> **Herdr Web baseline:** Derived from v0.5.0 plus its next-development marker at
> [`e67537b6`](https://github.com/kcosr/herdr-web/commit/e67537b6bdd99fe489584252ba2f84ea070a3193).

### Fixed

- Let Homebrew derive the package version from immutable release URLs, avoiding a redundant
  explicit version rejected by current Formula audit while preserving release-state safeguards.
  [Herdr World PR #33](https://github.com/IvoryHeart/herdr-world/pull/33)

## [0.1.0-rc.4] - 2026-08-29

> **Herdr Web baseline:** Derived from v0.5.0 plus its next-development marker at
> [`e67537b6`](https://github.com/kcosr/herdr-web/commit/e67537b6bdd99fe489584252ba2f84ea070a3193).

### Fixed

- Allowed the first Homebrew release channel to complete Formula audit and lifecycle validation
  before its declared sibling channel exists in a new tap, with manual runs installing the exact
  native artifacts locally instead of expecting a synthetic GitHub Release URL to exist.
  [Herdr World PR #32](https://github.com/IvoryHeart/herdr-world/pull/32)

## [0.1.0-rc.3] - 2026-08-29

> **Herdr Web baseline:** Derived from v0.5.0 plus its next-development marker at
> [`e67537b6`](https://github.com/kcosr/herdr-web/commit/e67537b6bdd99fe489584252ba2f84ea070a3193).

### Fixed

- Updated Homebrew release validation for current name-based audit and trusted-tap requirements.
  [Herdr World PR #31](https://github.com/IvoryHeart/herdr-world/pull/31)

## [0.1.0-rc.2] - 2026-08-29

> **Herdr Web baseline:** Derived from v0.5.0 plus its next-development marker at
> [`e67537b6`](https://github.com/kcosr/herdr-web/commit/e67537b6bdd99fe489584252ba2f84ea070a3193).

### Added

- Added one protected release workflow that assembles exact native artifacts for GitHub, npm, and
  Homebrew distribution, with platform-aware npm bridge selection and stable/RC Homebrew channels.
  [Herdr World PR #29](https://github.com/IvoryHeart/herdr-world/pull/29)
- Added a desktop `install` / `herdr-world-installer` entrypoint that installs the complete
  versioned World bundle for the current user, exposes the `herdr-world` command, and then hands off
  to the consent-based Herdr dependency setup.
  [Herdr World PR #22](https://github.com/IvoryHeart/herdr-world/pull/22)

### Fixed

- Bounded terminal resize traffic during rapid pane and Office conversation resizing, preventing
  resize/output feedback from stalling the page while retaining the latest terminal dimensions.
  [Herdr World PR #23](https://github.com/IvoryHeart/herdr-world/pull/23)
- Treat stale default Herdr sockets as stopped instead of asking to stop a nonexistent daemon, wait
  for an actually compatible server after startup, and print the World URL before the foreground
  bridge begins serving.
  [Herdr World PR #22](https://github.com/IvoryHeart/herdr-world/pull/22)

## [0.1.0-rc.1] - 2026-08-26

> **Herdr Web baseline:** Derived from v0.5.0 plus its next-development marker at
> [`e67537b6`](https://github.com/kcosr/herdr-web/commit/e67537b6bdd99fe489584252ba2f84ea070a3193).

### Added

- Added automated, native Linux x86-64 and unsigned macOS ARM64/x86-64 release builds with archive,
  checksum, architecture, legal-content, launcher, and two-daemon stock Herdr v0.8.2 validation.
  [Herdr World PR #16](https://github.com/IvoryHeart/herdr-world/pull/16)
- Added deterministic production npm/Cargo licence inventories, exact runtime
  closure checks, and release/WebView assembly of the resulting notices.
  [Herdr World PR #9](https://github.com/IvoryHeart/herdr-world/pull/9)
- Added focused contribution guidance and a private vulnerability-reporting
  policy for the public Herdr World repository.
  [Herdr World PR #8](https://github.com/IvoryHeart/herdr-world/pull/8)
- Added Spec 015 work unit 2's focused Herdr Web v0.4.2/v0.4.3 replay: a supervised loopback
  `npm run dev` workflow with child-process tests, and an opt-in bounded terminal screen-reader
  text mirror. The replay preserves downstream World and multi-bridge behavior; Web v0.4.2/v0.4.3
  development/IME/focus/accessibility details are covered by this work unit's focused commits.
- Added `npm run dev` with a supervised loopback bridge/Vite workflow, bounded
  bridge readiness checks, clean child-process shutdown, and `test:dev`
  coverage for startup and signal/error paths. [Upstream PR #57](https://github.com/kcosr/herdr-web/pull/57),
  based on [PR #51](https://github.com/kcosr/herdr-web/pull/51) by Hopkins
  ([@LosEcher](https://github.com/LosEcher)).
- Added Spec 015 work unit 1 compatibility for Herdr `v0.8.2` and exact terminal protocol `20`,
  including the refreshed bridge wire/API slice, frozen protocol fixtures, bounded admission
  diagnostics, safe direct-graphics exclusions, and terminal-bell handling. Web v0.4.2/v0.4.3
  replay followed as a separate focused change.
- Declared the existing Herdr SVG logo as the browser favicon, synchronized
  from the audited Herdr Web upstream head `9897522`. Contributed by
  [Craig P. Motlin (@motlin)](https://github.com/motlin) in
  [PR #56](https://github.com/kcosr/herdr-web/pull/56).
- Added a bounded Office productivity slice: browser-local restoration of Office window geometry,
  ordering, and scroll position; responsive room sizing; persistent selected-agent callouts for
  optional harness task summaries; and direct-federation Enable all / Disable all bridge controls.
- Added animation-frame terminal refits during Office window resizing to remove the extra inner
  canvas catch-up delay.
- Added an isolated Office settings surface for an optional Prometheus URL,
  with bridge-owned live configuration, per-bridge browser persistence, and
  clear provider health feedback. The generic Herdr Web settings remain the
  only integration entry point so the Office slice can be removed for an
  upstream contribution.
- Added short-lived Office terminal restoration across browser refreshes by
  persisting only qualified pane descriptors and revalidating them against an
  admitted snapshot.
- Restored the graphical Agent Bar as a separate room beside the CEO Office,
  including the Party board, single counter, and compact full-size agent
  sprites, while retaining a semantic keyboard and screen-reader overlay.
  Office room create, rename, and close actions remain capability-gated against
  Herdr workspace lifecycle commands.
- Added a documented `npm run dev:local` workflow that checks the Herdr socket,
  reuses or starts the bridge, and launches the web client with the correct
  development proxy.
- Added exact double-click shortcuts for current Pixel Office rooms and agents across the canvas
  and semantic roster. Direct double-click works without prior selection and reuses the guarded
  Spaces handoff while retaining single-click inspection and accessible inspector controls.
- Added an integrated Herdr World primary view with a deterministic Pixel Office projection of
  shared federated snapshots, live host coverage and filters, a qualified roster and inspector,
  bounded overflow and stale-host handling, responsive and accessible fallbacks, and exact
  revalidated `Open in Spaces` handoff without reload or reconnection.
- Added the federated client base: explicit app-shell and internal-surface seams,
  persistent host profiles, host-qualified runtime and terminal identities, direct multi-bridge
  browser federation, isolated compatibility/failure states, strict non-loopback admission policy,
  and browser/security/independence acceptance gates.

### Changed

- Made the desktop launcher detect a missing default Herdr session and offer an explicit,
  consent-based path to install Herdr from its official installer and start it in a user-selected
  workspace. Non-interactive, custom-session, and custom-socket launches remain fail-safe.
  [Herdr World PR #14](https://github.com/IvoryHeart/herdr-world/pull/14)
- Added a direct, checksum-verified desktop release quick start, an explicit public-platform matrix,
  a minimalist Pixel Office-themed GitHub Pages site, and launch-ready social artwork for the
  Herdr World public preview.
  [Herdr World PR #11](https://github.com/IvoryHeart/herdr-world/pull/11)
- Made the single release command update public README/Pages version references before tagging, so
  desktop assets and the project site publish from the same release operation.
  [Herdr World PR #16](https://github.com/IvoryHeart/herdr-world/pull/16)
- Completed the Herdr World product identity across the visible shell, Android
  application ID (`dev.herdr.world`), and desktop `herdr-world-*` release
  artifacts. Release tarballs now carry the project license, explicit
  third-party notices, retained license texts, upstream record, and source/asset
  provenance. Internal Cargo target and browser-state names remain unchanged for
  upstream comparison and existing-user compatibility.
  [Herdr World PR #7](https://github.com/IvoryHeart/herdr-world/pull/7)
- Established `IvoryHeart/herdr-world` as the independent downstream monorepo,
  renamed the app/package identity to Herdr World, and replaced the overlapping
  Specs 004/010/011 with one practical independence and upstream-sync contract.
- Reconciled the working protocol-20 World baseline with Herdr Web v0.5.0,
  adopting its missing mobile cursor, wrapped-URL copy, negotiated gzip output,
  and Attention-sort recency behavior while retaining World-specific behavior.
  Git records the upstream merge; `UPSTREAM.md` keeps only the current sync point.
  [Herdr World PR #1](https://github.com/IvoryHeart/herdr-world/pull/1)
- Replayed desktop IME composition cancellation/fallback handling and dialog/menu focus restoration
  across Spaces, Office, bridge settings, launchers, notes, and terminal overlays.
- Static bridge entrypoints and public files explicitly revalidate while
  successful content-hashed Vite assets use immutable caching; missing and
  error responses are not marked cacheable. [Upstream PR #57](https://github.com/kcosr/herdr-web/pull/57),
  based on [PR #51](https://github.com/kcosr/herdr-web/pull/51) by Hopkins
  ([@LosEcher](https://github.com/LosEcher)).

- Removed the persistent Office notice/status strip to return its vertical
  space to the canvas; provider details remain available through Office
  settings and the existing CEO boards/sidebar.
- Positioned the graphical Agent Bar beside the CEO Office with a dedicated
  pixel-road separator. CEO furniture and agent sprites remain at their native
  scale; only inter-block spacing and bar spacing are compacted. Room lifecycle
  actions remain disabled when the selected host does not advertise the
  required Herdr commands.
- Made the Office canvas follow the available viewport width and changed room
  placement from a fixed two-column cluster to an elastic full-width grid.
  Moved room rename/close controls into room title bars, moved room creation to
  an in-scene `+`, and removed the global `New seat` control in favour of the
  room-local desk actions.
- Distributed CEO-room boards and reception furniture across the available CEO
  area, expanded the desktop Agent Bar to 560px when space permits, and kept
  furniture spacing stable for rooms in a partial final row.
- Matched the Agent Bar Party count to the rendered bar occupancy, packed the
  first agent row against the counter, added drinks to the counter, and kept a
  disabled `+ / ROOM FULL` affordance visible after the eighth desk.
- Changed room placement to sequential natural-width row packing: each row fits
  as many 2–8-seat room templates as it can, later rows are not constrained by
  a wide room above them, and all room gaps remain snug and consistent.
- Added a persisted Office layout preference for left, center, or right room-row
  alignment, with left alignment as the default; CEO Office and Agent Bar placement
  remain dedicated and unaffected.
- Added pixel-road separators between responsive room rows and columns, nudged
  reception tables inward at the CEO boundary, and gave each visible Agent Bar
  agent an aligned glass alongside a rear shelf of drinks.
- Refined the Agent Bar composition by raising the counter and visible agents,
  keeping their glasses on the counter, and moving the bottle row into the
  lower edge of the room.
- Documented Office settings verification and tracked the usable-but-not-yet
  smooth terminal refit during conversation-window resizing as SUG-028.
- Kept the delivered Herdr sidebar shared across Spaces and Office, moved live admitted-state
  coverage onto a CEO-room blackboard, opened the CEO/reception composition for future plugin
  boards, shifted room furniture down within the existing wall clearance, and refreshed the Agent
  Bar with a warm Claw-Empire-inspired bar setting using the existing character art. The board now
  uses a legible three-column/two-row metric grid with a compact single-dot state cue, and the
  Agent Bar now packs full-size agents around one counter.
- Remodeled Pixel Office around qualified Herdr topology: tabs are desks; `working` and `unknown`
  agents work or stand in their exact workspace; `blocked` agents wait at horizontal host reception
  conference tables; and `idle` and `done` agents move to the shared Agent Bar. The reception floor
  retains one uncrowned user/CEO, reserves unused width for future displays, and gives CEO,
  reception, occupied, and empty desks visible chairs.
- Established one persistent Herdr client frame and federated runtime above the `Spaces | World`
  view boundary. `/world` is addressable browser state inside that frame, while Spaces retains its
  delivered sidebar, terminal, split, Notes, and operational behavior.
- Mobile terminals now use a static visible cursor instead of a blinking cursor, reducing continuous
  canvas redraw work on resource-constrained devices. Desktop cursors continue to blink.
  [PR #60](https://github.com/kcosr/herdr-web/pull/60)
- Terminal output now negotiates gzip compression between matching web apps and bridges, while
  remaining compatible with older versions and keeping incompressible updates raw.
  [PR #59](https://github.com/kcosr/herdr-web/pull/59)
- Changed the Attention agent sort to break ties within an attention band by the most recent agent
  status change, matching Herdr's Priority agent panel, and kept the existing bridge, Space, and tab
  order as the fallback for agents with no recorded transition.

### Fixed

- Kept the official Herdr installer's stdout diagnostics out of the launcher's resolved executable
  path, allowing guided macOS installation to stop an incompatible daemon and continue startup.
  [Herdr World PR #21](https://github.com/IvoryHeart/herdr-world/pull/21)
- Added a guarded same-tag prerelease reissue mode for correcting an unannounced candidate without
  inventing another release-candidate number. It retains all normal remote, tag, release, and test
  safety checks and cannot replace a stable release.
  [Herdr World PR #20](https://github.com/IvoryHeart/herdr-world/pull/20)
- Fixed guided desktop setup bypassing an incompatible detached Herdr server merely because its
  socket still existed. Interactive launches now offer to install/update Herdr, explicitly warn and
  ask before stopping the old server, then start the compatible server in the selected workspace.
  [Herdr World PR #19](https://github.com/IvoryHeart/herdr-world/pull/19)
- Fixed the packaged launcher failing with `bridge_args[@]: unbound variable` when invoked without
  bridge arguments under the Bash 3.2 version shipped by macOS, and added a native packaged-launcher
  regression check. [Herdr World PR #18](https://github.com/IvoryHeart/herdr-world/pull/18)
- Made release aggregation accept the equivalent macOS Mach-O architecture descriptions emitted
  by macOS and Linux `file`, while still requiring the expected executable format and CPU.
  [Herdr World PR #17](https://github.com/IvoryHeart/herdr-world/pull/17)
- Made the release helper mark SemVer prerelease tags as GitHub prereleases automatically while
  leaving stable versions unchanged.
  [Herdr World PR #15](https://github.com/IvoryHeart/herdr-world/pull/15)
- Made release creation fail closed unless both `origin` URLs and the explicit GitHub CLI target
  resolve to `IvoryHeart/herdr-world`, preventing a checkout's default upstream from receiving a
  Herdr World release. [Herdr World PR #10](https://github.com/IvoryHeart/herdr-world/pull/10)
- Fixed icons rendering slightly off-center in square icon buttons by resetting
  browser-default button padding and removing the compensating filter-icon transform.
  Contributed by [Philippe SEGATORI (@tigitz)](https://github.com/tigitz) in
  [PR #55](https://github.com/kcosr/herdr-web/pull/55).
- Fixed the Pixel Office Economy board overflowing long Anthropic model names into the token
  column by displaying the model family and version only, for example `Haiku 4.5`.
- Fixed saved Office observability settings being applied after the first data refresh by waiting
  for configuration synchronization and the provider's initial Prometheus query.

- Fixed Office room roads being visually swallowed by room borders by widening
  the packed room gap to the road width, and corrected vertical-road lane marks
  to run vertically while horizontal-road marks remain horizontal.
- Increased the vertical gap between room rows so row headings no longer cover
  the horizontal road separator.
- Fixed development-mode Office renderer cleanup so an older asynchronous Pixi
  initialization cannot remove the active canvas created by a newer initialization.
- Mobile terminal copies now remove canvas row gaps that split HTTP(S) links, including indented
  alphanumeric continuations when terminal edge metadata is unavailable, while preserving ordinary
  line breaks.
  [PR #61](https://github.com/kcosr/herdr-web/pull/61)
