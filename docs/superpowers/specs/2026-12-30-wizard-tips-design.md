# Guided tips on the step-by-step tools: design

Status: draft for owner review (2026-12-30). Approach picked by the owner: **A** (a tour per step plus a tips switch, built on driver.js).

## Why

Someone opening `/model/`, `/model/foundation/` or `/combiner/` for the first time meets a nine-step tool (eight on the foundation page), a column of boxes, and a column of math. Many visitors do not know how a Vermont homestead rate is worked out. The owner's words: a first-time user "needs a handholding to the interface itself", the calculation "is not well understood by everyone", and the tips should make it "as gentle as possible to understand what is happening". Next come "what each column is showing them" and "how to get more information when they get stuck".

"Column" means the two columns on each step: **the boxes** (left) and **"The math, with your numbers plugged in"** (right; on the Result step the math comes first). It does not mean the Result table's columns. Owner, 2026-12-30.

The written guide (`/combiner/how-to/`, PR #218) stays as the reference. The tips live inside the tools, at the moment of use.

## Goals, in the owner's order

1. **Walk a first-time user through the screen**: the step bar, the question each step asks, the boxes, Back and Next.
2. **Make the calculation gentle**: on each step, one or two sentences on what this step adds to the rate, in plain words, as the visitor reaches it. The aim is to follow along, not to learn the law.
3. **Explain the two columns**: what the boxes are (your numbers; most start from the State's), and how to read the math column (top to bottom; each line is number, sign, number, result; the colour legend; a green number goes back to the step it came from).
4. **Show where to get more help**. These things exist today and are easy to miss: "In legal words" under a math line; clicking a number to jump to its box or step; the "Why ...?" folds; "About this tool"; the guide page (combiner); the contact form (`/who-made-this/#contact`).

## Non-goals

- No change to the math, the engine, the boxes, or any figure.
- No replacement for #218's page, and no new explanations page.
- No tips on pages other than the three tools (town pages, compare pages, `/my/`, the foundation projections page).
- No account, no server-side memory, no tracking of what a visitor types.

## Anti-goals (a failure even if it works)

- A tip covers or dims a number the visitor needs to read, and can't be moved out of the way.
- A tour starts by itself, or keeps coming back after someone said no.
- A tip uses legal or technical words without a plain gloss, or above the site's 5th-grade reading target (AGENT.md).
- A keyboard or screen-reader user gets trapped in, or can't reach, a tip; or the axe check gets worse.
- Tips make the page slower or change any page that does not show them.
- A tip says something the page doesn't do (for example, promises a box that is hidden on real data).

## Constraints

- **Library:** driver.js 1.14.0, MIT (LICENSE read on GitHub, `nilbuild/driver.js`, 2026-12-30). `npm audit` on a scratch install found 0 vulnerabilities. Size: `dist/driver.js.mjs` is about 15 KB gzipped, `driver.css` about 2 KB gzipped; `hints` ships in the same package (`driver.js/hints`, `hints.css`). Pin the exact version. Load it only on the three tool pages, ideally only once tips are on or the tour button is pressed (dynamic `import()`), so the default page load is unchanged.
- **One shared frame:** all three tools run on `site/src/scripts/wizard/shell.ts` (`initWizard`, `onStep(index)`), with the same markup: `.wizard-bar`, `.wizard-panel[data-step]`, `.wizard-cols > .wizard-boxes / .wizard-math`, `.wizard-next`, `[data-wizard-back]`. The tips module hooks there once; pages supply only content.
- **Step lists:** `/model/` uses `WIZARD_STEPS` (start, students, extra_weight, sparse_small, spending_town, state_figure, result, compare); `/model/foundation/` drops `result` (`page-steps.ts` `DROPPED`); `/combiner/` has its own (`combiner-steps.ts`: start, districts, students, extra_weight, sparse_small, spending_town, state_figure, result, compare).
- **Public copy:** every tip is public text under AGENT.md: about 5th grade, a plain gloss the first time a legal term appears, and no copy that narrates how the page was built.
- **Accessibility:** the pages are in `scripts/a11y-check.mjs`; no new violations. Keyboard: the tour opens with focus in the popover, Esc closes it, focus goes back to where it was. Respect `prefers-reduced-motion` (`animate: false`).
- **Phone:** at 760 px and below the two columns stack (`wizard.css`). Tips must work at 390 px with no sideways scroll.
- **Print:** tip controls and markers do not print (the wizard has an `@media print` block).
- **Storage:** the switch and "already offered" are kept in `localStorage` only (no cookie, nothing sent). The site uses no `localStorage` today, so this is new; it holds no personal data. Name the keys `vtsb-tips` (on/off) and `vtsb-tips-offered`.
- **Styles:** `combiner.css` imports `wizard.css`, so tip styles in `wizard.css` reach all three tools, which is wanted. Nothing may change any other page (prove with a built-page comparison: only the three tools and any test-only output differ).
- **Tests:** the test environment is node only (no jsdom). Keep the tip content and the on/off/offer rules in pure modules with unit tests; keep the DOM glue thin. `wizard/steps.test.ts` pins every element id before the wizard (`PAGE_IDS_BEFORE_WIZARD`); new ids there need that list updated. `rename.test.ts` counts the word "what-if" in pages; avoid it in tip copy.
- **Analytics:** the wizard pages send PostHog events through `wizard-tracker.ts` / `lib/track.ts`. Tip events, if any, follow the `vt-site-analytics-events` conventions and carry no typed values.

## Approaches considered

| | What | Trade-off |
|---|---|---|
| **A (picked)** | A "Show me around" tour of the current step plus a "Tips on/off" switch. With tips on, each new step plays its short tour on arrival, and small ? markers stay by the two columns to reopen a tip. First visit: a one-line offer, never an automatic start. | Most copy to write (about 4–6 tips per step, three tools). Adds one small MIT dependency whose popover needs a keyboard and axe check. Covers all four goals. |
| B | Only ? markers next to each column and key control; no tour. | Least in the way, but nothing walks a nervous first-timer through the screen in order (goal 1). |
| C | A, but hand-built popups with no library. | Full control, no dependency; two or three times the work, and focus handling and phone placement are the hard parts. |

The owner picked A on 2026-12-30.

## The design

### What the visitor sees

```
Combine districts
[ About this tool ▸ ]

[ Show me around ]   Tips: ( on | off )         <- new row, above the step bar
① Start  ② Districts  ③ Your group  …  ⑨ New formula

┌ Your boxes ────────────(?)┐  ┌ The math, with your numbers plugged in ─(?)┐
│ Spending factor  [ 1   ]  │  │ $23,259,338  ×1  = $23,259,338          │
│ …                         │  │ In legal words ▸                         │
└───────────────────────────┘  └──────────────────────────────────────────┘
                                       [ ← Back ]  [ Next → ]

First visit only, one line under the row:
  New here? [ Take a short tour ]  [ No thanks ]
```

A tour popover (driver.js) points at one thing at a time, with "Step 2 of 5", Back, Next and Done, and a "Turn tips off" link in its footer.

### The rules

- **Tips off (default for a returning visitor who said no):** only the "Show me around" button and the switch show. The button tours the step you are on.
- **Tips on:** arriving at a step you have not toured in this visit plays its tour once; the ? markers show by each column (and by the step's main control). A marker opens that one tip.
- **First visit** (`vtsb-tips-offered` unset): show the offer line. "Take a short tour" turns tips on and starts the tour for this step. "No thanks" sets tips off. Either sets `vtsb-tips-offered`. Ignoring it changes nothing; it shows again next visit until answered.
- A tour never starts while a box has focus and the visitor is typing; a step change from Next is fine.
- A shared link (`?d=…`, `?…` opening on Result) never starts a tour by itself, even with tips on; the markers still show. Reason: the person opening a link wants the answer first.
- Closing a tour with Esc or Done keeps the switch as it was.

### Tip content (outline; final words are written and read aloud during the build)

**Shared, every step that has the two columns (from the shared module):**
1. The question this step asks (`.wizard-ask`): this step's own one-line purpose (below).
2. The boxes column: "These are the numbers this step uses. Most start from the State's own figures. You can type your own. A number you type is not a published figure."
3. The math column: "This shows the math with your numbers. Read it from the top. Each line is a number, a sign, another number, and what they make."
4. The colours (`.wizard-legend`): yellow, dashed, green, in words. "Click a green number to go back to the step it came from."
5. Help: "Stuck? Open 'In legal words' under a line to see what the law says. The 'Why' notes explain blank boxes."
6. Next: "When you are ready, go to the next step." (Last step: the help links, below.)

**What each step adds** (tip 1; one or two sentences each). Draft, for `/model/`:
- Students: the count of students who live in the district and go to school.
- Some students count differently: some students count extra (lower-income homes, learning English); that extra is "weight".
- Sparse areas and small schools: places where few people live, and very small schools, can count extra too.
- Spending and your town: the district's spending, and the town's appraisal ratio (how close listed values are to sale prices).
- The State's figure: spending per weighted student becomes a rate, using a dollar figure the State sets each year.
- Result: the rate, step by step, and what is behind each number.
- New formula: how a formula that is not law yet would treat the district from 2030 to 2034.
`/combiner/` and `/model/foundation/` reuse these where the step is the same and add their own for `districts`, the combiner Result table, and the foundation card's year slider and its three boxes.

**Start step (no math column):** the three Start cards on each page (`data-start` on `/model/`: district, example, own; on `/combiner/`: group, su, own), the year box, and Next becoming available once a card is picked.

**Last tip of the last step:** where to get more help: "About this tool" (top of page), the guide page with a worked example (combiner only, once #218 merges), and "Found a mistake or have a question? Write to us" (`/who-made-this/#contact`).

### Where it lives

```
site/src/scripts/wizard/
├── tips.ts            # pure: the on/off/offer rules and which tour to play (unit tested)
├── tips-content.ts    # pure: shared tips + per-page/per-step tips, as data
├── tips-dom.ts        # thin glue: controls row, ? markers, driver.js calls, onStep hook
site/src/components/
└── WizardTips.astro   # the controls row and offer line, used by ModelWizardPage and CombinerWizardPage
site/src/styles/wizard.css   # tip controls, markers, popover theme (site colours), print + reduced motion
```

Content selectors use the shared markup above, scoped to the current panel (`.wizard-panel[data-step="<id>"] .wizard-math`). A tip whose element is hidden or empty is skipped, so a tip never points at nothing (for example, combiner boxes that hide when the State has published every pick's figures).

### Measuring it (owner may drop)

Three PostHog events: `tips_offer_answered` (yes/no), `tips_tour_started` (page, step, source: button/auto/marker), `tips_tour_finished` (page, step, reached the last tip or not). No typed values.

## Decided by the owner

- Approach A (tour per step plus tips switch, driver.js).
- Same tips on all three tools first, with page-specific tips where steps differ.
- "Columns" = the boxes and the math column on each step.

## My calls (owner may change)

- The guide page (#218) stays; the last tip links to it.
- No automatic tour on first visit; a one-line offer instead.
- Shared links don't auto-start a tour.
- `localStorage` for the switch, no cookie.
- driver.js loaded on demand.
- The three analytics events.

## Left to the builder

- Exact tip wording (5th grade, read aloud), and how many tips per step within about 4–6.
- Popover theme matching the site's colours and fonts.
- Marker placement in each column header, and on the phone layout.
- How the onStep hook coexists with the shell's pending focus and slide animation (tours start after the slide finishes).
