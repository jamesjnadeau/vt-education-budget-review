# Group tracker pages — design

**Date:** 2026-12-06
**Status:** awaiting approval (small change: skeleton only)

## Intent

A public hub where anyone — the maintainer first, then any resident — can see how each
merger-study group is doing: who sits on it, where it stands, when it meets next, and what
it has done. Each group gets one page at `/groupings/<n>/tracker/`, backed by one markdown
file that people edit by hand now, that the maintainer's ContentTools editor edits later,
and that a scheduled job will keep current after that.

This change builds the skeleton only: the route, the content format, validation, and an
empty-but-valid file per group.

## Goals

- `/groupings/<n>/tracker/` exists for every group on the facilitators' published committee
  list (18 today) and for no other.
- Each page shows four sections in order: **People**, **Summary**, **Next Meeting**, **Log**.
- The Log lists meetings newest first. Each date links to the minutes when there are any.
  Each entry carries a one-sentence outcome.
- People lists the facilitator and the assigned members with contact info, as published.
  These are public officials in a public role; contact info is shown openly (user decision).
- The page shows when the file was last updated, so a stale tracker looks stale.
- Each group's existing `/groupings/<n>/` page links to its tracker.

## Non-goals

- The scheduled job, and any scraping or data-gathering logic.
- ContentTools integration. The format must not rule it out; nothing is wired up.
- Real content. Skeleton files hold placeholders ("Not yet collected.").
- A separate hub/index page. The existing `/groupings/` list gains a link per row.

## Anti-goals

- A tracker that reads as authoritative while holding guesses. Placeholders say plainly that
  nothing has been collected; every Log entry should link to something a reader can check.
- The page showing something other than what the file says (see "Order is validated, not
  fixed up").

## Constraints

- Static Astro site; Netlify runs validation before build, and a failed build leaves the old
  site live.
- Dissolved groups get no tracker. "Published committees" is `publishedCommittees()` in
  `site/src/lib/groupings.ts`; the tracker routes follow it, so a roster change moves them.
- ContentTools edits markdown entries with frontmatter and sends changes as pull requests.
  So the body is plain GFM: `##` headings, lists, links. No MDX, raw HTML or components.

## Approaches considered

- **A. Markdown only.** Simplest; nothing checks the file, and nothing else can read from it.
- **B. All frontmatter.** Strongest validation; no longer "a markdown file we can edit", and
  a YAML log is awkward in an in-page editor that only edits the body.
- **C. Markdown body, metadata-only frontmatter, build-time check.** *Chosen by the user.*
  Matches the request, works for hand edits, a job and ContentTools alike, and still catches
  breakage.

## Design

**File.** `site/src/content/trackers/<n>.md`, one per published committee.

```md
---
group: 7
last_updated: 2026-12-04
---
## People
- **Facilitator:** Name — email, phone
- Member Name (District) — email, phone

## Summary
One short paragraph.

## Next Meeting
[Dec 18, 6pm — agenda](https://…) · place, how to attend

## Log
- [2026-12-04](https://…minutes) — One-sentence outcome.
- 2026-11-20 — Outcome; no minutes posted.
```

**Collection.** A `trackers` content collection (glob `*.md`) beside `explanations`, with a
zod schema: `group` (positive int, must equal the filename), `last_updated` (date).

**Validation** (`site/src/lib/tracker.ts`, unit-tested, and run when the pages build, so a bad
file fails the build):
1. Exactly four `##` sections: People, Summary, Next Meeting, Log, in that order.
2. Every Log line is `- [YYYY-MM-DD](url) — outcome` or `- YYYY-MM-DD — outcome`.
3. Log dates are strictly newest first.
4. A tracker file exists for every published committee, and for no dissolved group.

**Order is validated, not fixed up.** The page could sort the Log at render time, but then
the editor would show one order and the page another. A file out of order fails the build
instead, and the file stays the single source of truth.

**Route.** `site/src/pages/groupings/[number]/tracker.astro` beside the existing
`[number].astro`, using `Base.astro`. It renders the collection entry and "Last updated".
The `/groupings/<n>/` page and the `/groupings/` list link to the tracker when one exists.

**Skeleton.** 18 files generated once, each with `last_updated` set to the creation date and
placeholder text in all four sections.

## Calls I made (change any)

- Build fails on a malformed Log line rather than rendering it raw. Revisit when the job
  exists; the validation philosophy of the repo is that nothing unvalidated ships.
- I left out the optional `sources` frontmatter I mentioned earlier. Log links cover it.
- The Next Meeting section is free-form for now. It can be parsed (first link = meeting) later.
- The `/groupings/` list gets a per-row link rather than a new hub page.

## Left to the builder

Exact page styling (match existing grouping pages); placeholder wording; the one-off script
that writes the 18 files; where in `package.json` the check runs; test file layout.
Confirm during build that `[number].astro` and `[number]/tracker.astro` coexist under the
site's trailing-slash setting.
