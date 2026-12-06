# Group tracker pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every published merger-study committee a page at `/groupings/<n>/tracker/` rendered from one editable markdown file, with a build that fails when a file is malformed.

**Architecture:** A `trackers` Astro content collection holds one `<n>.md` per committee (metadata-only frontmatter, four `##` sections in the body). A pure module, `site/src/lib/tracker.ts`, validates a body and the set of files against the published committees. The route calls it while building paths, so a bad file stops the build; a vitest suite runs the same checks over the real files in CI.

**Tech Stack:** TypeScript, vitest, Astro 7 content collections (Sätteri markdown), `yaml` (already a root dependency).

**Spec:** `docs/superpowers/specs/2026-12-06-group-tracker-pages-design.md`

## Global Constraints

- Work in the worktree `/workspace/vt-trackers`, branch `feat/group-trackers` (from `origin/main`). Do not push or open a PR; hand back when done. The main checkout at `/workspace/vt-education-budget-review` is on another branch with an open PR; do not touch it.
- Section names, exactly and in this order: `People`, `Summary`, `Next Meeting`, `Log`. Each is a `##` heading. A `###` inside a section is not a section.
- Placeholder text for an uncollected section: `Not yet collected.`
- Log entry line: `- [YYYY-MM-DD](https://…) — outcome` or `- YYYY-MM-DD — outcome`. Newest first, strictly.
- Trackers exist for exactly the committees `publishedCommittees()` returns (`site/src/lib/groupings.ts`). Today that is 18: 1–5, 7–15, 17–20. Groups 6 and 16 are dissolved and get no tracker.
- Frontmatter: `group` (positive integer, equals the filename) and `last_updated` (date). Nothing else.
- Body is plain GFM: no MDX, raw HTML or components (ContentTools compatibility).
- All text a visitor reads is written at a 5th-grade reading level (AGENT.md, first section). Contact info is shown openly.
- Tests are `*.test.ts` beside the code; vitest includes `site/**/*.test.ts`.
- Full check before handing back: `npm run typecheck`, `npx vitest run`, `cd site && npm run build && npm run check`.

## Review Focus

Failure modes the spec implies but a happy-path test would miss. Each has a test in the task that owns the code.

1. A file saved with Windows line endings (CRLF) by an editor or a job: must parse exactly like LF. (Task 1)
2. A Log line typed with `-` or `–` instead of `—` between date and outcome: accepted. (Task 1)
3. A Log date that is shaped right but not on the calendar (`2026-02-30`): rejected, naming the line. (Task 1)
4. Two Log entries on the same date: rejected, because "strictly newest first" is the rule. (Task 1)
5. A minutes link that is not `http(s)://` (`javascript:…`, a relative path): rejected. (Task 1)

---

### Task 1: Tracker parser and set check

