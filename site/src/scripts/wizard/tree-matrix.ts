/**
 * A matrix of calculation trees for the wizard's tests.
 *
 * Each scenario builds the weighted-membership tree the way `recompute()` in
 * `model-tool.ts` does (the block that starts `const ctx = createContext(parameters)`),
 * from the same kind of parameter set, with one thing changed. The tag test
 * walks every scenario, so a node shape that only turns up in one year or one
 * combination of boxes is still checked.
 *
 * Test-only: it reads the parameter files from disk.
 */

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  computeWeightedMembership,
  createContext,
  type AdmYear,
  type CalcNode,
  type EngineContext,
  type MembershipInput,
  type ParameterSet,
} from '@vt-budget/model';
import { listParameterFiles, loadParameterFile } from '@vt-budget/model/parameters';

import { exampleParameters } from '../model-tool.ts';

export interface MatrixScenario {
  readonly name: string;
  readonly ctx: EngineContext;
  /** The nodes the page reads from the membership result. */
  readonly roots: readonly CalcNode[];
}

/** What the form's boxes hold. `null` is a blank box. */
interface Boxes {
  readonly earlier: { readonly prek: number | null; readonly k5: number | null; readonly g68: number | null; readonly g912: number | null };
  readonly later: { readonly prek: number | null; readonly k5: number | null; readonly g68: number | null; readonly g912: number | null };
  readonly statePlaced: number | null;
  readonly poverty: number | null;
  readonly english: number | null;
  /** Older-year counts. `undefined` leaves the adjusted boxes out, as every year but FY2026-adjusted does. */
  readonly povertyEarlier?: number | null;
  readonly englishEarlier?: number | null;
  readonly density: number | null;
  readonly smallSchoolName: string;
  readonly smallSchoolEnrollment: number | null;
  readonly priorYear: number | null;
}

/** The page's made-up starting counts, plus figures for the boxes that start blank. */
const FILLED: Boxes = {
  earlier: { prek: 10, k5: 100, g68: 50, g912: 50 },
  later: { prek: 20, k5: 200, g68: 100, g912: 100 },
  statePlaced: 0,
  poverty: 30,
  english: 5,
  density: 20,
  smallSchoolName: '',
  smallSchoolEnrollment: null,
  priorYear: 300,
};

const BLANK: Boxes = {
  earlier: { prek: null, k5: null, g68: null, g912: null },
  later: { prek: null, k5: null, g68: null, g912: null },
  statePlaced: null,
  poverty: null,
  english: null,
  density: null,
  smallSchoolName: '',
  smallSchoolEnrollment: null,
  priorYear: null,
};

function build(name: string, parameters: ParameterSet, boxes: Boxes): MatrixScenario {
  const ctx = createContext(parameters);
  const laterYear = parameters.fiscal_year;
  const earlierYear = laterYear - 1;
  const adjusted = boxes.povertyEarlier !== undefined || boxes.englishEarlier !== undefined;
  const floorApplies = parameters.parameters.get('membership.hold_harmless_applies')?.value === true;

  const year = (fiscal_year: number, b: Boxes['earlier'], poverty?: number | null, english?: number | null): AdmYear => ({
    fiscal_year,
    prekindergarten: b.prek,
    kindergarten_through_5: b.k5,
    grades_6_through_8: b.g68,
    grades_9_through_12: b.g912,
    ...(adjusted ? { poverty_185_fpl: poverty ?? null, english_learners: english ?? null } : {}),
  });

  const input: MembershipInput = {
    entity: 'ud/illustrative',
    adm_years: [
      year(earlierYear, boxes.earlier, boxes.povertyEarlier, boxes.englishEarlier),
      year(laterYear, boxes.later, boxes.poverty, boxes.english),
    ],
    state_placed_fte: boxes.statePlaced,
    poverty_185_fpl: boxes.poverty,
    english_learners: boxes.english,
    demographic_count_method: 'two_year',
    persons_per_square_mile: boxes.density,
    prior_year_weighted_membership: floorApplies ? boxes.priorYear : null,
    small_schools:
      boxes.smallSchoolName !== ''
        ? [{ name: boxes.smallSchoolName, average_two_year_enrollment: boxes.smallSchoolEnrollment }]
        : [],
    source: 'figures entered by you in this form',
  };
  const membership = computeWeightedMembership(ctx, input);
  return {
    name,
    ctx,
    roots: [
      membership.total,
      membership.enteredHeadcountBothYears,
      membership.gradeWeightTotal,
      membership.demographicWeightTotal,
      membership.allWeightsTotal,
    ],
  };
}

