# Act 170 timeline: promised and delivered — design

**Date:** 2026-12-28
**Status:** approved by the owner 2026-12-28. Plan: `docs/superpowers/plans/2026-12-28-act170-timeline.md`
**Size:** a project, in two phases. Phase 1 is the page. Phase 2 is keeping it current by a job every other Sunday ([playbook](../../act170-timeline-update-job.md)).

## Intent

The owner's words: "I want to see when things were done related to the merger groups by AOE and the
state board of education. There are some quality rubrics that are supposed to be made, and there are
merger committee timelines and goals, I want these all tracked so we can see what was promised and
what was delivered."

One public page, `/timeline/`, scrolls down through Act 170's merger work in date order and opens at
today. Each promise appears once, at its due date, with its outcome inside the card.

## Goals

- Every dated merger commitment in Act 170 Secs. 13, 13c, 14a, 15, 16, 16a and 17(b), plus the dated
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
   Next: the quality framework, December 2026
 |
 January 2027
 | Jan 15  Money calculator for merger groups, due to AOE   COMING UP
```

## Data

**One file, `registry/act170-timeline.yaml`**, with a JSON schema in `schemas/` and rules in
`tools/src/validate/`, wired the way `registry/group-sources.yaml` is (`paths.ts`, a reader and type like
`tools/src/group-sources.ts`, `schemas.ts`, `cli/validate.ts`, `cli/build-data.ts`, then
`site/src/generated/`). Shape, with names left to the builder:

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
    due: 2026-10-15           # the first promised date; or a month: 2026-12
    promised: { source: act-170, where: "Sec. 13(b)(2)(B)" }
    later_dues: []            # {due, source, changed_by: law | promiser}, when the date moves
    applies_if: null          # e.g. "a group proposes a merger"
    outcome: partly           # done | partly | dropped | not-needed | none-found
    done_on: null             # a day, a month, or "unknown"; required for done
    what_happened: …
    evidence: [{ source: … }]
    checked_on: 2026-12-28
```

`kind` matters to a reader: a date in law, a date in a contract and a date in a work plan are not equally
binding. The card says which in plain words.

**A month is due on its last day.** "December 2026" is not past due until January 1, 2027, and the card says
"December 2026", never "December 31".

**The first promise is the yardstick.** If a date moves, the card keeps the first date and lists each later
one with its source. "Done late" is measured against the first date. One exception: when the
Legislature changes a legal deadline, the new date counts, and the card still shows the old one.

**Status shown** comes from `outcome`, `due`, `checked_on` and today. The first matching row wins:

| Shown | When |
|---|---|
| Dropped | `dropped`, with a source saying so |
| Not needed | `not-needed`: the condition never came up, with a reason |
| Done | `done`, delivered on or before the due date |
| Done late | `done`, delivered after the due date |
| Done, date not known | `done`, and no source gives the delivery date |
| Coming up | due date has not passed (progress so far goes in the card text) |
| Partly done | `partly`, due date has passed |
| Due; not checked since | `none-found`, date has passed, but `checked_on` is on or before the due date |
| Not found yet | `none-found`, date has passed, checked after it. Text: "We had not found it as of {checked_on}." |

`done_on` may be a day or a month. A month counts as its last day; when that makes on-time or late a guess
(due mid-month, delivered "that month"), it shows as "Done, date not known". The past-due list holds the last
three statuses. "Next" is the earliest coming due date; ties are all shown.

**Some duties are conditional.** The Secretary's recommendation, the State Board's findings and the vote apply
only where a group proposes a merger (Sec. 13(c)–(e)). Those cards carry an `applies_if` line saying so. For the
Secretary, the law sets no penalty: if no recommendation arrives in time, the State Board acts without it.

"Missed" is not a status. A card may say a deadline was missed in `what_happened` only when a source says so.

**Contract dates get an extra line.** A contractor can hand work to AOE without anyone publishing it, so
those cards say: "This was due to AOE, not to the public. We can't tell from public records whether AOE has it."

