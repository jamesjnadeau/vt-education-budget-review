/**
 * Everything a projection reads, loaded from the warehouse and intake into
 * plain maps. School year 2026 means the year ending in 2026. A fiscal year's
 * long-term count averages the two school years before it, so FY2028 is school
 * years 2026 and 2027.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parse as parseYaml } from 'yaml';

import { birthKey, type BirthsRecord } from '../births/record.ts';
import { PATHS } from '../paths.ts';
import { FALL_COLLECTION, parseCsv } from '../small-sparse/enrollment.ts';
import { UNIT_ALIASES, unitOf } from './units.ts';

/** -2 and -1 are prekindergarten at ages 3 and 4; 0 is kindergarten. */
export type Grade = -2 | -1 | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

/** A count AOE gives for several grades together. */
export interface GradeGroup {
  readonly grades: readonly Grade[];
  readonly count: number;
}

export interface ProjectionInputs {
  /**
   * Births in a calendar year, for a unit or (null) the whole State. A year not
   * published yet is the average of the last three, times `birthCase`. A year
   * before the first report is the first report's.
   */
  births(unit: string | null, year: number, birthCase: number): number;
  /** Unit to county, for every unit with a birth row. */
  readonly county: ReadonlyMap<string, string>;
  /** Unit to supervisory union slug, as the registry has it today. */
  readonly supervisoryUnion: ReadonlyMap<string, string>;
  /** School year to statewide public school counts, kindergarten to grade 12. */
  readonly stateGrades: ReadonlyMap<number, readonly number[]>;
  /** School years 2017 to 2019 again, without `doubledSchools`. */
  readonly stateGradesClean: ReadonlyMap<number, readonly number[]>;
  readonly doubledSchools: readonly string[];
  /** Unit to school year to counts. A year with any withheld count is absent. */
  readonly townYears: ReadonlyMap<string, ReadonlyMap<number, readonly GradeGroup[]>>;
  /** AOE's long-term counts by fiscal year and unit; units with students only. */
  readonly calculators: ReadonlyMap<2026 | 2028, ReadonlyMap<string, readonly GradeGroup[]>>;
  /** Calculator towns (full slugs) in each unit, from the FY2026 and FY2028 files. */
  readonly unitTowns: ReadonlyMap<string, readonly string[]>;
  /** How firm the FY2028 file is, in its own words. */
  readonly startFile: { readonly status: string; readonly data_as_of: string };
  readonly notProjected: ReadonlyArray<{ readonly town: string; readonly reason: string }>;
}

export const INPUT_FILES = {
  births: join(PATHS.warehouse, 'births', 'vt-town-births.yaml'),
  enrollment: join(PATHS.intake, 'aoe-enrollment', '2026-dashboard', 'Vermont-Education-Dashboard-Enrollment-2004-2026.csv'),
  towns: join(PATHS.registryEntities, 'town.json'),
  fy2026: join(PATHS.warehouse, 'aoe-weighting', 'fy2026.yaml'),
  fy2028: join(PATHS.warehouse, 'aoe-weighting', 'fy2028.yaml'),
  ...Object.fromEntries([20, 21, 22, 23, 24].map((y) => [`adm${y}`, join(PATHS.warehouse, 'aoe-adm', `adm${y}.yaml`)])),
  ...Object.fromEntries([24, 25, 26].map((y) => [`sy${y}`, join(PATHS.warehouse, 'aoe-adm-subgroups', `town-sy${y}.yaml`)])),
} as Readonly<Record<string, string>>;

const PREK: readonly Grade[] = [-2, -1];
const K5: readonly Grade[] = [0, 1, 2, 3, 4, 5];
const MIDDLE: readonly Grade[] = [6, 7, 8];
const HIGH: readonly Grade[] = [9, 10, 11, 12];
/**
 * The resident-district reports through FY2024 give two groups. The first is
 * headed "K - 6" but holds prekindergarten too: its statewide sum matches the
 * later files only with prekindergarten counted in.
 */
const YOUNGER: readonly Grade[] = [...PREK, ...K5, 6];
const OLDER: readonly Grade[] = [7, 8, 9, 10, 11, 12];

