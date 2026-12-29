/**
 * The combiner page's pure logic, kept out of the DOM so it is unit-tested.
 *
 * `planCombiner` turns the form (a CombinerShareState, the same shape the share
 * link carries) into engine members and options, or says plainly why it will
 * not run: fewer than two districts that can be combined, or a box the visitor
 * must fix (each problem names its box). A pick the State withholds counts for
 * is run without and reported as left out. It never guesses a figure. A blank the engine can
 * name (a density, an unpublished count) is passed through as null so the
 * engine names it; a blank the engine would need a value for (the spending
 * factor, the pooled Act 84 decrease) is refused here and named.
 *
 * The rest are the words the page shows: names for slugs, the signed change in
 * plain words, and the list of what blocks a result.
 */

import {
  densityOverMunicipalities,
  formatValue,
  type AdmYear,
  type CombinerMember,
  type CombinerOptions,
  type CombinerPooledInputs,
  type CombinerResult,
  type CombinerTownRow,
  type MunicipalityPart,
  type PublishedWeights,
  type SmallSchool,
  type TownRateResult,
} from '@vt-budget/model';

import type { CombinerShareState } from './combiner-share.ts';
import { rowId, rowNumbers } from './small-school-rows.ts';
import { RESIDUAL_CAUSES, causeSentence, differsFromPublished } from '../lib/rate-residuals.ts';

// combiner.json is a build artifact under site/src/generated/ (gitignored), so
// a .ts file must not import it (see the note in model-tool.ts). These types
// mirror tools/src/combiner-data.ts, which writes it; the page imports the JSON
// in .astro frontmatter and hands it to the island.
export interface CombinerAdmBand {
  value: number | null;
  source: string;
  preliminary?: boolean;
  range?: { low: number | null; low_exclusive?: boolean; high: number | null };
}

export interface CombinerAdmYear {
  year: number;
  bands: Record<string, CombinerAdmBand>;
}

export interface CombinerSchool {
  name: string;
  grades: string | null;
  average_enrollment: number | null;
  average_grade_size: number | null;
  small_screen_met: boolean | null;
  blank_reason: string | null;
}

export interface CombinerDistrict {
  entity: string;
  label: string;
  su: string | null;
  towns: string[];
  adm_years: CombinerAdmYear[] | null;
  spending: number | null;
  state_placed_fte: number | null;
  poverty_185_fpl: number | null;
  english_learners: number | null;
  act84_decrease: number | null;
  /** Federal special education counts in AIR's four groups; mirrors `SpedFederal` in tools/src/combiner-data.ts. Absent in older builds. */
  sped_federal?: { fiscal_year: number; lower: [number, number, number, number]; upper: [number | null, number | null, number | null, number | null] } | null;
  /** Public schools the district runs, with the numbers § 4019(a)'s small test uses. Informational. */
  schools?: CombinerSchool[];
  /** Why this district cannot be combined yet. Empty when it can. */
  blockers: string[];
  /** True when every hidden count in the window has a limit above 0, so the district can run on lower limits. Absent in older builds. */
  lower_limit_ok?: boolean;
  /**
   * AOE's FY2026 long-term counts by band (the weighting file), with State-placed students already
   * in them. When set, the page pools on these, not on `adm_years`. Absent in older builds.
   */
  adm_long_term?: CombinerLongTermCounts | null;
  /**
   * AOE's own FY2026 weighted amounts for the district (the weighting file), with its LTWADM. When set, each
   * member takes them as published, with AOE's poverty and English learner counts, so its rate today can be
   * worked out (plan 2026-12-19-combiner-rate-today, Q42). Absent in older builds.
   */
  aoe_weights?: PublishedWeights | null;
  /**
   * The State's population density for the district by fiscal year (key "2025"-"2028"): AOE's own
   * calculator figure, else AOE's sparsity file at July 1 of fiscal year − 3, else no key (plan
   * 2026-12-21-model-aoe-density, P1). No page reads it yet. Absent in older builds.
   */
  state_density_by_year?: Record<string, DistrictDensity>;
}

/** Mirrors `DistrictDensity` in tools/src/district-density.ts. */
export interface DistrictDensity {
  density: number | null;
  municipalities: number;
  /** `village` is the town slug; `town` the municipality name. */
  villages: Array<{ village: string; town: string }>;
  /** Town slugs (`town/...`), unlike `StateDensity.missing`, which holds display names. */
  missing: string[];
}

/** Mirrors `DistrictDensitySource` in tools/src/district-density.ts. */
export type DistrictDensitySource =
  | { kind: 'sparsity_file'; fiscal_year: number; population_year: number; census_vintage: number; source: string }
  | { kind: 'weighting_calculator'; fiscal_year: number; population_basis: string; data_as_of: string; source: string };

/** Mirrors `LongTermCounts` in tools/src/combiner-long-term.ts. */
export interface CombinerLongTermCounts {
  bands: {
    prekindergarten: number;
    kindergarten_through_5: number;
    grades_6_through_8: number;
    grades_9_through_12: number;
  };
  total: number;
  fiscal_year: number;
  source: string;
  includes_state_placed: boolean;
}

/** The name the page gives AOE's weighting file wherever it says where counts come from. */
export const AOE_COUNT_SOURCE = 'AOE FY2026 weighting file';

/** An AOE cell as published: a number, a bounded withheld cell, or a withheld cell with no bounds. */
export type TownCount =
  | { value: number }
  | { status: 'suppressed'; low?: number; high?: number | null; exclusive_low?: boolean }
  | { status: 'not_published' };

export interface CombinerTown {
  label: string;
  cla: number | null;
  cla_source: string | null;
  published_homestead_rate: number | null;
  /** Census land area (not total area), square miles. */
  land_area_sq_mi?: number | null;
  /** Census 2020 count, and the July 1, 2025 estimate. */
  population_2020?: number | null;
  population_2025?: number | null;
  /** AOE SY25 counts of students living in the town; null when the town has no record. Absent in older builds. */
  ell_sy25?: TownCount | null;
  frl_sy25?: TownCount | null;
  /**
   * From AOE's sparsity file at the July 1 estimate `CombinerData.state_density` names: the
   * population, Census land and water area, and the municipality whose figures these are. A
   * village carries its whole town's figures and names it in `state_part_of`. Absent in older builds.
   */
  state_population?: number | null;
  state_land_sq_mi?: number | null;
  state_water_sq_mi?: number | null;
  state_municipality?: string | null;
  state_part_of?: string | null;
  /** Every district that taxes this town. */
  districts: string[];
  /**
   * The districts the State's FY2026 books bill this town through (AOE's weighting file town table;
   * `stateDistrictsByTown` in tools/src/combiner-data.ts). Null when AOE lists no row for the town.
   * Can be shorter than `districts` (Norwich, Fairfield). Absent in older builds.
   */
  state_districts?: string[] | null;
}