**Committee meetings come from the trackers.** Each month shows one closed fold listing that month's entries
from `site/src/content/trackers/*.md`, parsed with the existing `parseTracker`, each linking to its group's
tracker. Cancelled meetings are listed as the log words them.

**Counts of groups are never computed from tracker dates alone.** The log also records cancelled meetings:
of 40 entries today, 3 are cancellations. The first-meetings card therefore carries a hand-checked list of
group, date and evidence. A vitest test under `site/src/lib` checks that every listed date exists in that
group's log and that its outcome says neither "canceled" nor "cancelled" (the logs use both). It is a test, not a
`validate` rule, so a reworded log line can't stop the weekly tracker job.

## First set of entries

Dates below were read from the sources on 2026-12-28 unless marked "to check". The builder confirms each
outcome against its source before it goes on the page.

| Due | Promise | Set by | Outcome today |
|---|---|---|---|
| 2026-08-02 | AOE grants the facilitation money to the VTLC (45 days after the act passed on 2026-06-18) | Sec. 17(b) | to check |
| 2026-09-01 | Hire a lead and seven regional facilitators | Act 170 Sec. 13(a) | to check |
| 2026-09-15 | Each district names a board member | Sec. 13(b)(1) | to check |
| 2026-09 | Statewide "good faith" standard | Lead facilitator | done 2026-09-25, on time |
| 2026-10-15 | Facilitators form the groups | Sec. 13(b)(2)(A) | groups announced as final 2026-09-25; to check |
| 2026-10-15 | Every group holds its first meeting | Sec. 13(b)(2)(B) | partly: 9 of 18 |
| 2026-12-09 | Proposed quality rubric, due to AOE | AOE contract, Phase 1 | none found |
| 2026-12 | Groups are organized (Priority 1) | Statewide Work Plan | to check |
| 2026-12 | Every group has met twice | Lead facilitator's goal | sources disagree; to check in January |
| 2026-12 | Publish the quality framework | AOE memo, 2026-10-23 (a goal shared with the State Board) | none found |
| 2027-01 | Updated enrollment and money data | AOE memo | coming up |
| 2027-01 | Outline for the groups' final reports | Lead facilitator, 2026-12-11 | coming up |
| 2027-01 | Each group names a district to handle its money | Lead facilitator, 2026-12-18 | coming up |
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
| 2027-06 | State Board tests its framework on a made-up proposal ("spring 2027") | State Board committee workplan | coming up |
| 2027-08 | Write the recommendation and final report (Priority 5) | Work Plan | coming up |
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
15, 19 and 20. Group 11's October 15 meeting was cancelled. Group 17's September 29 meeting became an
information session because members doubted it was properly warned (VTDigger, 2026-10-27), and the facilitator's
December 18 update, as reported by Downs Rachlin Martin, gives its first meeting as December 22. So it isn't
counted. As of the December 27 trackers, 16 of 18 groups have a meeting with linked minutes; 14 and 17 don't.
The card also says why some were late: the open-meeting-law question, settled by guidance on November 9.

**Met twice.** The facilitator expected 17 of 18 on December 11. His December 18 update, as reported, says 14 had
held or scheduled a second meeting. The card cites the latest source and counts only meetings with minutes.

**Left out on purpose.** The earlier schedule reported second-hand on November 30 (rubrics in late November)
goes in the framework card's text, not on its own card, unless the original turns up. AOE's "Fall 2027"
evaluations are the same duty as the Secretary's recommendation. "Guidance within the next week" (October 27) was
something the facilitator expected from others, not a promise.

**Two frameworks, two cards, linked.** In October, AOE called the quality framework a goal it shared with the
State Board. The Board committee's own workplan (November 24) says "The AOE is developing its own review
framework in parallel" and plans a separate Board framework for a February 2027 vote, "aligned with the AOE's
framework where possible". Each card states this in dates and quotes. The page must not call February a delay of
the December goal, and must not hide that the October memo described one shared framework. The Board's card notes
that its committee discussed a framework "without creating binding rules, scoring rubrics, or a checklist" (draft
minutes, 2026-12-10).

## Sources to file first

