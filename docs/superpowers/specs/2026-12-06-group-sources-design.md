# Group sources — design

**Date:** 2026-12-06
**Status:** awaiting approval (small change)

## Intent

The Sunday job that keeps the group trackers current needs to know where each merger-study
group's information lives. The Vermont Learning Collaborative (VLC) will not host a statewide
page. It says agendas and minutes sit on each member district's or supervisory union's own site,
and it publishes a Merger Committee Directory (PDF, updated 2026-10-09) listing an Act 170
page for every member district. This change stores those links, per group, as checked data the
job reads and readers can see.

## Goals

- One registry file lists, for each published committee, the web pages where its agendas,
  minutes, members and meeting dates are posted.
- It is validated on every PR like the other registry data.
- It is seeded once from the VLC directory, and each link is marked unchecked until a person
  has looked at it.
- Each tracker page shows its links under the markdown, as "Where this comes from".
- The Sunday job can read it, and can propose new links without changing what a person checked.

## Non-goals

- The Sunday job itself, and any fetching or scraping of these pages.
- Link liveness checks (the existing `collect --check-urls` covers collector sources only;
  extending it is a later, separate change).
- Storing page contents, meeting dates, minutes or people. Those belong in the tracker files.

## Anti-goals

- A link list that looks authoritative and is stale. Every entry says where we learned of it,
  when, and whether a person has checked it, and the page says so.
- Membership drift: the directory is a PDF that disagrees with the VLC's own later group lists
  in places. It supplies URLs only; which districts are in a group stays in
  `registry/groupings.yaml`.

## Constraints

- Follow repo conventions: JSON Schema in `schemas/`, hooked into `tools/src/cli/validate.ts`
  (errors block, warnings do not), data copied to `site/src/generated/` by `build:data`.
- Source documents are kept with checksums under `intake/` (LFS), as for every other source.
- Anything on `*.vermont.gov` is fetched with `npm run vt:fetch` (AGENT.md). Nothing in the
  directory is on vermont.gov today; the rule matters to the job.
- Page text at a 5th-grade reading level.

## Approaches considered

- **A. Frontmatter in each tracker file.** Next to the page, but the weekly job rewrites that
  file, so checked inputs would sit beside generated output. Strict frontmatter also gains a
  field ContentTools would edit.
- **B. One registry file.** *Chosen by the user.* Inputs stay separate from generated pages,
  validated like other registry data, and the job only reads it.
- **C. Reuse `collectors/`.** Free liveness checks, but it is keyed by supervisory union for
  budget documents, not by group.

## Design

**File.** `registry/group-sources.yaml`, schema `schemas/group-sources-1.0.schema.json`.

```yaml
schema_version: "1.0"
documents:                       # how we learned of the links
  - id: vlc-directory-2026-10-09
    publisher: Vermont Learning Collaborative
    title: Merger Committee Directory - Committee Resources
    url: https://img1.wsimg.com/…/Merger%20Committee%20Directory…pdf
    published_date: 2026-10-09
    retrieved_date: 2026-12-06
    retrieved_by: "…"
groups:
  - group: 10
    sites:
      - url: https://www.ccsuvt.net/act-170-school-transformation
        owner: Caledonia Central Supervisory Union     # whose site, as the directory writes it
        districts: [Cabot School District, Danville School District, Peacham School District]
        listed_by: vlc-directory-2026-10-09            # an id from `documents`
        verified: false
        # when true: verified_date, verified_by
        note: optional
```

- One entry per (group, URL). A URL several districts share is one entry listing them all in
  `districts`. A URL that serves two groups appears under each.
- `districts` are the names as the directory writes them. They are information for readers and
  the job, not a membership list.
- `kind` (committee page, board page, home page) is left out: the directory does not say, and
  guessing would be an unchecked claim. Add it when a person classifies a link.

**Validation** (errors unless noted):
1. Matches the schema; every `url` is `http(s)`; `listed_by` names an entry in `documents`.
2. Each `group` is a published committee. A group listed twice, or a URL twice within a group,
   is an error.
3. A published committee with no sites is a **warning**, not an error: a new group should not
   block a deploy before anyone has found its links.
4. `verified: true` requires `verified_date` and `verified_by`.

**Seeding.** A throwaway script reads the directory's text (`pdftotext -layout`), maps "Group
Seventeen" to 17, and writes the YAML. It then compares the directory's district names with each
committee's roster in `registry/groupings.yaml` and prints every difference; the registry wins,
and differences go in the PR description. The PDF is added to `intake/vlc-act170/` with a
`provenance.yaml` entry and checksum (needs git-lfs). All entries start `verified: false`.

**Site.** `build:data` writes `site/src/generated/group-sources.json`. Under the markdown,
`tracker.astro` renders "Where this comes from": each site's owner linking to its URL, which
districts it covers, and a "not checked" tag when `verified` is false. A group with no sites shows
nothing. The four markdown sections are unchanged.

**For the Sunday job** (not built here): read this file; propose new links as added entries with
`verified: false` in a PR; never edit an entry where `verified: true`.

## Calls I made (change any)

- No `kind` field (above).
- A group with no links is a warning, not an error.
- Directory names are stored as written; the registry decides membership.
- This work is stacked on the tracker PR (#108), because it edits `tracker.astro`. If #108
  merges first, this branch rebases onto `main`.

## Left to the builder

Exact schema wording; where in `validate.ts` and `build-data.ts` the hooks go; the throwaway
extraction script (not committed); page styling for the list; test layout.
