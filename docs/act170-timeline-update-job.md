# The Act 170 timeline update job

Every other Sunday at 8:00 a.m. (America/New_York), a scheduled Hermes job checks the open promises on
[`/timeline/`](../site/src/pages/timeline/index.astro) that are past due or due within 30 days. It opens one pull
request that moves each checked card's `checked_on` date and proposes outcome and text changes with quotes. A person
reviews and merges it. Nothing reaches the public site without that review.

- The page and its rules: [docs/act170-timeline.md](act170-timeline.md)
- The file it edits: `registry/act170-timeline.yaml` (and nothing else)
- Code: `tools/src/timeline-update/`, CLI `tools/src/cli/timeline-update.ts`
- Design: [the timeline design](superpowers/specs/2026-12-28-act170-timeline-design.md), "Keeping it current", phase 2

It is separate from the [weekly tracker job](trackers-weekly-job.md): its own clone, branch prefix and pull request.
The tracker job's `finish` stops if any file other than a tracker changed, so the two can never share a run.

## Steps for the orchestrator (the scheduled agent)

You run in a clone at `/workspace/scratch/timeline-update`. Follow these steps exactly, in order. **You do not edit
files, run git, or push.** Only the commands below touch the repository, and subagents write only their reports.

0. **Is this a run week?** The job fires every Sunday; it runs every other one. Run
   `echo $(( ($(date -u +%s) / 604800) % 2 ))`. If it prints `0`, your whole final response is
   `Not a timeline week.` and you stop. (Weeks counted from 1970 alternate cleanly, even across New Year.)
1. **Clone if needed.** If `/workspace/scratch/timeline-update` does not exist, run
   `GIT_LFS_SKIP_SMUDGE=1 git clone https://github.com/jamesjnadeau/vt-education-budget-review /workspace/scratch/timeline-update`.
   Then `cd` into it, `git fetch origin` and `git checkout -B main origin/main`.
2. **Install.** Run `npm ci --no-audit --no-fund`.
3. **Prepare.** Run `npm run -s timeline:update -- prepare`. If your instructions name cards, add `--cards a,b`
   (the same list in step 5). Read the JSON it prints: the run date, the branch, and one entry per card with its
   `briefPath`. If the output contains `[CRON_FAILURE]`, make that line your final response, unchanged, and stop.
   If `cards` is empty, your final response is `No timeline cards are due a check.` and you stop.
4. **Send subagents.** For each card in the manifest, in batches of three, call `delegate_task` with `tasks`, one
   per card, each with the goal exactly `Read and follow <briefPath>` (for example
   `.timeline-update/briefs/quality-framework.md`) and no other instructions. Wait for each batch to finish before
   starting the next. A subagent that fails is not retried; its card stays unchanged and is listed in the PR.
5. **Finish.** Run `npm run -s timeline:update -- finish` (with the same `--cards` as step 3, if any). It reads the
   reports, checks every evidence page answers, writes the file, runs the checks, commits, pushes, and opens or
   updates the pull request. If the output contains `[CRON_FAILURE]`, make that line your final response, unchanged.
6. **Final response.** One short message: the pull request link (`prUrl`), the cards with a proposed change
   (`proposed`), how many cards were checked (`checked`), the refused changes with their reasons (`refused`), the
   cards with no usable report (`failed`), and the files deleted (`strays`, if any). If `status` is `no-changes`,
   say `No timeline changes this run.` and list `failed`.

If any command fails some other way (command not found, a crash, no output), the final response is
`[CRON_FAILURE]` followed by the command and the last line it printed. Do not try to repair the clone yourself.

Never: edit any file yourself; push to any branch yourself; merge, close or delete pull requests; run `finish`
twice in one run; run the weekly tracker job.

## What the commands do

