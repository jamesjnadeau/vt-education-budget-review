/**
 * Each small school's enrollment input carries its own numbered slot, so the /model page
 * can point every school's math row at that school's own box.
 */

import { describe, expect, it } from 'vitest';

import { DISTRICT } from './combine.fixtures.ts';
import {
  SMALL_SCHOOL_CAP,
  computeWeightedMembership,
  createContext,
  smallSchoolSlot,
  tagOf,
  type CalcNode,
  type MembershipInput,
  type SmallSchool,
} from './index.ts';
import { syntheticParameters } from './testing/synthetic.ts';

function walk(root: CalcNode): CalcNode[] {
  const out: CalcNode[] = [];
  const go = (n: CalcNode) => {
    out.push(n);
    n.inputs.forEach(go);
  };
  go(root);
  return out;
}

/** Label, value and tag of every node under the membership's weight increments. */
function incrementNodes(schools: MembershipInput['small_schools']) {
  const ctx = createContext(syntheticParameters());
  const m = computeWeightedMembership(ctx, { ...DISTRICT, persons_per_square_mile: 20, small_schools: schools });
  return m.increments.flatMap(walk).map((n) => ({ label: n.label, value: n.value, tag: tagOf(ctx, n) ?? null }));
}

describe('small school slots: existing behaviour', () => {
  it('one school and no school are unchanged', () => {
    const one = incrementNodes([{ name: 'Hilltop School', average_two_year_enrollment: 80 }]);
    const none = incrementNodes([]);
    expect({ one, none }).toMatchInlineSnapshot(`
      {
        "none": [
          {
            "label": "Additional weighting for prekindergarten",
            "tag": {
              "key": "weights.grade.prek",
              "step": "extra_weight",
            },
            "value": -7.5,
          },
          {
            "label": "Long-term membership under the statutory averaging rule, prekindergarten",
            "tag": {
              "key": "students.band.prek",
              "step": "students",
            },
            "value": 15,
          },
          {
            "label": "Long-term membership, prekindergarten",
            "tag": {
              "key": "students.band_mean.prek",
              "step": "students",
            },
            "value": 15,
          },
          {
            "label": "FY2025 average daily membership, prekindergarten",
            "tag": {
              "key": "students.adm_average.prek.earlier",
              "slot": "adm.prek.earlier",
              "step": "students",
            },
            "value": 10,
          },
          {
            "label": "FY2026 average daily membership, prekindergarten",
            "tag": {
              "key": "students.adm_average.prek.later",
              "slot": "adm.prek.later",
              "step": "students",
            },
            "value": 20,
          },
          {
            "label": "the averaging window (applied as a rule, contributing no pupils)",
            "tag": {
              "hint": "rule_check",
              "key": "students.rule_window",
              "step": "students",
            },
            "value": 0,
          },
          {
            "label": "the prekindergarten weight",
            "tag": null,
            "value": -0.5,
          },
          {
            "label": "Additional weighting for kindergarten through grade five",
            "tag": {
              "key": "weights.grade.k5",
              "step": "extra_weight",
            },
            "value": 0,
          },
          {
            "label": "Long-term membership under the statutory averaging rule, kindergarten through grade five",
            "tag": {
              "key": "students.band.k5",
              "step": "students",
            },
            "value": 150,
          },
          {
            "label": "Long-term membership, kindergarten through grade five",
            "tag": {
              "key": "students.band_mean.k5",
              "step": "students",
            },
            "value": 150,
          },
          {
            "label": "FY2025 average daily membership, kindergarten through grade five",
            "tag": {
              "key": "students.adm_average.k5.earlier",
              "slot": "adm.k5.earlier",
              "step": "students",
            },
            "value": 100,
          },
          {
            "label": "FY2026 average daily membership, kindergarten through grade five",
            "tag": {
              "key": "students.adm_average.k5.later",
              "slot": "adm.k5.later",
              "step": "students",
            },
            "value": 200,
          },
          {
            "label": "the averaging window (applied as a rule, contributing no pupils)",
            "tag": {
              "hint": "rule_check",
              "key": "students.rule_window",
              "step": "students",
            },
            "value": 0,
          },
          {
            "label": "the K-5 weight",
            "tag": null,
            "value": 0,
          },
          {
            "label": "Additional weighting for grades six through eight",
            "tag": {
              "key": "weights.grade.g68",
              "step": "extra_weight",
            },
            "value": 40,
          },
          {
            "label": "Long-term membership under the statutory averaging rule, grades six through eight",
            "tag": {
              "key": "students.band.g68",
              "step": "students",
            },
            "value": 80,
          },
          {
            "label": "Long-term membership, grades six through eight",
            "tag": {
              "key": "students.band_mean.g68",
              "step": "students",
            },
            "value": 80,
          },
          {
            "label": "FY2025 average daily membership, grades six through eight",
            "tag": {
              "key": "students.adm_average.g68.earlier",
              "slot": "adm.g68.earlier",
              "step": "students",
            },
            "value": 60,
          },
          {
            "label": "FY2026 average daily membership, grades six through eight",
            "tag": {
              "key": "students.adm_average.g68.later",
              "slot": "adm.g68.later",
              "step": "students",
            },
            "value": 100,
          },
          {
            "label": "the averaging window (applied as a rule, contributing no pupils)",
            "tag": {
              "hint": "rule_check",
              "key": "students.rule_window",
              "step": "students",
            },
            "value": 0,
          },
          {
            "label": "the grades 6-8 weight",
            "tag": null,
            "value": 0.5,
          },
          {
            "label": "Additional weighting for grades nine through 12",
            "tag": {
              "key": "weights.grade.g912",
              "step": "extra_weight",
            },
            "value": 60,
          },
          {
            "label": "Long-term membership under the statutory averaging rule, grades nine through 12",
            "tag": {
              "key": "students.band.g912",
              "step": "students",
            },
            "value": 60,
          },
          {
            "label": "Long-term membership, grades nine through 12",
            "tag": {
              "key": "students.band_mean.g912",
              "step": "students",
            },
            "value": 60,
          },
          {
            "label": "FY2025 average daily membership, grades nine through 12",
            "tag": {
              "key": "students.adm_average.g912.earlier",
              "slot": "adm.g912.earlier",
              "step": "students",
            },
            "value": 40,
          },
          {
            "label": "FY2026 average daily membership, grades nine through 12",
            "tag": {
              "key": "students.adm_average.g912.later",
              "slot": "adm.g912.later",
              "step": "students",
            },
            "value": 80,
          },
          {
            "label": "the averaging window (applied as a rule, contributing no pupils)",
            "tag": {
              "hint": "rule_check",
              "key": "students.rule_window",
              "step": "students",
            },
            "value": 0,
          },
          {
            "label": "the grades 9-12 weight",
            "tag": null,
            "value": 1,
          },
          {
            "label": "Additional weighting for pupils at or below 185 percent of the federal poverty level",
            "tag": {
              "key": "weights.poverty",
              "step": "extra_weight",
            },
            "value": 40,
          },
          {
            "label": "Pupils whose family is at or below 185 percent of FPL",
            "tag": {
              "key": "weights.poverty_185.later",
              "slot": "poverty_185.later",
              "step": "extra_weight",
            },
            "value": 40,
          },
          {
            "label": "the poverty weight",
            "tag": null,
            "value": 1,
          },
          {
            "label": "Additional weighting for English learner pupils",
            "tag": {
              "key": "weights.english",
              "step": "extra_weight",
            },
            "value": 16,
          },
          {
            "label": "English learner pupils",
            "tag": {
              "key": "weights.english_learners.later",
              "slot": "english_learners.later",
              "step": "extra_weight",
            },
            "value": 8,
          },
          {
            "label": "the English learner weight",
            "tag": null,
            "value": 2,
          },
          {
            "label": "Additional weighting for low population density",
            "tag": {
              "key": "sparse.weight",
              "step": "sparse_small",
            },
            "value": 31,
          },
          {
            "label": "Long-term membership",
            "tag": {
              "key": "students.total",
              "step": "students",
            },
            "value": 310,
          },
          {
            "label": "Long-term membership under the statutory averaging rule, prekindergarten",
            "tag": {
              "key": "students.band.prek",
              "step": "students",
            },
            "value": 15,
          },
          {
            "label": "Long-term membership, prekindergarten",
            "tag": {
              "key": "students.band_mean.prek",
              "step": "students",
            },
            "value": 15,
          },
          {
            "label": "FY2025 average daily membership, prekindergarten",
            "tag": {
              "key": "students.adm_average.prek.earlier",
              "slot": "adm.prek.earlier",
              "step": "students",
            },
            "value": 10,
          },
          {
            "label": "FY2026 average daily membership, prekindergarten",
            "tag": {
              "key": "students.adm_average.prek.later",
              "slot": "adm.prek.later",
              "step": "students",
            },
            "value": 20,
          },
          {
            "label": "the averaging window (applied as a rule, contributing no pupils)",
            "tag": {
              "hint": "rule_check",
              "key": "students.rule_window",
              "step": "students",
            },
            "value": 0,
          },
          {
            "label": "Long-term membership under the statutory averaging rule, kindergarten through grade five",
            "tag": {
              "key": "students.band.k5",
              "step": "students",
            },
            "value": 150,
          },
          {
            "label": "Long-term membership, kindergarten through grade five",
            "tag": {
              "key": "students.band_mean.k5",
              "step": "students",
            },
            "value": 150,
          },
          {
            "label": "FY2025 average daily membership, kindergarten through grade five",
            "tag": {
              "key": "students.adm_average.k5.earlier",
              "slot": "adm.k5.earlier",
              "step": "students",
            },
            "value": 100,
          },
          {
            "label": "FY2026 average daily membership, kindergarten through grade five",
            "tag": {
              "key": "students.adm_average.k5.later",
              "slot": "adm.k5.later",
              "step": "students",
            },
            "value": 200,
          },
          {
            "label": "the averaging window (applied as a rule, contributing no pupils)",
            "tag": {
              "hint": "rule_check",
              "key": "students.rule_window",
              "step": "students",
            },
            "value": 0,
          },
          {
            "label": "Long-term membership under the statutory averaging rule, grades six through eight",
            "tag": {
              "key": "students.band.g68",
              "step": "students",
            },
            "value": 80,
          },
          {
            "label": "Long-term membership, grades six through eight",
            "tag": {
              "key": "students.band_mean.g68",
              "step": "students",
            },
            "value": 80,
          },
          {
            "label": "FY2025 average daily membership, grades six through eight",
            "tag": {
              "key": "students.adm_average.g68.earlier",
              "slot": "adm.g68.earlier",
              "step": "students",
            },
            "value": 60,
          },
          {
            "label": "FY2026 average daily membership, grades six through eight",
            "tag": {
              "key": "students.adm_average.g68.later",
              "slot": "adm.g68.later",
              "step": "students",
            },
            "value": 100,
          },
          {
            "label": "the averaging window (applied as a rule, contributing no pupils)",
            "tag": {
              "hint": "rule_check",
              "key": "students.rule_window",
              "step": "students",
            },
            "value": 0,
          },
          {
            "label": "Long-term membership under the statutory averaging rule, grades nine through 12",
            "tag": {
              "key": "students.band.g912",
              "step": "students",
            },
            "value": 60,
          },
          {
            "label": "Long-term membership, grades nine through 12",
            "tag": {
              "key": "students.band_mean.g912",
              "step": "students",
            },
            "value": 60,
          },
          {
            "label": "FY2025 average daily membership, grades nine through 12",
            "tag": {
              "key": "students.adm_average.g912.earlier",
              "slot": "adm.g912.earlier",
              "step": "students",
            },
            "value": 40,
          },
          {
            "label": "FY2026 average daily membership, grades nine through 12",
            "tag": {
              "key": "students.adm_average.g912.later",
              "slot": "adm.g912.later",
              "step": "students",
            },
            "value": 80,
          },
          {
            "label": "the averaging window (applied as a rule, contributing no pupils)",
            "tag": {
              "hint": "rule_check",
              "key": "students.rule_window",
              "step": "students",
            },
            "value": 0,
          },
          {
            "label": "State-placed students, full-time equivalent, most recent year",
            "tag": {
              "key": "students.state_placed",
              "slot": "state_placed",
              "step": "students",
            },
            "value": 5,
          },
          {
            "label": "the sparsity weight below 36/sq mi",
            "tag": null,
            "value": 0.1,
          },
        ],
        "one": [
          {
            "label": "Additional weighting for prekindergarten",
            "tag": {
              "key": "weights.grade.prek",
              "step": "extra_weight",
            },
            "value": -7.5,
          },
          {
            "label": "Long-term membership under the statutory averaging rule, prekindergarten",
            "tag": {
              "key": "students.band.prek",
              "step": "students",
            },
            "value": 15,
          },
          {
            "label": "Long-term membership, prekindergarten",
            "tag": {
              "key": "students.band_mean.prek",
              "step": "students",
            },
            "value": 15,
          },
          {
            "label": "FY2025 average daily membership, prekindergarten",
            "tag": {
              "key": "students.adm_average.prek.earlier",
              "slot": "adm.prek.earlier",
              "step": "students",
            },
            "value": 10,
          },
          {
            "label": "FY2026 average daily membership, prekindergarten",
            "tag": {
              "key": "students.adm_average.prek.later",
              "slot": "adm.prek.later",
              "step": "students",
            },
            "value": 20,
          },
          {
            "label": "the averaging window (applied as a rule, contributing no pupils)",
            "tag": {
              "hint": "rule_check",
              "key": "students.rule_window",
              "step": "students",
            },
            "value": 0,
          },
          {
            "label": "the prekindergarten weight",
            "tag": null,
            "value": -0.5,
          },
          {
            "label": "Additional weighting for kindergarten through grade five",
            "tag": {
              "key": "weights.grade.k5",
              "step": "extra_weight",
            },
            "value": 0,
          },
          {
            "label": "Long-term membership under the statutory averaging rule, kindergarten through grade five",
            "tag": {
              "key": "students.band.k5",
              "step": "students",
            },
            "value": 150,
          },
          {
            "label": "Long-term membership, kindergarten through grade five",
            "tag": {
              "key": "students.band_mean.k5",
              "step": "students",
            },
            "value": 150,
          },
          {
            "label": "FY2025 average daily membership, kindergarten through grade five",
            "tag": {
              "key": "students.adm_average.k5.earlier",
              "slot": "adm.k5.earlier",
              "step": "students",
            },
            "value": 100,
          },
          {
            "label": "FY2026 average daily membership, kindergarten through grade five",
            "tag": {
              "key": "students.adm_average.k5.later",
              "slot": "adm.k5.later",
              "step": "students",
            },
            "value": 200,
          },
          {
            "label": "the averaging window (applied as a rule, contributing no pupils)",
            "tag": {
              "hint": "rule_check",
              "key": "students.rule_window",
              "step": "students",
            },
            "value": 0,
          },
          {
            "label": "the K-5 weight",
            "tag": null,
            "value": 0,
          },
          {
            "label": "Additional weighting for grades six through eight",
            "tag": {
              "key": "weights.grade.g68",
              "step": "extra_weight",
            },
            "value": 40,
          },
          {
            "label": "Long-term membership under the statutory averaging rule, grades six through eight",
            "tag": {
              "key": "students.band.g68",
              "step": "students",
            },
            "value": 80,
          },
          {
            "label": "Long-term membership, grades six through eight",
            "tag": {
              "key": "students.band_mean.g68",
              "step": "students",
            },
            "value": 80,
          },
          {
            "label": "FY2025 average daily membership, grades six through eight",
            "tag": {
              "key": "students.adm_average.g68.earlier",
              "slot": "adm.g68.earlier",
              "step": "students",
            },
            "value": 60,
          },
          {
            "label": "FY2026 average daily membership, grades six through eight",
            "tag": {
              "key": "students.adm_average.g68.later",
              "slot": "adm.g68.later",
              "step": "students",
            },
            "value": 100,
          },
          {
            "label": "the averaging window (applied as a rule, contributing no pupils)",
            "tag": {
              "hint": "rule_check",
              "key": "students.rule_window",
              "step": "students",
            },
            "value": 0,
          },
          {
            "label": "the grades 6-8 weight",
            "tag": null,
            "value": 0.5,
          },
          {
            "label": "Additional weighting for grades nine through 12",
            "tag": {
              "key": "weights.grade.g912",
              "step": "extra_weight",
            },
            "value": 60,
          },
          {
            "label": "Long-term membership under the statutory averaging rule, grades nine through 12",
            "tag": {
              "key": "students.band.g912",
              "step": "students",
            },
            "value": 60,
          },
          {
            "label": "Long-term membership, grades nine through 12",
            "tag": {
              "key": "students.band_mean.g912",
              "step": "students",
            },
            "value": 60,
          },
          {
            "label": "FY2025 average daily membership, grades nine through 12",
            "tag": {
              "key": "students.adm_average.g912.earlier",
              "slot": "adm.g912.earlier",
              "step": "students",
            },
            "value": 40,
          },
          {
            "label": "FY2026 average daily membership, grades nine through 12",
            "tag": {
              "key": "students.adm_average.g912.later",
              "slot": "adm.g912.later",
              "step": "students",
            },
            "value": 80,
          },
          {
            "label": "the averaging window (applied as a rule, contributing no pupils)",
            "tag": {
              "hint": "rule_check",
              "key": "students.rule_window",
              "step": "students",
            },
            "value": 0,
          },
          {
            "label": "the grades 9-12 weight",
            "tag": null,
            "value": 1,
          },
          {
            "label": "Additional weighting for pupils at or below 185 percent of the federal poverty level",
            "tag": {
              "key": "weights.poverty",
              "step": "extra_weight",
            },
            "value": 40,
          },
          {
            "label": "Pupils whose family is at or below 185 percent of FPL",
            "tag": {
              "key": "weights.poverty_185.later",
              "slot": "poverty_185.later",
              "step": "extra_weight",
            },
            "value": 40,
          },
          {
            "label": "the poverty weight",
            "tag": null,
            "value": 1,
          },
          {
            "label": "Additional weighting for English learner pupils",
            "tag": {
              "key": "weights.english",
              "step": "extra_weight",
            },
            "value": 16,
          },
          {
            "label": "English learner pupils",
            "tag": {
              "key": "weights.english_learners.later",
              "slot": "english_learners.later",
              "step": "extra_weight",
            },
            "value": 8,
          },
          {
            "label": "the English learner weight",
            "tag": null,
            "value": 2,
          },
          {
            "label": "Additional weighting for low population density",
            "tag": {
              "key": "sparse.weight",
              "step": "sparse_small",
            },
            "value": 31,
          },
          {
            "label": "Long-term membership",
            "tag": {
              "key": "students.total",
              "step": "students",
            },
            "value": 310,
          },
          {
            "label": "Long-term membership under the statutory averaging rule, prekindergarten",
            "tag": {
              "key": "students.band.prek",
              "step": "students",
            },
            "value": 15,
          },
          {
            "label": "Long-term membership, prekindergarten",
            "tag": {
              "key": "students.band_mean.prek",
              "step": "students",
            },
            "value": 15,
          },
          {
            "label": "FY2025 average daily membership, prekindergarten",
            "tag": {
              "key": "students.adm_average.prek.earlier",
              "slot": "adm.prek.earlier",
              "step": "students",
            },
            "value": 10,
          },
          {
            "label": "FY2026 average daily membership, prekindergarten",
            "tag": {
              "key": "students.adm_average.prek.later",
              "slot": "adm.prek.later",
              "step": "students",
            },
            "value": 20,
          },
          {
            "label": "the averaging window (applied as a rule, contributing no pupils)",
            "tag": {
              "hint": "rule_check",
              "key": "students.rule_window",
              "step": "students",
            },
            "value": 0,
          },
          {
            "label": "Long-term membership under the statutory averaging rule, kindergarten through grade five",
            "tag": {
              "key": "students.band.k5",
              "step": "students",
            },
            "value": 150,
          },
          {
            "label": "Long-term membership, kindergarten through grade five",
            "tag": {
              "key": "students.band_mean.k5",
              "step": "students",
            },
            "value": 150,
          },
          {
            "label": "FY2025 average daily membership, kindergarten through grade five",
            "tag": {
              "key": "students.adm_average.k5.earlier",
              "slot": "adm.k5.earlier",
              "step": "students",
            },
            "value": 100,
          },
          {
            "label": "FY2026 average daily membership, kindergarten through grade five",
            "tag": {
              "key": "students.adm_average.k5.later",
              "slot": "adm.k5.later",
              "step": "students",
            },
            "value": 200,
          },
          {
            "label": "the averaging window (applied as a rule, contributing no pupils)",
            "tag": {
              "hint": "rule_check",
              "key": "students.rule_window",
              "step": "students",
            },
            "value": 0,
          },
          {
            "label": "Long-term membership under the statutory averaging rule, grades six through eight",
            "tag": {
              "key": "students.band.g68",
              "step": "students",
            },
            "value": 80,
          },
          {
            "label": "Long-term membership, grades six through eight",
            "tag": {
              "key": "students.band_mean.g68",
              "step": "students",
            },
            "value": 80,
          },
          {
            "label": "FY2025 average daily membership, grades six through eight",
            "tag": {
              "key": "students.adm_average.g68.earlier",
              "slot": "adm.g68.earlier",
              "step": "students",
            },
            "value": 60,
          },
          {
            "label": "FY2026 average daily membership, grades six through eight",
            "tag": {
              "key": "students.adm_average.g68.later",
              "slot": "adm.g68.later",
              "step": "students",
            },
            "value": 100,
          },
          {
            "label": "the averaging window (applied as a rule, contributing no pupils)",
            "tag": {
              "hint": "rule_check",
              "key": "students.rule_window",
              "step": "students",
            },
            "value": 0,
          },
          {
            "label": "Long-term membership under the statutory averaging rule, grades nine through 12",
            "tag": {
              "key": "students.band.g912",
              "step": "students",
            },
            "value": 60,
          },
          {
            "label": "Long-term membership, grades nine through 12",
            "tag": {
              "key": "students.band_mean.g912",
              "step": "students",
            },
            "value": 60,
          },
          {
            "label": "FY2025 average daily membership, grades nine through 12",
            "tag": {
              "key": "students.adm_average.g912.earlier",
              "slot": "adm.g912.earlier",
              "step": "students",
            },
            "value": 40,
          },
          {
            "label": "FY2026 average daily membership, grades nine through 12",
            "tag": {
              "key": "students.adm_average.g912.later",
              "slot": "adm.g912.later",
              "step": "students",
            },
            "value": 80,
          },
          {
            "label": "the averaging window (applied as a rule, contributing no pupils)",
            "tag": {
              "hint": "rule_check",
              "key": "students.rule_window",
              "step": "students",
            },
            "value": 0,
          },
          {
            "label": "State-placed students, full-time equivalent, most recent year",
            "tag": {
              "key": "students.state_placed",
              "slot": "state_placed",
              "step": "students",
            },
            "value": 5,
          },
          {
            "label": "the sparsity weight below 36/sq mi",
            "tag": null,
            "value": 0.1,
          },
          {
            "label": "Additional weighting for the small school Hilltop School",
            "tag": {
              "key": "sparse.small_school.weight",
              "step": "sparse_small",
            },
            "value": 16,
          },
          {
            "label": "Hilltop School average two-year enrollment",
            "tag": {
              "key": "sparse.small_school.enrollment",
              "slot": "small_school_enrollment",
              "step": "sparse_small",
            },
            "value": 80,
          },
          {
            "label": "the small school weight under 100",
            "tag": null,
            "value": 0.2,
          },
        ],
      }
    `);
  });
});

