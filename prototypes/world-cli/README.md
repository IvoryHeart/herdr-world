# World CLI prototype (throwaway)

A runnable try-out of the unified CLI design in PR #1891
(`openspec/changes/world-unified-cli/design.md`, steps 1 and 2). It uses
made-up data only (`data.ts`) and never talks to World, Herdr, the network or
any file. It is not product code: do not import it, and delete it once the
design settles.

## How to try

From a checkout of this branch:

```sh
export PATH="$PWD/prototypes/world-cli:$PATH"
source <(hwp completion bash)      # or: source <(hwp completion zsh)
hwp help
hwp ls agents
hwp agent read agent:builder       # refused: two builders, lists both
hwp agent read agent:builder@mac --lines 3
hwp ask --to agent:builder@mac "Is the rebase safe?" --wait
hwp ask --help
hwp help ask --owner-only
hwp task-summary "Checking the login fix"   # old name: notice, then step 2 word
hwp ls agents | cat                # piped: JSON
HWP_SCENARIO=mac-offline hwp ls agents
```

`hwp` is `bun prototypes/world-cli/cli.ts`. Every reply ends with its exit
code in `$?`. `hwp help prototype` lists the switches:

- `HWP_SCENARIO=mac-offline`: host mac is not observed, so listings are
  incomplete and its rows are stale.
- `HWP_SCENARIO=lost-reply`: sends and starts reply "uncertain" (exit 7).
- `HWP_SCENARIO=unverified`: the caller is not a verified agent.
- `HWP_AS=agent:tester`: call as another agent (default `agent:lead`).
- `HWP_RELEASE=R+1` or `R+2`: old names refuse, or are gone.

## Files

- `data.ts`: the made-up World: two hosts, three runtimes, four rooms,
  ten agents (two builders on different hosts, two scouts on one host),
  asks, results, PRs, groups, cards.
- `names.ts`: the name grammar (`kind:name@host`, `@me`, `kind:ID`, locators,
  old forms) and the refusals.
- `verbs.ts`: the one verb list; help and completion are generated from it.
- `help.ts`: help pages and topics.
- `handlers.ts`, `talk.ts`: what each word answers.
- `cli.ts`: dispatch, replies (text or JSON), exit codes, completion.
