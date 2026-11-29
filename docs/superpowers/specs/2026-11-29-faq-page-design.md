# FAQ page — design

Status: draft for review (2026-11-29), revised to approach B; updated with official-source review (14 questions)

## Intent

Visitors often arrive with one specific question ("why did my tax go up?"), not to read
a 1,500-word explanation piece. A FAQ page gives each of those questions a short, sourced
answer and links to the explanation piece that goes deeper.

The two notes currently under the article list on `/explanations/` (CLA, property tax
credit) move to the new page, reworded as "what is it for" questions.

## Goals

- A new page at `/faq/`, linked in the main nav and footer right after Explanations.
- 14 questions: the 2 moved notes plus 12 common questions drawn from r/vermont threads
  and official FAQs (the Tax Department, AOE, and Burlington/GRCSU budget FAQs).
- Every answer is checked against a primary source (Vermont Tax Department, AOE, Joint
  Fiscal Office, or statute) and names that source.
- An easy-to-scan page (expandable questions) that search engines can read (each question in
  a real heading, a link to every question, structured data).
- The owner reviews every question and answer in the PR before it reaches `main`.

## Non-goals

- No per-town figures on the FAQ. It answers general questions, and the `/my/` pages hold
  the numbers.
- No changes to the four explanation pieces or the glossary.
- No search box or filter on the page (14 questions don't need one).

## Anti-goals

- An answer that is out of date under Act 73 (2025), or that states a figure without a source.
- Taking sides. Answers describe how the system works, not whether it is good or what to vote.
- Jargon without a definition. The first mention of a glossary term links to the glossary.
- A link from a `/my/` page that lands on a collapsed, closed question.

## Approaches considered

- **A. Markdown file rendered on `/faq/`.** This was the easiest to edit and review, but
  structured data would need a second copy of the questions, and expandable rows would mean
  raw HTML in the Markdown.
- **B. Questions as structured data (chosen).** One typed list holds each question's id,
  question, answer, read-more link and sources. The page renders it as expandable rows, and
  the same list produces the FAQPage structured data, so the two can't drift apart. The cost
  is that answers are HTML strings inside code, so editing an answer means editing a `.ts` file.
- **C. A fifth explanation piece.** This doesn't match "a page called FAQ". It would sit in
  the list beside the pieces it links to, and every edit would show up in RSS.

The owner first picked A, then switched to B for the UI and searchability.

## Decided

- **Answer shape:** one bold sentence that answers the question, then 80–150 words, then a
  "Read more" link to the relevant explanation piece or glossary entry, then a "Sources:" line.
- **Moved notes:** "What is the common level of appraisal (CLA) for?" and "What is the
  property tax credit for?". Both are removed from `/explanations/`, which gets one line
  pointing to the FAQ.

## Build (builder's calls, made by Claude; owner to check)

- **Data:** `site/src/lib/faq.ts` exports `FAQ: FaqEntry[]` with `{ id, question, short, body,
  readMore: { href, label }, sources: { label, url }[] }`. `short` is plain text. `body` is a
  small HTML string limited to `p`, `a`, `strong`, `em`, `ul`, `li` (the same set allowed in
  structured-data answers). Glossary links are built with `glossaryHref()` from `glossary.ts`,
  so a renamed glossary term fails a test instead of leaving a dead link.
- **Stable ids:** hand-picked short ids (`cla`, `property-tax-credit`, `budget-fails`, …),
  not ids generated from the heading text, so a reworded question keeps its links working.
  `EXPLAIN.cla` / `EXPLAIN.credit` become `/faq/#cla` and `/faq/#property-tax-credit`.
- **Page:** `site/src/pages/faq/index.astro`. At the top, an intro line and a list of the
  questions linking to each one. Then each question is a `<details id=…>`, with the question
  as an `<h2>` inside the `<summary>`, the bold `short` line, the `body` (`set:html`), then
  read-more and sources. All rows start closed. An "Open all" / "Close all" button is added
  by script, so without JavaScript every row still works on its own.
- **Linking to a question:** a small inline script opens the `<details>` whose id matches the
  page address (on load and whenever that changes) and scrolls it into view, so the
  `/my/` links land on an open answer. Without JavaScript the link still scrolls to the
  closed question.
- **Structured data:** a `FAQPage` JSON-LD block in the `head` slot of `Base.astro` (it already
  has one), built from the same list with `short` + `body` as the answer text.
  **Caveat:** Google stopped showing FAQ dropdowns in search results for most sites in August
  2023, and on 7 May 2026 stopped showing them for anyone. The markup will not produce a
  dropdown in Google. It still gives Bing and AI answer tools clean question/answer pairs,
  and it costs almost nothing because it is generated from the same list. Searchability
  mostly comes from real `<h2>` questions, the anchors and a good page title and description.
  Google does index text inside closed `<details>`.
- **Styling:** a new `.faq` block in `global.css` using the existing variables (`--surface`,
  `--border`, `--accent`, `--text-muted`), with a marker that rotates when a row opens.
  Nothing shared is renamed.
- **Tests:** `site/src/lib/faq.test.ts` checks that ids are unique and URL-safe, that
  `EXPLAIN` targets exist as FAQ ids, that each `body` is 80–150 words, that each entry has at
  least one source with an `https` URL, that `body` uses only the allowed tags, and that the
  JSON-LD builder outputs every entry. `rate-copy.test.ts` is updated for the new paths.

## The 14 questions (proposed wording, owner to review)

| id | Question |
|----|----------|
| `cla` | What is the common level of appraisal (CLA) for? *(moved)* |
| `property-tax-credit` | What is the property tax credit for? *(moved)* |
| `credit-lag` | Why did my property tax credit go down when my income dropped? |
| `tax-up-budget-flat` | Why did my school tax go up when our budget barely changed? |
| `excess-spending` | Is there a penalty for districts that spend a lot per pupil? |
| `budget-fails` | If voters reject the school budget, what happens next? |
| `where-money-goes` | Does my school tax money go to the State or stay in my town? |
| `reappraisal` | Does a town reappraisal raise my school taxes? |
| `nonhomestead` | Why do second homes and businesses pay a different rate? |
| `homestead-declaration` | Do I need to file a homestead declaration, and what if I miss it? |
| `read-the-rate` | How do I read "$1.50 per $100" and work out my own bill? |
| `low-rate-towns` | Why do some well-off towns have low school tax rates? |
| `renters` | Do renters pay school taxes? |
| `act-73` | What do Act 73 and Act 170 change, and will my school close or merge? |

Held back for later: pupil weights; where the non-property money comes from.

### What specific answers must say (from the official-source review)

- `credit-lag`: the credit uses the prior year's household income, which the Tax Department
  calls the "lag" or "lookback". A drop in income shows up in the following year's credit.
- `excess-spending`: for fiscal year 2027 (July 1, 2026 to June 30, 2027) the threshold is
  $16,470 per pupil (118% of the fiscal year 2025 average, adjusted for inflation). Spending
  above it is counted twice in the rate calculation. Payments on bonds approved before
  July 1, 2026 are excluded (Act 169 of 2026; the Tax FAQ still says 2024). The answer also
  says the line drops to 115.5% for fiscal year 2028.
- `act-73`: Act 170 of 2026 replaced Act 73's State-directed redistricting with district-led
  merger committees. They meet from October 2026, report by September 2027, voters decide in
  March 2028, and approved mergers take effect for the 2029-2030 school year. The foundation
  formula is delayed to July 1, 2029, and only if its conditions are met. The id stays
  `act-73` so links stay stable.
- `reappraisal`: Act 164 of 2026, Sec. 8 sets a reappraising town's CLA to 100% in the
  reappraisal year, which is then adjusted by the Statewide Adjustment.

### Sources per answer

Already fetched with `npm run vt:fetch` into `/workspace/scratch/faq-src/` (PDFs also as
`.txt`). Cite these, and don't re-fetch unless a file is missing.

| Source | Answers |
|--------|---------|
| Tax Dept, Education Tax Rate FAQ — https://tax.vermont.gov/property/education-property-tax-rates/faqs | cla, property-tax-credit, credit-lag, excess-spending, reappraisal, low-rate-towns, nonhomestead (partial), where-money-goes |
| AOE, "Vermont's Education Funding System Explained" (2024) — https://education.vermont.gov/sites/aoe/files/documents/edu-vermont-education-funding-system-explained-2024.pdf | tax-up-budget-flat (its Q4; it predates Act 73, so check details against the 2026 Tax FAQ), where-money-goes (Q2), low-rate-towns (Q3) |
| AOE, "What Happens When a School Budget Doesn't Pass?" (rev. Sept 18, 2026) — https://education.vermont.gov/sites/aoe/files/documents/edu-memo-what-happens-when-a-budget-fails-2026.pdf | budget-fails |
| Tax Dept, Homestead Declaration FAQ — https://tax.vermont.gov/property-owners/homestead-declaration/faqs, plus the late-filing penalty in the Municipalities FAQ — https://tax.vermont.gov/municipal-officials/municipalities/faqs | homestead-declaration |
| Tax Dept, Your Vermont Property Tax Bill — https://tax.vermont.gov/property/tax-bill | read-the-rate, nonhomestead |
| Tax Dept, Renter Credit — https://tax.vermont.gov/renter-credit | renters |
| Tax Dept, Property Tax Credit — https://tax.vermont.gov/ptc | property-tax-credit, credit-lag |
| AOE, Education Transformation — https://education.vermont.gov/schools/school-governance/education-transformation | act-73 |
| JFO, Pupil Weights FAQ — https://ljfo.vermont.gov/assets/Subjects/Issue-Briefs-Related-to-Education-Finance/368a9a4194/GENERAL-371568-v3-Understanding_Pupil_Weights-v2.pdf | held back; cite only if needed |

## Constraints

- `*.vermont.gov` sources are fetched only with `npm run vt:fetch` (AGENT.md). This includes
  any new source beyond the set above.
- The "partial" questions (nonhomestead, homestead-declaration, read-the-rate, renters,
  act-73) have no single official FAQ answer. Build those answers from more than one source,
  and the PR notes which answers combine sources.
- Facts describe the system as it stands for fiscal year 2027 (July 1, 2026 to June 30, 2027)
  and spell out dates rather than "FY".
- The usual site checks: `site` build + `check`, root `typecheck` and `vitest`. The built page
  is checked in a browser at desktop and phone widths, including a `/my/` link opening `#cla`.

## Left to the builder

- The exact wording of each answer, and which explanation piece each one links to.
- Whether a source changes the question itself (e.g. if the renter credit has been folded
  into another program, the `renters` question is reworded and the change is noted in the PR).
- For the partial questions, which sources to combine (listed in the PR).
- Where the "see the FAQ" line sits on `/explanations/`.
