# Weekly group tracker job — design

**Date:** 2026-12-06
**Status:** awaiting builder check, then approval

## Intent

The group tracker pages are meant to be a public hub for how each merger-study group is doing.
Keeping 18 of them current by hand means reading about 54 district and supervisory-union sites
every week, which will not happen. A scheduled job in the Hermes `dev` profile does the reading
every Sunday morning and opens **one pull request** with the week's changes. A person reviews
and merges it, so the public pages never change without a human looking.

## Goals

- Runs every Sunday at 6:00 America/New_York. (The time is my call; "Sunday morning" is James's.)
- One subagent per published committee (18 today), each reading only that group's pages from
  `registry/group-sources.yaml`.
- One pull request per week, from a dated branch to `main`, listing for each group what changed,
  the link that backs each change, which pages could not be read, and any new links proposed.
- No pull request in a week when nothing changed.
- Re-running in the same week, or running while last week's pull request is still open, adds to
  that open pull request instead of making another.
- Every sentence a subagent writes is backed by a page it read in this run, and the report cites it.

## Non-goals

- Merging anything. Verifying links (`verified` stays a person's call, and entries with
  `verified: true` are never edited by the job).
- Touching anything but `site/src/content/trackers/*.md` and `registry/group-sources.yaml`.
  Not `news-log/` (the existing weekly news watch owns it), not site code, not the group rosters.
- Dead-link alerts, ContentTools, notifying anyone.

## Anti-goals

- **Confident, wrong public text.** A small model filling gaps with guesses is the main risk. A
  fact it cannot cite stays out of the file, and the section stays "Not yet collected."
- **A pull request too big to check.** The PR body gives the evidence links, so a reviewer can
  verify each change in a click.
- **Overwriting people.** A tracker edited by hand since last week keeps its edits. The job
  starts from the file on `main`, changes only what a page shows is new or wrong, and never
  deletes a Log entry without citing why.
- **Silent damage.** A malformed file never reaches the branch. Nothing is pushed to `main`.

## Constraints

- A cron run starts in a fresh session with no chat context; the prompt must stand alone, and
  the final response is what is delivered (to this chat, as a note).
- The job's model is pinned to Haiku by James (`hermes cron edit <id> --provider … --model …`).
  The agent cannot set it. Subagents inherit the job's model; `delegation.model` is not used,
  because it would change every subagent in the profile. **James's choice, option A.**
- The job needs the delegation, terminal, file and web toolsets (`enabled_toolsets`).
- `delegation.max_concurrent_children` defaults to 3, so 18 groups run in six batches.
- The sandbox keeps only `/workspace`. The job works in its own clone,
  `/workspace/scratch/trackers-weekly`, and never touches `/workspace/vt-education-budget-review`
  (James's working copy).
- Fetch rules are in `AGENT.md`: anything on `*.vermont.gov` goes through `npm run vt:fetch`. The
  current sources are district and supervisory-union sites, so this rarely applies.
- Tracker text (People aside) is public copy at a 5th-grade reading level (`AGENT.md`). Contact
  details are public officials' and are shown as the pages publish them.
- No `hermes` command exists in the sandbox, so the cron job is created with the `cronjob_manage`
  tool and its model pinned by James on the host.

## Approaches considered

- **A. One cron job; an LLM orchestrator runs a fixed script for the git and PR work and sends
  subagents to read pages.** *Chosen.* The risky mechanics are code with tests, and the model only
  reads and writes tracker text.
- **B. 18 cron jobs plus a merger job.** Parallel without batching, but 19 things to manage and
  it fights the single pull request.
- **C. A script-only (`no_agent`) job calling a model directly.** Cheapest to run, but the user
  asked for subagents and the agent loop (fetching, following links, judging pages) is the point.

## Design

**Pieces** (all in the repo, reviewed by pull request, so the job only runs what has been merged):

1. `docs/trackers-weekly-job.md`: the playbook the orchestrator follows, with the subagent brief
   (below) as a section it pastes into each task.
2. `tools/src/cli/trackers-weekly.ts`, run as `npm run trackers:weekly -- <command>`:
   - `prepare`: fetch into the job's clone; pick the branch (an open PR whose head starts with
     `trackers/weekly-` is reused and rebased on `main`; otherwise `trackers/weekly-YYYY-MM-DD`
     from `origin/main`); install dependencies if needed; print a JSON manifest: run date, branch,
     existing PR number or null, and per group its number, name, tracker file, last-updated date
     and sites (url, owner, districts, verified).
   - `finish`: read the reports in `reports/<n>.json`; validate each changed tracker with the
     parser in `site/src/lib/tracker.ts` (a failing group's file is restored from `main` and the
     failure listed); add each new link to `registry/group-sources.yaml` as `verified: false`
     (skipping URLs already listed for that group); run `npm run validate` and the site build; if
     anything changed, commit, push, and create or update the PR; print a JSON result.
3. The cron job (created paused): name, schedule `0 6 * * 0`, timezone `America/New_York`, the
   toolsets above, and a short self-contained prompt: clone or fetch the repo to the job's path,
   read the playbook there, follow it.

**Subagent brief** (what each Haiku subagent is told, in the playbook):
- Edit only your group's tracker file. Do no git. Write your report to `reports/<n>.json`.
- Read every site listed for your group, and pages those sites link to (agendas, minutes, member
  lists). Do not use web search: every source must be a listed site or a page it links to.
- Update People, Summary, Next Meeting and Log from what the pages say. Keep the format in
  `docs/trackers.md`. Set `last_updated` to the run date only if you changed something.
- Never guess. If a section cannot be backed by a page, leave it as it is, or "Not yet collected."
  A past "next meeting" is replaced, or becomes "Not yet collected."
- A Log entry needs a meeting date and a page to cite; link the minutes when they exist.
- Report new links you found (url, owner, districts, which page you found it on). Do not edit
  `group-sources.yaml`.

**Report** (`reports/<n>.json`): `group`, `changed` (boolean), `changes[]` (section, one-line
description, evidence urls), `new_links[]`, `pages[]` (url, `ok` | `failed` | `blocked`, note),
`problems[]`. A missing or invalid report counts as "no change, subagent failed".

**PR**: title `trackers: weekly update YYYY-MM-DD`, from `trackers/weekly-*` to `main`. The body
has a table of all 18 groups (changed, unchanged, failed), each change with its evidence links,
the pages that failed or were blocked, the new links proposed (unchecked), and the checks run.
When reusing an open PR, the new week is added above the earlier weeks.

**Failures**: a subagent that errors or times out leaves its group unchanged and is listed. If the
script itself fails, the final response begins `[CRON_FAILURE]` followed by the reason, so the run
is recorded as failed. A week with no changes ends with a one-line "no changes" response and no PR.

**Before it can run for real**: (1) `feat/group-sources` merged to `main`; (2) the playbook and
script merged; (3) James pins the model; (4) the cron platform's toolsets include delegation,
terminal, file and web. The first run is a manual fire of the paused job, and its pull request is
read before the schedule is turned on.

## Calls I made (change any)

- Sunday 6:00 America/New_York.
- Web search is off; subagents only read listed sites and what they link to.
- The orchestrator, not the subagents, adds new links to `group-sources.yaml`.
- Unreachable or blocked pages are reported, never retried within a run.
- New links get `listed_by: weekly-tracker-job`, a document entry the script creates once, with a
  note naming the page the link was found on and the date.
- Last week's open PR is added to, not replaced or closed.

## Left to the builder

The report validation and PR body wording; the cron prompt text; how `prepare` detects stale
`node_modules`; the exact toolset names; test layout (the script's decisions are pure functions,
tested without git or `gh`; the git and `gh` calls go through an injected runner).
