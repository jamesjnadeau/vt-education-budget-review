# Weekly group tracker job Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Sunday-morning Hermes cron job that sends one subagent per group to read its pages, then opens (or adds to) one weekly pull request of tracker updates, with the risky mechanics in tested code.

**Architecture:** Pure, tested modules in `tools/src/trackers/` decide everything that matters (is a file valid, did it change, is it backed, which branch, what the PR says, how a YAML link is added). A CLI, `npm run trackers:weekly -- prepare | check | finish`, wires them to git, `gh`, the network and `npm` through an injected runner. The playbook `docs/trackers-weekly-job.md` tells the Haiku orchestrator which commands to run and how to dispatch subagents.

**Tech Stack:** TypeScript (tsx, vitest), the `yaml` package's CST ranges, Node `child_process`/`fetch`, git, `gh`.

**Spec:** `docs/superpowers/specs/2026-12-06-trackers-weekly-job-design.md`

## Global Constraints

- Work in `/workspace/vt-trackers` on branch `feat/trackers-weekly-job` (already based on `origin/main`, which has the trackers and `registry/group-sources.yaml`). Before any push run `gh pr view <n> --json state` for any PR this branch feeds; do not open the PR; hand back.
- Run date and branch date are `YYYY-MM-DD` in `America/New_York`. Branches: `trackers/weekly-YYYY-MM-DD`; nothing else may be pushed to (refuse any other target). PR title `trackers: weekly update YYYY-MM-DD`.
- Only these paths may change in a run: `site/src/content/trackers/<n>.md` and `registry/group-sources.yaml`. The job's work dir is `<repo>/.trackers-weekly/` (listed in `.git/info/exclude`), holding `briefs/<n>.md` and `reports/<n>.json`.
- Published committees today: 1–5, 7–15, 17–20 (18 groups). `registry/group-sources.yaml` has 64 sites; group 14 has 1, groups 10 and 12 have 2 each.
- Report fields: `run_id`, `group`, `changes[]` (`section`, `kind` of `add`/`replace`/`remove`, `description`, `quote`, `evidence[]`), `new_links[]` (`url`, `owner`, `districts[]`, `found_on`), `pages[]` (`url`, `status` of `ok`/`failed`/`blocked`, `note?`), `problems[]`.
- Log rule for briefs and checks: a meeting with minutes → `- [date](minutes link) — outcome`; agenda only → `- date — Minutes not posted yet.` (unlinked); news stories are not a source for outcomes.
- New-link document: id `weekly-tracker-job`; publisher `Vermont School Budgets (automated job)`; title `Weekly group tracker job`; `retrieved_by` `automated by the weekly tracker job (Claude Haiku); not read by a person`; url = `${CONFIG.repositoryUrl}/blob/main/docs/trackers-weekly-job.md`; dates = the run date. New sites: `verified: false`, `listed_by: weekly-tracker-job`, `note` = `Found on <found_on> by the weekly tracker job, <run date>.`
- Fatal errors end with a line starting `[CRON_FAILURE]` on stdout and exit code 1.
- Tracker public copy is 5th-grade reading level (`AGENT.md`); the brief says so.
- Full check before handing back: `npm run typecheck`, `npx vitest run`, `npm run validate`, `npm run build:data`, `cd site && npm run build && npm run check`.

## Review Focus

1. A subagent edits another group's file, `registry/group-sources.yaml`, or any other path: the run fails with nothing pushed. (Task 5)
2. A report left from an earlier run (different `run_id`) must not be read as this run's. (Task 2)
3. A file whose only difference is `last_updated` or whitespace is restored and counts as unchanged, so a no-change week opens no PR. (Tasks 2 and 5)
4. A URL added to a file that is missing from the report's evidence, or does not answer 2xx, restores that group's file; `mailto:` and `tel:` links are not fetched. (Task 2)
5. A no-op write of `group-sources.yaml` is byte-identical; an existing entry (verified or not) is never modified; a URL differing only by trailing slash, `#` or host case counts as already listed. (Task 3)

---

### Task 1: Move the tracker checks into `tools/` and add `checkTrackerFile`

