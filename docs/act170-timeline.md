# Keeping the Act 170 timeline current

The `/timeline/` page is maintained by hand in `registry/act170-timeline.yaml`. It records a
promise's original date, who set it, who must do the work, and the evidence for what happened.
Committee meeting folds are a separate view of the existing tracker logs; do not copy those logs
into the timeline YAML.

The page describes evidence, not whether a merger is a good idea. Keep its public wording neutral
and easy to read. Explain legal names and abbreviations when they first appear. Never use `Missed`
as a status.

## File shape

The file has three required top-level fields:

| Field | Meaning |
|---|---|
| `schema_version` | The literal string `"1.0"`. |
| `sources` | The documents that can be cited. |
| `promises` | The dated duties and their outcomes. |

IDs use lowercase letters and numbers separated by single hyphens. Keep IDs stable: a promise ID is
also its public `#fragment` link. Validation rejects duplicate source or promise IDs, unknown source
references, and unknown `related` promise IDs.

### Each source

| Field | Required | Meaning |
|---|---:|---|
| `id` | yes | Stable ID used by citations. |
| `title` | yes | The document's real title; this is the public link text. |
| `publisher` | yes | The person or body that published it. |
| `url` | yes | The public HTTP(S) address a reader can open. |
| `date` | yes | The document's full `YYYY-MM-DD` date, or `null` when it has no known date. A month is not valid here. |
| `file` | no | Repository-relative path to the local copy, such as `intake/act170-timeline/example.pdf`. |
| `note` | no | A public qualification readers need, such as an undated PDF or a secondary report. |

A source marked `file` must have a real local file. Keep its capture and hash in the matching
`provenance.yaml`. Do not treat a file path as evidence until you have opened and read it.
A source can also be cited by `url` alone. Do that when a saved copy cannot be filed. For example,
pages that embed a website key are refused by GitHub's push protection, as Kingdom East's December 4
and December 11 updates were. Record why in `intake/act170-timeline/README.md`. Do not edit the
capture to remove the key.

### Citations

`promised` and each item in `evidence` have this shape:

```yaml
{ source: act-170, where: "Sec. 13(b)(2)(B)" }
```

`source` is required and names a source ID. `where` is optional, but use a precise section, page,
heading, or quotation whenever possible. The card combines `promised` and `evidence` into its
Sources list and preserves each distinct locator.

### Each promise

| Field | Required | Meaning |
|---|---:|---|
| `id` | yes | Stable card ID and fragment. |
| `title` | yes | The plain-language public heading. |
| `by` | yes | The party that set the date. |
| `owner` | yes | The party that must do the work. This may differ from `by`. |
| `kind` | yes | `law`, `contract`, or `plan`. Contract cards also explain that delivery to AOE is not proof of public release. |
| `due` | yes | The first promised date: `YYYY-MM-DD` or `YYYY-MM`. |
| `due_label` | no | Words shown in place of `due` when the source names only a season, such as `Spring 2027`. Set `due` to the last month of that season; it still decides order and status. |
| `promised` | yes | Citation for the original promise and date. |
| `later_dues` | yes | Later dated changes, oldest first; use `[]` when there are none. See below. |
| `applies_if` | yes | A condition such as `a group proposes a merger`, or `null`. The text is shown publicly; it does not change status by itself. |
| `outcome` | yes | `done`, `partly`, `dropped`, `not-needed`, or `none-found`. This is the evidence record, not the final display status. |
| `done_on` | yes | For `done`, a full day, a month, or `unknown`. Use `null` for other outcomes. Validation requires a non-null value for `done`. |
| `what_happened` | yes | Source-bound public narrative, or `null`. `dropped` and `not-needed` need a reason here. |
| `evidence` | yes | Citations supporting the outcome; use `[]` only when there is no outcome evidence. `done`, `partly`, and `dropped` require at least one item. |
| `checked_on` | yes | The actual `YYYY-MM-DD` day on which the outcome was checked. A future date is an error. |
| `related` | yes | IDs of separate but linked cards; use `[]` when there are none. Add the reverse link too when it helps readers. |
| `groups` | no | Hand-checked meeting tuples for a card that needs named group evidence. See below. |

`by` and `owner` must name the real actor. Allowed party values are `legislature`,
`aoe`, `vtlc`, `state-board`, `facilitator`, `merger-groups`, `districts`, `contractor`,
`secretary-of-state`, and `voters`. In particular, `vtlc` means the Vermont Learning Collaborative;
it is not interchangeable with `facilitator` or `aoe`.

#### `later_dues`: original dates and changed dates

Each item has all three fields:

```yaml
- due: 2027-02
  source: later-date-document
  changed_by: law # or promiser
```

Keep the original `due` even after a change. List changes in order and cite each one.

