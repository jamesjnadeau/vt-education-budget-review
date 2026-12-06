# The weekly group tracker job

Every Sunday at 6:00 a.m. (America/New_York), a scheduled Hermes job reads the web pages listed for each
merger-study group and opens one pull request with the changes to the group tracker pages. A person reviews
and merges it. Nothing reaches the public site without that review.

- Design: [docs/superpowers/specs/2026-12-06-trackers-weekly-job-design.md](superpowers/specs/2026-12-06-trackers-weekly-job-design.md)
- The files it edits and their format: [docs/trackers.md](trackers.md)
- Where it reads: `registry/group-sources.yaml`

## Steps for the orchestrator (the scheduled agent)

You run in a clone at `/workspace/scratch/trackers-weekly`, on `main`, already fetched. Follow these steps
exactly, in order. **You do not edit tracker files, run git, or push.** Only the commands below touch the
repository, and only subagents write tracker text.

Set `GIT_LFS_SKIP_SMUDGE=1` for every git or npm command (the job never needs the large intake files).

1. **Install.** Run `npm ci --no-audit --no-fund`. (A fresh clone has no `tsx` until this has run.)
2. **Prepare.** Run `npm run trackers:weekly -- prepare`. If your instructions name groups, add
   `--groups 14,10,12` (the same list in step 4). Read the JSON it prints: the run date, the branch, and
   one entry per group with its `briefPath`. If the output contains `[CRON_FAILURE]`, make that line your
   final response, unchanged, and stop.
3. **Send subagents.** For each group in the manifest, in batches of three, call `delegate_task` with
   `tasks`, one per group, each with the goal exactly `Read and follow <briefPath>` (the path from the
   manifest, for example `.trackers-weekly/briefs/10.md`) and no other instructions. Wait for each batch
   to finish before starting the next. A subagent that fails or returns nothing is not retried; its group
   stays unchanged and is listed in the pull request.
4. **Finish.** Run `npm run trackers:weekly -- finish` (with the same `--groups` as step 2, if any). It
   judges every group's file, adds proposed links to the registry, runs the checks, commits, pushes, and
   opens or updates the pull request. It prints JSON. If the output contains `[CRON_FAILURE]`, make that
   line your final response, unchanged.
5. **Final response.** One short message: the pull request link (`prUrl`), how many groups changed, stayed
   the same, or were restored or failed (and which), and how many links were proposed. If `status` is
   `no-changes`, the whole response is `No changes this week.`

Never: edit `docs/`, `site/`, `tools/` or `registry/` yourself; push to any branch yourself; merge, close or
delete pull requests; run `finish` twice in one run.

## What the commands do

- `prepare` clears the leftovers of any earlier run, picks the branch (an open pull request whose branch
  starts `trackers/weekly-` is added to, with `main` merged in and no force-push; otherwise a new
  `trackers/weekly-YYYY-MM-DD` from `main`), and writes one brief per group to `.trackers-weekly/briefs/`.
- `check <group>` runs every tracker check on one file. Subagents use it.
- `finish` decides from the files, not from what a subagent says, whether each group changed and whether the
  change is backed: every section that changed needs a report entry, every link added to the file must be in
  that entry's evidence and must answer. A group that fails is put back as it was, with the reason in the pull
  request. A change that touches only `last_updated` or spacing is dropped. Anything changed outside the
  groups' tracker files stops the run before anything is pushed.

## What the reviewer sees

A pull request titled `trackers: weekly update YYYY-MM-DD`. Its body has one section per week, newest
first. Each section lists every group's result; **changes that replace or remove existing text come first**,
because the job may overwrite hand edits and the review is where those are caught; then the additions, each
with a quote from the page and its evidence links; pages that could not be read; links proposed (added to
`registry/group-sources.yaml` as not checked); and the checks that ran. File hashes are not checked in the
job (the sandbox has no copies of the large intake files); the `Validate` workflow on the pull request does
check them.

## Running it by hand

Fire the job from the Hermes desktop app, or run the steps above in a clone. For a first run, or to test
changes, limit the groups: `--groups 14,10,12` (14 has one site; 10 and 12 have two).

## Before the first real run

1. The playbook and script are merged to `main`.
2. The job's model is pinned to Claude Haiku: `hermes cron edit <job id> --provider <provider> --model <model>`.
3. The cron platform's toolsets include terminal, file, web and delegation (`hermes tools`).
4. Fire the paused job once by hand with `--groups 14,10,12`, and read the pull request before turning the
   schedule on.
