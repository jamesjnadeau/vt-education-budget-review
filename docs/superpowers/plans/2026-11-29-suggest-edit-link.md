# Suggest-an-edit Link Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every page shows "See something wrong? Suggest an edit to this page" between `<main>` and the footer, linking to GitHub's web editor (file-backed pages) or a pre-filled correction issue (generated pages).

**Architecture:** A pure helper `suggestEdit()` in `site/src/lib/suggest-edit.ts` maps a pathname to `{ href, kind }`. `Base.astro` calls it and renders one line. A new issue form template receives the page URL.

**Tech Stack:** Astro 7 static site, TypeScript, Vitest, GitHub issue forms.

**Spec:** `docs/superpowers/specs/2026-11-29-suggest-edit-link-design.md`

## Global Constraints

- Link text: `See something wrong? Suggest an edit to this page.` (the second sentence is the link).
- Edit URL form: `<repo>/edit/main/<path-from-repo-root>`; issue URL form: `<repo>/issues/new?template=page-correction.yml&...`.
- Repo URL falls back to `https://github.com/jamesjnadeau/vt-education-budget-review` when `CONFIG.repositoryUrl` is null.
- Generated pages (su, town, groupings, my/..., and any unmapped path) get the extra line: `These numbers come from AOE data and the model, so file an issue and we'll trace it to the source.`
- No per-page edits; no feedback form; no triage automation.
- Verify with `cd site && npm run build && npm run check`, `npx vitest run` (root), `npm run typecheck`.

## Review Focus

- Site served under a base path (`BASE_URL` not `/`): pathname must be stripped of the base before lookup.
- Path without trailing slash or with query/hash: normalize to the trailing-slash form before lookup (`trailingSlash: 'always'`).
- Explanation slug that has no markdown file: must fall back to the issue link, not a dead edit link.
- `/explanations/rss.xml` and other non-HTML routes never go through `Base`; no handling needed, but an unknown path must still yield a valid issue URL.
- Page URL/title containing `&`, `?`, or non-ASCII characters must be URL-encoded in the issue link.

## File Structure

- Create `site/src/lib/suggest-edit.ts` — pure mapping, no Astro imports.
- Create `site/src/lib/suggest-edit.test.ts` — unit tests, including a disk-existence check of every mapped file.
- Create `.github/ISSUE_TEMPLATE/page-correction.yml` — issue form.
- Modify `site/src/layouts/Base.astro` — render the line after `</main>`.
- Modify `site/src/styles/global.css` — `.suggest-edit` styles.

---

### Task 1: `suggestEdit` helper

**Files:**
- Create: `site/src/lib/suggest-edit.ts`
- Test: `site/src/lib/suggest-edit.test.ts`

**Interfaces:**
- Produces:
  - `export const FALLBACK_REPO_URL = 'https://github.com/jamesjnadeau/vt-education-budget-review'`
  - `export const STATIC_PAGE_SOURCES: Record<string, string>` — pathname (trailing slash, no base) to repo-relative file. Entries: `/`→`site/src/pages/index.astro`; `/admin/coverage/`→`.../admin/coverage.astro`; `/changelog/`, `/combiner/`, `/contribute/`, `/contribute/thanks/`, `/explanations/`, `/groupings/`, `/methodology/`, `/methodology/small-sparse/`, `/model/`, `/my/`, `/small-sparse/`, `/su/`, `/who-made-this/`, `/who-made-this/thanks/` → their `index.astro` (or `small-sparse.astro`, `coverage.astro`) under `site/src/pages/`.
  - `export type SuggestEdit = { kind: 'edit' | 'issue'; href: string; generated: boolean }`
  - `export function suggestEdit(input: { pathname: string; title: string; pageUrl: string; repoUrl: string | null; base?: string; explanationIds: readonly string[] }): SuggestEdit`
    - Strip `base` prefix, normalize to a leading and trailing slash, drop query/hash.
    - In `STATIC_PAGE_SOURCES` → `kind: 'edit'`, `generated: false`.
    - `/explanations/<id>/` with `id` in `explanationIds` → edit `site/src/content/explanations/<id>.md`, `generated: false`.
    - Otherwise → `kind: 'issue'`, `generated: true`, href with params `template=page-correction.yml`, `title=Page correction: <pathname>`, `page_url=<pageUrl>`.

