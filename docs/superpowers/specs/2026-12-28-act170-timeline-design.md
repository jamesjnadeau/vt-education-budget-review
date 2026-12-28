# Act 170 timeline: promised and delivered — design

**Date:** 2026-12-28
**Status:** draft, builder check pending; not approved
**Size:** a project, in two phases. Phase 1 is the page. Phase 2 is keeping it current by a weekly job.

## Intent

The owner's words: "I want to see when things were done related to the merger groups by AOE and the
state board of education. There are some quality rubrics that are supposed to be made, and there are
merger committee timelines and goals, I want these all tracked so we can see what was promised and
what was delivered."

One public page, `/timeline/`, scrolls down through Act 170's merger work in date order and opens at
today. Each promise appears once, at its due date, with its outcome inside the card.

## Goals

- Every dated merger commitment in Act 170 Secs. 13, 13c, 14a, 15, 16 and 16a, plus the dated
  commitments AOE, the State Board and the lead facilitator have published, is on the page with a source.
- A reader can tell, per promise: who made it, when it was due, what happened, and how we know.
- The page opens at "now". Overdue promises are visible there without scrolling back.
- "Now" and "past due" are right on the day the page is read, not the day it was built.
- It is a new top-level menu item.

## Non-goals

- Other Act 170 topics: taxes, prekindergarten, school construction, CESAs (except the two CESA
  boundary reports that depend on the merger committees), class size and small-school rules.
- Reading the news log automatically. It is prose; a person or agent turns it into an entry.
- One card for each committee meeting. The tracker pages already hold those.
- Filters, search and zoom.

## Anti-goals

- Saying a body missed a deadline when all we know is that we didn't find the document.
- A quietly stale page that shows "not found" long after something was published.
- Taking sides on mergers. The page reports dates and documents, not whether a delay was justified.

## Approaches

| | What it is | Trade-off |
|---|---|---|
| **1. Promise cards (picked)** | One card per promise at its due date, outcome inside, overdue ones also gathered at "now" | Answers the question directly; someone must judge each outcome |
| 2. Diary | Promises and deliveries are separate entries on their own dates | Simplest; readers must match them up |
| 3. Two columns | Promised on one side, delivered on the other | Gaps stand out on a desktop; cramped on phones |

The owner picked 1 on 2026-12-28.

## What a reader sees

```
 Act 170 timeline
 What was promised about school mergers, and what happened.
 [Go to today]

 October 2026
 | Oct 15  Every merger group holds its first meeting       PARTLY DONE
 |         Promised by: the Legislature (Act 170, Sec. 13)
 |         What happened: 9 of 18 groups have minutes from a meeting by this date.
 |         [Which groups]  Sources · Checked Dec 28, 2026
 | > Merger group meetings logged in October (list)
 |
 ======== Today: December 28, 2026 ========
   Past due (n), each a link to its card
   Next: Dec 31, AOE's quality framework
 |
 January 2027
 | Jan 15  Money calculator for merger groups, due to AOE   COMING UP
```

## Data

**One file, `registry/act170-timeline.yaml`**, with a JSON schema in `schemas/` and rules in
`tools/src/validate/`, wired the way `registry/group-sources.yaml` is (`paths.ts`, `schemas.ts`,
`cli/validate.ts`, `cli/build-data.ts`, then `site/src/generated/`). Shape, with names left to the builder:

```yaml
sources:
  - id: act-170
    title: 2026 Acts and Resolves No. 170, as enacted
    publisher: Vermont Legislature
    url: https://…
    date: 2026-06-18
    file: intake/…            # our copy, when we hold one
promises:
  - id: first-meetings
    title: Every merger group holds its first meeting
    by: legislature           # who set the date
    owner: merger-groups      # who has to do it
    kind: law                 # law | contract | plan
    due: 2026-10-15           # or a month: 2026-12
    promised: { source: act-170, where: "Sec. 13(b)(2)(B)" }
    earlier_dues: []          # {due, source}; the first promise is never overwritten
    outcome: partly           # done | partly | dropped | none-found
    done_on: null             # required for done
    what_happened: …
    evidence: [{ source: … }]
    checked_on: 2026-12-28
```

`kind` matters to a reader: a date in law, a date in a contract and a date in a work plan are not equally
binding. The card says which in plain words.

**A month is due on its last day.** "December 2026" is not past due until January 1, 2027.

**Status shown** comes from `outcome`, `due` and today:

