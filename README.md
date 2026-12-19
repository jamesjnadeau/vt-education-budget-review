# Vermont School Budget Data Pipeline

A git-backed, statically hosted site that publishes every Vermont supervisory union's released
budgets in a normalized, documented form, and lets any resident model what merging or closing
schools would do to their town's education spending and homestead tax rate — with every step of
the arithmetic shown and cited to statute.

The repository *is* the data warehouse. GitHub Actions is the ETL scheduler. There is no server,
no database, and no login.

## Current state

The pipeline is built, tested and running end to end. What it lacks is inputs.

| | |
|---|---|
| Entity registry | **865 entities**, synced monthly from the AOE Public Data API, raw responses archived |
| Collector configs | **52**, one per active supervisory union; 19 source URLs currently dead |
| Budget documents collected | **3** (Addison Central FY2023–FY2025), none yet extracted to a spending figure |
| Warehouse records | **14**: AOE education spending and tax rates FY2023–FY2026, ADM-24, Act 127 subgroups by town for three years, Census land area, three Addison Central drafts |
| Statutory parameters verified | **75 of 107** against statute snapshots or published tables; FY2026 is 25 of 25 and countersigned (2026-11-25), FY2025 and FY2027 are not |
| Act 170 groupings transcribed | **20 of 20**, verified against the act; the facilitators' 2026-09-18 redrawing is not on file |
| Golden fixtures reproducing a state figure | **6** FY2026 rates: Slate Valley, Marlboro, and four Act 84 transition districts (Addison Central, Champlain Valley, Mt. Abraham, Colchester) |
| Small/sparse boundary fixtures | **8**, hand-computed against hypothesis thresholds |
| Schools located in a municipality | **269 of 430** |
| Vermont towns with Census land area | **252 of 256** county subdivisions |
| Site pages built | **348** |
| Tests | **1,278 passing**, 33 skipped (6 of them real-artifact tests that run once `git lfs pull` has fetched the spreadsheets) |

Three of those gaps are load-bearing and deliberate.

**Only FY2026 is countersigned by a person.** The values that carry citations were
read from statute text snapshotted verbatim in `model/statute/`, or from a published State
table on file in `intake/`. The retrieval and transcription were automated. A person has read
FY2026 against its snapshots and set it `status: verified` (2026-11-25); FY2025 and FY2027 are
still `status: draft`.
Everything the snapshots do not cover is `null` with `verified: false`, including the whole
small and sparse layer: `legislature.vermont.gov` serves an incomplete TLS chain to automated
clients and `education.vermont.gov` returns 403 to them. Rather than fill values in from memory
or a secondary mirror, they stay null. Vermont's education funding statutes were amended by
Act 127 of 2022, Act 73 of 2025 and Act 170 of 2026, so a recalled weight is quite likely to be
a repealed one. See [docs/parameter-verification.md](docs/parameter-verification.md). The
golden fixtures are the check on all of this: the engine reproduces the Tax Department's
published FY2026 district rates for 86 of the 97 districts that match one-to-one, including
the Act 127 tax-rate transition read from Act 84 and Act 183 of 2024. Six fixtures pin that
down. See [`model/goldens/`](model/goldens/README.md) and
[docs/act-127-transition.md](docs/act-127-transition.md).

**The Act 170 groupings we hold are the law's, and the law's are no longer the ones in use.**
All twenty are transcribed from the enacted text and checked against it. But the act lets the
merger-study facilitators redraw them, and on 2026-09-18 the Vermont Learning Collaborative did:
119 districts into 18 committees, after 13 districts asked to move. The new committee rosters
have not been published, and reporting names one of the thirteen moves. So the site shows the
law's groups and says on every grouping page that the groups have since been redrawn and we
cannot see how — rather than letting a reader conclude they know which room they will be sitting
in. See [`registry/groupings.yaml`](registry/groupings.yaml) and
[`intake/vlc-act170/`](intake/vlc-act170/).

**No school can be screened as small or sparse.** Every threshold in Act 73 Sec. 37 is null and
unverified, so the two statutory screens return nothing for all 438 schools — independently of
how complete the geography behind them is. Separately, and not our doing, the Agency of Education
has published no *by necessity* determinations, because the rules governing them are not yet
written. See [/small-sparse/](site/src/pages/small-sparse/index.astro) and
[docs/small-sparse-verification-worksheet.md](docs/small-sparse-verification-worksheet.md).

None of these gaps can leak into a published figure. The engine refuses to compute from an
unverified parameter — it returns `null`, marks the node `unverified`, and that status propagates
upward. The site renders that refusal explicitly rather than hiding it.

