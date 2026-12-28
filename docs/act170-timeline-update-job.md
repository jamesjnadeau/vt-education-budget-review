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

You run in a clone at `/workspace/scratch/timeline-update`. Follow these steps exactly, in order. Apart from the
git commands in step 1, you do not run git, edit files or push: only the npm commands below touch the repository,
and subagents write only their reports.

0. **Is this a run week?** The job fires every Sunday; it runs every other one. Run
   `echo $(( ($(date -u +%s) / 604800) % 2 ))`. If it prints `0`, your whole final response is
   `Not a timeline week.` and you stop. (Weeks counted from 1970 alternate cleanly, even across New Year.) Skip
   this step only when your instructions say `TEST RUN`.
1. **Get the clone and check access.** If `/workspace/scratch/timeline-update` does not exist, run
   `GIT_LFS_SKIP_SMUDGE=1 git clone https://github.com/jamesjnadeau/vt-education-budget-review /workspace/scratch/timeline-update`.
   Then run `cd /workspace/scratch/timeline-update`, `git fetch origin` and
   `GIT_LFS_SKIP_SMUDGE=1 git checkout -B main origin/main`. Run `gh auth status`; if it fails, your final response
   is `[CRON_FAILURE] gh is not logged in` and you stop. Run every later command from this folder.
2. **Install.** Run `npm ci --no-audit --no-fund`.
3. **Prepare.** Run `npm run -s timeline:update -- prepare`. If your instructions name cards, add `--cards a,b`
   (the same list in step 5). Read the JSON it prints: the run date, the branch, and one entry per card with its
   `briefPath`. If the output contains `[CRON_FAILURE]`, make that line your final response, unchanged, and stop.
   If `cards` is empty, your final response is `No timeline cards are due a check.` and you stop.
4. **Send subagents.** For each card in the manifest, in batches of three, call `delegate_task` with `tasks`, one
   per card, each with the goal exactly `Read and follow <briefPath>` (the absolute path from the manifest, for
   example `/workspace/scratch/timeline-update/.timeline-update/briefs/quality-framework.md`) and no other
   instructions. Wait for each batch to finish before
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
  from `main`), and writes one brief per card to `.timeline-update/briefs/` (absolute paths in the manifest). A card
  is checked when its outcome is not `done`, `dropped` or `not-needed`, and its due date (the first promised date,
  or a later one set by law; a month-only date counts as its last day) has passed or is within 30 days. It records
  the commit it left the branch on.