| Shown | When |
|---|---|
| Done | `done`, `done_on` on or before the due date |
| Done late | `done`, `done_on` after the due date |
| Partly done | `partly`; also listed as past due once the date passes |
| Not found yet | `none-found`, date has passed. Text: "We had not found it as of {checked_on}." |
| Coming up | `none-found`, date has not passed |
| Dropped | `dropped`, with a source saying so |

"Missed" is not a status. A card may say a deadline was missed in `what_happened` only when a source says so.

**Contract dates get an extra line.** A contractor can hand work to AOE without anyone publishing it, so
those cards say: "This was due to AOE, not to the public. We can't tell from public records whether AOE has it."

**Committee meetings come from the trackers.** Each month shows one closed fold listing that month's entries
from `site/src/content/trackers/*.md`, parsed with the existing `parseTracker`, each linking to its group's
tracker. Cancelled meetings are listed as the log words them.

**Counts of groups are never computed from tracker dates alone.** The log also records cancelled meetings:
of 40 entries today, 3 are cancellations. The first-meetings card therefore carries a hand-checked list of
group, date and evidence. A test checks that every listed date exists in that group's log and that its
outcome does not say cancelled.

## First set of entries

Dates below were read from the sources on 2026-12-28 unless marked "to check". The builder confirms each
outcome against its source before it goes on the page.

| Due | Promise | Set by | Outcome today |
|---|---|---|---|
| 2026-09-01 | Hire a lead and seven regional facilitators | Act 170 Sec. 13(a) | to check |
| 2026-09-15 | Each district names a board member | Sec. 13(b)(1) | to check |
| 2026-10-15 | Facilitators form the groups | Sec. 13(b)(2)(A) | groups announced as final 2026-09-25; to check |
| 2026-10-15 | Every group holds its first meeting | Sec. 13(b)(2)(B) | partly: 9 of 18 |
| 2026-12-09 | Proposed quality rubric, due to AOE | AOE contract, Phase 1 | none found |
| 2026-12 | Groups are organized (Priority 1) | Statewide Work Plan | to check |
| 2026-12 | Every group has met twice | Lead facilitator's goal | he expected 17 of 18; to check |
| 2026-12 | Publish the quality framework | AOE memo, 2026-10-23 | none found |
| 2027-01 | Updated enrollment and money data | AOE memo | coming up |
| 2027-01 | Outline for the groups' final reports | Lead facilitator, 2026-12-11 | coming up |
| 2027-01 | Baseline and asset mapping (Priority 2) | Work Plan | coming up |
| 2027-01-15 | Foundation formula calculator and equity criteria, due to AOE | AOE contract, Phase 2 | coming up |
| 2027-01-15 | Report on what clerks need to run the 2028 votes | Sec. 13c (Secretary of State) | coming up |
| 2027-02-01 | Lead facilitator's status report | Sec. 13(f) | coming up |
| 2027-02 | State Board votes on its review framework and process | State Board committee workplan | coming up |
| 2027-02-28 | Staffing matrix and equity tool, due to AOE | AOE contract, Phase 3 | coming up |
| 2027-03 | Publish the merger planning tools | AOE memo ("late February or early March") | coming up |
| 2027-03 | Choose criteria and alternatives (Priority 3) | Work Plan | coming up |
| 2027-05-31 | Training and fixes for the tools | AOE contract, Phase 4 | coming up |
| 2027-06 | Compare choices and hear from the public (Priority 4) | Work Plan | coming up |
| 2027-09-01 | Every group's final report | Sec. 13(b)(5) | coming up |
| 2027-12-01 | Secretary's recommendations (30 days after a report, or this date, whichever is first) | Sec. 13(c) | coming up |
| 2027-12-15 | State Board findings | Sec. 13(d) | coming up |
| 2028-01-01 | Lead facilitator reports the final recommendations | Sec. 14a(a) | coming up |
| 2028-01-01 | AOE's early advice on CESA borders | Sec. 14a(b) | coming up |
| 2028-03-07 | Voters decide on proposed mergers | Sec. 13(e) | coming up |
| 2028-12-01 | Lead facilitator's results report | Sec. 15 | coming up |
| 2028-12-01 | AOE's final advice on CESA borders | Sec. 16 | coming up |
| 2029-11-01 | State Board report on small districts left out | Sec. 16a | coming up |