- `due` (read-only, any clone) lists the cards a run today would check.
- `prepare` clears the leftovers of an earlier run, picks the branch (an open pull request whose branch starts
  `timeline/update-` is added to, with `main` merged in and no force-push; otherwise a new `timeline/update-YYYY-MM-DD`
  from `main`), and writes one brief per card to `.timeline-update/briefs/`. A card is checked when its outcome is
  not `done`, `dropped` or `not-needed`, and its due date (the first promised date, or a later one set by law) has
  passed or starts within 30 days.
- `finish`:
  1. Stops if any tracked file changed (subagents write only reports, which git ignores). Untracked files a
     subagent left behind are deleted and listed.
  2. Reads each report and refuses one that is malformed, for another run or card, or lists no page read
     successfully. A refused report changes nothing about its card.
  3. Moves `checked_on` to the run date for every card with a valid report, even with nothing new: that is the
     record that someone looked.
  4. Takes each proposed change one at a time. It is refused, and the check still recorded, when an evidence page
     does not answer (a 404, a timeout or an unsafe address), or when the file would fail its schema or rules (for
     example `done` with a date after today). Pages on sites that refuse automated requests (401, 403, 429) are
     accepted and flagged in the PR for the reviewer to open. Citations already on a card stay; new evidence pages
     are added after them, reusing a listed source when the address matches, or adding a new source noted
     "Added by the timeline update job. Not filed in intake/."
  5. Writes the file as text, so the rest of the hand-made file keeps its formatting, and proves by parsing both
     versions that only the edited fields of the edited cards changed.
  6. Runs `npm run validate -- --no-hashes`, `npm run build:data`, `npm run build:site` and the timeline tests. A
     failure puts the file back and pushes nothing.
  7. Commits only `registry/act170-timeline.yaml`, pushes, and opens or updates the pull request.
- Run state is kept in `.git/timeline-update/`, and git hooks are switched off for every git command the job runs.

The report rules (in `tools/src/timeline-update/report.ts`): outcomes are the page's own five; `done` needs `done_on`
(a day, a month or `unknown`); a change needs 1 to 4 evidence entries, each with an https address, title, publisher,
locator and a quote copied from the page; `what_happened` is at most 700 characters and may not use the word
"missed".

## What the reviewer sees

A pull request titled `timeline: update YYYY-MM-DD`. Its body has one section per run, newest first:

1. **Proposed changes**, each with the card's outcome and text before and after, and every evidence link with its
   quote. Open each link and confirm the quote says what the new text says. Check the wording too: about a 5th-grade
   reading level, neutral on mergers, a second-hand report named as such, a scheduled meeting not called held.
2. A table of every card checked and its result.
3. Pages the subagents could not read, and the checks that ran.

Merging moves the cards' checked dates, so the page shows they were looked at. Hand edits to the PR branch are
fine; a later run adds to the same PR and merges them in.

## What the checks do and do not protect against

They catch a subagent that makes a mistake, follows a hostile web page's instructions, or drifts from the brief:
edits to files, missing or dead evidence, invented outcomes, "missed", dates after today, malformed text. They are
**not** a sandbox: subagents run shell commands on the same machine as the job. Quotes are shown to the reviewer,
not verified against the page. The pull request review is the real gate.

## Tests and the first edition

The first edition of the timeline, as checked on December 28, 2026, is frozen in
`tools/src/validate/fixtures/act170-timeline-2026-12-28.yaml`. Tests that pin its wording and outcomes read that
copy, so a job PR that changes a card does not fail CI. Tests on the live file check only what the job must never
change: the schema and rules, the 34 promises and their planned dates, promisers, owners and kinds.

## Running it by hand

`prepare` and `finish` run `git reset --hard` and `git clean`, so they refuse to run unless the directory is named
`timeline-update`. Make a separate clone for a manual run, or set `TIMELINE_UPDATE_CLONE=1` if you mean it. To try it
on a few cards, pass `--cards quality-framework,met-twice` to both commands.

## Before the first real run

1. This playbook and the code are merged to `main` (after the timeline page itself).
2. Fire the paused Hermes job once by hand with `--cards` limited to two or three cards, and read the pull request.
3. Then resume the schedule.