/** Mirrors `CombinerStateDensity` in tools/src/combiner-data.ts. */
export interface CombinerStateDensity {
  population_year: number;
  census_vintage: number;
  source: string;
  area: 'land_plus_water';
  water_source: string;
}

export interface CombinerData {
  fiscal_year: number;
  districts: Record<string, CombinerDistrict>;
  towns: Record<string, CombinerTown>;
  sus: Record<string, { label: string; districts: string[] }>;
  groupings: { number: number; name: string; members: string[] }[];
  /**
   * Places the combiner does not list (Q28, Q32): no school district budget of their own. Their
   * records stay in `districts` and `towns` for /model/, /su/ and /my/; every combiner list skips
   * them. Absent in older builds, which list every district.
   */
  not_listed?: { entity: string; why: string; part_of?: string }[];
  /** Where the towns' `state_*` figures come from (AOE's sparsity file). Absent in older builds. */
  state_density?: CombinerStateDensity;
  /** Where each fiscal year's `districts[*].state_density_by_year` comes from. Absent in older builds. */
  district_density_sources?: Record<string, DistrictDensitySource>;
}

/** The left-out reason for a not-listed pick, from a group or an old link. */
export const NOT_LISTED_REASON = 'It is not listed: it has no school district budget of its own.';

const notListedSets = new WeakMap<CombinerData, Set<string>>();

/** True unless the build marks the slug not listed. */
export function isListed(slug: string, data: CombinerData): boolean {
  let set = notListedSets.get(data);
  if (set === undefined) {
    set = new Set((data.not_listed ?? []).map((n) => n.entity));
    notListedSets.set(data, set);
  }
  return !set.has(slug);
}

export const MIN_DISTRICTS_MESSAGE = 'Pick at least two districts that can be combined.';

/** A box the visitor must fix: `box` is its DOM id (null for a message that names no box). */
export interface CombinerInputProblem {
  box: string | null;
  text: string;
}

/** A pick the result ran without, and why. */
export interface LeftOutDistrict {
  slug: string;
  name: string;
  reason: string;
}

export type CombinerPlan =
  | { kind: 'too_few'; message: string; leftOut: ReadonlyArray<LeftOutDistrict> }
  | { kind: 'input'; message: string; items: ReadonlyArray<CombinerInputProblem> }
  | {
      kind: 'ready';
      members: CombinerMember[];
      options: CombinerOptions;
      leftOut: ReadonlyArray<LeftOutDistrict>;
      /** Ready picks that run only because the switch is on (empty in the published mode). */
      lowerLimitPicks: string[];
    };

const BAND_KEYS = ['prekindergarten', 'kindergarten_through_5', 'grades_6_through_8', 'grades_9_through_12'] as const;

export const ADM_SOURCE = 'Agency of Education average daily membership, as resolved in this build';
export const SPENDING_SOURCE = 'Agency of Education EdSpend education spending';

/**
 * How the page counts a grade band the State hides. 'published' (the default)
 * leaves it blank. 'lower_limits' fills it with the lowest the State says it
 * can be (the total of the towns whose counts it published), labelled as such.
 */
export type CountMode = 'published' | 'lower_limits';

/** The mode a page state asks for: lower limits only when the switch is on. */
export function modeOf(state: { lowerLimits?: boolean }): CountMode {
  return state.lowerLimits === true ? 'lower_limits' : 'published';
}

/**
 * True when the lowest-counts switch has any use: some district is blocked and could run on its
 * lowest counts. With AOE's long-term counts (FY2026) no district is, so the page hides the switch;
 * it comes back by itself for a year without them (Q34). Re-exported from combiner-lower-limit.ts.
 */
export function lowerLimitAvailable(data: CombinerData): boolean {
  return Object.values(data.districts).some((d) => d.blockers.length > 0 && d.lower_limit_ok === true && isListed(d.entity, data));
}

/** The mode the page runs in: `modeOf`, but always 'published' while the switch is unavailable (a link's `lowerLimits` is then ignored). */
export function effectiveMode(state: { lowerLimits?: boolean }, data: CombinerData): CountMode {
  return lowerLimitAvailable(data) ? modeOf(state) : 'published';
}

/** The label a lower-limit count carries into the engine (a clause, after "because"). */
export const LOWER_LIMIT_HOW = 'the State hid some towns’ counts, so this is the total of the towns whose counts it published';

/**
 * True when the district can run in this mode: nothing blocks it, or the switch is on and every
 * hidden count has a limit above 0. With `data`, a district it marks not listed never runs.
 */
export function isUsable(d: CombinerDistrict | undefined, mode: CountMode = 'published', data?: CombinerData): boolean {
  if (d === undefined) return false;
  if (data !== undefined && !isListed(d.entity, data)) return false;
  if (d.blockers.length === 0) return true;
  return mode === 'lower_limits' && d.lower_limit_ok === true;
}

/**
 * A district's membership years for one fiscal year: that year and earlier only,
 * so a later preliminary year never slides into the average. A band the State
 * withheld is null; its range is never used as a value. In the 'lower_limits'
 * mode a withheld band whose range has a lower limit above 0 takes that limit
 * and is labelled; a limit of 0 (or no range) is not a limit, so the band stays
 * null. The limit is a bound, never a centre.
 */
export function admYearsFor(d: CombinerDistrict, fiscalYear: number, mode: CountMode = 'published'): AdmYear[] {
  return (d.adm_years ?? [])
    .filter((y) => y.year <= fiscalYear)
    .sort((a, b) => a.year - b.year)
    .map((y) => {
      const values: Record<(typeof BAND_KEYS)[number], number | null> = {
        prekindergarten: null,
        kindergarten_through_5: null,
        grades_6_through_8: null,
        grades_9_through_12: null,
      };
      const estimates: Partial<Record<(typeof BAND_KEYS)[number], { how: string; lowerLimit: true }>> = {};
      for (const key of BAND_KEYS) {
        const band = y.bands[key];
        values[key] = band?.value ?? null;
        const low = band?.range?.low;
        if (mode === 'lower_limits' && band?.source === 'withheld' && typeof low === 'number' && low > 0) {
          values[key] = low;
          estimates[key] = { how: LOWER_LIMIT_HOW, lowerLimit: true };
        }
      }
      return {
        fiscal_year: y.year,
        ...values,
        ...(Object.keys(estimates).length > 0 ? { estimates } : {}),
      };
    });
}