**First meetings.** Nine groups have a logged meeting with linked minutes by October 15: 5, 7, 8, 9, 10, 12,
15, 19 and 20. Group 11's October 15 meeting was cancelled. Group 17's log has a September 29 entry with no
minutes, but the facilitator's December 18 update, as reported by Downs Rachlin Martin, gives its first meeting
as December 22, so it isn't counted.

**Two frameworks, not one.** AOE plans to publish a quality framework in December 2026. The State Board's
committee plans a separate review framework for a February 2027 vote, "aligned with the AOE's framework where
possible" while "reflecting the Board's distinct, independent role". They are two cards that link to each other.
The Board's card notes that its committee discussed a framework "without creating binding rules, scoring
rubrics, or a checklist" (draft minutes, 2026-12-10). The page must not call the February vote a delay of AOE's.

## Sources to file first

Not yet in `intake/`; copies are in `/workspace/scratch/act170-src/` and `/workspace/scratch/aoe-rfp/`:

- AOE memo, 2026-10-23 (vt:fetch works; sha256 `cc8b6566…`).
- State Board committee draft workplan, 2026-11-24 (`062f24cb…`), and its December 16 update (`6b7be11d…`).
- State Board committee draft minutes, 2026-12-10 (`f55d9b3a…`).
- Statewide Work Plan, posted 2026-12-14 (`a667321e…`), from Google Drive via Kingdom East's December 4 post.
- AOE merger tools contract, statement of work (`d8a09227…`). Its public URL still has to be found: the
  obvious address returns 404. It was posted with the committee's November 24 materials. If no public
  link turns up, the card cites our filed copy.

Each gets a `provenance.yaml`. `vermont.gov` files use `npm run vt:fetch`, per AGENT.md.

## Page behaviour

- **Static first.** The full list, statuses and a "today" marker are in the built HTML, using the build date.
  Without JavaScript the page opens at the top and says what date it was built.
- **In the browser**, a small script takes today's date in Vermont (America/New_York), moves the marker,
  updates statuses and the past-due list, then scrolls to the marker. Status logic is one pure function used by
  both the build and the script.
- **Scroll once, instantly,** only when the address has no `#` and the browser isn't restoring an earlier
  position (back, forward or reload). Never after the reader has scrolled. Keyboard focus doesn't move.
- **The marker box repeats the page's name** and links to the top, because a reader lands mid-page.
- Every card has a stable `#id`, so a promise can be linked. Status is a word, never color alone.
- Sources open on the card. Group folds are `<details>`. Printing shows every card in order.
- All text follows AGENT.md: about a 5th-grade level, with legal names explained once.

## Menu

A top-level "Timeline" link in `site/src/layouts/Base.astro`, after Data and before Explanations, plus its own
line in the footer list. The phone menu picks it up by itself. `/groupings/` and each tracker page link to it.

## Keeping it current

- **Phase 1:** changes are pull requests to the YAML file. The page shows each card's checked date. Validation
  warns, but doesn't fail, when an open promise is past due and was last checked more than 14 days ago.
- **Phase 2, its own branch and PR:** a weekly job checks promises that are past due or due within 30 days and
  opens a pull request with proposed changes and quotes. A person merges it. It is separate from the tracker
  job, whose `finish` step stops if any tracked file other than a tracker changed.

## Testing

- Pure functions: status for each row of the table above, the day before, on and after the due date, month
  dates, and the Vermont date near midnight.
- Validation: unknown source ids, `done` without `done_on` or evidence, `checked_on` in the future, a changed
  `due` without `earlier_dues`-style history where the entry declares one, duplicate ids.
- Built page: every promise appears once, the menu and footer links exist, no "missed" as a status.
- Browser: opens at the marker at 1280 and 390 px, doesn't jump with a `#` link or on Back, works with
  scripts off, no sideways scroll. Add `/timeline/` to `PAGES` in `scripts/a11y-check.mjs`.
- The repo's checks: `build:data`, typecheck, vitest, site build, `npm run check`.

## Calls made here, for the owner to correct

1. The label is "Timeline" and the address `/timeline/`, so later topics can join the page.
2. The Secretary of State's report and the two CESA border reports are included because they hang on the mergers.
3. Contract dates are shown although they are deadlines to AOE, with the extra line above.
4. Meetings are folded by month, so 40 log entries don't bury the promises.
5. The weekly job is a second phase.

## Left to the builder

Field names, component split, card styling within the site's existing look, and the wording of card text.
