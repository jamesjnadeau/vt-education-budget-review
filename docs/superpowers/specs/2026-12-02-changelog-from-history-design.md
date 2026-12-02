# /changelog generated from git history (design)

Date: 2026-12-02. Size: small project. Status: awaiting approval.

## Intent

`/changelog` ("What changed") is a hand-written placeholder that says "Nothing here yet… it fills in
as those happen." Nothing feeds it, so it never updates. The page promises a public record of every
change to the site's data, formulas and sources, built from the project's save history. Make that
true: generate the page from git history on every deploy, and backfill everything since the first
commit (2026-07-29).

The reason is the project's transparency principle (PLAN.md, CONTRIBUTING.md): a visible record of
being wrong and correcting it is an asset. A page that quietly stays empty undercuts that.

## Goals

- The page lists every merged change to numbers, formulas, school data, the district list and
  corrections, newest first, with date, tag, title and a link to the PR.
- It updates itself on every Netlify deploy. No manual step, no bot commits.
- Backfill is the same code reading the existing history (302 first-parent entries today).
- Filter by tag on the page.

## Non-goals

- No hand-written summaries per entry (the PR title is the headline).
- No GitHub API, token or network access at build time.
- No coverage of site-only, tooling, docs, CI or config changes.
- No RSS feed for the changelog (can follow later).

## Anti-goals

- A page that silently shows a partial history because the build clone was shallow.
- Noise that makes real data corrections hard to find.
- Anything that adds commits to `main` or a second deploy per merge.

## Constraints

- Netlify is the only host and builds from its own clone; `npm run build` runs validate, then
  `build:data`, then the Astro build. `site/src/generated/*.json` is produced by `build:data`.
- Subjects are loose: `feat/fix/docs/site/params(...)`, some unprefixed. Recent PRs are squash
  merges ending `(#N)`; older ones are `Merge pull request #N` merge commits.
- Astro site, `trailingSlash: always`, static output. Tests are vitest; site check is `astro check`.

## Approaches

- **A. Build-time `git log` in `build:data` to `generated/changelog.json` (chosen).** Automatic,
  backfill is free, nothing committed. Risk: Netlify needs full history, handled below.
- B. GitHub Action writes the changelog back to `main` on merge. Rejected: bot commits fight the
  squash-merge flow, a second deploy per merge, separate backfill script.
- C. GitHub API at build time for PR titles and bodies. Rejected: needs a token and network;
  an outage or rate limit would break deploys.

Chosen on the user's go-ahead for the recommendation (the user chose "option 2": entries filtered to
what the page promises; the approach was my call).

## Design

**Entries.** One entry per first-parent commit on the checked-out branch (a squash-merged PR or a
merge commit). For merge commits, the changed paths are those against the first parent (`-m`
first-parent diff); for squash commits, the commit's own diff.

**Tags from paths** (deterministic; my call on names and mapping):

| Tag | Paths |
|---|---|
| Numbers | `model/parameters/`, `model/statute/`, `model/goldens/` |
| Formulas | `model/src/` |
| School data | `warehouse/`, `intake/`, `collectors/`, `news-log/` |
| District list | `registry/entities/`, `registry/groupings.yaml`, `registry/raw/` |
| Corrections | `registry/corrections.yaml` |

An entry gets every tag whose paths it touches. No tag means the entry is dropped. Test files and
`.md` notes inside those directories do not count toward a tag (my call; avoids tagging a docs-only
touch to `warehouse/su-*/import-findings.md` as school data). Exact exclusion list is the builder's
to settle against real history.

**Title.** The commit subject with the trailing ` (#N)` removed, and `Merge pull request #N from
…` merges use the PR title line from the merge body (first non-empty body line). Kept as written,
including prefixes like `params(fy2025):`.

**Link.** `https://github.com/${GITHUB_REPOSITORY}/pull/N` when a PR number is found, otherwise the
commit URL. `GITHUB_REPOSITORY` is already set in `netlify.toml`; the existing GitHub-link helper
for coverage/SU pages should be reused.

**Data step.** New module in `tools/src/` called from `tools/src/cli/build-data.ts`, writing
`site/src/generated/changelog.json`: `{ generated, entries: [{ date, sha, pr, title, tags, url }] }`.
Pure parsing/tagging functions are separate from the `git` call so they unit-test without a repo.

**Shallow-clone guard.** If `git rev-parse --is-shallow-repository` is true, run
`git fetch --unshallow` first. After that, fail the build with a clear message if the clone is still
shallow or the history does not reach a root commit (revised after review: a hand-kept count floor
would break deploy previews of old branches). Locally (no `CI` set) the guard warns instead of failing.

**Untitled merges (added after review).** A plain branch sync such as `Merge origin/main` has no title,
but when its branch was fast-forwarded into `main` it is the only first-parent commit that records what
arrived. If it touches tagged paths it takes the headline of the newest titled commit on the side it
merged in; if none has a title it is dropped. Titles are the first line of the commit message, cut to
140 characters.

**Page.** `site/src/pages/changelog/index.astro` imports the JSON and renders entries grouped by
month, newest first, each with date, tag chips, title, PR link. Tag filter works without JavaScript
where possible (anchors or CSS `:target`), progressive enhancement otherwise; the builder decides.
The "Nothing here yet" notice and "What will appear here" section are replaced by a short intro;
the corrections-policy paragraph stays. The `generated` date from `registry.json` is dropped.

**Tests.** Unit tests for subject parsing (`(#N)`, merge commits), path-to-tag mapping (including
exclusions and multi-tag entries), and the shallow guard decision. A test that the generated JSON
for this repo's real history is non-empty and contains at least one entry of each tag.

## Left to the builder

- Exact exclusion rules for non-data files inside tagged directories.
- Filter implementation (no-JS vs small script).
- The history-length floor value and wording of the failure message.
- Whether the older `Merge pull request` bodies carry usable titles (check against real history).

## Open risk

I have not confirmed whether Netlify's clone is shallow. The guard covers both cases, but the first
production deploy should be checked by loading `/changelog/` and comparing the entry count to
`git log --first-parent` locally.
