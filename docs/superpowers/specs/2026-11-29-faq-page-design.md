# FAQ page — design

Status: draft for review (2026-11-29)

## Intent

Visitors often arrive with one specific question ("why did my tax go up?"), not to read
a 1,500-word explanation piece. A FAQ page gives each of those questions a short, sourced
answer and links to the explanation piece that goes deeper.

The two notes currently under the article list on `/explanations/` (CLA, property tax
credit) move to the new page, reworded as "what is it for" questions.

## Goals

- A new page at `/faq/`, linked in the main nav and footer right after Explanations.
- 12 questions: the 2 moved notes plus 10 common questions drawn from r/vermont threads
  and official FAQs (the Tax Department and Burlington/GRCSU budget FAQs).
- Every answer is checked against a primary source (Vermont Tax Department, AOE, Joint
  Fiscal Office, or statute) and names that source.
- The owner reviews every question and answer in the PR before it reaches `main`.

## Non-goals

- No per-town figures on the FAQ. It answers general questions, and the `/my/` pages hold
  the numbers.
- No accordion or collapsible UI, and no schema.org FAQ markup (it can be added later).
- No changes to the four explanation pieces or the glossary.

## Anti-goals

- An answer that is out of date under Act 73 (2025), or that states a figure without a source.
- Taking sides. Answers describe how the system works, not whether it is good or what to vote.
- Jargon without a definition. The first mention of a glossary term links to the glossary.

## Approaches considered

- **A. Markdown file rendered on `/faq/` (chosen).** `site/src/copy/faq.md` is rendered by
  `site/src/pages/faq/index.astro` inside an `<article>`, the same way as Who made this. It
  is easy to edit and to review in a PR. Its trade-off is that FAQ markup for search engines
  would mean a second copy of the questions.
- **B. Questions as structured data in the page.** This would allow collapsible rows and FAQ
  markup, but the answers would be HTML inside code, which is hard to edit or review.
- **C. A fifth explanation piece.** This doesn't match "a page called FAQ". It would sit in
  the list beside the pieces it links to, and every edit would show up in RSS.

The owner picked A.

## Decided

- **Answer shape (owner's pick):** one bold sentence that answers the question, then 80–150
  words, then a "Read more" link to the relevant explanation piece or glossary entry, then
  a "Source:" line.
- **Moved notes:** "What is the common level of appraisal (CLA) for?" and "What is the
  property tax credit for?". Both are removed from `/explanations/`, which gets one line
  pointing to the FAQ.
- **Links:** `EXPLAIN.cla` / `EXPLAIN.credit` in `site/src/lib/rate-copy.ts` point at the FAQ
  heading ids. The ids are auto-generated from the heading text, and the build is checked to
  make sure they exist. `rate-copy.test.ts` is updated to match.

## The 12 questions (proposed wording, owner to review)

1. What is the common level of appraisal (CLA) for? *(moved)*
2. What is the property tax credit for? *(moved)*
3. Why did my school tax go up when our budget barely changed?
4. If voters reject the school budget, what happens next?
5. Does my school tax money go to the State or stay in my town?
6. Does a town reappraisal raise my school taxes?
7. Why do second homes and businesses pay a different rate?
8. Do I need to file a homestead declaration, and what if I miss it?
9. How do I read "$1.50 per $100" and work out my own bill?
10. Why do some well-off towns have low school tax rates?
11. Do renters pay school taxes?
12. What does Act 73 change, and will my school close or merge?

Held back for later: pupil weights; where the non-property money comes from.

## Constraints

- `*.vermont.gov` sources are fetched only with `npm run vt:fetch` (AGENT.md).
- Facts describe the system as it stands for fiscal year 2027 (July 1, 2026 to June 30, 2027)
  and spell out dates rather than "FY".
- The usual site checks: `site` build + `check`, root `typecheck` and `vitest`.

## Left to the builder

- The exact wording of each answer, and which explanation piece each one links to.
- Whether a source changes the question itself (e.g. if the renter credit has been folded
  into another program, question 11 is reworded and the change is noted in the PR).
- Where the "see the FAQ" line sits on `/explanations/`.