/** A list of schools, as opposed to one school (`toMember` still takes the one school or null it took before the rows). */
function isSchoolList(schools: readonly SmallSchool[] | SmallSchool): schools is readonly SmallSchool[] {
  return Array.isArray(schools);
}

/**
 * One engine member from the data. Its own density is never published, so it is blank. A district with AOE's own
 * weighted amounts takes them as published, so it needs no density; the visitor's schools are then not passed,
 * because AOE's small-school amount already holds the district's schools. `schools` are this district's schools,
 * in row order (one school or null, as before the rows, is still taken).
 */
export function toMember(
  d: CombinerDistrict,
  data: CombinerData,
  schools: readonly SmallSchool[] | SmallSchool | null,
  mode: CountMode = 'published',
): CombinerMember {
  const own: readonly SmallSchool[] = schools === null ? [] : isSchoolList(schools) ? schools : [schools];
  const longTerm = d.adm_long_term ?? null;
  // AOE's amounts go with its long-term counts (the engine refuses them without).
  const published = longTerm ? (d.aoe_weights ?? null) : null;
  return {
    entity: d.entity,
    membership: {
      entity: d.entity,
      // AOE's long-term counts are used as published, in every mode; the yearly counts are then not read.
      adm_years: longTerm ? [] : admYearsFor(d, data.fiscal_year, mode),
      ...(longTerm
        ? { long_term: { bands: longTerm.bands, source: AOE_COUNT_SOURCE, includes_state_placed: longTerm.includes_state_placed } }
        : {}),
      ...(published ? { published_weights: { ...published, source: AOE_COUNT_SOURCE } } : {}),
      state_placed_fte: d.state_placed_fte,
      poverty_185_fpl: d.poverty_185_fpl,
      english_learners: d.english_learners,
      persons_per_square_mile: null,
      small_schools: published ? [] : [...own],
      source: ADM_SOURCE,
    },
    education_spending: d.spending,
    spending_source: `${SPENDING_SOURCE}, FY${data.fiscal_year}`,
    act84_decrease: d.act84_decrease,
    towns: d.towns.map((t) => ({
      town: t,
      cla: data.towns[t]?.cla ?? null,
      cla_source: data.towns[t]?.cla_source ?? 'no common level of appraisal on file',
    })),
  };
}

/**
 * Every listed district that taxes each town, as the engine wants it. A not-listed district is left
 * out, so Fairfield (with Maple Run) and Norwich (with Dresden) are one-district towns.
 */
export function townDistricts(data: CombinerData): Record<string, readonly string[]> {
  return Object.fromEntries(
    Object.entries(data.towns).map(([slug, t]) => [slug, t.districts.filter((d) => isListed(d, data))]),
  );
}

type Parsed = { value: number | null; bad: boolean };

/** Blank is null. Commas and a leading $ are allowed; anything else that is not a number is bad. */
function parse(raw: string): Parsed {
  const text = raw.trim().replace(/,/g, '').replace(/^\$/, '');
  if (text === '') return { value: null, bad: false };
  const value = Number(text);
  return Number.isFinite(value) ? { value, bad: false } : { value: null, bad: true };
}

const COUNT_FIELDS: ReadonlyArray<{
  key: keyof CombinerPooledInputs;
  field: 'statePlaced' | 'poverty' | 'el';
  box: string;
  what: string;
}> = [
  { key: 'state_placed_fte', field: 'statePlaced', box: 'combiner-state-placed', what: 'state-placed students' },
  { key: 'poverty_185_fpl', field: 'poverty', box: 'combiner-poverty', what: 'students from lower-income homes' },
  { key: 'english_learners', field: 'el', box: 'combiner-el', what: 'English learners' },
];

/**
 * Why the State's data does not let a district be combined, in a sentence. The
 * blockers come from the build: "Average daily membership for <band> in <year>
 * is withheld by the state." for each withheld count, "No average daily
 * membership (students counted) is available." when there is no count at all,
 * and "No published education spending." for spending.
 */
export function blockedReason(d: CombinerDistrict, mode: CountMode = 'published', data?: CombinerData): string {
  if (data !== undefined && !isListed(d.entity, data)) return NOT_LISTED_REASON;
  if (d.blockers.some((b) => b.startsWith('No average daily membership'))) {
    return 'The State has no student count for it.';
  }
  const withheld = d.blockers.filter((b) => b.endsWith('is withheld by the state.')).length;
  // With the switch on, a district still left out because every blocker is a hidden count has a
  // grade group no town published a count for. Any other mix keeps today's sentence.
  if (
    mode === 'lower_limits' &&
    d.lower_limit_ok !== true &&
    d.blockers.length > 0 &&
    d.blockers.every((b) => b.endsWith('is withheld by the state.'))
  ) {
    return 'The State hides every town’s count for one of its grade groups, so there is no lowest student count to use.';
  }
  if (withheld > 0) return `The State hides ${withheld} of its student counts.`;
  return 'The State has no education spending figure for it.';
}

const NOT_IN_DATA = 'This district is not in the data this page was built with.';

/**
 * The picks the result runs on: known districts the State publishes enough for.
 * Every box the page fills from the picks (density, estimates, the small-school
 * choices, the student-count scale) reads this list, never the raw picks.
 */
export function readyPicks(slugs: readonly string[], data: CombinerData, mode: CountMode = 'published'): string[] {
  return slugs.filter((slug) => isUsable(data.districts[slug], mode, data));
}

/** The picks the result runs without, each with its reason, in pick order. */
export function leftOutOf(slugs: readonly string[], data: CombinerData, mode: CountMode = 'published'): LeftOutDistrict[] {
  const ready = new Set(readyPicks(slugs, data, mode));
  return slugs
    .filter((slug) => !ready.has(slug))
    .map((slug) => {
      const d = data.districts[slug];
      return { slug, name: nameOf(slug, data), reason: d ? blockedReason(d, mode, data) : NOT_IN_DATA };
    });
}

