/**
 * The AIR card's model: the JFO/AIR recommended formula for one district, in plain words.
 *
 * Pure. `buildAirCardModel` takes the district the reader loaded, the combiner data, the AIR parameter set and the
 * price series, and returns what the card prints. Nothing here reads the page's boxes: the counts are AOE's FY2026
 * long-term counts for the district, and the typed counts (special education tiers, CTE) come in as an argument.
 *
 * A RECOMMENDATION, NOT LAW. The card says so, and shows no dollar figure while the parameter entries are unsigned.
 */

import {
  buildAir,
  createContext,
  input,
  priceRatioNode,
  walk,
  type AirTypedCounts,
  type CalcNode,
  type DeflatorRecord,
  type ParameterSet,
} from '@vt-budget/model';

import type { CombinerData, CombinerDistrict } from './combiner-view.ts';

export const AIR_PARAMETER_FILE = /(?:^|\/)fy2030-air-recommended\.yaml$/;

/** The most pupils of one school the AIR scale weight reaches, and of a supervisory union. */
export const SCHOOL_SCALE_PUPILS = 50;
export const SU_SCALE_PUPILS = 150;

export const AIR_HEADING = 'The formula a report recommends, not law';
export const AIR_INTRO =
  'A report to the Legislature recommends a different way to work out each district’s payment. The Legislature has not voted on it. ' +
  'This shows what it would pay the district you loaded, using the State’s own counts where we have them.';

/** What the card tells the reader about where its inputs differ from AIR’s, one plain line each. */
export const AIR_DEPARTURES: readonly string[] = [
  'Economic disadvantage uses AOE’s count of pupils from families under 185 percent of the poverty line. That is the reduced-price lunch line (free lunch is 135 percent), so it is the same group the report counted with free and reduced-price lunch.',
  'Prekindergarten uses the weight Act 73 sets. The report did not study prekindergarten cost and kept it.',
  'Pupil counts are AOE’s FY2026 long-term counts. The report’s cost model used enrollment.',
  'The base amount is moved to today’s dollars with the same price series as the new-formula card. The report says the base should rise with prices but names no series.',
  'The Act 73 card leaves out the special education, small-school and sparsity weights and uses the lowest English learner weight. The report’s own comparison with Act 73 included them, so the two are not an even match.',
];

export type AirCardState = 'no_district' | 'unsigned' | 'blocked' | 'ready';

export interface AirCountLine {
  readonly label: string;
  /** Null: not on file for this district. */
  readonly value: number | null;
}

export interface AirCardModel {
  readonly state: AirCardState;
  readonly heading: string;
  readonly intro: string;
  readonly districtLabel: string | null;
  readonly counts: readonly AirCountLine[];
  /** The one result line, or null while there is no figure. */
  readonly paymentLine: string | null;
  readonly payment: number | null;
  /** Inputs left out of the payment; non-empty means the figure is "at least". */
  readonly missing: readonly string[];
  /** Federal special education starting counts for the loaded district (the boxes begin at `lower`); null when none. */
  readonly spedFederal: AirCounts['spedFederal'];
  /** Why there is no figure, when there is not one. */
  readonly why: string | null;
  readonly departures: readonly string[];
}

export interface AirCounts {
  readonly longTerm: number | null;
  readonly economicDisadvantage: number | null;
  readonly englishLearners: number | null;
  readonly prekindergarten: number | null;
  readonly grades6to8: number | null;
  readonly grades9to12: number | null;
  /** Sum over the district's schools of the lesser of 50 and the school's enrollment; 0 for a district with no school; null if any school has no figure. */
  readonly schoolScale: number | null;
  /** 150 x the district's count / its supervisory union's count, at most the district's count; null when a member of the union has no count. */
  readonly suScale: number | null;
  /** Federal special education counts by AIR group; null when the district has none of its own. */
  readonly spedFederal: NonNullable<CombinerDistrict['sped_federal']> | null;
}

/** AOE's counts for one district, from the combiner data. Null for a place the combiner does not hold. */
export function airCountsFor(entity: string, data: CombinerData): AirCounts | null {
  const d = data.districts[entity];
  if (d === undefined) return null;
  const lt = d.adm_long_term;
  const longTerm = lt?.total ?? null;

  let schoolScale: number | null = d.schools === undefined ? null : 0;
  for (const s of d.schools ?? []) {
    if (s.average_enrollment === null) {
      schoolScale = null;
      break;
    }
    schoolScale = (schoolScale ?? 0) + Math.min(SCHOOL_SCALE_PUPILS, s.average_enrollment);
  }

  let suScale: number | null = null;
  const su = d.su === null ? undefined : data.sus[d.su];
  if (su !== undefined && longTerm !== null) {
    const totals = su.districts.map((m) => data.districts[m]?.adm_long_term?.total ?? null);
    if (totals.every((t): t is number => t !== null)) {
      const unionTotal = totals.reduce((a, b) => a + b, 0);
      if (unionTotal > 0) suScale = Math.min(longTerm, (SU_SCALE_PUPILS * longTerm) / unionTotal);
    }
  }

  return {
    longTerm,
    economicDisadvantage: d.poverty_185_fpl,
    englishLearners: d.english_learners,
    prekindergarten: lt?.bands['prekindergarten'] ?? null,
    grades6to8: lt?.bands['grades_6_through_8'] ?? null,
    grades9to12: lt?.bands['grades_9_through_12'] ?? null,
    schoolScale,
    suScale,
    spedFederal: d.sped_federal ?? null,
  };
}