**Files:**
- Move: `site/src/lib/tracker.ts` → `tools/src/trackers/tracker.ts`; `site/src/lib/tracker.test.ts` → `tools/src/trackers/tracker.test.ts`
- Create: `site/src/lib/tracker.ts` (one line: `export * from '../../../tools/src/trackers/tracker.ts';`)
- Modify: `site/tsconfig.json` (add `"../tools/src/trackers/tracker.ts"` to `include`)
- Test: `tools/src/trackers/tracker.test.ts` (51 tests move and must still pass, plus the new ones)

**Interfaces:**
- Produces (Tasks 2 and 5 use it): `checkTrackerFile(id: string, text: string): TrackerFileResult`, where `type TrackerFileResult = { ok: true; group: number; parsed: ParsedTracker; bodyFirstLine: number } | { ok: false; error: string }`. `id` is the file name without `.md`. `error` is a single line that names the problem and, when there is one, the file line.

- [ ] **Step 1: Move** with `git mv`, fix the test's import path, recreate the one-line re-export in `site/src/lib/tracker.ts`. Run `npx vitest run tools/src/trackers/tracker.test.ts site/src/lib/trackers.real.test.ts` → 51 + 3 PASS; `npm run typecheck` clean.
- [ ] **Step 2: Write failing tests** for `checkTrackerFile` in `tools/src/trackers/tracker.test.ts`: a valid file (`group: 7`, `last_updated: 2026-12-06`, four placeholder sections) with id `'7'` → `ok: true`, `group: 7`; `group` not equal to the id → `ok: false`, error mentions both numbers; a frontmatter key other than `group` and `last_updated` → error names the key; `last_updated` empty, or a timestamp (`2026-12-06T23:30:00-05:00`) → error; a body error (missing section) → `ok: false` with the parser's message including `line N`; a file with no frontmatter → `ok: false`.
- [ ] **Step 3: Run to verify failure** (`checkTrackerFile` not exported), implement it in `tools/src/trackers/tracker.ts` using `splitFrontmatter`, `yaml.parse`, `isPlainDate` and `parseTracker(body, bodyFirstLine)`, run to verify pass.
- [ ] **Step 4: Verify the site.** `npm run typecheck`; `npx vitest run site` still green; `cd site && npm run build` succeeds with 18 tracker pages.
- [ ] **Step 5: Commit.** `git add -A tools site && git commit -m "tools: tracker file checks live in tools, plus checkTrackerFile"`

---

### Task 2: Reports, URLs and the per-group verdict

**Files:**
- Create: `tools/src/trackers/report.ts`, `tools/src/trackers/urls.ts`, `tools/src/trackers/judge.ts`
- Test: `tools/src/trackers/report.test.ts`, `urls.test.ts`, `judge.test.ts`

**Interfaces:**
- Consumes: `checkTrackerFile`, `parseTracker`, `splitFrontmatter`, `SectionName` (Task 1).
- Produces:
  ```ts
  // report.ts
  export interface WeeklyChange { section: SectionName; kind: 'add' | 'replace' | 'remove'; description: string; quote: string; evidence: string[] }
  export interface WeeklyReport { run_id: string; group: number; changes: WeeklyChange[];
    new_links: { url: string; owner: string; districts: string[]; found_on: string }[];
    pages: { url: string; status: 'ok' | 'failed' | 'blocked'; note?: string }[]; problems: string[] }
  export function parseReport(raw: unknown, runId: string, group: number): { ok: true; report: WeeklyReport } | { ok: false; reason: string };
  // urls.ts
  export function normalizeUrl(url: string): string;           // lowercase host; drop fragment; drop one trailing slash on the path
  export function urlsAddedBy(before: string, after: string): string[];  // http(s) link targets and <autolinks> in `after` not in `before`, normalized, unique
  // judge.ts
  export type Verdict =
    | { group: number; status: 'unchanged' }
    | { group: number; status: 'changed'; text: string; changes: WeeklyChange[] }
    | { group: number; status: 'restored'; reasons: string[] };
  export function judgeGroup(input: { group: number; before: string; after: string; report: WeeklyReport | null; runDate: string;
    fetchOk: (url: string) => Promise<boolean> }): Promise<Verdict>;
  ```