Not yet in `intake/`; copies are in `/workspace/scratch/act170-src/` unless noted:

- AOE memo, 2026-10-23 (vt:fetch works; sha256 `cc8b6566…`).
- AOE merger tools contract, statement of work (`d8a09227…`), at
  `https://education.vermont.gov/sites/aoe/files/documents/Merger%20Support%20Contracted%20Scope%20of%20Work.pdf`.
- State Board committee draft workplan, 2026-11-24 (`062f24cb…`), its December 16 update (`6b7be11d…`), and
  draft minutes for November 24 and December 10 (`f55d9b3a…`).
- Statewide Work Plan (`a667321e…`), on Google Drive, linked from Kingdom East's December 4 post, which calls it
  "previously distributed". Our copy has no issue date, so the card says "public by December 4, 2026".
- Good-faith standard, 2026-09-25 (`0aa53644…`), and posting guidance, 2026-11-09 (`b1456f83…`), from vtlc.org/resources.
- The facilitator's December 4 and December 11 updates, on Kingdom East's site.
- His December 18 update. We have it only through Downs Rachlin Martin's December 21 post; the builder looks for
  the original, and until then cards cite the law firm and say so.

Each gets a `provenance.yaml`. `vermont.gov` files use `npm run vt:fetch`, per AGENT.md.

## Page behaviour

- **Static first.** The full list, statuses and a "today" marker are in the built HTML, using the build date.
  Without JavaScript the page opens at the top and says what date it was built.
- **In the browser**, a small script takes today's date in Vermont (America/New_York), moves the marker,
  updates statuses and the past-due list, then scrolls to the marker. Status logic is one pure function used by
  both the build and the script.
- **Scroll once, instantly,** only when the address has no `#` and the browser isn't restoring an earlier
  position (back, forward or reload). Never after the reader has scrolled. Keyboard focus doesn't move. Late web
  fonts can shift the page, so it lines up once more when fonts finish loading, unless the reader has scrolled.
- **The marker box repeats the page's name** and links to the top, because a reader lands mid-page.
- Every card has a stable `#id`, so a promise can be linked. Status is a word, never color alone.
- Sources open on the card. Group folds are `<details>`. Printing shows every card in order.
- All text follows AGENT.md: about a 5th-grade level, with legal names explained once.

## Menu

A top-level "Timeline" link in `site/src/layouts/Base.astro`, after Data and before Explanations, plus its own
line in the footer list. The phone menu picks it up by itself. `/groupings/` and each tracker page link to it.
"Suggest an edit" opens the YAML file: add `/timeline/` to `STATIC_PAGE_SOURCES` in `site/src/lib/suggest-edit.ts`.

## Keeping it current

- **Phase 1:** changes are pull requests to the YAML file. The page shows each card's checked date. Validation
  warns, but doesn't fail, when an open promise is past due and was last checked more than 14 days ago.
- **Phase 2, built on the same branch and in the same PR as Phase 1 (#214, the owner's choice on 2026-12-29; first
  planned as its own branch and PR):** a job every other Sunday (the owner's choice on 2026-12-28; first written
  as weekly) checks promises that are past due or due within 30 days and
  opens a pull request with proposed changes and quotes. A person merges it. It is separate from the tracker
  job, whose `finish` step stops if any tracked file changed other than the trackers of the groups in that run.

## Testing

- Pure functions: status for each row of the table above, the day before, on and after the due date, month
  dates, and the Vermont date near midnight.
- Validation: unknown source ids, `done` without `done_on` or evidence, `dropped` or `not-needed` without a reason,
  `checked_on` in the future, a later due date without a source, duplicate ids.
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
6. Outcomes are measured against the first promised date, not a later one.
7. When a date passes and nobody has checked since, the card says so instead of "not found".

## Decided with the approval

If the Legislature changes a deadline, the new legal date counts; the card still shows the old date and the act
that changed it. When AOE, the State Board or the facilitator moves its own date, the first date still counts.
(The recommended answer, in the doc the owner approved on 2026-12-28.)

## Left to the builder

Field names, component split, card styling within the site's existing look, and the wording of card text.
