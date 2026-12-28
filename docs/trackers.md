# Group tracker files

Each merger-study group on the facilitators' published list has a public tracker page at
`/groupings/<n>/tracker/`. The page is one markdown file. People edit it by hand today; a
scheduled job and the ContentTools editor are meant to edit it later. Design:
[docs/superpowers/specs/2026-12-06-group-tracker-pages-design.md](superpowers/specs/2026-12-06-group-tracker-pages-design.md).

## Where

`site/src/content/trackers/<n>.md`, where `<n>` is the group number. A group has a file if and
only if it is a published committee (`publishedCommittees()` in `site/src/lib/groupings.ts`).
Dissolved groups have none. If the facilitators' roster changes, add or delete files to match;
the build tells you which.

## Format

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

Frontmatter has exactly two fields: `group` (must equal the file name) and `last_updated`
(the date someone last changed the content; the page shows it).

## Rules the build enforces

A file that breaks one of these fails `astro build` and `npx vitest run`, naming the file, the
line number in that file, and the problem. The old site stays live. (A missing section has no
one line to point at, so that error names only the file.)

1. The body has exactly four `##` sections, in this order: People, Summary, Next Meeting, Log.
   A `###` inside a section is fine. Nothing may come before the first `##`. No `#` headings, no
   underlined headings (a line of only `=` or `-` under text), and no `##` inside a code block.
2. No section is empty. If nothing is known, write `Not yet collected.`
3. Each Log line is `- [YYYY-MM-DD](minutes link) — outcome` or `- YYYY-MM-DD — outcome`. The
   bullet may be `-`, `*` or `+`; the dash may be `—`, `–` or `-`. The date must be a real
   date. A minutes link must start with `http://` or `https://`. Each entry is one line at the
   left edge: no wrapped text, no indented sub-items. Keep the outcome to one sentence (this is
   not checked).
4. Log dates go newest first, with no date twice. The page shows the Log as written; it does
   not re-sort it, so what an editor shows is what the page shows.
5. A Log with no meetings yet is the single line `Not yet collected.`
6. No raw HTML or comments anywhere (`<https://…>` links are fine). A link may go to `http`,
   `https`, `mailto`, `tel`, or a page on this site; any other kind of link fails.
7. `last_updated` is a plain date like `2026-12-06`, not empty and not a timestamp. The
   frontmatter has no other fields.

## Rules for whoever writes these

- Plain GitHub-flavored markdown only: headings, lists, links, bold. No MDX, raw HTML or
  components. This keeps the files editable in ContentTools, which writes markdown back.
- Page text is read by the public, so write it at a 5th-grade reading level (AGENT.md).
- Contact info is for public officials in a public role and is shown as they published it.
- Link every Log entry to something a reader can check. Do not guess. If a fact is not known,
  say so or leave it as `Not yet collected.`

The parser is `site/src/lib/tracker.ts`; its tests show every rule above.

## On the site

Each tracker page has the site's "Suggest an edit to this page" link, and it opens GitHub's web
editor on that group's file. (The `/groupings/<n>/` page itself is generated from data, so it
keeps the issue link.)

## Where this comes from

Under each tracker's markdown, the page lists the web pages where that group's agendas and
minutes are posted. That list is not in the tracker file. It is built from
`registry/group-sources.yaml` (schema `schemas/group-sources-1.0.schema.json`), one entry per
group and URL, each marked `verified: false` until a person has opened the page. Design:
[docs/superpowers/specs/2026-12-06-group-sources-design.md](superpowers/specs/2026-12-06-group-sources-design.md).
A group with no entry shows no list. Edit that file, not the tracker, to add or fix a link.

## Act 170 timeline

The `/timeline/` page reads these tracker logs for its monthly meeting folds. Its promises,
outcomes, and evidence live separately in `registry/act170-timeline.yaml`. See
[Keeping the Act 170 timeline current](act170-timeline.md) for the fields, status rules, evidence
checks, and local maintenance commands.

## The weekly update

A scheduled job reads the pages in `registry/group-sources.yaml` every Sunday and opens one pull request
with updates to these files for a person to review. See [trackers-weekly-job.md](trackers-weekly-job.md).
The job follows the rules above; it may overwrite text a person wrote when a page disagrees, so check the
"replaces or removes existing text" list in each pull request.
