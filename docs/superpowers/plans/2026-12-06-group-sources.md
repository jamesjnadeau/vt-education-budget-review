# Group sources registry Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Store, per merger-study group, the web pages where its agendas and minutes are posted, as validated registry data seeded from the VLC directory, and show them on each tracker page.

**Architecture:** `registry/group-sources.yaml` (schema-validated, with extra rules in a pure checker) is the single store. `build:data` copies it to `site/src/generated/group-sources.json`; `tracker.astro` renders a "Where this comes from" section from it. A one-off script seeds it from the VLC directory PDF, which is added to `intake/` with a checksum.

**Tech Stack:** TypeScript (tsx, vitest, ajv via `tools/src/validate/schemas.ts`), `yaml`, Astro 7, poppler (`pdfinfo -url`, `pdftotext`).

**Spec:** `docs/superpowers/specs/2026-12-06-group-sources-design.md`

## Global Constraints

- Work in `/workspace/vt-trackers` on branch `feat/group-sources` (stacked on `feat/group-trackers`, PR #108). Before any push, run `gh pr view 108 --json state`; if it is `MERGED`, rebase onto `origin/main` first. Do not open a PR; hand back.
- Data file: `registry/group-sources.yaml`, `schema_version: "1.0"`, schema `schemas/group-sources-1.0.schema.json` (id `urn:vt-budget:schema:group-sources:1.0`), schema name `group-sources`.
- One site entry per (group, URL). `districts` are names as the directory writes them and are not a membership list; membership stays in `registry/groupings.yaml`.
- Fields per site: `url` (http/https), `owner`, `districts` (non-empty), `listed_by` (an `id` in `documents`), `verified` (boolean), `verified_date` and `verified_by` (required when `verified: true`, otherwise absent), `note` (optional). No `kind` field.
- Validation severities: unknown group, duplicate group, duplicate URL within a group, unknown `listed_by` → **error**. A published committee with no sites → **warning**.
- Seeded entries are all `verified: false`. Never set `verified: true` in code.
- The VLC directory PDF goes in `intake/vlc-act170/` with a `provenance.yaml` entry (sha256, bytes, `retrieved_by: "automated fetch by Claude, at James Nadeau's request; not read by a person"`, `document_type: other`). Source URL: `https://img1.wsimg.com/blobby/go/b7b25bf1-1b43-4027-a5c4-bba582a01a30/downloads/9696fc88-4842-4a1c-9160-d8d3687783ee/Merger%20Committee%20Directory%20-%20Committee%20Resourc.pdf?ver=1794837880463`. Published 2026-10-09 (the date in its title on `https://vtlc.org/resources`); retrieved 2026-12-06. Document id in the registry file: `vlc-directory-2026-10-09`.
- Page text at a 5th-grade reading level (AGENT.md).
- Full check before handing back: `npm run typecheck`, `npx vitest run`, `npm run validate`, `npm run build:data`, `cd site && npm run build && npm run check`.

## Review Focus

1. District names with YAML-special characters (`#`, `&`, trailing `.`: "Mount Anthony Union High School District #14", "Lamoille North MUSD & Lamoille USD", "Waits River Valley Union School District #36.") must survive the write-and-read of the YAML unchanged. (Task 3)
2. A URL with `&` and `?` (the `mvsdschools.org` and `mausd.org` directory links) must reach the page as a working link. (Task 3)
3. The same URL listed twice for one group is merged by the seed, and a hand-edited file with that duplicate fails validation. (Tasks 1 and 3)
4. A group with no entry, or the data file missing entirely, must not crash a page or the build: the tracker shows no section. (Task 2)
5. A district the directory lists in one group while the registry roster puts it in another must be reported by the seed, not silently written or dropped. (Task 3)

---

### Task 1: Schema, loader and validation rules

**Files:**
- Create: `schemas/group-sources-1.0.schema.json`
- Create: `tools/src/group-sources.ts`
- Create: `tools/src/validate/group-sources.ts`
- Modify: `tools/src/validate/schemas.ts` (add `'group-sources'` to `SchemaName` and `SCHEMA_IDS`)
- Modify: `tools/src/paths.ts` (add `groupSources: join(REPO_ROOT, 'registry', 'group-sources.yaml')`)
- Modify: `tools/src/cli/validate.ts` (read the file if present, run schema + rules; mirror the `groupings` block, which also supplies the committee numbers)
- Test: `tools/src/validate/group-sources.test.ts`

**Interfaces:**
- Consumes: `validateAgainst(schema, data): SchemaError[]` and `Finding` from `tools/src/validate/`; `operativeGroupings` from `tools/src/committees.ts`.
- Produces (Tasks 2 and 3 use these):
  ```ts
  // tools/src/group-sources.ts
  export interface GroupSite { url: string; owner: string; districts: string[]; listed_by: string;
    verified: boolean; verified_date?: string; verified_by?: string; note?: string }
  export interface GroupSourceDocument { id: string; publisher: string; title: string; url: string;
    published_date: string; retrieved_date: string; retrieved_by: string; note?: string }
  export interface GroupSourcesDoc { schema_version: '1.0'; documents: GroupSourceDocument[];
    groups: { group: number; sites: GroupSite[] }[] }
  export const EMPTY_GROUP_SOURCES: GroupSourcesDoc;           // documents: [], groups: []
  export function readGroupSources(path: string): GroupSourcesDoc;  // absent file -> EMPTY_GROUP_SOURCES

  // tools/src/validate/group-sources.ts
  export function checkGroupSources(data: unknown, file: string, committeeNumbers: readonly number[]): Finding[];
  ```

- [ ] **Step 1: Write the failing tests** in `tools/src/validate/group-sources.test.ts`. Build a `doc()` helper returning a valid document: one `documents` entry (`id: 'vlc-directory-2026-10-09'`), groups 1 and 2 each with one site (`https://example.org/a`, owner, `districts: ['X School District']`, `listed_by` that id, `verified: false`). Tests, each asserting on `validateAgainst('group-sources', …)` or `checkGroupSources(doc, 'f.yaml', [1, 2])`:
  - `accepts a valid document` → schema errors `[]` and findings `[]`.
  - `rejects a non-http url` (`ftp://x`, `javascript:alert(1)`), `rejects empty districts`, `rejects an unknown field` (e.g. `kind`).
  - `verified: true needs verified_date and verified_by` (schema error without them; accepted with both); `verified: false with verified_by is rejected`.
  - Review Focus 3: `errors on a duplicate url within a group` (rule finding, severity `error`, message contains the url); `accepts the same url under two groups`.
  - `errors on a group that is not a published committee` (group 6 with `[1, 2]`), `errors on a group listed twice`, `errors on a listed_by with no matching document`.
  - `warns, not errors, on a published committee with no sites` (committee 3 absent from `groups` → one `warning` whose message contains `3`; also a group present with `sites: []` → same warning).
  - `readGroupSources returns the empty document for a missing file` and `parses an existing file` (write to a temp dir).

- [ ] **Step 2: Run to verify failure.** `npx vitest run tools/src/validate/group-sources.test.ts` → FAIL (modules and schema missing).

- [ ] **Step 3: Implement.** Write the schema (draft 2020-12, `additionalProperties: false` everywhere, `format: uri` plus `pattern: ^https?://` on URLs, `if verified true then require verified_date, verified_by else those absent` via `if/then/else`). Implement `readGroupSources` (parse with `yaml`; `ENOENT` → empty doc; other errors rethrow) and `checkGroupSources` (rule ids: `group-sources-unknown-group`, `-duplicate-group`, `-duplicate-url`, `-unknown-document`, `-no-sites`; the last is `warning`). Register the schema name and path. In `validate.ts`, read the file with `readGroupSources`-compatible raw read (`readData`), add `schemaFindings('group-sources', …)` and `checkGroupSources(data, file, operativeGroupings(groupingsDoc).map((g) => g.number))` inside a `try` that tolerates `ENOENT`; add `groupSources` to `counts` and the summary line.

- [ ] **Step 4: Run to verify pass.** `npx vitest run tools/src/validate/group-sources.test.ts` → all PASS. Then `npm run typecheck` and `npm run validate -- --no-hashes` (no data file yet: must still pass, same output as before apart from the new count).

- [ ] **Step 5: Commit.** `git add schemas tools && git commit -m "tools: group-sources schema, loader and validation rules"`

---

### Task 2: Site data and the "Where this comes from" section

**Files:**
- Modify: `tools/src/cli/build-data.ts` (after the groupings block: `writeJson(join(PATHS.siteGenerated, 'group-sources.json'), readGroupSources(PATHS.groupSources))`)
- Create: `site/src/lib/group-sources.ts`
- Create: `site/src/components/GroupSources.astro`
- Modify: `site/src/pages/groupings/[number]/tracker.astro` (render the component after `<Content />`)
- Modify: `docs/trackers.md` (a short "Where this comes from" section pointing at the registry file)
- Test: `site/src/lib/group-sources.test.ts`

**Interfaces:**
- Consumes: the `GroupSite`, `GroupSourceDocument`, `GroupSourcesDoc` shapes from Task 1 (import types from `../../../tools/src/group-sources.ts`, as `Base.astro` already imports from `tools/src/config.ts`).
- Produces:
  ```ts
  // site/src/lib/group-sources.ts
  export interface GroupSourceView { sites: GroupSite[]; documents: GroupSourceDocument[] }
  export function sourcesForGroup(doc: GroupSourcesDoc, group: number): GroupSourceView | null; // null when the group has no sites
  export function joinNames(names: readonly string[]): string;  // "A", "A and B", "A, B and C"
  ```

- [ ] **Step 1: Write the failing tests** in `site/src/lib/group-sources.test.ts`: `sourcesForGroup` returns `null` for a group not in the doc and for a group with `sites: []`; returns the group's sites in file order with only the `documents` those sites cite (each once, in first-use order); returns `null` for the empty document (Review Focus 4). `joinNames` of `[]` → `''`, one name, two (`A and B`), three (`A, B and C`).

- [ ] **Step 2: Run to verify failure.** `npx vitest run site/src/lib/group-sources.test.ts` → FAIL.

- [ ] **Step 3: Implement** `site/src/lib/group-sources.ts`; the `build-data.ts` line (import `readGroupSources`); `GroupSources.astro` taking `{ view: GroupSourceView }`; and the page change (import `group-sources.json`, call `sourcesForGroup`, render the component only when non-null). Component copy, 5th-grade: heading `Where this comes from`; lede "These are the web pages where this group's meeting papers are posted. We copied the list from {publisher}'s {title} ({date as long date})." (one clause per cited document, joined with `joinNames`); each site is a list item: the owner as a link to `url`, then "Covers {joinNames(districts)}." and, when `verified` is false, a `<span class="tag unverified">not checked</span>`. Add a closing line: "A person has not checked links marked "not checked" yet." only when at least one is unchecked. Add the docs section.

- [ ] **Step 4: Run to verify pass.** `npx vitest run site/src/lib/group-sources.test.ts` → PASS; `npm run build:data` writes `site/src/generated/group-sources.json` equal to `{"schema_version":"1.0","documents":[],"groups":[]}` while the file is absent; `cd site && npm run build` succeeds and `site/dist/groupings/10/tracker/index.html` does not contain `Where this comes from`.

- [ ] **Step 5: Commit.** `git add tools site docs && git commit -m "site: show where each group's information is posted on its tracker page"`

---

### Task 3: Seed from the VLC directory

**Files:**
- Create: `intake/vlc-act170/Merger-Committee-Directory-10.9.26.pdf` (LFS) and an entry in `intake/vlc-act170/provenance.yaml`; a row in `intake/vlc-act170/README.md`'s file table
- Create: `registry/group-sources.yaml`
- Create (not committed): `/workspace/scratch/seed-group-sources.ts`
- Test: `tools/src/validate/group-sources.real.test.ts`

**Interfaces:**
- Consumes: `GroupSourcesDoc` (Task 1); `registry/groupings.yaml` committees' `roster[].name_as_written`.
- Produces: the data file, and a printed report (rows read, differences vs the registry) that goes in the PR description.

- [ ] **Step 1: Write the failing test** `tools/src/validate/group-sources.real.test.ts` over the real file: `validates against the schema` (`validateAgainst('group-sources', data)` is `[]`); `has no errors against the published committees` (`checkGroupSources(...)` has no `error` finding, committee numbers from `operativeGroupings` of `registry/groupings.yaml`); `has a site for every published committee` (no `group-sources-no-sites` warning); `every site is unchecked` (`verified` false); `the directory is a registered intake document` (the file has a `documents` entry whose `id` is `vlc-directory-2026-10-09`, and its `url` equals the `source_url` of the matching `intake/vlc-act170/provenance.yaml` entry; the hash itself is `npm run validate`'s job, so the test does not read the LFS file). Also pinned seed facts (Review Focus 1): group 10 has a site with url `https://www.ccsuvt.net/act-170-school-transformation` whose `districts` are exactly `Cabot School District`, `Danville School District`, `Peacham School District`; the same url appears under groups 11 and 20; group 17 has exactly 4 sites; some district across the file equals `Mount Anthony Union High School District #14` and `Lamoille North MUSD & Lamoille USD`.

- [ ] **Step 2: Run to verify failure.** `npx vitest run tools/src/validate/group-sources.real.test.ts` → FAIL (file missing).

- [ ] **Step 3: Add the source document.** Fetch the PDF with `curl -L` from the source URL above into `intake/vlc-act170/Merger-Committee-Directory-10.9.26.pdf`; confirm 109,983 bytes and sha256 `05fff9c2f496829238b99e243e6d9508a3bc7dd9d0845c6b276e49035615342a` (if the VLC has re-published it, use the new bytes, record their hash, and note the difference). Run `git lfs install --local` if needed; confirm `git lfs ls-files` lists it after staging. Add the `provenance.yaml` entry and README row.

- [ ] **Step 4: Write and run the throwaway seed script.** URLs come from `pdfinfo -url` (complete, unwrapped; a URL that wraps onto a second line is reported twice in a row, so drop consecutive duplicates); rows (group label like `Group Seventeen`, district name, owner) come from `pdftotext -layout`, with a wrapped district name joined to its row. The script must assert: **121 rows**, **54 distinct URLs**, **18 groups** numbered 1–5, 7–15, 17–20 (words → numbers), and that rows and de-duplicated annotations line up one to one. Merge rows with the same (group, URL) into one site with `districts` in directory order; write the YAML with `yaml`'s `stringify` (never string concatenation); every site `verified: false`, `listed_by: vlc-directory-2026-10-09`. Then compare each group's directory district names with that committee's roster `name_as_written` in `registry/groupings.yaml` (ignore case, punctuation and a trailing `.`) and print every directory name not on the roster and every roster district with no directory row. The registry wins; nothing is edited to make them agree.

- [ ] **Step 5: Run to verify pass.** `npx vitest run tools/src/validate/group-sources.real.test.ts` → PASS; `npm run validate` (hashes included) → no errors and no `group-sources-no-sites` warnings.

- [ ] **Step 6: Check the page.** `npm run build:data && cd site && npm run build`. Expected: `site/dist/groupings/10/tracker/index.html` contains `Where this comes from`, `ccsuvt.net` and `not checked`; `site/dist/groupings/17/tracker/index.html` has a link to `https://www.mvsdschools.org/apps/pages/index.jsp?uREC_ID=4483641&amp;type=d&amp;pREC_ID=2774220` (the `&` escaped in the HTML, Review Focus 2). Take a screenshot of `/groupings/10/tracker/` at desktop width and look at it.

- [ ] **Step 7: Commit and hand back.** `git add intake registry tools && git commit -m "registry: seed group sources from the VLC directory (unchecked)"`. Do not push. Report: the three commits, rows/URLs/groups counts, and the full difference report from Step 4 (it goes in the PR description).