- [ ] **Step 1: Write failing tests.** `report.test.ts`: a valid report parses; `run_id` differing from the expected one → `ok: false` with reason containing `run_id` (Review Focus 2); `group` mismatch, a `changes[].kind` outside the three, `evidence` that is not a list, a non-object, `null` → `ok: false`. `urls.test.ts`: `normalizeUrl('https://EXAMPLE.org/a/#x')` → `https://example.org/a`; `https://example.org/` → `https://example.org`; query strings kept; `urlsAddedBy` returns only new http(s) targets (a `mailto:` link, an unchanged link and a removed link are not returned; an autolink `<https://x.org/a>` is). `judge.test.ts`, with a valid starting tracker `before` and `fetchOk` as a stub: identical text → `unchanged`; only `last_updated` changed, or only trailing whitespace → `unchanged` (Review Focus 3); a changed Summary with a matching `changes` entry and no new URLs → `changed`, whose `text` has `last_updated: <runDate>`; a changed section with no `changes` entry for it → `restored`, reason names the section; `report: null` with a changed file → `restored`, reason contains `no report`; a changed file failing `checkTrackerFile` (a missing section) → `restored`, reason contains the line-numbered error; a new Log minutes link absent from every `evidence` list → `restored`; present in evidence but `fetchOk` false → `restored`, reason contains the URL; a new `mailto:` link in People with no evidence and `fetchOk` never called → `changed` (Review Focus 4).
- [ ] **Step 2: Run to verify failure.** `npx vitest run tools/src/trackers` → the three new files fail to import.
- [ ] **Step 3: Implement** the three modules. `judgeGroup` compares the bodies (frontmatter excluded) section by section with whitespace collapsed; a section counts as changed when its collapsed text differs; every changed section needs a `changes` entry with that `section`; every `urlsAddedBy` URL must equal (after `normalizeUrl`) some URL in the union of the report's `evidence`; then each must satisfy `fetchOk`. The returned `text` is `after` with its `last_updated` line replaced by the run date.
- [ ] **Step 4: Run to verify pass.** `npx vitest run tools/src/trackers` PASS; `npm run typecheck` clean.
- [ ] **Step 5: Commit.** `git add -A tools && git commit -m "tools: weekly tracker reports, URL normalizing and the per-group verdict"`

---

### Task 3: Adding links to `group-sources.yaml` by text insertion

**Files:**
- Create: `tools/src/trackers/links.ts`
- Test: `tools/src/trackers/links.test.ts` (fixtures: a copy of the real `registry/group-sources.yaml` read at test time, plus small inline documents)

**Interfaces:**
- Consumes: `normalizeUrl` (Task 2).
- Produces:
  ```ts
  export interface LinkProposal { group: number; url: string; owner: string; districts: string[]; found_on: string }
  export interface AddLinksResult { text: string; added: LinkProposal[]; alreadyListed: LinkProposal[]; notAdded: { proposal: LinkProposal; reason: string }[] }
  export function addLinks(yamlText: string, proposals: LinkProposal[], ctx: { runDate: string; publishedGroups: readonly number[]; documentUrl: string }): AddLinksResult;
  ```