const PARAMETERS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'model', 'parameters');

/** A copy of the set with the hold harmless floor switched on (the example set has no floor figure, so it gets one). */
function withFloorOn(set: ParameterSet): ParameterSet {
  const applies = set.parameters.get('membership.hold_harmless_applies');
  if (applies === undefined) throw new Error(`no hold harmless switch in the FY${set.fiscal_year} set`);
  const parameters = new Map(set.parameters);
  parameters.set('membership.hold_harmless_applies', { ...applies, value: true });
  if (!parameters.has('membership.hold_harmless_floor')) {
    parameters.set('membership.hold_harmless_floor', {
      ...applies,
      key: 'membership.hold_harmless_floor',
      value: 0.965,
      unit: 'ratio',
      description: 'the hold harmless floor, as a share of last year',
    });
  }
  return { ...set, parameters };
}

export function treeMatrix(): MatrixScenario[] {
  const scenarios: MatrixScenario[] = [];
  const example = exampleParameters();
  const adjustedCounts = { ...FILLED, povertyEarlier: 25, englishEarlier: 4 };

  scenarios.push(build('example set', example, FILLED));

  for (const file of listParameterFiles(PARAMETERS_DIR).sort((a, b) => a.fiscalYear - b.fiscalYear)) {
    const set = loadParameterFile(file.path);
    scenarios.push(build(`FY${file.fiscalYear} file`, set, FILLED));
    scenarios.push(build(`FY${file.fiscalYear} file, adjusted two-year counts`, set, adjustedCounts));
    scenarios.push(build(`FY${file.fiscalYear} file, every box blank`, set, BLANK));
    scenarios.push(build(`FY${file.fiscalYear} file, floor on, prior year blank`, withFloorOn(set), { ...FILLED, priorYear: null }));
  }

  const floorOn = withFloorOn(example);
  scenarios.push(build('floor on, prior year given', floorOn, FILLED));
  scenarios.push(build('floor on, prior year blank', floorOn, { ...FILLED, priorYear: null }));

  scenarios.push(build('adjusted two-year counts', example, adjustedCounts));
  scenarios.push(build('adjusted, older-year counts blank', example, { ...FILLED, povertyEarlier: null, englishEarlier: null }));

  scenarios.push(build('sparsity under 36', example, { ...FILLED, density: 20 }));
  scenarios.push(build('sparsity 36 to 55', example, { ...FILLED, density: 45 }));
  scenarios.push(build('sparsity 55 to 100', example, { ...FILLED, density: 70 }));
  scenarios.push(build('sparsity none, density 100 or more', example, { ...FILLED, density: 150 }));
  scenarios.push(build('sparsity none, density blank', example, { ...FILLED, density: null }));

  scenarios.push(build('small school present', example, { ...FILLED, smallSchoolName: 'Hill School', smallSchoolEnrollment: 80 }));
  scenarios.push(build('small school, middle tier', example, { ...FILLED, smallSchoolName: 'Hill School', smallSchoolEnrollment: 150 }));
  scenarios.push(build('small school, enrollment blank', example, { ...FILLED, smallSchoolName: 'Hill School' }));
  scenarios.push(
    build('small school, density blank', example, { ...FILLED, density: null, smallSchoolName: 'Hill School', smallSchoolEnrollment: 80 }),
  );
  scenarios.push(build('small school absent', example, FILLED));

  scenarios.push(build('every box blank', example, BLANK));
  scenarios.push(build('every box blank, adjusted', example, { ...BLANK, povertyEarlier: null, englishEarlier: null }));

  return scenarios;
}