/** "Left out: Averill (The State hides 4 of its student counts); ..." or '' when nothing was left out. */
export function leftOutText(leftOut: ReadonlyArray<LeftOutDistrict>): string {
  if (leftOut.length === 0) return '';
  return `Left out: ${leftOut.map((l) => `${l.name} (${l.reason.replace(/\.$/, '')})`).join('; ')}.`;
}

/** One small-school row as typed: its number (1..10) and its three boxes' raw text. */
export interface CombinerSchoolRow {
  row: number;
  name: string;
  enrollment: string;
  schoolIn: string;
}

/**
 * The small-school rows a state holds, in row order: row 1 from `school`, `enrollment` and `schoolIn`, then each of
 * rows 2..10 in `extraSchools` (the first entry for a row; a row number outside 2..10 is not a row).
 */
export function combinerSchoolRows(state: CombinerShareState): CombinerSchoolRow[] {
  const rows: CombinerSchoolRow[] = [{ row: 1, name: state.school, enrollment: state.enrollment, schoolIn: state.schoolIn }];
  for (const row of rowNumbers().slice(1)) {
    const extra = (state.extraSchools ?? []).find((r) => r.row === row);
    if (extra !== undefined) rows.push({ row, name: extra.school, enrollment: extra.enrollment, schoolIn: extra.schoolIn });
  }
  return rows;
}

/** Row 1's words stay as they were before the rows; row n names itself. Each row's "no name" problem sits at its name box. */
function schoolProblem(row: number, what: 'name' | 'district' | 'enrollment'): CombinerInputProblem {
  if (what === 'name') {
    return {
      box: rowId('combiner-school', row),
      text: row === 1 ? 'Give the small school a name, or clear its enrollment.' : `Give small school ${row} a name, or clear its enrollment.`,
    };
  }
  if (what === 'district') {
    return {
      box: rowId('combiner-school-in', row),
      text: row === 1 ? 'Pick which district the small school is in.' : `Pick which district small school ${row} is in.`,
    };
  }
  return {
    box: rowId('combiner-enrollment', row),
    text:
      row === 1
        ? 'The small school’s enrollment must be a number of students, 0 or more.'
        : `Small school ${row}’s enrollment must be a number of students, 0 or more.`,
  };
}

/**
 * Each ready pick's small schools, in row order, from the state's rows. A row is a school when it has a name; it
 * must then be in a ready pick, have a blank or valid enrollment, and not repeat the name of an earlier school
 * anywhere in the pool (the engine keys a blank-enrollment school's weight by its name, and the pooled math would
 * show two rows that look the same). Each problem goes in
 * `problems`, at that row's box. Rows 2..10 carry their `row`, so the engine points each school's math at its own
 * row's box; row 1 carries none (the engine numbers the first of a district's schools 1), as before the rows.
 */
function planSchools(state: CombinerShareState, ready: readonly string[], problems: CombinerInputProblem[]): Map<string, SmallSchool[]> {
  const bySlug = new Map<string, SmallSchool[]>();
  const named: Array<{ row: number; slug: string; key: string }> = [];
  for (const { row, name: rawName, enrollment: rawEnrollment, schoolIn } of combinerSchoolRows(state)) {
    const name = rawName.trim();
    if (name === '') {
      if (rawEnrollment.trim() !== '') problems.push(schoolProblem(row, 'name'));
      continue;
    }
    if (!ready.includes(schoolIn)) {
      problems.push(schoolProblem(row, 'district'));
      continue;
    }
    // One name once in the whole pool (case and extra spaces ignored): the engine keys a blank-enrollment school's
    // weight by its name, and two pooled rows of one name would look the same in the math.
    const key = name.replace(/\s+/g, ' ').toLowerCase();
    const earlier = named.find((n) => n.key === key);
    named.push({ row, slug: schoolIn, key });
    if (earlier !== undefined) {
      problems.push({
        box: rowId('combiner-school', row),
        text:
          earlier.slug === schoolIn
            ? `Small school ${row} and small school ${earlier.row} have the same name and district. List each school only once.`
            : `Small school ${row} and small school ${earlier.row} have the same name. Give each one a different name. For example, add its town to the name.`,
      });
      continue;
    }
    const enrollment = parse(rawEnrollment);
    if (enrollment.bad || (enrollment.value !== null && enrollment.value < 0)) {
      problems.push(schoolProblem(row, 'enrollment'));
      continue;
    }
    const list = bySlug.get(schoolIn) ?? [];
    list.push({ name, average_two_year_enrollment: enrollment.value, ...(row === 1 ? {} : { row }) });
    bySlug.set(schoolIn, list);
  }
  return bySlug;
}

