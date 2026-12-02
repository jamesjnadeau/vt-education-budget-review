# Contributing

Most useful contributions here are not code. They are budget documents, corrections, and
someone reading a statute carefully.

## Sending in a budget document

### The web form (no account needed)

The [coverage dashboard](https://vermont-school-budgets.org/admin/coverage/) and each supervisory
union's page link to the [web form](https://vermont-school-budgets.org/contribute/), already filled
in with the supervisory union and fiscal year. Choose the file, say where it came from, pass the
human check, and submit. No GitHub login, no local checkout, no `git-lfs`. The submission goes
through the same bot and the same reviewed pull request as the issue form below.

### The GitHub issue form

The [coverage dashboard](https://vermont-school-budgets.org/admin/coverage/) shows every gap. Each missing
cell opens a short issue form, already filled in with the supervisory union and fiscal year.
Drag the PDF or spreadsheet into it, answer where it came from, and submit. No local checkout,
no git, no `git-lfs` — just a GitHub login and the file.

A bot does the rest: it validates the form, computes the document's hash from the bytes you
sent, and opens a pull request adding the raw artifact and a generated `provenance.yaml`. The
commit is the bot's, and you are credited with a `Co-authored-by:` trailer rather than authoring
it yourself. That is weaker than a commit in your own name, and it is the deliberate trade for a
provenance record that is structurally validated and machine-computed instead of one a template
asks you to fill in by hand — the hash in particular is no longer a field a typo can silently
break. If anything is wrong, the bot comments on your issue with the specific problem and
re-checks when you edit it.

Two things matter more than anything else, and the form still asks for both:

**Send the document exactly as released.** Do not crop it, re-save it, extract the budget pages,
or convert it. The raw artifact is the provenance record for every number derived from it, and a
re-saved PDF has a different hash from the one the district published.

**Say where it came from.** The form asks for the source URL, the date you retrieved it, and how.
If it was emailed to you by a business manager rather than downloaded, say that — it is a
perfectly good provenance record, it just needs to be recorded as one.

**If the document is over 25 MB**, GitHub will not let you attach it to an issue — the one case
the form cannot handle. Then, and only then, you need a local checkout:

```bash
git lfs install
# add the file under intake/<su-slug-with-dashes>/fy<year>/, write a provenance.yaml beside it,
git add intake/... && git commit && git push
```

open a pull request, and CI tells you what the `provenance.yaml` still needs.

## Reporting an error

Every page on the site ends with "See something wrong? Suggest an edit to this page." For pages
written by hand and for the explanations, it opens that file in GitHub's web editor, so you can
fix the wording and submit it as a pull request. For pages generated from data (supervisory
unions, towns, groupings, and the `/my/` pages) it opens a pre-filled issue form instead, because
a wrong number usually comes from the source data, not the page template. The mapping lives in
`site/src/lib/suggest-edit.ts`.

You can also open an issue directly. Errors get fixed in public: the correction is a commit, and it shows up in the
changelog alongside everything else. A record of having been wrong and then correcting it is an
asset, not something to be quietly edited away.

The changelog is built from the repository history, so the title of a pull request that changes
`model/`, `registry/`, `warehouse/`, `intake/`, `collectors/` or `news-log/` appears word for word on
`/changelog/`. Write it for a reader, not just for the reviewer.

If a number here disagrees with a number a district published, that is worth reporting even if
you think we are right — the disagreement itself is often the interesting part, and the schema
keeps both figures deliberately.

## Correcting AOE organization data

Some of what AOE publishes is out of date. A correction is not a local edit — it
is a claim against a named source, recorded in `registry/corrections.yaml` with
the value AOE published, the value it should be, and how you checked.

Evidence is tiered by what the field can break. A website needs a URL, the date
you retrieved it, and what you saw. A relationship — `operated_by`,
`supervisory_union`, `member_towns` — changes model output for every town
involved, so it needs a document and the operative sentence quoted, the same
standard `docs/parameter-verification.md` sets for a statutory parameter.

`npm run validate` enforces that tier and that the field and entity are real. If
AOE later moves the field to some third value that matches neither figure, the
corrected value stays in force — an evidence-backed assertion is not dropped
silently — but the build fails until a human resolves it: re-check the field,
then either update the correction's evidence or set `status: withdrawn`.

Corrections retire themselves. Once AOE publishes the value you asserted, the
sync stops asserting it — the entity is unchanged, because the two values now
agree.

To send the open set upstream:

    npm run registry:corrections -- --report --csv

This writes a markdown email body and a CSV to `derived/corrections/`, both keyed
on AOE's own organization IDs rather than our slugs, because the person receiving
them works in AOE's systems and not this repository. Neither file is committed —
both are exactly reproducible from `registry/corrections.yaml` at any commit, and
the durable record of what was sent is that file's own `sent_date`.

## Verifying a statutory parameter

This is the highest-value contribution available right now, because nothing on the site can
publish a computed figure until it is done.

Read [docs/parameter-verification.md](docs/parameter-verification.md) first. The short version:

- A parameter may be marked `verified: true` **only** by a person who has read the operative
  sentence in current statute text and pasted it into the `quote` field.
- Not a summary. Not an agency table. Not a previous version of the file. Not a language model's
  recollection, including the one that drafted these files.
- Verify the **structure** as well as the value — which weights exist, what they apply to,
  whether they multiply a base or add to a total. Correct numbers in a wrong structure produce
  confident wrong answers, and a parameter-file review will not catch it because the parameter
  file looks complete.

## Transcribing the Act 170 groupings

Bounded and mechanical, and currently blocking the default scenarios in the modeling tool. See
the comments in `registry/groupings.yaml`. Record district names exactly as the act writes them
alongside the registry slugs they map to, so the mapping itself stays auditable, and list
anything that will not map rather than dropping it.

## Code

```bash
npm install
npm test
npm run validate
npm run typecheck
```

All three must pass. CI runs the same commands.

A few conventions that are load-bearing rather than stylistic:

- **Never add a `savings` field**, or any framing that presumes which direction a result should
  go. Deltas are signed and presented in both directions.
- **Never let a null mean "unknown" ambiguously.** If you add a field that can be absent, make
  the code distinguish "the source did not publish it" from "we have not verified it", the same
  way the rest of the codebase does.
- **Never make the engine estimate.** If an input is missing, the result is `null` with a stated
  reason. Substituting a plausible value is the one thing this project cannot do.
- **Do not read AOE's `ParentOrg` / `OperatedBy` fields directly.** They mean opposite things for
  towns and schools. Go through the registry.

## Questions

Open an issue. Questions about how something works usually reveal that a comment or a document
needs improving, which is itself a contribution.