## Getting started

```bash
npm install
npm run registry:sync          # pull the AOE directory, archive the raw responses
npm run validate               # the gatekeeper: schemas, provenance, hashes, references
npm test                       # engine unit tests and golden tests
npm run dev                    # build data and serve the site locally
```

Requires Node 22+. Git LFS is used for intake artifacts.

## Layout

```
registry/      entity registry synced from the AOE API, plus dated raw snapshots
intake/        raw budget artifacts, exactly as released, never edited  (Git LFS)
warehouse/     normalized records conforming to the budget schema
derived/       committed products this pipeline COMPUTED rather than retrieved, each with a
               `kind: derived` provenance record naming the algorithm, its version, the
               pinned inputs and the run
schemas/       versioned JSON Schemas
model/         the formula engine, plus parameter files and golden fixtures
collectors/    per-SU acquisition configs and extraction mappings
tools/         pipeline CLIs
site/          Astro static site generator
docs/          procedures
```

## Commands

| Command | Does |
|---|---|
| `npm run registry:sync` | Fetch the AOE directory, snapshot it, diff, report |
| `npm run registry:sync -- --from DATE` | Rebuild from an archived snapshot, no network |
| `npm run validate` | Schema, provenance, hash, reference and recomputation checks |
| `npm run params` | Parameter verification status |
| `npm run params -- --stale 400` | Citations due for re-reading |
| `npm run census:import` | Fetch Census land area (and population, with a key) into intake and the warehouse |
| `npm run school:municipality` | Resolve each school's coordinates to the town it stands in |
| `npm run collect -- --init` | Scaffold collector configs from the registry |
| `npm run collect -- --check-urls` | Source URL liveness |
| `npm run extract -- --entity X --fy Y --init` | Scaffold an extraction mapping |
| `npm run extract -- --entity X --fy Y` | Emit a warehouse draft from a mapping |
| `npm run build` | Validate, build data, build site |

## The three rules everything else follows from

### 1. A blank always means one specific thing, and the site says which

There are exactly four reasons a figure is absent, they belong to different parties, and they
are never shown as the same thing:

- **The district did not publish it** — `missing_input`. Recorded in the warehouse record's
  `not_published` list with who confirmed it and on what date. Validation rejects any
  unexplained null in a money field, so this cannot be skipped.
- **A statutory value has not been verified against current law** — `unverified`. Tracked in
  the parameter file's citation block. The engine will not compute with it.
- **The State has not made a decision that does not yet exist** — `undetermined`. The Agency of
  Education has published no small or sparse by necessity determinations, because the rules
  that would govern them are unwritten. Showing that as a missing document would imply the
  Agency failed to publish something, which is false and unfair to them.
- **The question cannot be answered from public data at all** — `not_computable`. Whether a
  mountain gap makes a bus route unsafe is a certification the supervisory union makes; whether
  a receiving school could absorb the students needs unpublished local capacity figures. These
  are terminal by design and are correct final answers, not to-do items — a coverage dashboard
  that painted them red would be lying about what completion looks like.

The first is a fact about a document. The second is outstanding work on our side. The third is
somebody's future decision, and the fourth is nobody's, ever. The extraction tooling makes "we
did not look" literally unrepresentable: a mapping file must declare where the document states
salaries, health insurance and FTEs, or record that it does not, and the extractor refuses to
run until it does.

### 2. Provenance is mechanical, not aspirational

Raw artifacts land in `intake/` exactly as released and are never edited. Each carries a
`provenance.yaml` recording the source URL, retrieval date and method, SHA-256 and who fetched
it. CI re-verifies those hashes on every pull request; a mismatch is always an error and never a
prompt to update the hash.

Every warehouse record points at the intake artifact it came from. CI rejects any record whose
source does not exist.

### 3. The tool computes and explains — it does not score, rank, or recommend

There is no `savings` field anywhere in the codebase and there will not be one. Scenario results
are signed deltas, presented in both directions with equal weight, and every assumption is
exposed with its own written rationale. Consolidation assumptions default to *no* reduction, so
any reduction shown is one the user chose and can see. Transportation costs can be set to rise
as well as fall, because consolidation frequently lengthens bus routes — a tool that only let
that figure fall would be modelling a conclusion rather than a system.

## Architecture notes worth knowing before changing anything