**Files:**
- Create: `site/src/lib/tracker.ts`
- Test: `site/src/lib/tracker.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces (Tasks 2 and 3 import these):
  ```ts
  export const SECTION_NAMES = ['People', 'Summary', 'Next Meeting', 'Log'] as const;
  export type SectionName = (typeof SECTION_NAMES)[number];
  export const PLACEHOLDER = 'Not yet collected.';
  export interface LogEntry { date: string; minutesUrl: string | null; outcome: string }
  export interface ParsedTracker { sections: Record<SectionName, string>; log: LogEntry[] }
  export class TrackerError extends Error {}
  export function parseTracker(body: string): ParsedTracker;           // throws TrackerError
  export function checkTrackerSet(
    entries: { id: string; group: number }[],
    committeeNumbers: number[],
  ): string[];                                                         // [] when fine
  ```

- [ ] **Step 0: Set up the worktree**

Run in `/workspace/vt-trackers`: `npm ci`, then `cp -r /workspace/vt-education-budget-review/site/src/generated site/src/generated` (that folder is gitignored; the pages import it). If `astro build` later needs other ignored data, copy it the same way rather than rebuilding it. Confirm `npx vitest run site/src/lib/groupings.test.ts` passes.

- [ ] **Step 1: Write the failing tests** in `site/src/lib/tracker.test.ts`. Build a `body(overrides)` helper that returns a valid four-section body (People list, one-line Summary, one-line Next Meeting, a two-entry Log: `- [2026-12-04](https://example.org/m1) — Voted to ask for a map change.` then `- 2026-11-20 — Met for the first time.`). Tests, by name, with assertions:
  - `parses a valid body`: `log` equals `[{date:'2026-12-04', minutesUrl:'https://example.org/m1', outcome:'Voted to ask for a map change.'}, {date:'2026-11-20', minutesUrl:null, outcome:'Met for the first time.'}]`; `sections.Summary` is the summary line.
  - `rejects a missing section`: body without `## Next Meeting` throws `TrackerError` whose message contains `Next Meeting`.
  - `rejects sections out of order` (Summary before People), `rejects a fifth ## section`, and `ignores ### headings inside a section` (parses fine).
  - `rejects text before the first heading`, `rejects an empty section` (heading with only blank lines).
  - `accepts the placeholder as the whole Log` → `log` is `[]`; `rejects any other non-entry line in the Log` (message contains the line).
  - `rejects a Log that is not newest first` and `rejects two entries on the same date`; both messages contain the offending dates.
  - Review Focus 1: `parses CRLF line endings the same as LF` (`body().replace(/\n/g, '\r\n')` equals the LF result).
  - Review Focus 2: `accepts - and – as the separator` (two entries, one each).
  - Review Focus 3: `rejects a date that is not on the calendar` (`2026-02-30`; message contains it).
  - Review Focus 5: `rejects a minutes link that is not http(s)` for `javascript:alert(1)` and `/minutes/1`.
  - `rejects an entry with no outcome`.
  - `checkTrackerSet`: returns `[]` when ids `['1','2']` with groups `[1,2]` match committees `[1,2]`; a missing tracker returns one message containing `group 3`; a file for a non-committee (`'6'`) returns a message containing `6`; id `'7'` with `group: 8` returns a message containing both `7` and `8`.

- [ ] **Step 2: Run to verify failure.** `npx vitest run site/src/lib/tracker.test.ts` → FAIL (module not found).

- [ ] **Step 3: Implement the interfaces above in `site/src/lib/tracker.ts`.** Pure functions, no Astro imports. Split the body on lines starting `## ` (normalise `\r\n` first). Every error message names the section or line at fault, so a person reading a failed build knows what to fix. Entry lines are those starting `- `; accept `—`, `–` and ` - ` as the separator; validate the date with `Date.UTC` round-trip.

- [ ] **Step 4: Run to verify pass.** `npx vitest run site/src/lib/tracker.test.ts` → all PASS.

- [ ] **Step 5: Commit.** `git add site/src/lib/tracker.ts site/src/lib/tracker.test.ts && git commit -m "site: tracker file parser and set check"`

---

### Task 2: Content collection, skeleton files, format doc, real-file test

**Files:**
- Modify: `site/src/content.config.ts` (add `trackers`, export it)
- Create: `site/src/content/trackers/<n>.md` for each published committee number (18)
- Create: `docs/trackers.md`
- Test: `site/src/lib/trackers.real.test.ts`

**Interfaces:**
- Consumes: `parseTracker`, `checkTrackerSet` from Task 1; `publishedCommittees`, `Reassignment` from `site/src/lib/groupings.ts`.
- Produces: collection `'trackers'` (entry `id` = `"7"`, `data.group: number`, `data.last_updated: Date`, `body: string`) that Task 3 reads.

- [ ] **Step 1: Write the failing test** `site/src/lib/trackers.real.test.ts`. It reads every `site/src/content/trackers/*.md` (split the `---` frontmatter, parse with `yaml`), and the committee numbers from `registry/groupings.yaml` via `publishedCommittees(doc.reassignment).map(c => c.number)`. Paths through `new URL('../content/trackers/', import.meta.url)` and `new URL('../../../registry/groupings.yaml', import.meta.url)`. Tests:
  - `every tracker file parses` — `parseTracker(body)` does not throw for each file (name the file in the failure).
  - `trackers match the published committees` — `checkTrackerSet(files.map(f => ({id, group: frontmatter.group})), committeeNumbers)` equals `[]`.
  - `frontmatter has only group and last_updated` — keys sorted equal `['group','last_updated']`.
  Must not skip when files are absent; it should fail (no trackers means the committee check fails).

- [ ] **Step 2: Run to verify failure.** `npx vitest run site/src/lib/trackers.real.test.ts` → FAIL (18 missing trackers).

- [ ] **Step 3: Add the collection** to `site/src/content.config.ts`: `glob({ pattern: '*.md', base: './src/content/trackers' })`, schema `z.object({ group: z.number().int().positive(), last_updated: z.coerce.date() })`.

- [ ] **Step 4: Generate the 18 skeleton files** with a throwaway `npx tsx -e` run (do not commit the script): for each committee from `publishedCommittees(groupings.json's reassignment)`, write `site/src/content/trackers/<n>.md` with frontmatter `group: <n>`, `last_updated: 2026-12-06`, and the four `##` sections each holding `Not yet collected.`. Check `ls site/src/content/trackers | wc -l` is 18 and `6.md`, `16.md` do not exist.

- [ ] **Step 5: Write `docs/trackers.md`** for people and the future scheduled job: where the files live, the exact format (copy the example from the spec), each rule the parser enforces, how a group gets or loses a tracker, and the ContentTools constraint (plain GFM body only). Link the spec.

- [ ] **Step 6: Run to verify pass.** `npx vitest run site/src/lib/trackers.real.test.ts` → PASS.

- [ ] **Step 7: Commit.** `git add site/src/content.config.ts site/src/content/trackers docs/trackers.md site/src/lib/trackers.real.test.ts && git commit -m "site: trackers collection with a skeleton file per published group"`

---

### Task 3: Route and links

**Files:**
- Create: `site/src/pages/groupings/[number]/tracker.astro`
- Modify: `site/src/pages/groupings/[number].astro` (link, committee branch only, after the lede paragraph)
- Modify: `site/src/pages/groupings/index.astro` (link on each committee card only)

**Interfaces:**
- Consumes: collection `'trackers'` (Task 2); `parseTracker`, `checkTrackerSet` (Task 1); `publishedCommittees`, `longDate`, `Committee` from `site/src/lib/groupings.ts`; `Base.astro`; `groupings.json`.
- Produces: pages `/groupings/<n>/tracker/` for the published committees.

- [ ] **Step 1: Write the route.** `getStaticPaths()` loads `getCollection('trackers')` and the committees; runs `checkTrackerSet`; if it returns messages, `throw new Error` with them joined by newlines; runs `parseTracker(entry.body ?? '')` on every entry, rethrowing with the entry id in the message; returns one path per committee with props `{ entry, committee }`. The page: back link to `/groupings/<n>/` ("← Back to {committee.name}"), `<h1>{committee.name}: tracker</h1>`, a lede saying in plain words who is in the group, how it is doing, when it meets next, and what it has done, a line `Last updated {longDate(...)}` built from `entry.data.last_updated` (ISO date string passed to `longDate`), then `<Content />` from `render(entry)`. Use the same `<Base title=… >` and `base` pattern as the explanations and grouping pages.

- [ ] **Step 2: Link from the grouping page.** In `[number].astro`, load the tracker ids with `getCollection('trackers')`; when the committee exists and its id is present, add a paragraph under the lede: a link to `${base}/groupings/${n}/tracker/` with plain-words text such as "See how this group is doing: who is on it, when it meets, and what it has done." Dissolved groups show no link.

- [ ] **Step 3: Link from the index.** In `index.astro`'s committee-card branch only, add a small second link `Tracker` to the card when that committee has a tracker. The fallback branch (no roster published) and the dissolved list get none.

- [ ] **Step 4: Build and check the output.** Run `cd site && npm run build`. Expected: succeeds; then
  - `site/dist/groupings/1/tracker/index.html` and the 17 others exist (18 total, `ls site/dist/groupings/*/tracker/index.html | wc -l` → `18`);
  - `site/dist/groupings/6/tracker/` and `.../16/tracker/` do not exist;
  - `site/dist/groupings/1/tracker/index.html` contains `Last updated` and all four headings;
  - `site/dist/groupings/1/index.html` links to `/groupings/1/tracker/`, and `site/dist/groupings/6/index.html` does not contain `/tracker/`.

- [ ] **Step 5: Prove the build stops on a bad file.** Temporarily swap the two entries' dates in a copy of a tracker (e.g. put an older date above a newer one in `1.md`), run `cd site && npm run build`, and confirm it fails with a message naming file `1` and the two dates. Restore with `git checkout site/src/content/trackers/1.md`; confirm `git status` is clean.

- [ ] **Step 6: Full check.** `npm run typecheck`, `npx vitest run`, `cd site && npm run check`. All pass.

- [ ] **Step 7: Commit.** `git add site/src/pages && git commit -m "site: /groupings/<n>/tracker/ pages and links to them"`

- [ ] **Step 8: Hand back.** Do not push. Report the three commits, the 18 pages, and the failing-build proof from Step 5.
