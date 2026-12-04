# Historical specs and evidence

The last commit containing the retired `docs/specs/` and `docs/evidence/`
archives is `147762cd5bd2e7adf3acdd32591ca2b0df1be231`. Current contracts and usage live in
[OpenSpec](../openspec/specs/) and its capability notes.

## Read an archived file

From a checkout with that commit in its history:

```sh
git ls-tree -r --name-only 147762cd5bd2e7adf3acdd32591ca2b0df1be231 -- docs/specs docs/evidence
git show 147762cd5bd2e7adf3acdd32591ca2b0df1be231:docs/specs/README.md
git show 147762cd5bd2e7adf3acdd32591ca2b0df1be231:docs/evidence/groups-roster/README.md
```

Replace the path after the colon with any archived path. For an image, redirect
`git show` to a local file and open it. A shallow clone may first need
`git fetch --unshallow` to obtain the older objects.

## Evidence

Historical [Groups captures](https://github.com/IvoryHeart/herdr-world/tree/147762cd5bd2e7adf3acdd32591ca2b0df1be231/docs/evidence/groups-roster)
and [terminal settings captures](https://github.com/IvoryHeart/herdr-world/tree/147762cd5bd2e7adf3acdd32591ca2b0df1be231/docs/evidence/terminal-settings)
remain available at that commit, alongside the other archived evidence.
The removal saves 20,880,782 bytes (294 files) in a current checkout; full Git
history retains the original blobs. No check, test or verification case reads
these archived files, so none needed to remain as fixtures.

New review captures belong in PR attachments or CI artifacts. Keep executable
test fixtures beside their owning tests rather than in this historical archive.
