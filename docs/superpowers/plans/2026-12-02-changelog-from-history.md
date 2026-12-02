# /changelog from git history Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Generate `/changelog` from the repo's first-parent git history on every deploy, filtered to data, formula, source, district-list and correction changes, and backfill all existing history.

**Architecture:** A pure module (`tools/src/changelog.ts`) turns raw commits into tagged entries. A thin git reader (`tools/src/changelog-git.ts`) feeds it and guards against truncated history. `build:data` writes `site/src/generated/changelog.json`; the Astro page renders it, grouped by month, with a JS-enhanced tag filter (the FAQ page's pattern).

**Tech Stack:** TypeScript (tsx, vitest), Node `child_process.execFileSync`, Astro 7 static pages.

**Spec:** `docs/superpowers/specs/2026-12-02-changelog-from-history-design.md`

## Global Constraints

- Branch `site/changelog-from-history` (already created from `origin/main`). Re-check `gh pr view N --json state` before pushing to a PR branch; the user squash-merges mid-session.
- No GitHub API, token or network at build time. Nothing committed by a bot.
- Tags, in this order: `Numbers`, `Formulas`, `School data`, `District list`, `Corrections`.
- Tag paths: Numbers = `model/parameters/`, `model/statute/`, `model/goldens/`; Formulas = `model/src/`; School data = `warehouse/`, `intake/`, `collectors/`, `news-log/`; District list = `registry/entities/`, `registry/groupings.yaml`, `registry/raw/`; Corrections = `registry/corrections.yaml`.
- A path counts toward a tag unless it ends in `.md` or `.test.ts`. **Exception (my call, the approved spec's rule would otherwise make `news-log/` untaggable since it is all `.md`):** `.md` files under `news-log/` do count.
- Entries with no tag are dropped. Entry order is git's first-parent order (newest first), never re-sorted by date.
- Title = commit subject with a trailing ` (#N)` removed; prefixes like `params(fy2025):` stay.
- Full check before any push: `npm run typecheck`, `npx vitest run`, `npm run build:data`, `cd site && npm run build && npm run check`.
- Copy on the page is reading-level 5th grade, no jargon ("save history", not "first-parent").

## Review Focus

1. **Shallow or short clone** (Netlify, a local `--depth 1` clone): must fix itself or fail the build loudly, never publish a short page. Locally it warns. Tested in Task 2.
2. **Merge commits that are not PR merges** (`Merge origin/main`, `Merge branch 'x' into y`): dropped, not shown with a junk title. Tested in Task 1.
3. **Direct commits to `main` with no `(#N)`** (239 of 302 first-parent subjects have no PR number): link to the commit, not a broken `/pull/null`. Tested in Task 3.
4. **`GITHUB_REPOSITORY` unset** (local builds): links fall back to `FALLBACK_REPO_URL`. Tested in Task 3.
5. **Out-of-order commit dates** (clock skew, long-lived branches merged late): month groups follow list order and must not split one month into two headings or reorder entries. Tested in Task 3.
6. **Titles containing `<`, `&` or backticks**: shown as plain text. The page must not use `set:html` for titles. Checked in Task 3.

---

### Task 1: Entry building (pure)

**Files:**
- Create: `tools/src/changelog.ts`
- Test: `tools/src/changelog.test.ts`

**Interfaces:**
- Produces (exported from `tools/src/changelog.ts`):
  - `CHANGELOG_TAGS = ['Numbers','Formulas','School data','District list','Corrections'] as const`; `type ChangelogTag`
  - `interface RawCommit { sha: string; parents: string[]; date: string; subject: string; body: string; paths: string[] }` (`date` is `YYYY-MM-DD`; `paths` are repo-relative changed files against the first parent)
  - `interface ChangelogEntry { sha: string; date: string; pr: number | null; title: string; tags: ChangelogTag[] }`
  - `interface ChangelogData { generated: string; repositoryUrl: string | null; entries: ChangelogEntry[] }`
  - `tagsForPaths(paths: readonly string[]): ChangelogTag[]` (deduped, in `CHANGELOG_TAGS` order)
  - `titleOf(c: Pick<RawCommit, 'subject' | 'body' | 'parents'>): { title: string; pr: number | null } | null` (`null` = drop the commit)
  - `buildEntries(commits: readonly RawCommit[]): ChangelogEntry[]`

- [ ] **Step 1: Write the failing tests** in `tools/src/changelog.test.ts` (vitest, same style as `tools/src/coverage.test.ts`):
  - `tagsForPaths`: `['model/parameters/fy2025.yaml']` gives `['Numbers']`; `['model/src/engine.ts','registry/corrections.yaml']` gives `['Formulas','Corrections']`; `['model/src/engine.test.ts']`, `['warehouse/su-barre/import-findings.md']` and `['site/src/pages/x.astro','docs/a.md','.github/workflows/a.yml']` give `[]`; `['news-log/2026-11-22.md']` gives `['School data']`; `['registry/groupings.yaml']` gives `['District list']`.
  - `titleOf`: squash `{subject:'site: FAQ page with 14 sourced answers (#99)', parents:['p'], body:''}` gives `{title:'site: FAQ page with 14 sourced answers', pr:99}`; subject with no `(#N)` gives `pr:null`, title unchanged; PR merge `{subject:'Merge pull request #91 from jamesjnadeau/docs/x', parents:['a','b'], body:'FY2027 parameter sign-off worksheet\n'}` gives `{title:'FY2027 parameter sign-off worksheet', pr:91}`; PR merge with empty body falls back to the subject text after `from `-less form, i.e. the whole subject, `pr:91`; `Merge branch 'feat/grouping-adm': show AOE pupil counts on grouping pages` (2 parents) gives title `show AOE pupil counts on grouping pages`, `pr:null`; `Merge origin/main` and `Merge branch 'main' into feat/x` (2 parents, empty body) give `null`.
  - `buildEntries`: keeps order, copies `sha` and `date`, drops untagged and `null`-title commits.

- [ ] **Step 2: Run to verify failure:** `npx vitest run tools/src/changelog.test.ts`. Expected: FAIL (module not found).

- [ ] **Step 3: Implement** the signatures above in `tools/src/changelog.ts`. Path rules as a table of `[tag, prefixes]` in `CHANGELOG_TAGS` order; `titleOf` handles three shapes (PR merge by `/^Merge pull request #(\d+) from /`, other merges with `parents.length > 1` by the `': '` split, everything else by the trailing `(#N)` regex). The first non-empty body line of a PR merge is the title; strip a trailing ` (#N)` from it too.

- [ ] **Step 4: Run to verify pass:** `npx vitest run tools/src/changelog.test.ts`. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add tools/src/changelog.ts tools/src/changelog.test.ts
git commit -m "site: tag and title changelog entries from commits"
```

### Task 2: Git reader, history guard, build-data wiring

**Files:**
- Create: `tools/src/changelog-git.ts`
- Test: `tools/src/changelog-git.test.ts`
- Modify: `tools/src/cli/build-data.ts` (inside `main()`, next to the other `writeJson(join(PATHS.siteGenerated, ...))` calls)

**Interfaces:**
- Consumes: `RawCommit`, `buildEntries`, `ChangelogData` from Task 1; `REPO_ROOT` from `tools/src/paths.ts`; `CONFIG.repositoryUrl` from `tools/src/config.ts`.
- Produces:
  - `MIN_FIRST_PARENT_COMMITS = 300` (main has 302 today)
  - `historyProblem(h: { firstParentCount: number; shallow: boolean }): string | null` (message when `shallow` or `firstParentCount < MIN_FIRST_PARENT_COMMITS`)
  - `readFirstParentCommits(cwd?: string): RawCommit[]` (via `execFileSync('git', ...)` with a large `maxBuffer`; paths from `git diff --name-only <first parent> <sha>`, or `git show --name-only --format=` for a root commit)
  - `loadChangelog(opts?: { strict?: boolean; cwd?: string }): ChangelogData` (`strict` defaults to `Boolean(process.env.CI)`; if `git rev-parse --is-shallow-repository` is `true`, runs `git fetch --unshallow` and ignores its failure; then applies `historyProblem`: strict throws `Error` with the message, non-strict `console.warn`s; sets `generated` to the current ISO time and `repositoryUrl` to `CONFIG.repositoryUrl`)

- [ ] **Step 1: Write the failing tests** in `tools/src/changelog-git.test.ts`:
  - `historyProblem({firstParentCount: 302, shallow: false})` is `null`; `{299, false}` and `{500, true}` are non-null strings.
  - Real-history test, guarded with `it.skipIf(isShallow)` where `isShallow` is read from `git rev-parse --is-shallow-repository` at module load: `loadChangelog({strict:false})` returns at least one entry per tag in `CHANGELOG_TAGS`, every `sha` is 40 hex characters, and no entry has an empty `title`. Do not assert an exact entry count (history grows; a prototype over today's history gave about 99 kept of 302).

- [ ] **Step 2: Run to verify failure:** `npx vitest run tools/src/changelog-git.test.ts`. Expected: FAIL (module not found).

- [ ] **Step 3: Implement** `tools/src/changelog-git.ts` per the signatures. Use `git log --first-parent --format=%H%x1f%P%x1f%cs%x1f%s%x1f%b%x1e` for the list, then one diff per commit (about 300 spawns is fine at build time).

- [ ] **Step 4: Wire into `build-data.ts`:** `writeJson(join(PATHS.siteGenerated, 'changelog.json'), loadChangelog());`

- [ ] **Step 5: Verify:** `npx vitest run tools/src/changelog-git.test.ts` passes. `npm run build:data` prints no warning and writes `site/src/generated/changelog.json`. The shallow path is covered by the `historyProblem` unit test; additionally run `git clone --depth 1 file://$PWD /tmp/shallow` and confirm `loadChangelog({strict:false})` run there either unshallows (the `file://` origin allows it) or warns, and say which in the final report.

- [ ] **Step 6: Commit**

```bash
git add tools/src/changelog-git.ts tools/src/changelog-git.test.ts tools/src/cli/build-data.ts
git commit -m "site: read first-parent history into generated/changelog.json"
```

### Task 3: The page

**Files:**
- Create: `site/src/lib/changelog.ts`
- Test: `site/src/lib/changelog.test.ts`
- Modify: `site/src/pages/changelog/index.astro` (rewrite body), `site/src/styles/global.css` (small `.changelog-*` block, reusing `.tag`'s look if it fits), `CONTRIBUTING.md` (one sentence)

**Interfaces:**
- Consumes: `ChangelogEntry`, `ChangelogTag` (type imports from `../../../tools/src/changelog.ts`, as `Base.astro` already imports from `tools/`); `FALLBACK_REPO_URL` from `site/src/lib/suggest-edit.ts`.
- Produces in `site/src/lib/changelog.ts`:
  - `entryHref(e: Pick<ChangelogEntry, 'pr' | 'sha'>, repoUrl: string | null): string` (`<repo>/pull/<pr>` when `pr` is set, else `<repo>/commit/<sha>`; `repoUrl ?? FALLBACK_REPO_URL`, trailing slash trimmed)
  - `groupByMonth(entries: readonly ChangelogEntry[]): Array<{ month: string; entries: ChangelogEntry[] }>` (`month` is `YYYY-MM`; groups in order of first appearance; entries keep list order)
  - `monthLabel(month: string): string` (`'2026-11'` gives `'November 2026'`, no timezone dependence)

- [ ] **Step 1: Write the failing tests** in `site/src/lib/changelog.test.ts`: `entryHref` with a PR, with `pr: null` (commit URL), with `repoUrl: null` (fallback), with a trailing-slash repo URL; `groupByMonth` on dates `['2026-11-29','2026-11-02','2026-10-30','2026-11-01']` yields months `['2026-11','2026-10']` with the November group holding three entries in list order (so the late `2026-11-01` entry joins the existing November group); `monthLabel('2026-11')` is `'November 2026'`.

- [ ] **Step 2: Run to verify failure:** `npx vitest run site/src/lib/changelog.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement** the three functions in `site/src/lib/changelog.ts`.

- [ ] **Step 4: Rewrite the page.** Keep the `Base` layout, the `<h1>What changed</h1>`, and the closing "See also how it works" line and the corrections-policy paragraph (reworded as plain intro text). Remove the "Nothing here yet" notice and "What will appear here" section, and the `registry.json` import. Render `changelog.json` (import it like `registry.json` is imported) as a heading per month, then a list: each item has date, tag chips (`data-tags` attribute on the `<li>`), the title as plain text (no `set:html`), and a link whose text is `#N` or the 7-character sha, using `entryHref` with the JSON's `repositoryUrl`. If there are zero entries show a short "No changes yet" line. Add a `[data-changelog-tools]` container; a small `<script is:inline>` (same pattern as `faq/index.astro`) builds the filter buttons `All` plus one per tag and toggles `hidden` on items, hiding a month heading when all its items are hidden. Without JS every entry shows.

- [ ] **Step 5: Add one sentence to `CONTRIBUTING.md`** where PR conventions live (find by `grep -n "pull request\|PR" CONTRIBUTING.md`): PR titles for changes under `model/`, `registry/`, `warehouse/`, `intake/` and `collectors/` appear word for word on `/changelog`, so write them for a reader.

- [ ] **Step 6: Verify:** `npx vitest run site/src/lib/changelog.test.ts` passes. `npm run build:data && cd site && npm run build && npm run check` pass. Open `site/dist/changelog/index.html` and confirm: entry count equals the length of `site/src/generated/changelog.json`'s `entries`, the newest entry is the newest tagged PR on `main`, `grep -c 'set:html'` on the page source is 0, and a title containing `&` appears as `&amp;`. Preview the page in the browser tool and check the filter buttons work and that a long title wraps on a narrow viewport.

- [ ] **Step 7: Full check and commit**

```bash
npm run typecheck && npx vitest run
git add site/src/lib/changelog.ts site/src/lib/changelog.test.ts site/src/pages/changelog/index.astro site/src/styles/global.css CONTRIBUTING.md
git commit -m "site: render /changelog from generated history, filterable by tag"
```

### Task 4: Ship

- [ ] **Step 1:** Run the Global Constraints full check once more. Expected: all pass.
- [ ] **Step 2:** Push `site/changelog-from-history` and open a PR with `gh pr create`; body per the `pr` skill. Include the first production-deploy check from the spec: load `/changelog/` on the deploy preview and compare its entry count to local `site/src/generated/changelog.json`.