export function planCombiner(state: CombinerShareState, data: CombinerData): CombinerPlan {
  // The picks that can be combined run; the rest are named, not refused.
  const mode = effectiveMode(state, data);
  const ready = readyPicks(state.districts, data, mode);
  const leftOut = leftOutOf(state.districts, data, mode);
  if (ready.length < 2) return { kind: 'too_few', message: MIN_DISTRICTS_MESSAGE, leftOut };

  const problems: CombinerInputProblem[] = [];
  const factor = parse(state.factor);
  if (factor.value === null && !factor.bad) {
    problems.push({ box: 'combiner-factor', text: 'The spending factor is blank. Put 1 in it to keep spending the same.' });
  } else if (factor.value === null || factor.value <= 0) {
    problems.push({ box: 'combiner-factor', text: 'The spending factor must be a number above 0, like 1 or 0.95.' });
  }

  const act84 = parse(state.act84);
  if (act84.value === null && !act84.bad) {
    problems.push({ box: 'combiner-act84', text: 'The pooled Act 84 decrease is blank. Put 0 in it for no decrease.' });
  } else if (act84.value === null || act84.value < 0) {
    problems.push({
      box: 'combiner-act84',
      text: 'The pooled Act 84 decrease must be 0 or more, in dollars per $100, like 0.05.',
    });
  }

  const density = parse(state.density);
  if (density.bad || (density.value !== null && density.value < 0)) {
    problems.push({
      box: 'combiner-density',
      text: 'Population density must be a number of people per square mile, 0 or more.',
    });
  }

  const pooled: Record<keyof CombinerPooledInputs, number | null> = {
    state_placed_fte: null,
    poverty_185_fpl: null,
    english_learners: null,
  };
  // Every pick has AOE's own amounts: the page hides the poverty, English learner and small-school boxes, so an
  // entry a link carries there is not read (the engine would ignore it anyway, Q42, Q44).
  const hidesBoxes = ready.every((slug) => Boolean(data.districts[slug]?.aoe_weights));
  for (const { key, field, box, what } of COUNT_FIELDS) {
    if (hidesBoxes && key !== 'state_placed_fte') continue;
    const p = parse(state[field]);
    if (p.bad || (p.value !== null && p.value < 0)) {
      problems.push({ box, text: `The pooled count of ${what} must be a number, 0 or more.` });
    } else pooled[key] = p.value;
  }

  const avg = parse(state.avg);
  if (avg.bad || (avg.value !== null && avg.value <= 0)) {
    problems.push({ box: 'combiner-avg', text: 'The statewide average must be a dollar amount above 0.' });
  }

  // No school box is shown when every pick has AOE's amounts, and no school is passed (toMember).
  const schools = hidesBoxes ? new Map<string, SmallSchool[]>() : planSchools(state, ready, problems);

  if (problems.length > 0) return { kind: 'input', message: 'Fix these boxes first:', items: problems };

  const members = ready.map((slug) => toMember(data.districts[slug] as CombinerDistrict, data, schools.get(slug) ?? [], mode));
  // The ready picks that need the switch: not ready in the published mode.
  const lowerLimitPicks = ready.filter((slug) => !isUsable(data.districts[slug], 'published', data));
  return {
    kind: 'ready',
    members,
    leftOut,
    lowerLimitPicks,
    options: {
      consolidation_factor: factor.value as number,
      pooled_act84_decrease: act84.value as number,
      pooled_persons_per_square_mile: density.value,
      statewide_average_per_pupil: avg.value,
      pooled_inputs: pooled,
      pooled_inputs_estimated: {
        ...(state.povertyEstimate ? { poverty_185_fpl: true } : {}),
        ...(state.elEstimate ? { english_learners: true } : {}),
      },
      town_districts: townDistricts(data),
    },
  };
}

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

function titleCase(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/\b[a-z]/g, (c) => c.toUpperCase())
      // A trailing state code ("ORFORD NH") stays in capitals.
      .replace(/ (Nh|Ny|Ma)$/, (code) => code.toUpperCase())
  );
}

/** A label as a reader expects it: all-capital labels from the State are title-cased. */
function readable(label: string): string {
  return label === label.toUpperCase() ? titleCase(label) : label;
}

/** A name a reader knows for a district or town slug; the slug itself when it is unknown. */
export function nameOf(slug: string, data: CombinerData): string {
  if (slug.startsWith('town/')) {
    const town = data.towns[slug]?.label;
    if (town) return readable(town);
  }
  const label = data.districts[slug]?.label;
  if (!label) return slug;
  return readable(label);
}

/** The picked districts' published student count for the page's year, for scale. */
export interface AdmScale {
  /** The sum of every published grade-band count, FY`year`. */
  students: number;
  year: number;
  /** False when some counts were withheld or missing, so the sum is a floor. */
  complete: boolean;
  /** Set only when AOE's long-term counts were used: for every pick counted ('all'), or for some ('some'). */
  longTerm?: 'all' | 'some';
}

/**
 * The picked districts' published average daily membership for the page's
 * year, summed across all grade bands. It is the plain count, not the
 * two-year average the rate uses, and it adds no state-placed students. A band
 * the State withheld is left out and marks the sum incomplete (in the
 * 'lower_limits' mode it adds the band's limit, if above 0, and still marks the
 * sum incomplete, so it stays a floor). Null when no
 * picked district has a published count for the year.
 */
export function admScale(slugs: readonly string[], data: CombinerData, mode: CountMode = 'published'): AdmScale | null {
  let students = 0;
  let complete = true;
  let any = false;
  let longTerm = 0;
  let counted = 0;
  for (const slug of slugs) {
    // AOE's long-term count is whole: it is added as it is, State-placed students included.
    const aoe = data.districts[slug]?.adm_long_term;
    if (aoe) {
      students += aoe.total;
      any = true;
      longTerm += 1;
      counted += 1;
      continue;
    }
    const year = data.districts[slug]?.adm_years?.find((y) => y.year === data.fiscal_year);
    if (year) counted += 1;
    if (!year) {
      complete = false;
      continue;
    }
    for (const key of BAND_KEYS) {
      const band = year.bands[key];
      const value = band?.value ?? null;
      // In the lower mode a hidden count adds its limit (above 0); the sum stays a floor.
      if (value === null && mode === 'lower_limits' && band?.source === 'withheld') {
        const low = band.range?.low;
        if (typeof low === 'number' && low > 0) {
          students += low;
          any = true;
        }
      }
      if (value === null) complete = false;
      else {
        students += value;
        any = true;
      }
    }
  }
  if (!any) return null;
  if (longTerm === 0) return { students, year: data.fiscal_year, complete };
  // Rounded to the cent: a sum of figures AOE printed to 2 places.
  return { students: Math.round(students * 100) / 100, year: data.fiscal_year, complete, longTerm: longTerm === counted && complete ? 'all' : 'some' };
}

/** The Result fact's label for the student count; it drops “, as published” when the lowest counts make the total a floor. */
export function studentsFactLabel(year: number, scale: AdmScale | null, mode: CountMode = 'published'): string {
  const floor = mode === 'lower_limits' && scale !== null && !scale.complete;
  return `Students, FY${year} (average daily membership${floor ? '' : ', as published'})`;
}

/** The scale line, in plain words: about how many students the picked districts have. */
export function admScaleText(scale: AdmScale | null, mode: CountMode = 'published'): string {
  if (scale === null) return 'Pick districts to see how many students they have, for scale.';
  const n = Math.round(scale.students).toLocaleString('en-US');
  if (scale.longTerm === 'all') {
    return `For scale: the districts you picked have about ${n} students in all (the State’s long-term count for FY${scale.year}, from the ${AOE_COUNT_SOURCE}).`;
  }
  // With the lowest counts on, an incomplete total includes a limit, so it is not “as published”.
  const published = mode === 'lower_limits' && !scale.complete ? '' : ', as published';
  const what = `(average daily membership, FY${scale.year}${published})`;
  return scale.complete
    ? `For scale: the districts you picked have about ${n} students in all ${what}.`
    : `For scale: the districts you picked have at least ${n} students in all ${what}. Some of their counts were not published, so the real number is higher.`;
}

const slugPatterns = new WeakMap<CombinerData, RegExp | null>();