const school = (name: string, enrollment: number | null, row?: number): SmallSchool => ({
  name,
  average_two_year_enrollment: enrollment,
  ...(row === undefined ? {} : { row }),
});

/** The slot of each school's enrollment input, in the order the schools are read. */
function enrollmentSlots(schools: readonly SmallSchool[]): (string | null | undefined)[] {
  return incrementNodes(schools)
    .filter((n) => n.tag?.key === 'sparse.small_school.enrollment')
    .map((n) => n.tag?.slot);
}

describe('small school slots: numbering', () => {
  it('three schools get slots small_school_enrollment, _2, _3', () => {
    expect(enrollmentSlots([school('A', 80), school('B', 90), school('C', 100)])).toEqual([
      'small_school_enrollment',
      'small_school_enrollment_2',
      'small_school_enrollment_3',
    ]);
  });

  it('row overrides position', () => {
    expect(enrollmentSlots([school('A', 80, 1), school('B', 90, 3)])).toEqual([
      'small_school_enrollment',
      'small_school_enrollment_3',
    ]);
  });

  it('smallSchoolSlot rejects 0, 11 and 1.5', () => {
    expect(SMALL_SCHOOL_CAP).toBe(10);
    expect(smallSchoolSlot(1)).toBe('small_school_enrollment');
    expect(smallSchoolSlot(2)).toBe('small_school_enrollment_2');
    expect(smallSchoolSlot(10)).toBe('small_school_enrollment_10');
    for (const bad of [0, 11, 1.5]) expect(() => smallSchoolSlot(bad), String(bad)).toThrow();
  });

  it('a school over 250 pupils is skipped and keeps the numbers of the others', () => {
    expect(enrollmentSlots([school('A', 80, 1), school('B', 400, 2), school('C', 90, 3)])).toEqual([
      'small_school_enrollment',
      'small_school_enrollment_3',
    ]);
    // Without `row`, the position in the list is used, not the position after skipping.
    expect(enrollmentSlots([school('A', 80), school('B', 400), school('C', 90)])).toEqual([
      'small_school_enrollment',
      'small_school_enrollment_3',
    ]);
  });
});
