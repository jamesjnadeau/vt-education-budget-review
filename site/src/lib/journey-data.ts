/**
 * The built journey for one fiscal year, from the generated JSON. Every /my/
 * page reads its year through here, so they all see the same model and each
 * year is built once per build.
 *
 * The generated files are read with import.meta.glob rather than plain
 * imports: they are build output, not source, so the typecheck (which runs
 * before they exist) must not depend on them.
 */
import { buildJourney, type Journey, type JourneyInputs } from './journey.ts';
import type { CombinerData } from '../scripts/combiner-view.ts';
import type { RawParameterSet } from '../scripts/model-tool.ts';
import type { RateResidual } from './rate-residuals.ts';
import { rateResidualsForYear } from './rate-residuals-year.ts';
import type { TownOutlookData } from './town-outlook.ts';
import { gradeBands, type GradeBands } from './grade-bands.ts';
import type { TownYear, Year } from './residents.ts';

const files = import.meta.glob<{ default: unknown }>('../generated/*.json', { eager: true });

function generated<T>(name: string): T {
  const found = files[`../generated/${name}.json`];
  if (!found) throw new Error(`site/src/generated/${name}.json is missing. Run npm run build:data first.`);
  return found.default as T;
}

const built = new Map<number, Journey>();

export function journeyFor(year: number): Journey {
  let j = built.get(year);
  if (!j) {
    j = buildJourney(
      {
        registry: generated<{ entities: JourneyInputs['registry'] }>('registry').entities,
        combiner: generated<JourneyInputs['combiner']>('combiner'),
        subgroups: generated<JourneyInputs['subgroups']>('adm-subgroups'),
        groupings: generated<JourneyInputs['groupings']>('groupings'),
        years: generated<NonNullable<JourneyInputs['years']>>('journey-years'),
      },
      year,
    );
    built.set(year, j);
  }
  return j;
}

/**
 * A town's common level of appraisal (CLA) in one fiscal year, as the fraction
 * the Tax Department's table stores (0.9776 = 97.76%), or null when the year's
 * table has no figure for the town.
 */
export function claFor(year: number, slug: string): number | null {
  const years = generated<{ years: { fiscal_year: number; towns: Record<string, { cla?: number | null }> }[] }>('journey-years').years;
  return years.find((y) => y.fiscal_year === year)?.towns[slug]?.cla ?? null;
}

/** A town's students by grade in one fiscal year, from the same State count as the page's total. */
export function gradeBandsFor(year: number, slug: string, name: string): GradeBands | null {
  const file = generated<{ years: Year[]; towns: Record<string, Record<string, TownYear>> }>('adm-subgroups');
  const schoolYear = file.years.find((y) => y.fiscal_year === year)?.school_year;
  const town = schoolYear === undefined ? undefined : file.towns[slug]?.[schoolYear];
  return gradeBands(journeyFor(year).studentsSource?.kind ?? null, town, name);
}

/** Our projection of each town's students (`town-outlook.json`). */
export const townOutlookData = (): TownOutlookData => generated<TownOutlookData>('town-outlook');

const residualsBuilt = new Map<number, ReadonlyMap<string, RateResidual>>();

/**
 * The rate notes for one fiscal year, keyed by town slug (`town/…`): the towns
 * whose rate today in this site's math is more than 0.0005 from the Tax table's
 * rate. Empty for every year but combiner.json's (owner decision Q11). Worked
 * out once per year per build.
 */
export function rateResidualsFor(year: number): ReadonlyMap<string, RateResidual> {
  let r = residualsBuilt.get(year);
  if (!r) {
    r = rateResidualsForYear(year, generated<CombinerData>('combiner'), generated<RawParameterSet[]>('parameters'));
    residualsBuilt.set(year, r);
  }
  return r;
}