/** Rewrites every known slug in an engine sentence to its name. */
export function plainText(text: string, data: CombinerData): string {
  let pattern = slugPatterns.get(data);
  if (pattern === undefined) {
    const slugs = [...new Set([...Object.keys(data.districts), ...Object.keys(data.towns)])].sort(
      (a, b) => b.length - a.length,
    );
    pattern =
      slugs.length === 0
        ? null
        : new RegExp(`(?<![\\w/-])(?:${slugs.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\w-])`, 'g');
    slugPatterns.set(data, pattern);
  }
  return pattern ? text.replace(pattern, (slug) => nameOf(slug, data)) : text;
}

/** A rate as billed, per $100 of property value, or plain words when it was not worked out. */
export function rateText(result: TownRateResult | null): string {
  return result === null || result.billedRate.value === null
    ? 'not worked out'
    : formatValue(result.billedRate.value, 'rate_per_100');
}

/**
 * How far the page's rate today may sit from the State's published homestead
 * rate and still count as the same. One constant with the /my/ notes (owner
 * decision Q6); it lives in site/src/lib/rate-residuals.ts.
 */
export { PUBLISHED_RATE_GAP } from '../lib/rate-residuals.ts';

/**
 * Where this page's rate today is not the homestead rate the State published
 * for the town, the plain words the row shows; otherwise null (owner decision
 * on PR #172, 2026-12-20). It reads the row on screen, so it follows the boxes.
 * For a town in the hand-kept cause table it adds the same cause sentence the
 * town's /my/ page gives (owner decision Q8, 2026-12-20).
 */
export function publishedRateNote(row: Pick<CombinerTownRow, 'town' | 'today'>, data: CombinerData): string | null {
  const mine = row.today?.billedRate.value ?? null;
  const published = data.towns[row.town]?.published_homestead_rate ?? null;
  if (mine === null || published === null) return null;
  if (!differsFromPublished(mine, published)) return null;
  const name = nameOf(row.town, data);
  const cause = Object.hasOwn(RESIDUAL_CAUSES, row.town) ? RESIDUAL_CAUSES[row.town] : undefined;
  return (
    `The State published ${formatValue(published, 'rate_per_100')} for ${name}. ` +
    `This page gets ${formatValue(mine, 'rate_per_100')}. ` +
    'They are not the same, so this page’s math does not match the State’s for this town. ' +
    'The rate if combined uses this page’s math too.' +
    (cause ? ` ${causeSentence(name, cause)}` : '')
  );
}

function leftOutCount(n: number): string {
  return n === 0 ? '' : ` ${n} district${n === 1 ? '' : 's'} left out.`;
}

/**
 * One short line for the page's role="status" region, said in place of the
 * whole result. It counts things and does not repeat any rate, so it stays the
 * same while a number is typed and is not read out on every keystroke.
 */
export function resultStatus(plan: CombinerPlan, result: Pick<CombinerResult, 'members' | 'towns'> | null): string {
  const leftOut = plan.kind === 'input' ? '' : leftOutCount(plan.leftOut.length);
  if (plan.kind === 'too_few') return plan.message + leftOut;
  if (plan.kind === 'input' || result === null) return 'Not worked out. Some boxes need fixing first.';
  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const towns = result.towns.length;
  const worked = result.towns.filter((row) => row.pooled !== null && row.pooled.billedRate.value !== null).length;
  return (
    `${count(result.members.length, 'district')}, ${count(towns, 'town')}. ` +
    `Rate if combined worked out for ${worked} of ${count(towns, 'town')}.` +
    leftOut
  );
}

/**
 * The signed change in plain words. No colour and no word that calls a change
 * good or bad: up and down are said the same way.
 */
export function changeText(row: Pick<CombinerTownRow, 'delta' | 'direction'>): string {
  if (row.direction === null || row.delta === null) return 'not worked out';
  if (row.direction === 'none') return 'no change';
  const amount = formatValue(Math.abs(row.delta), 'rate_per_100');
  return row.direction === 'up' ? `+${amount} (goes up)` : `−${amount} (goes down)`;
}

/** Everything that blocks the result, once each, with slugs turned into names. */
export function blockerList(result: CombinerResult, data: CombinerData): string[] {
  const all = [...result.pooled.reasons, ...result.members.flatMap((m) => m.reasons)];
  return [...new Set(all.map((r) => plainText(r, data)))];
}

/**
 * The population density of the towns the picked districts cover, from the
 * Census land area and population: people divided by square miles of land,
 * summed over the union of the member towns (a town served by two picked
 * districts counts once). The 2020 count is the main figure and the July 1,
 * 2025 estimate is shown beside it. If any town has no figure, no density is
 * given for that series and the towns missing are named: a density over some of
 * the towns would be a different number, not a smaller one.
 */
export interface CombinedDensity {
  towns: number;
  landSqMi: number | null;
  density2020: number | null;
  density2025: number | null;
  /** Towns with no land area or no population in the series named. */
  missing2020: string[];
  missing2025: string[];
}

export function combinedDensity(slugs: readonly string[], data: CombinerData): CombinedDensity | null {
  const towns = new Set<string>();
  for (const slug of slugs) for (const t of data.districts[slug]?.towns ?? []) towns.add(t);
  if (towns.size === 0) return null;
  let land = 0;
  let pop2020 = 0;
  let pop2025 = 0;
  const missing2020: string[] = [];
  const missing2025: string[] = [];
  let landKnown = true;
  for (const slug of [...towns].sort()) {
    const t = data.towns[slug];
    const area = t?.land_area_sq_mi ?? null;
    if (area === null || area <= 0) {
      landKnown = false;
      missing2020.push(nameOf(slug, data));
      missing2025.push(nameOf(slug, data));
      continue;
    }
    land += area;
    const p20 = t?.population_2020 ?? null;
    const p25 = t?.population_2025 ?? null;
    if (p20 === null) missing2020.push(nameOf(slug, data));
    else pop2020 += p20;
    if (p25 === null) missing2025.push(nameOf(slug, data));
    else pop2025 += p25;
  }
  const round = (n: number): number => Math.round(n * 10) / 10;
  return {
    towns: towns.size,
    landSqMi: landKnown ? round(land) : null,
    density2020: missing2020.length === 0 ? round(pop2020 / land) : null,
    density2025: missing2025.length === 0 ? round(pop2025 / land) : null,
    missing2020,
    missing2025,
  };
}

