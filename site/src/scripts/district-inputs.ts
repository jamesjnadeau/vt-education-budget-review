/**
 * What the what-if form may suggest for a district's four inputs: the
 * economic disadvantage count, English learners, density and the common level
 * of appraisal (CLA). Each input is a suggestion with a note, a choice the
 * reader must make, or a plain refusal. A demo number is never a plan.
 *
 * This is pure. The form decides what to do with a plan.
 */

import {
  combinedSubgroupEstimate,
  nameOf,
  subgroupEstimateText,
  type CombinerData,
} from './combiner-view.ts';
import { ADJUSTED_YEARS } from './adjusted-mode.ts';
import { DENSITY_NOT_PUBLISHED, DENSITY_PICK_A_YEAR, districtDensityPlan } from './district-density.ts';

export type InputField = 'econ' | 'el' | 'density' | 'cla';

export type InputPlan =
  // `reported`: the figure is the State's own count, not a stand-in, so a ticked
  // box is not marked as an estimate.
  | { kind: 'suggest'; value: number; note: string; tickByDefault: boolean; reported?: true }
  | { kind: 'choose'; choices: { town: string; label: string; cla: number }[]; note: string } // cla only
  | { kind: 'refuse'; reason: string };

export const CLA_SOURCE = 'Vermont Department of Taxes, August 18, 2025';

const CLA_CHOOSE_NOTE =
  'Each town in this district has its own common level of appraisal. Pick your town.';

function refuse(reason: string): InputPlan {
  return { kind: 'refuse', reason };
}

function planCla(entity: string, data: CombinerData): InputPlan {
  const towns = data.districts[entity]?.towns ?? [];
  const held = towns.flatMap((slug) => {
    const cla = data.towns[slug]?.cla ?? null;
    return cla === null ? [] : [{ town: slug, label: nameOf(slug, data), cla }];
  });
  if (held.length === 0) return refuse('The common level of appraisal for this district is not published.');
  if (towns.length === 1) {
    const only = held[0] as (typeof held)[number];
    return {
      kind: 'suggest',
      value: only.cla,
      note: `Common level of appraisal for ${only.label}, ${CLA_SOURCE}.`,
      tickByDefault: true,
    };
  }
  return { kind: 'choose', choices: held, note: CLA_CHOOSE_NOTE };
}

/**
 * The four inputs' plans for `entity`. The density box starts from the State's figure for
 * `fiscalYear` (district-density.ts; plan 2026-12-21-model-aoe-density, P2); with no year (the
 * example, and callers that read only the CLA) it is refused and asks for a tax year.
 */
export function planDistrictInputs(entity: string, data: CombinerData, fiscalYear?: number | null): Record<InputField, InputPlan> {
  const slugs = [entity];

  const frl = combinedSubgroupEstimate(slugs, data, 'frl');
  const econ: InputPlan =
    frl === null
      ? refuse('The free or reduced-price lunch count for this district is not published.')
      : {
          kind: 'suggest',
          value: frl.sum,
          note: subgroupEstimateText(frl, 'frl'),
          // Lunch counts are not the 185 percent poverty count the law uses.
          tickByDefault: false,
        };

  const ell = combinedSubgroupEstimate(slugs, data, 'ell');
  const el: InputPlan =
    ell === null
      ? refuse('The English learner count for this district is not published.')
      : {
          kind: 'suggest',
          value: ell.sum,
          note: subgroupEstimateText(ell, 'ell'),
          tickByDefault: ell.withheld.length === 0 && ell.missing.length === 0,
        };

  const hasTowns = (data.districts[entity]?.towns.length ?? 0) > 0;
  const density: InputPlan = !hasTowns
    ? refuse(DENSITY_NOT_PUBLISHED)
    : fiscalYear === undefined || fiscalYear === null
      ? refuse(DENSITY_PICK_A_YEAR)
      : districtDensityPlan(entity, data, fiscalYear);

  return { econ, el, density, cla: planCla(entity, data) };
}

/**
 * What the engine is told about the four district inputs: which of them hold a
 * ticked suggestion (an estimate) rather than the reader's own figure. The ids
 * are the form's; the keys are the engine's.
 */