- `changed_by: promiser` records a new date from the same person or group. It **does not** replace
  the deadline used to judge the outcome. The original date remains the yardstick.
- `changed_by: law` means the Legislature changed a legal deadline. The last `law` entry in the
  array replaces the date used for status, late/on-time comparisons, card order, the Today marker,
  and the Next list. The original date and every later date still appear on the card.

Do not put a later date in `later_dues` merely because another document discusses a different duty.
The State Board's February 2027 vote on its own review framework is a separate card, not a later due
date for AOE's December 2026 framework goal.

#### `groups`: named meeting evidence

Each optional item contains `group` (a positive integer), `date` (a full day), and `source_url`
(the minutes). These tuples are hand-checked. They let a card link the exact first meetings it
counts without treating every tracker log line as a held meeting: logs can also contain
cancellations and information sessions.

The real-data tests compare each tuple with the corresponding read-only tracker entry. A scheduled
meeting is not a held meeting. Group 17's December 22 meeting, for example, was
scheduled and then cancelled.

## Date precision and display status

A month-only due date ends on the last day of that month. December 2026 is not past due until
January 1, 2027. The public label remains `December 2026`; it never invents `December 31`.

`done_on` has a different precision rule because it describes when work happened:

- A full `done_on` day on or before the effective due date is `Done`; after it is `Done late`.
- A month can prove `Done` only when its last day is on or before the due date.
- A month can prove `Done late` only when its first day is after the due date.
- If the due date falls inside the completion month, the month alone cannot settle on time versus
  late, so the status is `Done, date not known`.
- `done_on: unknown` is also `Done, date not known`. Do not invent a day to make the label sharper.

The browser and static build both use `statusOf` in `tools/src/timeline/timeline.ts`. All due-date
comparisons below use the effective legal due date and its last day. Today is the current date in
`America/New_York`. **The first matching rule wins:**

| Priority | Display status | Exact condition |
|---:|---|---|
| 1 | `Dropped` | `outcome: dropped`, regardless of today. Cite the source and explain it in `what_happened`. |
| 1 | `Not needed` | `outcome: not-needed`, regardless of today. The condition did not arise; cite that evidence and explain it. |
| 2 | `Done, date not known` | `outcome: done` and `done_on` is `unknown`, or a completion month overlaps the due date without proving early or late. |
| 2 | `Done` | `outcome: done` and the completion day/month-end is on or before the effective due date. |
| 2 | `Done late` | `outcome: done` and the completion day/month-start is after the effective due date. |
| 3 | `Coming up` | Today is on or before the effective due date. This also covers `partly` and `none-found` before the deadline; progress belongs in the narrative. |
| 4 | `Partly done` | The due date has passed and `outcome: partly`. |
| 5 | `Due, not checked since` | The due date has passed and `checked_on` is on or before that due date. The page says when it was last checked. |
| 6 | `Not found yet` | The remaining past-due case: `outcome: none-found` and `checked_on` is after the due date. |

The Past due list contains only `Partly done`, `Due, not checked since`, and `Not found yet`. Next
contains every `Coming up` card tied for the earliest effective due date. `Dropped` and `Not needed`
are outcomes, not accusations or past-due entries.

## `checked_on` and the 14-day warning

`checked_on` means a person actually looked for current evidence on that date. It is not the source
publication date, the last YAML edit date, or a future reminder date. Re-check every `none-found`
outcome on the current day before changing it or refreshing its check date, and record that actual
day. The same applies when resolving an old `to check` note from source material.

`npm run validate` emits `timeline-stale` when a past-due `none-found` or `partly` promise was last
checked **more than 14 days** before the current Vermont date. Exactly 14 days is quiet. The warning
is a prompt to look again, not an error and not proof that anything changed. Future `checked_on`
values are errors, and so is a `done_on` after the current day (`timeline-future-done`).

## The update job

Every other Sunday a scheduled job checks the open cards that are past due or due within 30 days and
opens one pull request: it moves `checked_on` for every card it checked and proposes outcome and text
changes with quotes. A person reviews and merges it. How it works, what the reviewer must check, and
how to run it by hand: [docs/act170-timeline-update-job.md](act170-timeline-update-job.md). Hand edits
still work the same way; the job only ever adds to a card's citations, and a later run merges hand
edits on its branch.

## Adding or updating a promise and its evidence

1. **Read the authority first.** Establish the actor, original due date, kind of commitment, and
   any condition. Open every source used for the outcome yourself. Use a primary document when it
   exists. If only a secondary report is available, identify it as secondary in the source `note`
   and in the public narrative.