- [ ] **Step 1: Write failing tests** against the real file: `addLinks(real, [], ctx).text === real` (byte-identical, Review Focus 5); one new site for group 14 → the result differs from the original only by inserted lines (deleting those lines from the result gives the original back), parses, validates with `validateAgainst('group-sources', parsed)` (import from `tools/src/validate/schemas.ts`) and the new site has `verified: false`, `listed_by: weekly-tracker-job`, the note text from Global Constraints; the `weekly-tracker-job` document is added once (adding links twice in a row does not duplicate it); a proposal whose URL equals an existing site's URL for that group after `normalizeUrl` (try `https://www.ccsuvt.net/act-170-school-transformation/`, and the same URL upper-cased in the host) → `alreadyListed`, text unchanged, and an existing `verified: true` entry (use an inline document) is never modified; the same URL in a different group is added; a group in `publishedGroups` but missing from the file is created; a group not in `publishedGroups` → `notAdded` with reason; empty `owner` or empty `districts` → `notAdded`; a non-http(s) URL → `notAdded`; two proposals for the same group and URL in one call → one added, one `alreadyListed`.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement.** Parse with `parseDocument(text)` from `yaml` and insert text at CST node ranges (end of the group's `sites` sequence, end of `groups`, end of `documents`); render each new site as a small YAML block indented to match its siblings. Never stringify the whole document.
- [ ] **Step 4: Run to verify pass.** `npx vitest run tools/src/trackers/links.test.ts` PASS; `npm run validate` still 0 errors on the untouched real file.
- [ ] **Step 5: Commit.** `git add -A tools && git commit -m "tools: add proposed links to group-sources.yaml by text insertion"`

---

### Task 4: Branch choice, PR body and subagent briefs

**Files:**
- Create: `tools/src/trackers/branch.ts`, `pr-body.ts`, `brief.ts`
- Test: `tools/src/trackers/branch.test.ts`, `pr-body.test.ts`, `brief.test.ts`

**Interfaces:**
- Consumes: `WeeklyChange`, `WeeklyReport` (Task 2).
- Produces:
  ```ts
  // branch.ts
  export const BRANCH_PREFIX = 'trackers/weekly-';
  export function isAllowedBranch(name: string): boolean;     // starts with BRANCH_PREFIX
  export function chooseBranch(i: { runDate: string; openPrs: { number: number; headRefName: string; updatedAt: string }[]; remoteBranches: string[] }):
    { branch: string; reusePr: number | null; otherOpenPrs: number[] };
  // pr-body.ts
  export interface WeekSummary { runDate: string; rows: { group: number; status: 'changed' | 'unchanged' | 'restored' | 'failed'; note?: string }[];
    changes: { group: number; change: WeeklyChange }[]; failedPages: { group: number; url: string; status: string; note?: string }[];
    proposed: { group: number; url: string; owner: string }[]; alreadyListed: number; notAdded: { url: string; reason: string }[]; checks: string[] }
  export function renderWeek(w: WeekSummary): string;
  export function mergeBody(existing: string | null, runDate: string, section: string): string;
  // brief.ts
  export function renderBrief(i: { group: number; name: string; runDate: string; runId: string; trackerPath: string; reportPath: string;
    sites: { url: string; owner: string; districts: string[] }[] }): string;
  ```

- [ ] **Step 1: Write failing tests.** `branch.test.ts`: no open weekly PR → `{ branch: 'trackers/weekly-2026-12-13', reusePr: null }`; the same name already in `remoteBranches` → `trackers/weekly-2026-12-13-2`; two open weekly PRs → the one with the newest `updatedAt` is reused and the other number is in `otherOpenPrs`; a PR whose head does not start with the prefix is ignored; `isAllowedBranch('main')` and `('feat/x')` false, `('trackers/weekly-2026-12-13')` true. `pr-body.test.ts`: `renderWeek` starts with `<!-- week 2026-12-13 -->` and ends with `<!-- /week -->`, has a 18-row table when given 18 rows, lists `replace`/`remove` changes before `add` changes under a heading that says they replace or remove existing text, shows each change's quote and evidence URLs, lists failed pages, and ends the checks with the string it was given; `mergeBody(null, d, s)` → `s`; a body that already has the section for the same date → that section replaced and others kept in order; a new date → its section above the existing ones. `brief.test.ts`: the brief contains the tracker path, the report path, the run id, every site URL with its owner and districts, the three Log rules (minutes link, `Minutes not posted yet.` agenda-only form, no news stories), the words `Do not` + `git`, `last_updated`, the page cap `15`, `pdftotext`, `npm run vt:fetch`, `npm run trackers:weekly -- check 10` for group 10, and a JSON example with the report fields.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement** the three modules (pure string and array work).
- [ ] **Step 4: Run to verify pass.** `npx vitest run tools/src/trackers` PASS; typecheck clean.
- [ ] **Step 5: Commit.** `git add -A tools && git commit -m "tools: weekly branch choice, PR body and subagent brief"`

