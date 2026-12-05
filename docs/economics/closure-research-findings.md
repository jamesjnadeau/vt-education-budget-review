# School closure research findings (Economics, Task 2)

Date: 2026-12-05. Branch: `feat/economics-section`.

`registry/school-closures.yaml` is the record of authority: every date there is cited to a
document and every status is `proposed` until the user decides (plan Task 11). This file keeps
the research notes around it: what was found, what was dropped and why, and what is still open.

**Decided 2026-12-05 (user):** Plymouth, Morgan and Granville-Hancock are `approved`. Guildhall is
`rejected` (dropped: only about 2 town-alone years, no ZBP series, comparison towns 4-10x its size).
Its research below stays; its town stays out of every comparison pool.

## Proposed cases

Last year open is the school year ending that spring.

| Town | Closure vote | Last year open | Merger (vote, effective FY) | Main citations |
|---|---|---|---|---|
| Plymouth | 2009 | 2009-10 | 2017-04-18, FY2019 (Windsor Central) | 2012 town plan (trorc.org); State Board item 101817-p2 |
| Morgan | 2012-03-05 | 2011-12 | none | 2012 town plan p. 20; NCSU business office page |
| Guildhall | 2015 | 2015-16 | 2017-03-07, FY2019 (NEK Choice) | guildhallvt.org special meeting vote notice |
| Granville-Hancock (one case, two towns) | 2009 | 2008-09 | 2017-04-11, FY2019 (Granville-Hancock) | 2010 Granville town plan; 2013 Hancock plan; State Board item 051617-o1 |

Effective FY comes from the AOE January 2019 Act 46 report ("fully operational 07.01.18" is FY2019).
**AOE closure dates before 2020 are not evidence.** AOE fills in a default date for older closures
(user correction, 2026-12-05). That covers the April 2014 "Closing and Opening Schools" table, the
`closedOrganizations` snapshots and the school list's last-listed year. The table is still a lead to
find closed schools, but every date comes from a town plan, vote notice or State Board item.

## Recent closures (listed on the overview only)

- Holland, 2019 (vote 2018-09-11; NVDA report)
- Roxbury Village School, 2024 (MRPS superintendent testimony to House Education)
- Ripton, 2025 (citation is a district home page news item that may roll off; replace with board
  minutes or the warning)

## Conflicts between documents

- **Plymouth vote year.** Vermont Journal says the school closed in 2011. The 2012 town plan says
  the board voted in 2009 and all students attended elsewhere from September 2010. Used 2009 and
  2009-10. The AOE table (closed 30-Jun-10) agrees but is a default date and is not used. No primary
  document gives the exact board vote date.
- **Plymouth merger vote date.** State Board item K-1 says March 2017; item P-2 gives April 18, 2017.
  Used P-2. The Tax Dept FY2018 and FY2019 tables both show Plymouth under tax school ID 153, so
  check the rate series for the real switch year before fixing the town-alone window.
- **Morgan.** The AOE table says closed 30-Jun-10, a default date. The 2012 town meeting vote and
  the NCSU page ("closed June 2012") are used.
- **Granville and Hancock.** The AOE table says the joint school closed 30-Jun-08, a default date.
  Both town plans say June 2009. Used 2008-09. They are one joint school closed together, so they are one closure
  event seen from two towns, not two independent cases. Hancock's vote has no primary document yet;
  only a news lead (Addison Independent, March 2009, 41-24).
- **Guildhall.** The exact vote date is left out (town notice dated 10/21/2015, news says 10/20).
  The closure is at the edge of the 2005–2015 range, and the town-alone window is only FY2017–FY2018.

## Weak points for the three-town launch gate

- Granville and Hancock closed one joint school, so they are analysed as one case (user decision,
  2026-12-05): about 660 residents in 2020 (301 + 359), the same size as Plymouth and Morgan. Hancock's
  own vote still has no primary document.
- Guildhall has about two years as a town alone before it merged.
- That makes Plymouth, Morgan and Granville-Hancock three independent cases. Guildhall was a fourth;
  the user dropped it on 2026-12-05. A reserve case (East Haven) would still help if one of the three is rejected.

## Candidates dropped (no primary document for the vote year)

- **East Haven:** last open 2011-12 per AOE documents, merged into NEK Choice (FY2019). The vote year
  (2011) is news-only. Best candidate to add if a town report or board minutes turn up.
- **Granby:** closed 2006; under about 200 people.
- **Norton:** closed 2005; under about 200 people.
- **Belvidere:** closed temporarily in 2004; skipped.
- **North Hero, Isle La Motte, Underhill ID, Windham:** records are tangled, and the 2026-06-30 batch
  of AOE `closedOrganizations` records looks like district reorganization, not closures.

## Method notes

- Every `*.vermont.gov` file went through `npm run vt:fetch`. Downloads are in
  `/workspace/scratch/closures` (not committed).
- A news story, an AOE registry snapshot or a school-list spreadsheet is a lead, never the citation
  of record.
- This summary comes from the research helper's report. Check dates against the YAML and the cited
  documents, not this file.
