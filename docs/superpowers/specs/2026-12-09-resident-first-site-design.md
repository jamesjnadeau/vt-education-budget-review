# Design: put the resident's question first

Status: draft for the owner's review. Every decision below was settled in a question-and-answer
session on 2026-12-09 (rounds Q1–Q13). Nothing is built yet.
Date: 2026-12-09
Branch: `docs/resident-first-spec`

## Why this exists

A Vermonter posted feedback on the site's launch thread in r/vermont (2026-12-07). The
comment is not saved in the repo because Reddit blocks automated fetches; its substance is:

1. The site is too hard to use for merger questions unless you already know the data, and
   not deep enough for what most people ask: **why do my property taxes keep going up, and
   what are we paying for?**
2. It goes deep on pupil-count math. It says little about class sizes, capital costs, or
   health insurance, which drive costs and which towns argue about every year.
3. The biggest local fight is not merging districts. It is **closing and consolidating
   schools**: does it work, does it save money, and do the savings lower property taxes?
4. Some copy sounds machine-written ("it's not X, it's Y") and some of it talks to the
   builder instead of the reader ("the explanation is before the table, not after it").
5. The dot plot that shows where a town ranks is two-dimensional on a phone, but a rank is
   one-dimensional.
6. Upside he named: people get stuck in their local fight, and a statewide view helps.
   Some root causes, such as health care costs, cannot be fixed locally.

We checked each point against the repo. Points 1–3 are mostly missing data and missing
pages. Points 4 and 5 are small fixes.

## Decisions

| # | Decision |
|---|---|
| D1 | The resident is the primary audience. The pupil math stays, one layer back. |
| D2 | The front-door question is "Why did my town's school tax change?". The closure question is a second, separate feature. The merger tools stay but move back. |
| D3 | The school-closure explainer ships. A closure calculator waits until per-school data supports it. Nothing is estimated beyond what the data supports. |
| D4 | Public copy gets a humanizer pass. The skill is vendored at `.claude/skills/humanizer/` and `AGENT.md` requires it (done in this branch). |
| D5 | The rank visual becomes a sorted strip, built phone-first. `DotGrid` is deleted when nothing uses it. |
| D6 | No Reddit reply is drafted. |
| D7 | This spec ships what existing public data supports. Each gap becomes a written research ticket. |
| D8 | The "why did my taxes change" page splits the change into measurable pieces and shows an explicit "not shown yet" slot for each driver we cannot measure. |
| D9 | A statewide cost-drivers page uses published statewide figures only. It makes no per-district claims until per-district data exists. |
| D10 | The nav leads with resident questions. The merger and modeling tools move under a "For the data-minded" heading. URLs do not change. |
| D11 | Work ships in three releases (P1, P2, P3 below). |

## What the repo has today (checked against `origin/main` c0c0f37)

| Need | Have | Missing |
|---|---|---|
| Why a bill changed | FAQ entry `tax-up-budget-flat` (`site/src/lib/faq.ts`), rate and spending history charts (`RateHistory.astro`, `SpendingHistory.astro`), the what-if tool at `/model/` | Any page that splits a bill change into causes |
| Spending | One education-spending total per district per year (`warehouse/aoe-edspend/`, `warehouse/su-*/`) | Breakdown by function (instruction, support, operations) |
| Enrollment | ADM by district and Act 127 subgroup counts (`warehouse/aoe-adm*/`) | Enrollment per school |
| Buildings | School-to-town map (`derived/school-municipality/`), 3 closure case studies (`registry/school-closures.yaml`, `/economics/`) | Building counts, consolidation history, cost per building |
| Class size, staffing | Act 73 and Act 127 text only (`docs/act-73-class-size-minimums.md`) | Class sizes, student-teacher ratios, staff counts (FTE) |
| Health insurance | Nothing | Everything |
| Capital, debt, bonds | Scattered notes in a few `su-*` files | A dataset |
| Rank visual | `DotGrid.astro`, used twice on `my/[year]/town/[slug].astro`; `ScaleBar.astro` already draws a one-dimensional bar | A phone-first rank strip |

The survey that produced this table was a read of the repo, not a run of the build. Any
"missing" item gets a final check against `warehouse/` and `registry/` before its ticket is
written.

## P1: copy, rank strip, navigation

**Copy re-audit.** PR #122 already removed tells from public copy, and a grep of current
`main` finds none of the phrases the commenter quoted. P1 does not rewrite copy. It does
three things:

1. Read every public page and `site/src/content/explanations/*.md` against
   `.claude/skills/humanizer/SKILL.md` and the two extra rules in `AGENT.md` (write for the
   visitor; never add facts). Fix what the pass finds. Report the count of changes.
2. Remove builder-facing sentences: any line that describes the page's own layout or the
   order of its parts.
3. Add a test that fails on a short list of exact phrases we have already removed, so they
   cannot return unnoticed. It is a guard on known phrases, not an AI detector, and the
   spec does not claim it catches new tells. The humanizer pass remains the control.

**Rank strip.** A new component replaces both `DotGrid` uses on the town page (homestead
rate and CLA).

- One horizontal strip, all towns in order, the viewer's town marked and labeled.
- The next town above and the next below are labeled by name; the viewer's value is printed.
- Designed at 360px wide first. Labels never overlap; if the neighbors are too close to
  both fit, the strip shows the viewer's town and one neighbor and says so in text.
