/**
 * The parity pin: today's `runCombiner` output, recorded before the combiner
 * wizard work adds tags and result fields to `combine.ts`. Those changes are
 * additive only, so none of these records may change.
 *
 * The headline (town rates, per pupil, caveats, assumptions) is inline. The
 * whole node tree behind it (id, op, label, value, status, explanation and
 * input ids of every node) is in `__snapshots__/combine-parity.<scenario>.txt`.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { SCENARIOS, snapshotOf, treeLinesOf } from './combine.fixtures.ts';
import { exampleFoundationParameters, mergeParameterSets, runCombiner } from './index.ts';
import { syntheticParameters } from './testing/synthetic.ts';

const params = () => syntheticParameters({ transition: true });

function runScenario(name: keyof typeof SCENARIOS) {
  const scenario = SCENARIOS[name];
  if (!scenario) throw new Error(`no scenario ${name}`);
  return runCombiner(params(), scenario.members, scenario.opts);
}

const treeFile = (name: string) => `./__snapshots__/combine-parity.${name}.txt`;

describe('runCombiner parity pin', () => {
  it('covers the cases the wizard work touches', () => {
    expect(Object.keys(SCENARIOS)).toEqual([
      'twoDistrictPool',
      'nullGradeCount',
      'sharedTown',
      'smallSchool',
      'act84Decrease',
      'unpublishedCounts',
    ]);
    const nullPooled = runScenario('nullGradeCount');
    expect(nullPooled.pooled.perPupil.value).toBeNull();
    expect(nullPooled.towns.some((t) => t.notComputable !== null)).toBe(true);
    expect(runScenario('act84Decrease').assumptions.find((a) => a.key === 'pooled_act84_decrease')?.value).toBeGreaterThan(0);
    expect(runScenario('unpublishedCounts').assumptions.map((a) => a.key)).toEqual(
      expect.arrayContaining([
        'pooled_inputs.state_placed_fte',
        'pooled_inputs.poverty_185_fpl',
        'pooled_inputs.english_learners',
      ]),
    );
  });

  it('is deterministic: a second run gives the same tree, ids included', () => {
    expect(treeLinesOf(runScenario('act84Decrease'))).toEqual(treeLinesOf(runScenario('act84Decrease')));
  });

  it('twoDistrictPool', async () => {
    const result = runScenario('twoDistrictPool');
    expect(snapshotOf(result)).toMatchInlineSnapshot(`
      {
        "assumptions": [
          {
            "key": "consolidation_factor",
            "label": "Consolidation factor applied to combined published education spending",
            "rationale": "Starts at 1.0 -- no change -- so any reduction or increase shown is one the user chose and can see, never one the tool assumed for them. A merger can consolidate district administration and some shared services, but how much a real board would consolidate is a political question, not an arithmetic one. The factor applies to the combined published education spending because districts do not slice their budgets the same way, so a line-by-line model would be comparing figures that are not comparable.",
            "unit": "multiplier",
            "userAdjustable": true,
            "value": 0.95,
          },
          {
            "key": "pooled_act84_decrease",
            "label": "FY2025 Act 84 homestead rate decrease for the pooled district",
            "rationale": "The Act 84 transition decrease is a figure the Agency of Education worked out once, district by district, from the drop in each district’s share of long-term weighted membership (2024 Acts No. 84, Sec. 3(b)). A pooled district does not exist, so it is not on the Agency’s FY2025 worksheet. The law says what a merged district gets: “the combined district shall receive the greatest decrease under the section available to any of the merged districts” (2024 Acts No. 84, Sec. 3(g)(1), added by 2024 Acts No. 183, Sec. 17, in effect on passage). So it starts at the largest FY2025 decrease of the members on the worksheet (0 when none has one), and you can change it. Each member’s rate today uses its own published decrease. In a year without the transition it has no effect.",
            "unit": "rate_per_100",
            "userAdjustable": true,
            "value": 0,
          },
        ],
        "caveats": [
          "This engine’s rates can differ from the rates the Department of Taxes published for some districts. Where a town has both a rate today and a pooled rate here, both come from this engine, so the change shown comes from pooling and the assumptions listed. The published rate is not the starting point.",
          "Spending is held at the members’ combined published education spending times the consolidation factor. It is not a forecast of what a pooled board would budget.",
          "Sparsity and small school weights belong to the pooled district, not its members, so the pooled district’s population density is an input. Pooling can gain or lose those weights.",
          "This year the Act 84 transition lowers some districts’ rates. Each member keeps its own decrease today. The pooled district uses the decrease set on this page. It starts at the largest decrease of the districts combined, because the law gives a combined district that decrease.",
        ],
        "pooledPerPupil": {
          "label": "Per pupil education spending",
          "status": "ok",
          "value": 10766.666666666666,
        },
        "towns": [
          {
            "cla": 1,
            "delta": 0.07666666666666666,
            "direction": "up",
            "notComputable": null,
            "pooled": {
              "label": "town/a homestead education tax rate as billed",
              "status": "ok",
              "value": 1.0766666666666667,
            },
            "today": {
              "label": "town/a homestead education tax rate as billed",
              "status": "ok",
              "value": 1,
            },
            "town": "town/a",
          },
          {
            "cla": 1,
            "delta": -0.1433333333333333,
            "direction": "down",
            "notComputable": null,
            "pooled": {
              "label": "town/b homestead education tax rate as billed",
              "status": "ok",
              "value": 1.0766666666666667,
            },
            "today": {
              "label": "town/b homestead education tax rate as billed",
              "status": "ok",
              "value": 1.22,
            },
            "town": "town/b",
          },
        ],
      }
    `);
    await expect(treeLinesOf(result).join('\n') + '\n').toMatchFileSnapshot(treeFile('twoDistrictPool'));
  });

  it('nullGradeCount', async () => {
    const result = runScenario('nullGradeCount');
    expect(snapshotOf(result)).toMatchInlineSnapshot(`
      {
        "assumptions": [
          {
            "key": "consolidation_factor",
            "label": "Consolidation factor applied to combined published education spending",
            "rationale": "Starts at 1.0 -- no change -- so any reduction or increase shown is one the user chose and can see, never one the tool assumed for them. A merger can consolidate district administration and some shared services, but how much a real board would consolidate is a political question, not an arithmetic one. The factor applies to the combined published education spending because districts do not slice their budgets the same way, so a line-by-line model would be comparing figures that are not comparable.",
            "unit": "multiplier",
            "userAdjustable": true,
            "value": 1,
          },
          {
            "key": "pooled_act84_decrease",
            "label": "FY2025 Act 84 homestead rate decrease for the pooled district",
            "rationale": "The Act 84 transition decrease is a figure the Agency of Education worked out once, district by district, from the drop in each district’s share of long-term weighted membership (2024 Acts No. 84, Sec. 3(b)). A pooled district does not exist, so it is not on the Agency’s FY2025 worksheet. The law says what a merged district gets: “the combined district shall receive the greatest decrease under the section available to any of the merged districts” (2024 Acts No. 84, Sec. 3(g)(1), added by 2024 Acts No. 183, Sec. 17, in effect on passage). So it starts at the largest FY2025 decrease of the members on the worksheet (0 when none has one), and you can change it. Each member’s rate today uses its own published decrease. In a year without the transition it has no effect.",
            "unit": "rate_per_100",
            "userAdjustable": true,
            "value": 0,
          },
        ],
        "caveats": [
          "This engine’s rates can differ from the rates the Department of Taxes published for some districts. Where a town has both a rate today and a pooled rate here, both come from this engine, so the change shown comes from pooling and the assumptions listed. The published rate is not the starting point.",
          "Spending is held at the members’ combined published education spending times the consolidation factor. It is not a forecast of what a pooled board would budget.",
          "Sparsity and small school weights belong to the pooled district, not its members, so the pooled district’s population density is an input. Pooling can gain or lose those weights.",
          "This year the Act 84 transition lowers some districts’ rates. Each member keeps its own decrease today. The pooled district uses the decrease set on this page. It starts at the largest decrease of the districts combined, because the law gives a combined district that decrease.",
        ],
        "pooledPerPupil": {
          "label": "Per pupil education spending",
          "status": "missing_input",
          "value": null,
        },
        "towns": [
          {
            "cla": 1,
            "delta": null,
            "direction": null,
            "notComputable": "The pooled rate cannot be worked out: ud/b: FY2026 average daily membership for kindergarten through grade five is withheld or was not published.",
            "pooled": null,
            "today": {
              "label": "town/a homestead education tax rate as billed",
              "status": "ok",
              "value": 1,
            },
            "town": "town/a",
          },
          {
            "cla": 1,
            "delta": null,
            "direction": null,
            "notComputable": "Today’s rate cannot be worked out: ud/b: FY2026 average daily membership for kindergarten through grade five is withheld or was not published. The pooled rate cannot be worked out: ud/b: FY2026 average daily membership for kindergarten through grade five is withheld or was not published.",
            "pooled": null,
            "today": null,
            "town": "town/b",
          },
        ],
      }
    `);
    await expect(treeLinesOf(result).join('\n') + '\n').toMatchFileSnapshot(treeFile('nullGradeCount'));
  });

  it('sharedTown', async () => {
    const result = runScenario('sharedTown');
    expect(snapshotOf(result)).toMatchInlineSnapshot(`
      {
        "assumptions": [
          {
            "key": "consolidation_factor",
            "label": "Consolidation factor applied to combined published education spending",
            "rationale": "Starts at 1.0 -- no change -- so any reduction or increase shown is one the user chose and can see, never one the tool assumed for them. A merger can consolidate district administration and some shared services, but how much a real board would consolidate is a political question, not an arithmetic one. The factor applies to the combined published education spending because districts do not slice their budgets the same way, so a line-by-line model would be comparing figures that are not comparable.",
            "unit": "multiplier",
            "userAdjustable": true,
            "value": 1,
          },
          {
            "key": "pooled_act84_decrease",
            "label": "FY2025 Act 84 homestead rate decrease for the pooled district",
            "rationale": "The Act 84 transition decrease is a figure the Agency of Education worked out once, district by district, from the drop in each district’s share of long-term weighted membership (2024 Acts No. 84, Sec. 3(b)). A pooled district does not exist, so it is not on the Agency’s FY2025 worksheet. The law says what a merged district gets: “the combined district shall receive the greatest decrease under the section available to any of the merged districts” (2024 Acts No. 84, Sec. 3(g)(1), added by 2024 Acts No. 183, Sec. 17, in effect on passage). So it starts at the largest FY2025 decrease of the members on the worksheet (0 when none has one), and you can change it. Each member’s rate today uses its own published decrease. In a year without the transition it has no effect.",
            "unit": "rate_per_100",
            "userAdjustable": true,
            "value": 0,
          },
        ],
        "caveats": [
          "This engine’s rates can differ from the rates the Department of Taxes published for some districts. Where a town has both a rate today and a pooled rate here, both come from this engine, so the change shown comes from pooling and the assumptions listed. The published rate is not the starting point.",
          "Spending is held at the members’ combined published education spending times the consolidation factor. It is not a forecast of what a pooled board would budget.",
          "Sparsity and small school weights belong to the pooled district, not its members, so the pooled district’s population density is an input. Pooling can gain or lose those weights.",
          "This year the Act 84 transition lowers some districts’ rates. Each member keeps its own decrease today. The pooled district uses the decrease set on this page. It starts at the largest decrease of the districts combined, because the law gives a combined district that decrease.",
        ],
        "pooledPerPupil": {
          "label": "Per pupil education spending",
          "status": "ok",
          "value": 11333.333333333334,
        },
        "towns": [
          {
            "cla": 1,
            "delta": 0.1333333333333333,
            "direction": "up",
            "notComputable": null,
            "pooled": {
              "label": "town/a homestead education tax rate as billed",
              "status": "ok",
              "value": 1.1333333333333333,
            },
            "today": {
              "label": "town/a homestead education tax rate as billed",
              "status": "ok",
              "value": 1,
            },
            "town": "town/a",
          },
          {
            "cla": 0.9,
            "delta": null,
            "direction": null,
            "notComputable": null,
            "pooled": {
              "label": "town/shared homestead education tax rate as billed",
              "status": "ok",
              "value": 1.2592592592592593,
            },
            "today": null,
            "town": "town/shared",
          },
          {
            "cla": 1,
            "delta": -0.08666666666666667,
            "direction": "down",
            "notComputable": null,
            "pooled": {
              "label": "town/b homestead education tax rate as billed",
              "status": "ok",
              "value": 1.1333333333333333,
            },
            "today": {
              "label": "town/b homestead education tax rate as billed",
              "status": "ok",
              "value": 1.22,
            },
            "town": "town/b",
          },
        ],
      }
    `);
    await expect(treeLinesOf(result).join('\n') + '\n').toMatchFileSnapshot(treeFile('sharedTown'));
  });

  it('smallSchool', async () => {
    const result = runScenario('smallSchool');
    expect(snapshotOf(result)).toMatchInlineSnapshot(`
      {
        "assumptions": [
          {
            "key": "consolidation_factor",
            "label": "Consolidation factor applied to combined published education spending",
            "rationale": "Starts at 1.0 -- no change -- so any reduction or increase shown is one the user chose and can see, never one the tool assumed for them. A merger can consolidate district administration and some shared services, but how much a real board would consolidate is a political question, not an arithmetic one. The factor applies to the combined published education spending because districts do not slice their budgets the same way, so a line-by-line model would be comparing figures that are not comparable.",
            "unit": "multiplier",
            "userAdjustable": true,
            "value": 1,
          },
          {
            "key": "pooled_act84_decrease",
            "label": "FY2025 Act 84 homestead rate decrease for the pooled district",
            "rationale": "The Act 84 transition decrease is a figure the Agency of Education worked out once, district by district, from the drop in each district’s share of long-term weighted membership (2024 Acts No. 84, Sec. 3(b)). A pooled district does not exist, so it is not on the Agency’s FY2025 worksheet. The law says what a merged district gets: “the combined district shall receive the greatest decrease under the section available to any of the merged districts” (2024 Acts No. 84, Sec. 3(g)(1), added by 2024 Acts No. 183, Sec. 17, in effect on passage). So it starts at the largest FY2025 decrease of the members on the worksheet (0 when none has one), and you can change it. Each member’s rate today uses its own published decrease. In a year without the transition it has no effect.",
            "unit": "rate_per_100",
            "userAdjustable": true,
            "value": 0,
          },
        ],
        "caveats": [
          "This engine’s rates can differ from the rates the Department of Taxes published for some districts. Where a town has both a rate today and a pooled rate here, both come from this engine, so the change shown comes from pooling and the assumptions listed. The published rate is not the starting point.",
          "Spending is held at the members’ combined published education spending times the consolidation factor. It is not a forecast of what a pooled board would budget.",
          "Sparsity and small school weights belong to the pooled district, not its members, so the pooled district’s population density is an input. Pooling can gain or lose those weights.",
          "This year the Act 84 transition lowers some districts’ rates. Each member keeps its own decrease today. The pooled district uses the decrease set on this page. It starts at the largest decrease of the districts combined, because the law gives a combined district that decrease.",
        ],
        "pooledPerPupil": {
          "label": "Per pupil education spending",
          "status": "ok",
          "value": 10271.90332326284,
        },
        "towns": [
          {
            "cla": 1,
            "delta": 0.027190332326284095,
            "direction": "up",
            "notComputable": null,
            "pooled": {
              "label": "town/a homestead education tax rate as billed",
              "status": "ok",
              "value": 1.027190332326284,
            },
            "today": {
              "label": "town/a homestead education tax rate as billed",
              "status": "ok",
              "value": 1,
            },
            "town": "town/a",
          },
          {
            "cla": 1,
            "delta": -0.03475657032858326,
            "direction": "down",
            "notComputable": null,
            "pooled": {
              "label": "town/b homestead education tax rate as billed",
              "status": "ok",
              "value": 1.027190332326284,
            },
            "today": {
              "label": "town/b homestead education tax rate as billed",
              "status": "ok",
              "value": 1.0619469026548674,
            },
            "town": "town/b",
          },
        ],
      }
    `);
    await expect(treeLinesOf(result).join('\n') + '\n').toMatchFileSnapshot(treeFile('smallSchool'));
  });

  it('act84Decrease', async () => {
    const result = runScenario('act84Decrease');
    expect(snapshotOf(result)).toMatchInlineSnapshot(`
      {
        "assumptions": [
          {
            "key": "consolidation_factor",
            "label": "Consolidation factor applied to combined published education spending",
            "rationale": "Starts at 1.0 -- no change -- so any reduction or increase shown is one the user chose and can see, never one the tool assumed for them. A merger can consolidate district administration and some shared services, but how much a real board would consolidate is a political question, not an arithmetic one. The factor applies to the combined published education spending because districts do not slice their budgets the same way, so a line-by-line model would be comparing figures that are not comparable.",
            "unit": "multiplier",
            "userAdjustable": true,
            "value": 1,
          },
          {
            "key": "pooled_act84_decrease",
            "label": "FY2025 Act 84 homestead rate decrease for the pooled district",
            "rationale": "The Act 84 transition decrease is a figure the Agency of Education worked out once, district by district, from the drop in each district’s share of long-term weighted membership (2024 Acts No. 84, Sec. 3(b)). A pooled district does not exist, so it is not on the Agency’s FY2025 worksheet. The law says what a merged district gets: “the combined district shall receive the greatest decrease under the section available to any of the merged districts” (2024 Acts No. 84, Sec. 3(g)(1), added by 2024 Acts No. 183, Sec. 17, in effect on passage). So it starts at the largest FY2025 decrease of the members on the worksheet (0 when none has one), and you can change it. Each member’s rate today uses its own published decrease. In a year without the transition it has no effect.",
            "unit": "rate_per_100",
            "userAdjustable": true,
            "value": 0.04,
          },
        ],
        "caveats": [
          "This engine’s rates can differ from the rates the Department of Taxes published for some districts. Where a town has both a rate today and a pooled rate here, both come from this engine, so the change shown comes from pooling and the assumptions listed. The published rate is not the starting point.",
          "Spending is held at the members’ combined published education spending times the consolidation factor. It is not a forecast of what a pooled board would budget.",
          "Sparsity and small school weights belong to the pooled district, not its members, so the pooled district’s population density is an input. Pooling can gain or lose those weights.",
          "This year the Act 84 transition lowers some districts’ rates. Each member keeps its own decrease today. The pooled district uses the decrease set on this page. It starts at the largest decrease of the districts combined, because the law gives a combined district that decrease.",
        ],
        "pooledPerPupil": {
          "label": "Per pupil education spending",
          "status": "ok",
          "value": 12171.928489920121,
        },
        "towns": [
          {
            "cla": 0.8,
            "delta": 0.19484144636225453,
            "direction": "up",
            "notComputable": null,
            "pooled": {
              "label": "town/a homestead education tax rate as billed",
              "status": "ok",
              "value": 1.52798212248003,
            },
            "today": {
              "label": "town/a homestead education tax rate as billed",
              "status": "ok",
              "value": 1.3331406761177755,
            },
            "town": "town/a",
          },
          {
            "cla": 1.05,
            "delta": 0.14845062579981305,
            "direction": "up",
            "notComputable": null,
            "pooled": {
              "label": "town/a2 homestead education tax rate as billed",
              "status": "ok",
              "value": 1.1641768552228802,
            },
            "today": {
              "label": "town/a2 homestead education tax rate as billed",
              "status": "ok",
              "value": 1.0157262294230671,
            },
            "town": "town/a2",
          },
          {
            "cla": 1.1,
            "delta": -0.1160979635999102,
            "direction": "down",
            "notComputable": null,
            "pooled": {
              "label": "town/b homestead education tax rate as billed",
              "status": "ok",
              "value": 1.1112597254400218,
            },
            "today": {
              "label": "town/b homestead education tax rate as billed",
              "status": "ok",
              "value": 1.227357689039932,
            },
            "town": "town/b",
          },
        ],
      }
    `);
    await expect(treeLinesOf(result).join('\n') + '\n').toMatchFileSnapshot(treeFile('act84Decrease'));
  });

  it('unpublishedCounts', async () => {
    const result = runScenario('unpublishedCounts');
    expect(snapshotOf(result)).toMatchInlineSnapshot(`
      {
        "assumptions": [
          {
            "key": "consolidation_factor",
            "label": "Consolidation factor applied to combined published education spending",
            "rationale": "Starts at 1.0 -- no change -- so any reduction or increase shown is one the user chose and can see, never one the tool assumed for them. A merger can consolidate district administration and some shared services, but how much a real board would consolidate is a political question, not an arithmetic one. The factor applies to the combined published education spending because districts do not slice their budgets the same way, so a line-by-line model would be comparing figures that are not comparable.",
            "unit": "multiplier",
            "userAdjustable": true,
            "value": 1,
          },
          {
            "key": "pooled_act84_decrease",
            "label": "FY2025 Act 84 homestead rate decrease for the pooled district",
            "rationale": "The Act 84 transition decrease is a figure the Agency of Education worked out once, district by district, from the drop in each district’s share of long-term weighted membership (2024 Acts No. 84, Sec. 3(b)). A pooled district does not exist, so it is not on the Agency’s FY2025 worksheet. The law says what a merged district gets: “the combined district shall receive the greatest decrease under the section available to any of the merged districts” (2024 Acts No. 84, Sec. 3(g)(1), added by 2024 Acts No. 183, Sec. 17, in effect on passage). So it starts at the largest FY2025 decrease of the members on the worksheet (0 when none has one), and you can change it. Each member’s rate today uses its own published decrease. In a year without the transition it has no effect.",
            "unit": "rate_per_100",
            "userAdjustable": true,
            "value": 0.04,
          },
          {
            "key": "pooled_inputs.state_placed_fte",
            "label": "Pooled State-placed students (full-time equivalent), entered on this page, not published",
            "rationale": "ud/b did not publish a count of State-placed students (full-time equivalent), so the pooled count cannot be summed from the members. This figure was entered on this page, not published, and is used for the pooled district only. Each member’s rate today still needs its own published count, so it is not worked out for ud/b. Where every member publishes a count, their sum is used and an entry here is ignored.",
            "unit": "fte",
            "userAdjustable": true,
            "value": 2,
          },
          {
            "key": "pooled_inputs.poverty_185_fpl",
            "label": "Pooled pupils at or below 185 percent of the federal poverty level, entered on this page, not published",
            "rationale": "ud/b did not publish a count of pupils at or below 185 percent of the federal poverty level, so the pooled count cannot be summed from the members. This figure was entered on this page, not published, and is used for the pooled district only. Each member’s rate today still needs its own published count, so it is not worked out for ud/b. Where every member publishes a count, their sum is used and an entry here is ignored.",
            "unit": "pupils",
            "userAdjustable": true,
            "value": 10,
          },
          {
            "key": "pooled_inputs.english_learners",
            "label": "Pooled English learner pupils, entered on this page, not published",
            "rationale": "ud/b did not publish a count of English learner pupils, so the pooled count cannot be summed from the members. This figure was entered on this page, not published, and is used for the pooled district only. Each member’s rate today still needs its own published count, so it is not worked out for ud/b. Where every member publishes a count, their sum is used and an entry here is ignored.",
            "unit": "pupils",
            "userAdjustable": true,
            "value": 3,
          },
        ],
        "caveats": [
          "This engine’s rates can differ from the rates the Department of Taxes published for some districts. Where a town has both a rate today and a pooled rate here, both come from this engine, so the change shown comes from pooling and the assumptions listed. The published rate is not the starting point.",
          "Spending is held at the members’ combined published education spending times the consolidation factor. It is not a forecast of what a pooled board would budget.",
          "Sparsity and small school weights belong to the pooled district, not its members, so the pooled district’s population density is an input. Pooling can gain or lose those weights.",
          "This year the Act 84 transition lowers some districts’ rates. Each member keeps its own decrease today. The pooled district uses the decrease set on this page. It starts at the largest decrease of the districts combined, because the law gives a combined district that decrease.",
          "Some pooled counts were entered on this page, not published: State-placed students (full-time equivalent), pupils at or below 185 percent of the federal poverty level and English learner pupils. They are labelled in the assumptions.",
        ],
        "pooledPerPupil": {
          "label": "Per pupil education spending",
          "status": "ok",
          "value": 13217.67864518794,
        },
        "towns": [
          {
            "cla": 0.8,
            "delta": 0.4562789851792093,
            "direction": "up",
            "notComputable": null,
            "pooled": {
              "label": "town/a homestead education tax rate as billed",
              "status": "ok",
              "value": 1.7894196612969848,
            },
            "today": {
              "label": "town/a homestead education tax rate as billed",
              "status": "ok",
              "value": 1.3331406761177755,
            },
            "town": "town/a",
          },
          {
            "cla": 1.1,
            "delta": null,
            "direction": null,
            "notComputable": "Today’s rate cannot be worked out: ud/b: the count of State-placed students (full-time equivalent) was not published. ud/b: the count of pupils at or below 185 percent of the federal poverty level was not published. ud/b: the count of English learner pupils was not published.",
            "pooled": {
              "label": "town/b homestead education tax rate as billed",
              "status": "ok",
              "value": 1.301396117306898,
            },
            "today": null,
            "town": "town/b",
          },
        ],
      }
    `);
    await expect(treeLinesOf(result).join('\n') + '\n').toMatchFileSnapshot(treeFile('unpublishedCounts'));
  });
});

/**
 * Step 9 of the combiner needs the foundation set merged into the parameters
 * `runCombiner` gets (`buildFoundation` reads `foundation_formula.*` through the
 * same context). The merge adds keys the combiner never reads, so every record
 * above must come out the same with it: the headline records, and the tree files.
 */
describe('runCombiner parity pin, with the foundation set merged', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const merged = () => mergeParameterSets(params(), exampleFoundationParameters());

  it('really merges: the foundation keys are in the set the combiner runs on', () => {
    expect(merged().parameters.has('foundation_formula.base_amount')).toBe(true);
    expect(params().parameters.has('foundation_formula.base_amount')).toBe(false);
  });

  for (const name of Object.keys(SCENARIOS)) {
    it(`${name}: the same records and the same tree file`, () => {
      const scenario = SCENARIOS[name]!;
      const withSet = runCombiner(merged(), scenario.members, scenario.opts);
      expect(snapshotOf(withSet)).toEqual(snapshotOf(runScenario(name)));
      const file = readFileSync(join(here, treeFile(name)), 'utf8');
      expect(treeLinesOf(withSet).join('\n') + '\n').toBe(file);
    });
  }
});