const GRADE_COLUMNS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth'];
const DOUBLED_YEAR = 2018;
/** A real school does not grow this much one year and shrink back the next. */
const DOUBLED_RATIO = 1.6;
/** A place this large must never be dropped quietly. */
const MUST_PROJECT = 30;
const RECENT_BIRTH_YEARS = 3;

const read = <T>(name: string): T => parseYaml(readFileSync(INPUT_FILES[name] as string, 'utf8')) as T;
const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

type SchoolYears = ReadonlyMap<number, readonly number[]>;

/** Schools whose 2017-18 count is far above the years on both sides of it. */
export function findDoubledSchools(schools: ReadonlyMap<string, SchoolYears>): string[] {
  const out: string[] = [];
  for (const [id, years] of schools) {
    const [before, year, after] = [DOUBLED_YEAR - 1, DOUBLED_YEAR, DOUBLED_YEAR + 1].map((y) => sum(years.get(y) ?? []));
    if (!before || !year || !after) continue;
    if (year > DOUBLED_RATIO * before && year > DOUBLED_RATIO * after) out.push(id);
  }
  return out.sort();
}

function loadSchools(): Map<string, Map<number, number[]>> {
  const [header, ...rows] = parseCsv(readFileSync(INPUT_FILES['enrollment'] as string, 'utf8'));
  if (!header) throw new Error('the enrollment file is empty');
  const col = (name: string): number => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`the enrollment file has no "${name}" column`);
    return i;
  };
  const [year, school, collection] = ['School Year', 'School Identifier', 'Data Collection Name'].map(col) as [number, number, number];
  const kindergarten = [col('Kindergarten Full Time'), col('Kindergarten Part Time')];
  const grades = GRADE_COLUMNS.map((g) => col(`${g} Grade`));

  const schools = new Map<string, Map<number, number[]>>();
  for (const row of rows) {
    if (row[collection] !== FALL_COLLECTION) continue;
    const cell = (i: number): number => Number((row[i] ?? '').trim() || 0);
    const counts = [sum(kindergarten.map(cell)), ...grades.map(cell)];
    const id = row[school] as string;
    const years = schools.get(id) ?? new Map<number, number[]>();
    schools.set(id, years);
    const held = years.get(Number(row[year]));
    // Early years list some schools twice under two names, with the same counts.
    if (held && held.join() !== counts.join()) throw new Error(`${id} has two different counts for ${row[year]}`);
    years.set(Number(row[year]), counts);
  }
  return schools;
}

function addUp(schools: ReadonlyMap<string, SchoolYears>, leaveOut: ReadonlySet<string>): Map<number, number[]> {
  const out = new Map<number, number[]>();
  for (const [id, years] of schools) {
    if (leaveOut.has(id)) continue;
    for (const [year, counts] of years) {
      const total = out.get(year) ?? counts.map(() => 0);
      out.set(year, total.map((n, g) => n + (counts[g] as number)));
    }
  }
  return new Map([...out].sort(([a], [b]) => a - b));
}

/** Adds groups with the same grades together. */
function merge(rows: ReadonlyArray<readonly GradeGroup[]>): GradeGroup[] {
  const [first, ...rest] = rows;
  if (!first) return [];
  return first.map((g, i) => ({ grades: g.grades, count: g.count + sum(rest.map((r) => (r[i] as GradeGroup).count)) }));
}

interface AdmFile {
  readonly towns: ReadonlyArray<{ readonly entity: string; readonly values: readonly unknown[] }>;
}
interface SubgroupFile {
  readonly towns: ReadonlyArray<{ readonly entity: string; readonly bands?: Readonly<Record<string, unknown>> }>;
}
interface CalculatorFile {
  readonly status?: string;
  readonly data_as_of?: string;
  readonly districts: ReadonlyArray<{
    readonly rows: ReadonlyArray<{
      readonly town_entity: string | null;
      readonly lt_adm: number;
      readonly grade_counts: { readonly prek: number; readonly k5?: number; readonly middle: number; readonly secondary: number };
    }>;
  }>;
}