- Plain-text equivalent kept ("higher than N of M towns", from `journey-scale.ts`) so
  screen readers and no-JS readers get the same fact.
- It never labels a rank good or bad, which matches the existing rule in `journey-scale.ts`.
- After the swap, nothing imports `DotGrid.astro`. Delete it and its references.
- Done means a screenshot at 360px of one town page shows readable labels, and
  `cd site && npm run build && npm run check` passes.

**Navigation and home.**

- Primary nav leads with three resident questions: why did my taxes change (P2 page; until
  it ships, the link goes to the existing `/my/` town page), what would closing a school do
  (P3; no nav link until it ships), and how does my town compare.
- "Modeling" is renamed "For the data-minded" and keeps its current links.
- No URL changes. No redirects needed. A test asserts every pre-existing route still builds.
- The home hero says what a resident can learn, in the humanizer-checked voice.

## P2: "Why did my school tax change?" and statewide cost drivers

**Per-town page section, on the existing journey page (`my/[year]/town/[slug]`).**
Split the year-over-year change in a town's school tax bill into the parts the repo can
measure:

1. the district's education spending change,
2. the change in student count (ADM),
3. the state's education-tax rate and yield for the year,
4. the town's CLA change.

Rules:

- Each part is computed with the same engine the `/model/` tool uses, not a second
  formula. If the parts do not add up to the observed change, the page shows the leftover as
  "other / not explained" and does not hide it.
- Below the parts, a fixed list of drivers shown as **"Not shown yet"**: health insurance,
  capital and debt, staffing and class size, special education. Each slot says what data
  would fill it and links to its research ticket. No number is shown in those slots.
- Years where an input is missing show the gap. They never show an estimate.
- Open for the build plan: the exact decomposition method (sequential substitution versus
  a share of total change). Both are exact for a product of factors only under stated
  ordering; the plan must pick one, state its ordering, and test it on at least three real
  towns against hand calculation.

**Statewide cost-drivers page** (new, under Explanations or a new top-level route; the plan
picks one).

- Covers health insurance, wages and staffing, capital and construction, and special
  education, using published statewide figures only.
- Every figure shows its source, the fiscal year, and a link to the captured document in
  `intake/`. A figure we cannot trace to a captured source is left out.
- It says plainly which drivers a single town cannot change (the commenter's point),
  where that is supported by the cited source. Where it is our reading, it is labeled as ours.
- State sources on vermont.gov are fetched with `npm run vt:fetch -- <url> --out <dir>`,
  per `AGENT.md`.
- No per-district claim appears until the per-district dataset exists.

## P3: school closures and consolidation

**Explainer (ships).** A page answering three questions in plain words:

1. Does closing or consolidating schools save money?
2. Where do the savings go?
3. Do they lower my property tax?

It draws on the three closure cases already in `registry/school-closures.yaml` and
`docs/economics/closure-research-findings.md`, and on the statute for how education
spending sets the tax rate. It must state the limits: what the three cases show, what they
cannot show, and that a district's savings do not automatically become a lower bill for its
towns because of how the statewide rate works. That last claim is checked against the model
before it is written; if the model contradicts it, the page changes.

**Calculator (gated).** Not built in this spec. It starts only after the per-school data
tickets below are done and a reviewer confirms the numbers support it. Until then the
explainer links to the tickets.

## Data gaps: research tickets (saved in the repo)

All eight are written in `docs/research-tickets/2026-12-09-resident-first-data-gaps.md`, saved in the repo. They are not filed on GitHub unless the owner says so.

| Ticket | What it asks for | Unblocks |
|---|---|---|
| T1 | Per-school enrollment, by year | Closure calculator |
| T2 | Per-school or per-building operating cost, if the state publishes it | Closure calculator |
| T3 | Spending by function per district (instruction, support, operations) | "Why did my taxes change" slots |
| T4 | Class sizes and student-teacher ratios, by school | Class-size view, closure calculator |
| T5 | Staffing counts (FTE) by district | Staffing driver slot |
| T6 | Health insurance and benefits cost per district, and the statewide plan figures | Health driver slot, cost-drivers page |
| T7 | Capital spending, debt service, and bond votes by district | Capital driver slot |
| T8 | Closure and consolidation history: which schools closed, when, and what changed | Closure explainer, calculator |

Each ticket names a candidate source to check first and says what "done" looks like. Where
we do not know whether a source exists, the ticket says "unknown, to be confirmed". It
never assumes the data exists.

## Glossary

Add to `site/src/content/explanations/vt-4-glossary.md`, in ABC order, in the voice rules:
**cost driver** and **not shown yet**. Nothing else is new vocabulary.

## What this spec does not do

- It does not post anything to Reddit or reply to the commenter.
- It does not estimate health, capital, class-size, or per-school figures. Gaps are shown as gaps.
- It does not remove or move any existing URL.
- It does not file GitHub issues.

## Checks and done

For each release: `cd site && npm run build && npm run check`, root `npm run typecheck`,
`npx vitest run`, and `npm run build:data` if generated data changed. P1 also needs the 360px
screenshot. P2 also needs the three-town hand check. A release is done when those pass and
the report lists anything not run.

## Open for the owner

1. Where does the statewide cost-drivers page live (Explanations or its own route)?
2. Should the P2 decomposition show dollars on a typical home, or a rate change only? A
   typical-home dollar figure needs a stated home value; the plan proposes using a fixed,
   labeled example, and the owner confirms.