- `finish`:
  1. Stops if the branch moved since `prepare`, or if the pull request `prepare` picked is no longer open on its
     branch (checked before any clean-up or page check), or if any tracked file changed, staged or not (subagents write only
     reports, which git ignores). Untracked files a subagent left behind are deleted and listed.
  2. Reads each report and refuses one that is malformed, for another run or card, lists no page read
     successfully, or cites an evidence page it did not list as read (status `ok`; a page that refused the subagent
     cannot back a change). A refused report changes nothing about its card. Reports for cards outside the run are
     ignored.
  3. Moves `checked_on` to the run date for every card with a valid report, even with nothing new: that is the
     record that someone looked.
  4. Takes each proposed change one at a time. A change is a new outcome, a new date, new text, or only new
     citations. It is refused, and the check still recorded, when an evidence page does not answer with a 2xx (a
     404, plain http, or an address that is not public; for sites other than vermont.gov this is checked at every
     redirect, up to 5), or when the file would fail its schema or rules (for example `done` with a date after
     today). A page that does not answer in time (20 seconds a request, or 30 for vermont.gov) is not refused:
     it is marked "not checked: the site did not answer in time" for the reviewer. A host name written with a
     final dot (`education.vermont.gov.`) is treated as the same host.

     vermont.gov pages get a narrower check. They are fetched only through the project fetcher behind
     `npm run vt:fetch`, run as a separate process that looks the address up itself and is killed after 30
     seconds; the job waits for it to clean up before moving on. The
     job checks https, no credentials and a public address for the vermont.gov address it hands over, and https
     for the page it ends on. The shared fetcher, which this job does not change, then follows up to 5 more
     redirects of its own, checking only that each stays on a vermont.gov host; it does not re-check https or a
     public address at those hops. 401/403/429 count as "site refuses automated requests".

     Each address is checked once a run, up to 60; past that, evidence is marked "not checked" for the
     reviewer, never "dead". Pages on sites that refuse automated requests (401, 403, 429) are
     accepted and flagged in the PR for the reviewer to open; the PR says which reason applies. Citations already on a card stay; new ones (a new
     source, or a new locator on a listed source) are added after them. A listed source is reused when the address
     matches (path and query exactly; a trailing slash on the path and a `#fragment` are ignored); otherwise a new
     source is added, noted "Added by the timeline update job. Not filed in intake/."
  5. Writes the file as text, so the rest of the hand-made file keeps its formatting (blank lines and line
     endings included), and proves by parsing both versions (the exact UTF-8 that is written) that only the edited
     fields of the edited cards changed.
  6. Reads the open pull request's body (stopping if it cannot), then runs `npm run validate -- --no-hashes`,
     `npm run build:data`, `npm run build:site` and the timeline tests. A failure puts the file back and pushes
     nothing. The body is read again after the checks and once more just before it is replaced, so a change a
     reviewer made meanwhile is kept (this run is fitted into their version). Known limit: GitHub has no
     "update only if unchanged" for a PR body, so an edit saved in the second or two between that last read and
     the update can still be replaced. Reviewers should add notes as PR comments, not body edits, while a run is
     going.
  7. Before committing, stops (putting the file back) if the pull request prepare picked was merged or closed, or
     if this run cannot fit whole in the pull request body under GitHub's limit. Making room never cuts this run
     or any text a person wrote in the body; only whole older runs are dropped (they stay in the branch history).
  8. Commits only `registry/act170-timeline.yaml`, checks the commit is exactly that one edit on the prepared
     commit, and pushes that exact commit. If the push is rejected because a reviewer added commits, it merges them,
     confirms the merge contains the checked commit, runs the checks again and pushes the merge. Right before each
     push it checks again that the pull request is still open (and stops if not). Then it opens or updates the
     pull request.
- Run state is kept in `.git/timeline-update/`, and git hooks are switched off for every git command the job runs.

The report rules (in `tools/src/timeline-update/report.ts`): outcomes are the page's own five; `done` needs `done_on`
(a day, a month or `unknown`); a change needs 1 to 4 evidence entries, each with an https address listed in `pages`
as read, a title, publisher, locator and a quote copied from the page; `what_happened` is at most 700 characters and
may not use "missed" or blame words ("failed", "did not meet", "ignored").

## What the reviewer sees

A pull request titled `timeline: update YYYY-MM-DD`. Its body has one section per run, newest first (a second run
on the same day keeps the first one inside its section):

1. **Proposed changes**, each with the card's outcome and text before and after, and every evidence link with its
   quote. Open each link and confirm the quote says what the new text says. Check the wording too: about a 5th-grade
   reading level, neutral on mergers, a second-hand report named as such, a scheduled meeting not called held.
2. A table of every card checked and its result.
3. Pages the subagents could not read, and the checks that ran.

A long run is shortened to fit GitHub's limit (earlier text and quotes first); no proposed change is dropped, and
the diff always has the full text.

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
copy, so a job PR that changes a card does not fail CI. Tests on the live file check what the job must never
change (the schema and rules, the 34 promises and their planned dates, promisers, owners, kinds, promise
citations, linked cards and conditions) and the citations it may only add to. The built-page tests render
whatever the live file says.

## Running it by hand

`prepare` and `finish` run `git reset --hard` and `git clean`, so they refuse to run unless the directory is named
`timeline-update`. Make a separate clone for a manual run, or set `TIMELINE_UPDATE_CLONE=1` if you mean it. To try it
on a few cards, pass `--cards quality-framework,met-twice` to both commands. To fire the Hermes job by hand on any
week, run it with the extra instruction `TEST RUN: skip step 0; use --cards <ids> in prepare and finish`.

## Before the first real run

1. This playbook and the code are merged to `main` (after the timeline page itself).
2. Fire the paused Hermes job once by hand as a `TEST RUN` limited to two or three cards, and read the pull request.
3. Then resume the schedule.