export function districtInputEstimates(estimates: ReadonlyMap<string, { how: string; lowerLimit?: boolean }>): {
  membership: Partial<Record<'poverty_185_fpl' | 'english_learners' | 'persons_per_square_mile', string>>;
  cla: string | undefined;
} {
  const membership: Partial<Record<'poverty_185_fpl' | 'english_learners' | 'persons_per_square_mile', string>> = {};
  const econ = estimates.get('econ')?.how;
  if (econ !== undefined) membership.poverty_185_fpl = econ;
  const el = estimates.get('el')?.how;
  if (el !== undefined) membership.english_learners = el;
  const density = estimates.get('density')?.how;
  if (density !== undefined) membership.persons_per_square_mile = density;
  return { membership, cla: estimates.get('cla')?.how };
}

export interface SelectOption {
  readonly value: string;
  readonly text: string;
}

/** The town picker for a district with more than one common level of appraisal. Nothing is chosen. */
export function claSelectOptions(plan: InputPlan): SelectOption[] {
  if (plan.kind !== 'choose') return [];
  return [
    { value: '', text: 'Pick your town' },
    ...plan.choices.map((c) => ({ value: String(c.cla), text: `${c.label} (${c.cla})` })),
  ];
}

/**
 * The engine's label for each district input, as it appears on a blocker, and
 * the label the form shows over that box.
 */
const POVERTY_BOX = 'Students in families at or below 185% of the poverty line';
const EL_BOX = 'Students learning English';
// In FY2026 (adjusted) the engine names each year's count, e.g. "FY2025 pupils in
// poverty". The older year is the econ-prior / el-prior box.
const yearCount = (noun: string, older: boolean) => (r: string): boolean => {
  const m = new RegExp(`^FY(\\d{4}) ${noun}$`).exec(r);
  return m !== null && ADJUSTED_YEARS.some((y) => Number(m[1]) === (older ? y - 1 : y));
};
const INPUT_BOXES: ReadonlyArray<{ field: string; matches: (ref: string) => boolean; box: string }> = [
  { field: 'econ-prior', matches: yearCount('pupils in poverty', true), box: `${POVERTY_BOX} (older year)` },
  { field: 'econ', matches: yearCount('pupils in poverty', false), box: POVERTY_BOX },
  { field: 'el-prior', matches: yearCount('english learner pupils', true), box: `${EL_BOX} (older year)` },
  { field: 'el', matches: yearCount('english learner pupils', false), box: EL_BOX },
  {
    field: 'econ',
    matches: (r) => r === 'Pupils whose family is at or below 185 percent of FPL',
    box: 'Students in families at or below 185% of the poverty line',
  },
  { field: 'el', matches: (r) => r === 'English learner pupils', box: 'Students learning English' },
  {
    field: 'density',
    matches: (r) => r === 'Persons per square mile in the district',
    box: 'Persons per square mile in the district',
  },
  {
    field: 'cla',
    matches: (r) => r.endsWith('common level of appraisal'),
    box: 'Common level of appraisal (how close town values are to real sale prices)',
  },
];

/**
 * What Funding & Taxes says about a box that is empty. An empty box is not a
 * gap in the source, so it never says "not published". Where the district's
 * plan really refused (the source has no figure), it gives that reason instead.
 */
export function emptyBoxCopy(ref: string, plans: Readonly<Partial<Record<string, InputPlan>>> | null): string {
  const hit = INPUT_BOXES.find((i) => i.matches(ref));
  const plan = hit && plans ? plans[hit.field] : undefined;
  if (plan?.kind === 'refuse') return plan.reason;
  return `Fill in the "${hit?.box ?? ref}" box to see this result.`;
}

export type FieldAction =
  | { kind: 'keep' }
  | { kind: 'suggest'; value: number; note: string; tick: boolean; reported?: true }
  | { kind: 'choose'; note: string }
  | { kind: 'refuse'; reason: string };

/** What the form does to one input on a district load. A number the reader typed is never touched. */
export function fieldAction(plan: InputPlan, edited: boolean): FieldAction {
  if (edited) return { kind: 'keep' };
  if (plan.kind === 'suggest') {
    return { kind: 'suggest', value: plan.value, note: plan.note, tick: plan.tickByDefault, ...(plan.reported ? { reported: true as const } : {}) };
  }
  if (plan.kind === 'choose') return { kind: 'choose', note: plan.note };
  return { kind: 'refuse', reason: plan.reason };
}