/** The line under the density box. It says where the figure came from and what it leaves out. */
export function combinedDensityText(d: CombinedDensity | null): string {
  if (d === null) return 'Pick districts and this box can start from the Census figure for their towns.';
  const count = `${d.towns} town${d.towns === 1 ? '' : 's'}`;
  if (d.density2020 === null) {
    return `The Census figure for these ${count} is not complete: ${d.missing2020.join(', ')} ${d.missing2020.length === 1 ? 'has' : 'have'} no land area or 2020 count on file, so nothing is filled in. Enter your own estimate or leave it blank.`;
  }
  const later = d.density2025 === null ? '' : ` With the July 1, 2025 estimate it is ${d.density2025}.`;
  return `Census 2020 count over the land area of the ${count} the picked districts cover: ${d.density2020} people per square mile.${later} Land area only, not water.`;
}

/**
 * The State's population density for the towns the picked districts cover:
 * the combiner's density box starts from it (plan 2026-12-19-combiner-rate-today,
 * P1). People are the Census estimate for July 1 of `state_density.population_year`
 * (fiscal year − 3) from AOE's 2025 sparsity file; area is land plus water
 * (`sparsityArea`), the way AOE measures (the owner's ruling Q43), through
 * `densityOverMunicipalities`, which each district's density per year shares. Each
 * municipality counts once: a village carries its whole town's figures, so
 * Barton ID and Orleans ID count Barton once, and Wells River with Newbury counts
 * Newbury once. If any town has no figure, nothing is given and the towns are
 * named. `/model/` and the foundation page keep `combinedDensity` (Q45).
 */
export interface StateDensity {
  /** Town entries the picks cover (villages included). */
  towns: number;
  /** Municipalities those towns are, each once: what the figure is over. */
  municipalities: number;
  density: number | null;
  /** The July 1 estimate's year. */
  year: number;
  /** Towns with no figure in the file. */
  missing: string[];
  /** Villages counted as their town (`state_part_of`), in the towns' order. */
  villages: Array<{ village: string; town: string }>;
}

export function stateDensity(slugs: readonly string[], data: CombinerData): StateDensity | null {
  const source = data.state_density;
  if (!source) return null;
  const towns = new Set<string>();
  for (const slug of slugs) for (const t of data.districts[slug]?.towns ?? []) towns.add(t);
  if (towns.size === 0) return null;
  const parts: MunicipalityPart[] = [];
  const missing: string[] = [];
  const villages: StateDensity['villages'] = [];
  for (const slug of [...towns].sort()) {
    const t = data.towns[slug];
    const population = t?.state_population ?? null;
    const land = t?.state_land_sq_mi ?? null;
    const water = t?.state_water_sq_mi ?? null;
    const municipality = t?.state_municipality ?? null;
    if (population === null || land === null || water === null || municipality === null) {
      missing.push(nameOf(slug, data));
      continue;
    }
    parts.push({ municipality, population, land_sq_mi: land, water_sq_mi: water });
    if (t?.state_part_of) villages.push({ village: nameOf(slug, data), town: t.state_part_of });
  }
  return {
    towns: towns.size,
    municipalities: new Set(parts.map((p) => p.municipality)).size,
    density: missing.length === 0 ? densityOverMunicipalities(parts) : null,
    year: source.population_year,
    missing,
    villages,
  };
}