---

### Task 5: The `prepare`, `check` and `finish` commands

**Files:**
- Create: `tools/src/trackers/weekly.ts` (the commands as functions over an injected environment), `tools/src/cli/trackers-weekly.ts` (argument parsing and the real environment)
- Modify: `package.json` (`"trackers:weekly": "tsx tools/src/cli/trackers-weekly.ts"`)
- Test: `tools/src/trackers/weekly.test.ts` (uses throwaway git repositories under a temp dir)

**Interfaces:**
- Consumes: everything above; `readGroupSources` and `operativeGroupings`-style roster reading (`registry/groupings.yaml`, published committees only).
- Produces:
  ```ts
  export interface Env {
    root: string;                                   // repository root (the clone)
    run(cmd: string, args: string[], opts?: { cwd?: string }): { code: number; stdout: string; stderr: string };
    fetchOk(url: string): Promise<boolean>;         // GET, any 2xx
    now(): Date;
    newId(): string;                                // run id
  }
  export interface Manifest { runId: string; runDate: string; branch: string; reusePr: number | null; otherOpenPrs: number[];
    groups: { group: number; name: string; trackerPath: string; briefPath: string; reportPath: string; siteCount: number }[] }
  export function prepare(env: Env, opts: { groups?: number[] }): Promise<Manifest>;
  export function check(env: Env, group: number): { ok: boolean; message: string };
  export interface FinishResult { status: 'no-changes' | 'pushed'; prNumber: number | null; prUrl: string | null; branch: string;
    changed: number[]; restored: { group: number; reasons: string[] }[]; failed: number[]; linksAdded: number; otherOpenPrs: number[] }
  export function finish(env: Env, opts: { groups?: number[] }): Promise<FinishResult>;
  ```
  `prepare` writes a `.trackers-weekly/run.json` that `finish` reads (run id, date, branch, starting file contents' hashes are not needed: the starting text is `git show HEAD:<path>`).

- [ ] **Step 1: Write failing tests** with a temp "remote" bare repo and a clone seeded with `registry/groupings.yaml` (3 published committees: 10, 12, 14), their tracker files (blank placeholders) and a `registry/group-sources.yaml` (copy the relevant groups from the real file); `env.run` forwards to real `git` but returns canned results for `gh` (recording its arguments: `pr list` → JSON given by the test; `pr create`/`pr edit` → a URL) and for `npm` (success); `fetchOk` is a stub. Tests: `prepare` creates `trackers/weekly-<runDate>` from `origin/main`, writes a brief and a manifest entry for each of 10, 12, 14, adds `.trackers-weekly/` to `.git/info/exclude`, discards a dirty tracker file and a stale `reports/10.json` left over from before, and with `groups: [14]` returns only group 14; with an open weekly PR in the `gh pr list` answer it checks out that PR's remote branch and merges `origin/main` into it (and a merge conflict throws an error whose message starts `[CRON_FAILURE]`); `check(10)` is `ok: false` with a line number for a broken file and `ok: true` for a good one; `finish` with a subagent that changed group 10's Summary and wrote a valid report (with `fetchOk` true) → commits only `site/src/content/trackers/10.md` (with `last_updated` = run date), pushes the branch to the remote, calls `gh pr create` with the title `trackers: weekly update <runDate>` and a body containing `<!-- week <runDate> -->`; with reuse of an open PR it calls `gh pr edit` with the merged body, not `create`; with nothing changed (or only `last_updated` bumped, Review Focus 3) → `no-changes`, no push, no `gh pr create`/`edit`; a group with a stale report and a changed file → restored, listed in `restored`; **a changed file for a group not in the run, or a changed `registry/group-sources.yaml` not made by `finish`, or any other path, makes `finish` throw `[CRON_FAILURE]` with nothing pushed** (Review Focus 1); a report whose `group` differs from its file name restores that file; `new_links` in a good report are added to `registry/group-sources.yaml` and counted in `linksAdded`; `finish` refuses to push when the current branch does not start with `trackers/weekly-`; `finish` runs the three npm commands (`run validate -- --no-hashes`, `run build:data`, `run build:site`) before pushing and a non-zero exit from any throws `[CRON_FAILURE]` naming it.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement.** `weekly.ts` orchestrates the pure modules; `trackers-weekly.ts` builds the real `Env` (`spawnSync`, global `fetch` with a 20-second timeout, `HEAD` falling back to `GET`), prints the manifest or result as JSON on stdout, and on any thrown error prints the message (it already begins `[CRON_FAILURE]`) and exits 1. `prepare` also sets `user.name`/`user.email` locally to `Vermont School Budgets bot` / `noreply@users.noreply.github.com`, runs `gh auth setup-git`, runs `npm ci` only when `node_modules` is missing or `package-lock.json` changed, and takes the open-PR list from `gh pr list --state open --json number,headRefName,updatedAt`. Staging is by explicit path only.
- [ ] **Step 4: Run to verify pass.** `npx vitest run tools/src/trackers` PASS; `npm run typecheck` clean; `npm run trackers:weekly -- check 10` on the real repo prints `ok` for the real blank file.
- [ ] **Step 5: Commit.** `git add -A tools package.json && git commit -m "tools: trackers:weekly prepare, check and finish"`

---

### Task 6: Playbook, docs and the paused cron job

**Files:**
- Create: `docs/trackers-weekly-job.md`
- Modify: `docs/trackers.md` (a short section pointing at the job and its rules)

**Interfaces:**
- Consumes: the CLI (Task 5). Produces: the file the cron prompt reads from `main`.

- [ ] **Step 1: Write `docs/trackers-weekly-job.md`:** what the job is; the run steps for the orchestrator — (1) `npm run trackers:weekly -- prepare` (add `--groups 14,10,12` only when the prompt says so) and read the manifest; (2) dispatch with `delegate_task`, three groups per call, each task's goal exactly `Read and follow <briefPath>`, wait for each batch before the next; (3) `npm run trackers:weekly -- finish` (same `--groups`); (4) the final response: the PR link and counts of changed, unchanged and restored groups, or one line `No changes this week.`; a `[CRON_FAILURE]` line from either command is the final response unchanged; the rules the orchestrator must never break (no editing tracker files itself, no git, no pushing other than through `finish`); what the reviewer sees in the PR; how to run it by hand; the prerequisites list from the design.
- [ ] **Step 2: Add the pointer in `docs/trackers.md`.**
- [ ] **Step 3: Full check.** `npm run typecheck`, `npx vitest run`, `npm run validate`, `npm run build:data`, `cd site && npm run build && npm run check`: all clean.
- [ ] **Step 4: Commit and push the branch.** `git add -A docs && git commit -m "docs: weekly tracker job playbook"`; push; do not open the PR.
- [ ] **Step 5: Create the cron job, paused,** with the `cronjob_manage` tool: `name: trackers-weekly`, `schedule: 0 6 * * 0`, `timezone: America/New_York`, `paused: true`, `paused_reason: waiting for the playbook to merge and for the model to be pinned to Haiku`, `enabled_toolsets` the terminal, file, web and delegation toolsets (use the names the tool accepts; if it rejects one, read its error and use the listed names), `prompt`: "Work in /workspace/scratch/trackers-weekly: if it does not exist, `git clone https://github.com/jamesjnadeau/vt-education-budget-review.git` there. Then run `git fetch origin && git checkout --force -B main origin/main`, read docs/trackers-weekly-job.md, and follow it exactly. Your final response is the PR link and counts, `No changes this week.`, or a `[CRON_FAILURE]` line." Confirm with `cronjob_manage list` that it is listed paused with `next_run` on a Sunday at 06:00 Eastern. Report the job id.
- [ ] **Step 6: Hand back.** Report the commits, the test counts, the job id, and what James must do: merge this branch's PR, pin the model (`hermes cron edit <id> --provider … --model …`), confirm the cron platform's toolsets include delegation, then fire the first run by hand with a prompt that says to use `--groups 14,10,12`.