/** One district's name and AOE counts: all the AIR card reads about a district. */
export interface AirPlace {
  readonly label: string;
  readonly counts: AirCounts;
}

/** The counts for every district the combiner holds, small enough to ship to the report page (which does not carry combiner.json). */
export type AirTable = Record<string, AirPlace>;

export function airTableFrom(data: CombinerData): AirTable {
  const out: AirTable = {};
  for (const entity of Object.keys(data.districts)) {
    const counts = airCountsFor(entity, data);
    if (counts !== null) out[entity] = { label: data.districts[entity]?.label ?? entity, counts };
  }
  return out;
}

const NO_TYPED: AirTypedCounts = { sped: [null, null, null, null], cteStandard: null, cteHigh: null };

function dollars(n: number): string {
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

function countLines(c: AirCounts): AirCountLine[] {
  return [
    { label: 'Long-term pupils', value: c.longTerm },
    { label: 'Economically disadvantaged pupils (AOE, under 185% of poverty)', value: c.economicDisadvantage },
    { label: 'English learners', value: c.englishLearners },
    { label: 'Prekindergarten pupils', value: c.prekindergarten },
    { label: 'Grades 6 to 8 pupils', value: c.grades6to8 },
    { label: 'Grades 9 to 12 pupils', value: c.grades9to12 },
    { label: 'Pupils counted for school size (the first 50 of each school)', value: c.schoolScale },
    { label: 'Pupils counted for union size (the first 150 of the supervisory union)', value: c.suScale },
  ];
}

export interface AirCardArgs {
  /** The loaded district's entity (combiner key), or null when none is loaded. */
  readonly entity: string | null;
  /** Either the combiner data (the what-if page) or the table built from it (the report page). */
  readonly data?: CombinerData;
  readonly table?: AirTable;
  /** The AIR parameter set; null when the build has none. */
  readonly set: ParameterSet | null;
  readonly series: DeflatorRecord | null;
  readonly typed?: AirTypedCounts;
}

function base(over: Partial<AirCardModel>): AirCardModel {
  return {
    state: 'no_district',
    heading: AIR_HEADING,
    intro: AIR_INTRO,
    districtLabel: null,
    counts: [],
    paymentLine: null,
    payment: null,
    missing: [],
    spedFederal: null,
    why: null,
    departures: AIR_DEPARTURES,
    ...over,
  };
}

export function buildAirCardModel(args: AirCardArgs): AirCardModel {
  if (args.entity === null || args.entity === '') {
    return base({ why: 'Load a district above to see what this formula would pay it.' });
  }
  const place: AirPlace | null =
    args.table !== undefined
      ? (args.table[args.entity] ?? null)
      : args.data === undefined
        ? null
        : (() => {
            const c = airCountsFor(args.entity as string, args.data as CombinerData);
            return c === null ? null : { label: args.data?.districts[args.entity as string]?.label ?? (args.entity as string), counts: c };
          })();
  if (place === null) return base({ why: 'The State’s counts for this place are not on file.' });
  const counts = place.counts;
  const districtLabel = place.label;
  const lines = countLines(counts);
  if (args.set === null) return base({ state: 'blocked', districtLabel, counts: lines, why: 'This build has no copy of the report’s numbers.' });

  const ctx = createContext(args.set);
  const n = (label: string, v: number | null): CalcNode => input(ctx, label, v, 'pupils', { source: 'AOE FY2026 long-term counts' });
  const result = buildAir(ctx, {
    longTermMembership: n('Long-term membership', counts.longTerm),
    economicDisadvantage: n('Economically disadvantaged pupils', counts.economicDisadvantage),
    englishLearners: n('English learners', counts.englishLearners),
    prekindergarten: n('Prekindergarten pupils', counts.prekindergarten),
    grades6to8: n('Grades 6 to 8 pupils', counts.grades6to8),
    grades9to12: n('Grades 9 to 12 pupils', counts.grades9to12),
    schoolScaleCount: counts.schoolScale === null ? null : n('Pupils counted for school size', counts.schoolScale),
    suScaleCount: counts.suScale === null ? null : n('Pupils counted for union size', counts.suScale),
    typed: args.typed ?? NO_TYPED,
    priceRatio: priceRatioNode(ctx, args.series).node,
  });

  const payment = result.payment.value;
  const spedFederal = counts.spedFederal;
  // A box still at the federal minimum is a floor, not the count, unless that group had no hidden cell.
  const onFloor = spedFederal !== null && spedFederal.lower.some((lo, i) => spedFederal.upper[i] !== lo && args.typed?.sped[i] === lo);
  if (payment !== null) {
    const words = result.atLeast || onFloor ? `At least ${dollars(payment)} a year` : `${dollars(payment)} a year`;
    return base({ state: 'ready', districtLabel, counts: lines, payment, paymentLine: words, missing: result.missing, spedFederal });
  }

  const kinds = new Set<string>();
  walk(result.payment, (node) => node.blockers.forEach((b) => kinds.add(b.kind)));
  if (kinds.has('unverified_parameter')) {
    return base({
      state: 'unsigned',
      districtLabel,
      counts: lines,
      missing: result.missing,
      spedFederal,
      why: 'The numbers copied from the report have not been checked by a person yet, so this site shows no dollar figure from them.',
    });
  }
  return base({
    state: 'blocked',
    districtLabel,
    counts: lines,
    missing: result.missing,
    spedFederal,
    why: 'Some counts for this district are not published, so there is no figure to show.',
  });
}