/** "A", "A and B", "A, B and C". */
function andList(names: readonly string[]): string {
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The line under the density box when it starts from the State's figure. */
export function stateDensityText(d: StateDensity | null): string {
  if (d === null) return 'Pick districts and this box can start from the State’s figure for their towns.';
  if (d.density === null) {
    const count = `${d.towns} town${d.towns === 1 ? '' : 's'}`;
    return `The State’s figure for these ${count} is not complete: ${d.missing.join(', ')} ${d.missing.length === 1 ? 'has' : 'have'} no figure in the Agency of Education’s file, so nothing is filled in. Enter your own estimate or leave it blank.`;
  }
  const count = `${d.municipalities} town${d.municipalities === 1 ? '' : 's'}`;
  let text =
    `The State’s figure for the ${count} the picked districts cover: ${d.density} people per square mile. ` +
    `It uses the Census estimate of people on July 1, ${d.year}, from the Agency of Education’s 2025 sparsity file. ` +
    'The area is measured the way the Agency of Education does, including lake water. ' +
    `The Census has since revised its ${d.year} estimates a little.`;
  // One sentence per town; a village already shown under its town's name is not named again.
  const byTown = new Map<string, string[]>();
  for (const v of d.villages) {
    if (v.village.toLowerCase() === v.town.toLowerCase()) continue;
    (byTown.get(v.town) ?? byTown.set(v.town, []).get(v.town)!).push(v.village);
  }
  for (const [town, names] of [...byTown].sort(([a], [b]) => a.localeCompare(b))) {
    text += ` ${andList(names)} ${names.length === 1 ? 'is' : 'are'} counted as part of ${town}, because the file lists whole towns.`;
  }
  return text;
}

/**
 * Where the pooled Act 84 box starts. 2024 Acts No. 84, Sec. 3(g)(1), added by 2024 Acts No. 183, Sec. 17
 * (snapshot model/statute/2026-10-22/act-2024-183-secs-16-17-25.txt; in effect on passage, Sec. 25(a)(3)): when a
 * district whose rate was decreased merges, "the combined district shall receive the greatest decrease under the
 * section available to any of the merged districts." Every district's decrease phases out on the same schedule
 * (Sec. 3(c)), so the greatest FY2025 decrease gives the greatest decrease in any year; the box takes the FY2025 figure,
 * as each member's does. A pick whose decrease is not on file (null) is left out of the start and named in `unknown`:
 * the law's "greatest" can only be read from the figures on file, and the note says so. 0 when no pick has a decrease
 * on file (owner decision on PR #172, 2026-12-20; review PR #171 findings C1, E5).
 */
export interface PooledAct84Start {
  /** The start, dollars per $100 (the FY2025 decrease). */
  value: number;
  /** The picks with that decrease, in pick order; empty when it is 0. */
  from: string[];
  /** The picks with no decrease on file, in pick order. */
  unknown: string[];
}

export function pooledAct84Start(slugs: readonly string[], data: CombinerData): PooledAct84Start {
  const known: Array<{ slug: string; value: number }> = [];
  const unknown: string[] = [];
  for (const slug of slugs) {
    const value = data.districts[slug]?.act84_decrease ?? null;
    if (value === null) unknown.push(slug);
    else known.push({ slug, value });
  }
  const value = known.reduce((max, k) => Math.max(max, k.value), 0);
  const from = value > 0 ? known.filter((k) => k.value === value).map((k) => k.slug) : [];
  return { value, from, unknown };
}

/** The line under the pooled Act 84 box: where its start comes from, for the picks. */
export function pooledAct84Text(slugs: readonly string[], data: CombinerData): string {
  if (slugs.length === 0) return 'Pick districts and this box starts at the largest cut among them.';
  const start = pooledAct84Start(slugs, data);
  const names = (list: readonly string[]): string => andList(list.map((slug) => nameOf(slug, data)));
  if (start.unknown.length === slugs.length) return `No cut is on file for ${names(start.unknown)}, so it starts at 0.`;
  const text =
    start.value > 0
      ? `It starts at $${start.value.toFixed(2)}, the FY2025 cut for ${names(start.from)}. That is the largest cut of the districts you picked.`
      : 'It starts at 0, because none of the districts you picked got a cut.';
  if (start.unknown.length === 0) return text;
  return `${text} The cut for ${names(start.unknown)} ${start.unknown.length === 1 ? 'is' : 'are'} not on file, so the start leaves ${start.unknown.length === 1 ? 'it' : 'them'} out.`;
}

/**
 * The Result step's sentence beside the count source, and the report's (owner decision on PR #172, 2026-12-20;
 * review PR #171 finding MEMBERSHIP-9): AOE's FY2026 weighted amounts, which the page uses for each district, carry
 * the one-year poverty and English learner count AOE said was a mistake (/ltwadm-error/). No verdict.
 */
export const COUNT_MISTAKE_TEXT =
  'The State’s FY2026 weighted student counts, which this page uses for each district, include the counting mistake the State has said it made.';
export const COUNT_MISTAKE_LINK = 'Read about the mistake.';
/** The page about the mistake, under the site's base path. */
export const COUNT_MISTAKE_PATH = '/ltwadm-error/';

/** True when some pick uses AOE's FY2026 weighted amounts, so the count-mistake sentence applies. */
export function countMistakeLine(slugs: readonly string[], data: CombinerData): boolean {
  return slugs.some((slug) => Boolean(data.districts[slug]?.aoe_weights));
}

export interface SubgroupEstimate {
  /** Sum of the published cells: a lower limit where any town withheld its count. */
  sum: number;
  towns: number;
  /** Towns whose cell AOE withheld. */
  withheld: string[];
  /** Towns with no record, so nothing could be added for them. */
  missing: string[];
  /** The most the true total could be; null when a withheld or missing town has no bound. */
  upperBound: number | null;
}

/**
 * The picked districts' towns' AOE counts of resident students (school year
 * 2024-25), summed. Withheld cells add nothing to `sum`, so it is a lower limit.
 */
export function combinedSubgroupEstimate(
  slugs: readonly string[],
  data: CombinerData,
  kind: 'ell' | 'frl',
): SubgroupEstimate | null {
  const towns = new Set<string>();
  for (const slug of slugs) for (const t of data.districts[slug]?.towns ?? []) towns.add(t);
  if (towns.size === 0) return null;
  let sum = 0;
  let upper: number | null = 0;
  const withheld: string[] = [];
  const missing: string[] = [];
  for (const slug of [...towns].sort()) {
    const t = data.towns[slug];
    const cell = (kind === 'ell' ? t?.ell_sy25 : t?.frl_sy25) ?? null;
    if (cell !== null && 'value' in cell) {
      sum += cell.value;
      if (upper !== null) upper += cell.value;
    } else if (cell !== null && cell.status === 'suppressed') {
      withheld.push(nameOf(slug, data));
      const high = cell.high;
      upper = upper !== null && typeof high === 'number' ? upper + high : null;
    } else {
      missing.push(nameOf(slug, data));
      upper = null;
    }
  }
  const round = (n: number): number => Math.round(n * 100) / 100;
  return {
    sum: round(sum),
    towns: towns.size,
    withheld,
    missing,
    upperBound: upper === null ? null : round(upper),
  };
}

/** The note under an estimate box: what the figure is, what it leaves out, and its limits. */
export function subgroupEstimateText(e: SubgroupEstimate | null, kind: 'ell' | 'frl'): string {
  if (e === null) return 'Pick districts and this box can offer an estimate from the State’s town-level counts.';
  const what = kind === 'ell' ? 'English learners' : 'students getting free or reduced-price lunch';
  const count = `${e.towns} town${e.towns === 1 ? '' : 's'}`;
  const names = (list: string[]): string => list.join(', ');
  let head: string;
  if (e.withheld.length === 0 && e.missing.length === 0) {
    head = `Estimate: ${e.sum}, the State’s published count of ${what} for the ${count} the picked districts cover (school year 2024-25).`;
  } else {
    const up = e.upperBound === null ? '' : `, up to ${e.upperBound}`;
    const parts: string[] = [];
    if (e.withheld.length > 0) parts.push(`the State withheld small counts for ${names(e.withheld)}`);
    if (e.missing.length > 0) parts.push(`${names(e.missing)} ${e.missing.length === 1 ? 'has' : 'have'} no count on file`);
    head =
      `Lower limit estimate: at least ${e.sum}${up} ${what} in the ${count} the picked districts cover (school year 2024-25); ${parts.join(' and ')}.` +
      (e.upperBound === null ? ' No upper limit can be given.' : '');
  }
  const caveats =
    (kind === 'frl'
      ? ' Free or reduced-price lunch is not the same as the 185 percent poverty count the law uses.'
      : '') + ' These count students who live in the towns, who may not all attend the combined district.';
  return head + caveats;
}

/** The text a school's line shows: its numbers, never a verdict on eligibility. */
export function schoolLine(s: CombinerSchool): string {
  const grades = s.grades ? `grades ${s.grades}` : 'grades not listed';
  const size =
    s.average_grade_size === null
      ? `average grade size not worked out${s.blank_reason ? ` (${s.blank_reason})` : ''}`
      : `${s.average_enrollment ?? '?'} students on average, ${s.average_grade_size} per grade`;
  const test =
    s.small_screen_met === true
      ? 'under 12 per grade'
      : s.small_screen_met === false
        ? '12 or more per grade'
        : "can't tell";
  return `${s.name}: ${grades}; ${size}; ${test}.`;
}