2. **Capture what you cite.** For any `*.vermont.gov` URL, run this from the repository root:

   ```sh
   npm run vt:fetch -- <url> --out <dir>
   ```

   Do not substitute curl, a browser, or a generic web extractor for those hosts. Follow the repo's
   intake conventions for other hosts. Add or update the local file and its `provenance.yaml`
   record, including source URL, retrieval date, byte count, and hash. Read the saved source rather
   than relying on a search-result snippet.
3. **Add the source entry.** Use its real title, publisher, URL, and publication date. Add `file`
   for the local copy and a `note` when readers need to know an evidence limit.
4. **Add or edit the promise.** Keep its first `due`; use `later_dues` for actual date changes.
   Distinguish `by` from `owner`, link genuinely separate cards through `related`, and write
   `what_happened` only as far as the opened evidence goes. Add precise `evidence` locators and set
   `checked_on` to the day you checked.
5. **Keep meeting counts deliberate.** Update optional `groups` tuples only from minutes that show
   a held meeting. Do not infer statewide completion counts from the dates of tracker log lines.
   Pin a historical “as of” count to its stated checked-date snapshot rather than letting
   later tracker edits silently rewrite history.
6. **Test factual behavior.** For a code or public-data behavior fix, add a focused regression test
   first and watch it fail for the intended reason. Source-linked tuple tests should compare the
   date, URL, locator, and condition to the local source, not just pin an ID or count.
7. **Rebuild and inspect the page.** Run the local checks below, then read the changed card and its
   links in `site/dist/timeline/index.html` or the local site. Check hidden status notes and dynamic
   branches with tests, not by falsifying current evidence to make a branch appear.

### Secondary sources: the December 18 lesson

On December 28, 2026, the original December 18 facilitator update could not be found. A likely
Kingdom East URL was a 404, and the source link in Downs Rachlin Martin's December 21 report opened
an unrelated Group 11 agenda. The filed law-firm report is usable only as a **secondary report** of
the facilitator update; the cards say who is reporting it and retain the evidence limit.

The lesson is to open cited links and label the evidence actually in hand. A similar-looking URL or
a reporter's source hyperlink does not turn a copy into the original. This is a historical record of
the checks already made, **not** a permanent requirement to repeat that manual search on every
maintenance pass. Recheck when updating an affected open item or responding to a freshness warning;
if an original is later found and opened, cite it directly and update the qualification.

## Finding nothing is not proving a deadline was missed

`none-found` records an evidence limit as of `checked_on`: the search did not find a public outcome.
It does not prove that the work was not done, that the responsible party failed, or that a legal
deadline was missed. An empty search result is not outcome evidence. Preserve useful partial or
contrary evidence in `what_happened` and explain the remaining gap.

`Missed` is never a display status. Public narrative may say a deadline was missed only when an
opened, cited source says so. A source-backed completion date can instead support `Done late`.
Likewise, “not checked since” means the deadline passed after the last check; it is not a negative
finding about the owner. Never simplify these distinctions to make a card shorter or more dramatic.

## Static and browser behavior

`npm run build:data` copies the YAML to `site/src/generated/act170-timeline.json`. The Astro build
uses that JSON plus the existing tracker logs to make the complete static page, including all cards,
sources, folds, statuses, Today lists, and a marker based on the build's Vermont date. With
JavaScript off, the page opens at the top and a `<noscript>` note gives its build date. Printing
shows every card in order.

In a browser, the shared status functions recalculate statuses, notes, Past due, Next, and the Today
marker for the current Vermont date. On a fresh navigation without a fragment, the page scrolls to
Today and aligns once more after fonts load unless the reader has moved. A card fragment stays on
that card; reload and Back/Forward keep the reader's position. Script failures leave the static page
unchanged. Editing YAML therefore requires both `build:data` and a site build before the built page
can be audited.

## Local checks

Run these from the repository root unless a command says otherwise:

```sh
npm run validate
npm run build:data
npx vitest run tools/src/timeline/timeline.test.ts tools/src/validate/act170-timeline.test.ts tools/src/validate/act170-timeline.real.test.ts site/src/lib/timeline.test.ts site/src/lib/timeline.real.test.ts site/src/lib/timeline-page.test.ts site/src/scripts/timeline.test.ts tools/src/timeline-update/
```

Wording and outcome pins read the frozen first edition,
`tools/src/validate/fixtures/act170-timeline-2026-12-28.yaml`, not the live file, so card updates do
not break them. Do not edit that copy to make a test pass.

```sh
npm run typecheck
cd site && npm run build
cd site && npm run check
```

Run `npx vitest run` from the root before committing. For interactive inspection, `npm run dev`
rebuilds generated data and starts the local Astro server. Compare warnings and page/test counts
with the current baseline; investigate new findings instead of treating them as background noise.
Do not run the weekly tracker job for timeline maintenance.