**The AOE API's relationship fields mean opposite things for towns and schools.** For a town,
`ParentOrg` is its union district and `OperatedBy` is its supervisory union. For a school it is
the reverse. Reading `ParentOrg` uniformly as "the parent" produces a registry that looks
entirely plausible and is wrong about who operates what. `tools/src/registry/sync.ts` untangles
this; nothing downstream reads the raw fields.

**Slugs are assigned once and never recomputed from names.** AOE names will churn as the 2029
reorganization proceeds. A URL cited in a committee packet has to keep resolving afterwards.

**Entities close, they are never deleted.** Closed supervisory unions stay in the registry with
their close date, which is what before-and-after merger comparisons depend on.

**Registry snapshots are stored uncompressed**, deviating from the original plan. Gzip embeds a
timestamp, so an unchanged nightly response would produce different bytes and a fresh git blob
every night; uncompressed it is byte-identical and free to keep. Git deltas and compresses its
own objects anyway.

**The engine never touches the filesystem or network**, so the same code runs in the build
pipeline and in the browser. Node-only parameter loading lives in a separate module that the
main entry point does not import.

## Known gaps

- Three budget documents collected (Addison Central, FY2023–FY2025), none yet extracted to a
  spending figure. The coverage dashboard shows every other expected district-year as missing,
  which is accurate.
- FY2026 parameters are countersigned (`status: verified`, 2026-11-25). FY2027 is 27/27
  countersigned (statewide adjustment 0.7033 from the FY2027 rate table) and reproduced by six
  golden fixtures; it stays `draft` until one citation (the capital reserve multiplier) is
  settled.
- **The Act 127 tax-rate transition is modelled, with two loose ends.** The engine applies
  the decrease of 2024 Acts No. 84, Sec. 3, as amended by Act 183, and reproduces 86 of 97
  matchable FY2026 district rates (51 before). It rounds the decrease to three places, which
  is the Tax Department's convention rather than statute text, confirmed 2026-11-27. The loose
  ends: the income percentage of Sec. 3(e) is not adjusted, and 11 districts still differ, for
  reasons listed but not modelled. See [docs/act-127-transition.md](docs/act-127-transition.md).
- No golden fixture yet checks weighted membership itself. The passing fixtures take AOE's
  published long-term weighted ADM as an input; a membership fixture needs AOE's weighted
  membership report with its grade-band inputs.
- The Act 170 groupings on file are the law's; the facilitators' redrawn committees are not.
- Scenario support covers mergers. School closure with student reassignment is not yet
  implemented.
- Class size minimums are documented but not modelled. The AOE working-definitions memo and the
  State Board committee deck are on file with provenance, and Act 170 of 2026 has since put the
  counting definitions into 16 V.S.A. § 11 with a repeal date tied to rules that do not exist
  yet. Still missing: the excluded-courses list the memo refers to, which is what decides which
  courses drop out of the averages. See
  [docs/act-73-class-size-minimums.md](docs/act-73-class-size-minimums.md).
- The foundation formula is structural only; its parameters are marked contingent and hold no
  values, because the Legislature has not set them.
- `npm run coverage` points at a CLI file that does not exist.

## Web analytics

The published site loads [Cloudflare Web Analytics](https://developers.cloudflare.com/web-analytics/),
which is cookieless and collects no personal data. The "Find my town" feature sets one first-party
cookie only when a visitor picks a town: it holds that town's name, so a returning visitor is taken
straight back to it. The site also sends [PostHog](https://posthog.com/) events: picking a town
(`town_selected` with the town's slug), and wizard events (steps viewed, boxes changed, finished,
left early, legal-words folds opened, districts picked). They name boxes by id, rows by row key
and districts by slug. Nothing a visitor types into the wizard is sent (the survey's optional
comment is the one exception: free text, stored as written), URLs lose their query and fragment (a
backstop; heatmaps, web vitals and dead clicks are switched off in code, and the owner keeps
PostHog Logs and Conversations off in the project settings), error
messages are cut to the error type, and no identity is attached. The full list, funnels and
survey setup are in [`docs/analytics.md`](docs/analytics.md). Neither the Cloudflare
beacon nor the PostHog script loads outside the production Netlify deploy:
`site/src/lib/analytics.ts` emits them solely when the build sets `PUBLIC_CF_ANALYTICS=1` /
`PUBLIC_POSTHOG_ENABLED=1`, which are set exclusively in the production context of `netlify.toml`.
Local development (`npm run dev`), local builds, and PR previews never load either, and the journey
cookie is never set without an active town choice.

## Licence

Code MIT, data and documentation CC-BY-4.0. See [LICENSE](LICENSE) and [LICENSE-DATA](LICENSE-DATA).