/** School year to town slug to its counts, or null where AOE withheld any of them. */
function loadTownFiles(): Map<number, Map<string, GradeGroup[] | null>> {
  const allNumbers = (xs: readonly unknown[]): xs is readonly number[] => xs.every((x) => typeof x === 'number');
  const out = new Map<number, Map<string, GradeGroup[] | null>>();
  for (const y of [20, 21, 22, 23, 24]) {
    const towns = new Map<string, GradeGroup[] | null>();
    for (const t of read<AdmFile>(`adm${y}`).towns) {
      const v = t.values;
      towns.set(t.entity, allNumbers(v) ? [{ grades: YOUNGER, count: v[0] as number }, { grades: OLDER, count: v[1] as number }] : null);
    }
    out.set(2000 + y - 1, towns);
  }
  for (const y of [24, 25, 26]) {
    const towns = new Map<string, GradeGroup[] | null>();
    for (const t of read<SubgroupFile>(`sy${y}`).towns) {
      const v = ['prekindergarten', 'kindergarten_through_5', 'grades_6_through_8', 'grades_9_through_12'].map((b) => t.bands?.[b]);
      towns.set(t.entity, allNumbers(v) ? [PREK, K5, MIDDLE, HIGH].map((grades, i) => ({ grades, count: v[i] as number })) : null);
    }
    out.set(2000 + y, towns);
  }
  return out;
}

/** One of AOE's calculator files: town slug to its counts. */
export function loadCalculator(name: 'fy2026' | 'fy2028'): Map<string, GradeGroup[]> {
  const rows = new Map<string, GradeGroup[][]>();
  for (const district of read<CalculatorFile>(name).districts) {
    for (const r of district.rows) {
      if (r.town_entity === null) continue;
      const g = r.grade_counts;
      // The FY2026 file leaves K-5 out; it is what the other three bands do not cover.
      const k5 = g.k5 ?? r.lt_adm - g.prek - g.middle - g.secondary;
      const groups = [
        { grades: PREK, count: g.prek },
        { grades: K5, count: k5 },
        { grades: MIDDLE, count: g.middle },
        { grades: HIGH, count: g.secondary },
      ];
      rows.set(r.town_entity, [...(rows.get(r.town_entity) ?? []), groups]);
    }
  }
  return new Map([...rows].map(([town, list]) => [town, merge(list)]));
}

const FISCAL_YEARS = [2026, 2028] as const;

/**
 * Lines up AOE's two calculator files by unit. A new file with different town
 * rows stops here, naming the town, unless the town is very small.
 */
export function matchCalculators(
  byTown: Readonly<Record<2026 | 2028, ReadonlyMap<string, GradeGroup[]>>>,
  county: ReadonlyMap<string, string>,
): Pick<ProjectionInputs, 'calculators' | 'unitTowns' | 'notProjected'> {
  const unitTowns = new Map<string, string[]>();
  for (const town of new Set([...byTown[2026].keys(), ...byTown[2028].keys()])) {
    unitTowns.set(unitOf(town), [...(unitTowns.get(unitOf(town)) ?? []), town].sort());
  }
  const calculators = new Map<2026 | 2028, Map<string, GradeGroup[]>>();
  for (const fy of FISCAL_YEARS) {
    const units = new Map<string, GradeGroup[]>();
    for (const [unit, towns] of unitTowns) {
      const parts = towns.map((t) => byTown[fy].get(t)).filter((p): p is GradeGroup[] => p !== undefined);
      const groups = merge(parts);
      if (sum(groups.map((g) => g.count)) > 0) units.set(unit, groups);
    }
    calculators.set(fy, units);
  }

  // What cannot be projected, and why.
  const start = calculators.get(2028) as Map<string, GradeGroup[]>;
  const notProjected: Array<{ town: string; reason: string }> = [];
  for (const [unit, towns] of unitTowns) {
    const reason = !county.has(unit)
      ? 'The birth reports have no row for it.'
      : !start.has(unit)
        ? 'It has no students in the FY2028 file the projection starts from.'
        : null;
    if (reason === null) {
      // Several towns, one figure: if one is in only one file, the unit's growth would show a drop or
      // a jump that no student made.
      for (const town of towns.length > 1 ? towns : []) {
        const [had, has] = FISCAL_YEARS.map((fy) => sum((byTown[fy].get(town) ?? []).map((g) => g.count)) > 0);
        if (had !== has) {
          throw new Error(`${town} has students in the FY${had ? 2026 : 2028} file but none in the FY${had ? 2028 : 2026} file, so ${unit} cannot be compared`);
        }
      }
      continue;
    }
    const students = Math.max(...FISCAL_YEARS.map((fy) => sum((calculators.get(fy)?.get(unit) ?? []).map((g) => g.count))));
    if (students >= MUST_PROJECT) {
      throw new Error(`${towns.join(', ')} has ${students} students and cannot be projected. ${reason} Add it to UNIT_ALIASES if it is a spelling.`);
    }
    for (const town of towns) notProjected.push({ town, reason });
    start.delete(unit);
  }
  for (const alias of Object.values(UNIT_ALIASES)) {
    if (!start.has(alias)) throw new Error(`UNIT_ALIASES names "${alias}", which the FY2028 file does not have`);
  }
  return { calculators, unitTowns, notProjected: notProjected.sort((a, b) => a.town.localeCompare(b.town)) };
}

