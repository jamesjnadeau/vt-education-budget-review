# "Suggest an edit" link on every page — design

Status: short design (small change). Approved by: pending.

## Intent
Visitors who spot a wrong word or number should have one obvious, low-friction way to
fix or report it. For pages backed by an editable file that means GitHub's web editor
(edit, then submit as a PR). For pages whose content is generated from data, it means a
pre-filled issue. The owner wants the project open to correction and does not know yet
whether errors will be mostly wording or mostly numbers.

## Behavior
- A single line sits in the white space between `<main>` and `<footer>` in
  `site/src/layouts/Base.astro`: "See something wrong? **Suggest an edit to this page.**"
  Muted, same width as the content column. No per-page changes needed.
- Link target depends on the page:
  - Hand-written `.astro` page -> `<repo>/edit/main/site/src/pages/<file>`
  - Explanation -> `<repo>/edit/main/site/src/content/explanations/<slug>.md`
  - Generated page (su, town, groupings, my/..., and any page not in the map) ->
    `<repo>/issues/new?template=page-correction.yml` with page URL, title and
    year/entity prefilled.
- Generated pages show one extra line: "These numbers come from AOE data and the
  model, so file an issue and we'll trace it to the source."
- New issue template `.github/ISSUE_TEMPLATE/page-correction.yml`: page URL (prefilled),
  "what looks wrong", "what should it say / where is that published", optional source link.

## Goals / non-goals / anti-goals
- Goals: one consistent wording; correct target per page type; zero maintenance for new
  pages (unmapped pages fall back to the issue link, never a 404 edit link).
- Non-goals: a feedback form with Turnstile/Netlify (possible later); editing generated
  JSON or warehouse data from the browser; triage automation for the new issues.
- Anti-goal: an "edit" link that opens template code when the real error is in data.

## Constraints
- Static Astro site; the link must be computed at build time.
- `CONFIG.repositoryUrl` is null unless `GITHUB_REPOSITORY` is set (true locally).
  My call: fall back to `https://github.com/jamesjnadeau/vt-education-budget-review`
  so local builds and Netlify builds still emit working links.
- Explanations are rendered from markdown; the page-to-source map must be checked by a
  test so a renamed file cannot silently produce a dead edit link.

## Approaches considered
- A (chosen): one link, target chosen by page type; edit for file-backed pages, issue for
  generated ones. Cost: a small page-to-source map and issue triage.
- B: edit link to nearest source file everywhere. Rejected: on generated pages it opens
  template code, not the data that holds the error.
- C: feedback form, no GitHub. Rejected for now: not the edit-and-PR flow asked for, adds
  spam handling. Can come later.

## Design (builder's call within these lines)
- `site/src/lib/suggest-edit.ts`: `suggestEditHref({ pathname, title })` returning
  `{ href, kind: 'edit' | 'issue' }`. Static-route map from pathname to source file;
  `/explanations/<slug>/` derived from slug; everything else -> issue.
- `Base.astro` calls it with `Astro.url.pathname` and `title`, renders the line.
- Vitest: every mapped file exists on disk; each page type yields the expected kind;
  unknown path yields an issue URL with the page URL encoded.
- Check with `cd site && npm run build && npm run check`, `npx vitest run`.

## Left to the builder
Exact CSS (follow existing muted text styles), issue-template field wording, whether
`/my/...` year routes get year/entity prefilled in the issue title.
