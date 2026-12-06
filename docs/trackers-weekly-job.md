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

1. **Install.** Run `npm ci --no-audit --no-fund`. (A fresh clone has no `tsx` until this has run.)
2. **Prepare.** Run `npm run trackers:weekly -- prepare`. If your instructions name groups, add
   `--groups 14,10,12` (the same list in step 4). Read the JSON it prints: the run date, the branch, and
   one entry per group with its `briefPath`. If the output contains `[CRON_FAILURE]`, make that line your
   final response, unchanged, and stop. (It does not install again if step 1 already did.)
3. **Send subagents.** For each group in the manifest, in batches of three, call `delegate_task` with
   `tasks`, one per group, each with the goal exactly `Read and follow <briefPath>` (the path from the
   manifest, for example `.trackers-weekly/briefs/10.md`) and no other instructions. Wait for each batch
   to finish before starting the next. A subagent that fails or returns nothing is not retried; its group
   stays unchanged and is listed in the pull request.
4. **Finish.** Run `npm run trackers:weekly -- finish` (with the same `--groups` as step 2, if any). It
   judges every group's file, adds proposed links to the registry, runs the checks, commits, pushes, and
   opens or updates the pull request. It prints JSON. If the output contains `[CRON_FAILURE]`, make that
   line your final response, unchanged.
5. **Final response.** One short message: the pull request link (`prUrl`), how many groups changed (`changed`),
   which were put back (`restored`) or had no valid report (`failed`; a group can be in both, count it once), how
   many links were added (`linksAdded`), the other open weekly pull requests (`otherOpenPrs`, if any), and the
   leftover files that were deleted (`strays`, if any). If `status` is `no-changes`, the whole response is
   `No changes this week.`

If any command fails some other way (command not found, a crash, no output), the final response is
`[CRON_FAILURE]` followed by the command and the last line it printed. Do not try to repair the clone yourself.

Never: edit `docs/`, `site/`, `tools/` or `registry/` yourself; push to any branch yourself; merge, close or
delete pull requests; run `finish` twice in one run.

## What the commands do

- `prepare` clears the leftovers of any earlier run, picks the branch (an open pull request whose branch
  starts `trackers/weekly-` is added to, with `main` merged in and no force-push; otherwise a new
  `trackers/weekly-YYYY-MM-DD` from `main`), and writes one brief per group to `.trackers-weekly/briefs/`.
- `check <group>` runs every tracker check on one file. Subagents use it.
- `links <site address> [--depth 2]` lists the links on a site that are about Act 170, merger groups, agendas and
  minutes, following relevant same-site pages (menus included, which `web_extract` drops) up to 3 levels. Subagents
  run it on each listed site before reading, because the real merger page is usually two clicks down. It only
  lists links; it refuses non-public addresses, opens at most 12 pages, and does not open calendar events.
- `finish` first deletes untracked files a subagent left lying around and stops if any tracked file other than
  the groups' trackers changed. A tracker file that was deleted, turned into a link or directory, made
  executable or is not valid UTF-8 is put back, for that group only. It then decides from the files, not from what a subagent says, whether each group changed and whether the
  change is backed: every section that changed needs a report entry, every link added to the file must be in
  that entry's evidence and must answer. A site that refuses automated requests (401, 403 or 429) counts as
  answering, because many district sites do that to real pages; those links are listed in the pull request as
  "could not check" for the reviewer to open. A 404, a timeout or an unsafe address still puts the group back. A group that fails is put back as it was, with the reason in the pull
  request. A change that touches only `last_updated` or spacing is dropped. Whether a change adds, replaces or
  removes text is worked out from the file, not taken from the report. Links the subagents propose are screened
  (public https addresses only, short single-line text, five per group) before they go into the registry, and
  the ones refused are listed in the pull request.
- If someone pushed to the pull request branch since `prepare`, `finish` merges their commits in, runs the
  checks again and pushes. If `gh` cannot list pull requests or read the existing body, the run stops rather
  than starting a second branch or overwriting the body.
- Run state is kept in `.git/trackers-weekly/`, and git hooks are switched off for every git command the job runs.

## What the reviewer sees

A pull request titled `trackers: weekly update YYYY-MM-DD`. Its body has one section per week, newest
first. Each section lists every group's result; **changes that replace or remove existing text come first**,
because the job may overwrite hand edits and the review is where those are caught; then the additions, each
with a quote from the page and its evidence links; pages that could not be read; links proposed (added to
`registry/group-sources.yaml` as not checked); and the checks that ran. File hashes are not checked in the
job (the sandbox has no copies of the large intake files); the `Validate` workflow on the pull request does
check them.

## What the checks do and do not protect against

They catch a subagent that makes a mistake, follows a hostile web page's instructions, or drifts from the brief:
files other than trackers, unbacked links and facts, odd link forms, bad characters, links and executables
passed off as tracker files. They are **not** a sandbox. Subagents run shell commands on the same machine as the
job, so one that set out to tamper with `tools/`, `node_modules/` or the push credentials could. The pull request
review, and the `Validate` check on it, are the real gate. Facts are not checked against the page: a quote is
shown to the reviewer, not verified.

## Running it by hand

`prepare` and `finish` run `git reset --hard` and `git clean`, so they refuse to run unless the directory is
named `trackers-weekly` (the job's own clone, `/workspace/scratch/trackers-weekly`). Make a separate clone for a
manual run, or set `TRACKERS_WEEKLY_CLONE=1` if you mean it.

Fire the job from the Hermes desktop app, or run the steps above in a clone. For a first run, or to test
changes, limit the groups: `--groups 14,10,12` (14 has one site; 10 and 12 have two).

## Before the first real run

1. The playbook and script are merged to `main`.
2. The job's model is pinned to Claude Haiku: `hermes cron edit <job id> --provider <provider> --model <model>`.
3. The cron platform's toolsets include terminal, file, web and delegation (`hermes tools`).
4. Fire the paused job once by hand with `--groups 14,10,12`, and read the pull request before turning the
   schedule on.