- [ ] **Step 1: Write failing tests** in `suggest-edit.test.ts` (import `existsSync` and resolve from repo root `../../..`):
  - `static page maps to edit URL`: `/methodology/` → `https://github.com/jamesjnadeau/vt-education-budget-review/edit/main/site/src/pages/methodology/index.astro`, kind `edit`, generated false.
  - `every static source exists on disk`: for each entry in `STATIC_PAGE_SOURCES`, `existsSync(root/file)` is true.
  - `known explanation maps to its markdown`: `/explanations/vt-4-glossary/` with `explanationIds: ['vt-4-glossary']` → edit `.../site/src/content/explanations/vt-4-glossary.md`.
  - `unknown explanation falls back to issue` (Review Focus): `/explanations/nope/` → kind `issue`.
  - `generated page gets issue link`: `/su/addison-central/` → kind `issue`, generated true, href starts `.../issues/new?template=page-correction.yml`.
  - `base path is stripped`: `base: '/vsb'`, pathname `/vsb/changelog/` → edit of `changelog/index.astro`.
  - `missing trailing slash and query are normalized`: `/changelog?x=1#top` → same edit href.
  - `issue link encodes special characters`: title `A & B?`, pageUrl `https://x.test/su/é/?a=1&b=2` → parsing href with `new URL` returns exactly those values from `searchParams`.
  - `null repoUrl uses fallback`.
- [ ] **Step 2:** Run `npx vitest run site/src/lib/suggest-edit.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3:** Implement the module per the Interfaces block; build issue URL with `URLSearchParams`.
- [ ] **Step 4:** Re-run. Expected: all PASS.
- [ ] **Step 5:** `git add site/src/lib/suggest-edit*.ts && git commit -m "feat(site): suggestEdit helper maps pages to GitHub edit or issue links"`

### Task 2: Issue template

**Files:**
- Create: `.github/ISSUE_TEMPLATE/page-correction.yml`

- [ ] **Step 1:** Create an issue form modelled on `budget-intake.yml` (name `Report a problem on a page`, `title: "Page correction: "`, `labels: [page-correction]`). Fields, in order: `input` id `page_url` (required, label "Page"), `textarea` id `wrong` (required, "What looks wrong?"), `textarea` id `should_say` (required, "What should it say, and where is that published?"), `input` id `source_url` (optional, "Link to the source"). Opening markdown: one sentence saying a person reads every report and nothing changes on the site until it is checked.
- [ ] **Step 2:** Validate: `yq '.body | length' .github/ISSUE_TEMPLATE/page-correction.yml` prints `5`, and `yq '.body[].id' ...` lists `page_url wrong should_say source_url` (plus null for the markdown block).
- [ ] **Step 3:** Commit `feat: page-correction issue form`.

### Task 3: Render the line in `Base.astro`

**Files:**
- Modify: `site/src/layouts/Base.astro` (frontmatter and the gap between `</main>` and `<footer>`, currently lines ~81-85)
- Modify: `site/src/styles/global.css`

**Interfaces:**
- Consumes: `suggestEdit` and `SuggestEdit` from Task 1; `CONFIG.repositoryUrl` from `../../../tools/src/config.ts`; `getCollection('explanations')` ids from `astro:content`.

- [ ] **Step 1:** In the frontmatter, compute `explanationIds` (`(await getCollection('explanations')).map((e) => e.id)`) and `const edit = suggestEdit({ pathname: Astro.url.pathname, title, pageUrl: Astro.url.href, repoUrl: CONFIG.repositoryUrl, base, explanationIds })`.
- [ ] **Step 2:** After `</main>` add `<aside class="suggest-edit" aria-label="Suggest an edit">` containing `See something wrong? <a href={edit.href} rel="noopener">Suggest an edit to this page.</a>` and, only when `edit.generated`, a second `<p>` with the generated-pages sentence from Global Constraints. Edit links get `target="_blank"` is NOT used (same-tab, matching site convention).
- [ ] **Step 3:** CSS: `.suggest-edit` — `max-width: var(--wrap); margin: 0 auto; padding: 0 24px 2.5rem;` muted color (reuse the muted text variable already used by `.footer-*` or `.lede`; check `global.css`), font-size `0.95rem`. `main`'s existing bottom padding stays.
- [ ] **Step 4:** `cd site && npm run build && npm run check`. Expected: build succeeds. Then verify in built output with `grep -c "suggest-edit" site/dist/<page>/index.html` for `/methodology/`, `/explanations/vt-4-glossary/`, one `/su/<slug>/` and `/town/<slug>/`; open the three hrefs with `grep -o 'href="[^"]*" rel="noopener">Suggest'` and confirm: edit to `index.astro`, edit to the `.md`, issue links for su/town. Confirm the generated-pages sentence appears only on su/town.
- [ ] **Step 5:** Look at one page in a browser screenshot to confirm the line sits in the white space above the footer and is readable on mobile width.
- [ ] **Step 6:** `npx vitest run` and `npm run typecheck` at repo root pass. Commit `feat(site): suggest-an-edit line above the footer`.

### Task 4: Docs and PR

- [ ] **Step 1:** Add a short "Fixing something you see on the site" paragraph to `CONTRIBUTING.md` explaining the link and that generated pages route through an issue.
- [ ] **Step 2:** Check `gh pr list --head suggest-edit-link --json state`, push the branch, open a PR using the `pr` skill's body conventions.