export function loadProjectionInputs(): ProjectionInputs {
  // --- births ---------------------------------------------------------------
  const record = read<BirthsRecord>('births');
  const firstYear = record.years[0] as number;
  const lastYear = record.years.at(-1) as number;
  const birthsByUnit = new Map<string, Map<number, number>>();
  const statewide = new Map<number, number>();
  const county = new Map<string, string>();
  for (const t of record.towns) {
    const unit = unitOf(birthKey(t.name));
    const mine = birthsByUnit.get(unit) ?? new Map<number, number>();
    birthsByUnit.set(unit, mine);
    county.set(unit, t.county);
    for (const y of record.years) {
      const n = t.births[y] ?? 0;
      mine.set(y, (mine.get(y) ?? 0) + n);
      statewide.set(y, (statewide.get(y) ?? 0) + n);
    }
  }
  const births = (unit: string | null, year: number, birthCase: number): number => {
    const series = unit === null ? statewide : birthsByUnit.get(unit);
    if (!series) throw new Error(`no births on file for "${unit}"`);
    if (year <= lastYear) return series.get(Math.max(year, firstYear)) as number;
    const recent = Array.from({ length: RECENT_BIRTH_YEARS }, (_, i) => series.get(lastYear - i) as number);
    return (birthCase * sum(recent)) / RECENT_BIRTH_YEARS;
  };

  // --- statewide grades -----------------------------------------------------
  const schools = loadSchools();
  const doubledSchools = findDoubledSchools(schools);
  const clean = addUp(schools, new Set(doubledSchools));

  // --- town counts ----------------------------------------------------------
  const files = loadTownFiles();
  const members = new Map<string, Set<string>>();
  for (const towns of files.values()) {
    for (const town of towns.keys()) {
      const unit = unitOf(town);
      members.set(unit, (members.get(unit) ?? new Set()).add(town));
    }
  }
  const townYears = new Map<string, Map<number, GradeGroup[]>>();
  for (const [unit, towns] of members) {
    if (!county.has(unit)) continue;
    const years = new Map<number, GradeGroup[]>();
    for (const [year, file] of files) {
      const parts = [...towns].map((t) => file.get(t) ?? null);
      // One part missing or withheld and the unit's total is not known.
      if (parts.every((p) => p !== null)) years.set(year, merge(parts as GradeGroup[][]));
    }
    townYears.set(unit, years);
  }

  // --- calculators ----------------------------------------------------------
  const matched = matchCalculators({ 2026: loadCalculator('fy2026'), 2028: loadCalculator('fy2028') }, county);

  const supervisoryUnion = new Map<string, string>();
  for (const t of read<{ records: Array<{ slug: string; supervisory_union: string | null }> }>('towns').records) {
    const unit = unitOf(t.slug);
    if (t.supervisory_union !== null && !supervisoryUnion.has(unit)) supervisoryUnion.set(unit, t.supervisory_union);
  }

  const { status, data_as_of } = read<CalculatorFile>('fy2028');
  if (!status || !data_as_of) throw new Error('the FY2028 file does not give its status and date');

  return {
    births,
    county,
    supervisoryUnion,
    stateGrades: addUp(schools, new Set()),
    stateGradesClean: new Map([DOUBLED_YEAR - 1, DOUBLED_YEAR, DOUBLED_YEAR + 1].map((y) => [y, clean.get(y) as number[]])),
    doubledSchools,
    townYears,
    ...matched,
    startFile: { status, data_as_of },
  };
}
