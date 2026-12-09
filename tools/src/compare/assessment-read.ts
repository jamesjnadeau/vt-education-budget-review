/**
 * Read a state test extract (7 columns, see assessment-extract.ts) into pupil counts.
 *
 * A rate is built from counts, so each percent is turned back into the whole
 * numbers of pupils that could have produced it, given the number tested. A
 * hidden figure (`***`) is never worked back out: the grade is withheld.
 */

import { parseCsv } from '../small-sparse/enrollment.ts';

/** Pupils at or above the line, and pupils tested. `low === high` when the count is exact. All null when withheld. */
export interface GoalCount {
  readonly low: number | null;
  readonly high: number | null;
  readonly tested: number | null;
}
export interface AssessmentRead {
  readonly file_year: number;
  readonly exact: boolean; // every published school count is exact
  /** `${subject}|${schoolId}` -> test name -> counts, for the school and for the union figure on its rows. */
  readonly schools: ReadonlyMap<
    string,
    {
      readonly name: string;
      readonly grades: ReadonlyMap<string, GoalCount>;
      readonly union_grades: ReadonlyMap<string, GoalCount>;
    }
  >;
  readonly school_figures_usable: boolean; // false when any school percent matches no whole count
}
export type PercentMode = 'exact' | 'two_places';

const HEADER = ['school_year', 'school_id', 'school_name', 'test', 'indicator', 'school_value', 'union_value'];
const TESTED = 'Number of Students Tested';
const PROF = 'Total Proficient and Above';
const HIDDEN = '***';
const NUMBER = /^-?\d+(\.\d+)?$/;
const TOLERANCE = 0.01;

function readNumber(cell: string, where: string): number | null {
  const t = cell.trim();
  if (t === HIDDEN) return null;
  if (!NUMBER.test(t)) throw new Error(`${where}: "${cell}" is neither a number nor ${HIDDEN}`);
  return Number(t);
}

const isWhole = (x: number): boolean => Math.abs(x - Math.round(x)) <= TOLERANCE;

export function countBounds(percent: string, tested: number, mode: PercentMode): { low: number; high: number } | null {
  const p = Number(percent);
  if (!Number.isFinite(p)) return null;
  if (mode === 'exact') {
    const product = p * tested;
    return isWhole(product) ? { low: Math.round(product), high: Math.round(product) } : null;
  }
  // Two places: the percent as hundredths (a two-place file only writes whole hundredths).
  const hundredths = p * 100;
  if (Math.abs(hundredths - Math.round(hundredths)) > 1e-6) return null;
  const target = Math.round(hundredths);
  if (tested === 0) return target === 0 ? { low: 0, high: 0 } : null;
  let low: number | null = null;
  let high: number | null = null;
  for (let k = 0; k <= tested; k++) {
    const cut = Math.floor((100 * k) / tested); // integer arithmetic: no float rounding at the edges
    const rounded = Math.floor((200 * k + tested) / (2 * tested)); // halves up
    if (cut === target || rounded === target) {
      if (low === null) low = k;
      high = k;
    }
  }
  return low === null || high === null ? null : { low, high };
}

interface Side {
  percent: string | null; // null when hidden
  tested: number | null;
}
interface Entry {
  school: { percent?: string | null; tested?: number | null };
  union: { percent?: string | null; tested?: number | null };
}

export function readAssessmentExtract(csvText: string): AssessmentRead {
  const table = parseCsv(csvText);
  const header = table[0] ?? [];
  if (header.length !== HEADER.length || header.some((h, i) => h.trim() !== HEADER[i])) {
    throw new Error(`Unexpected extract header: ${header.join(',')}`);
  }
  const years = new Set<string>();
  const names = new Map<string, string>();
  const entries = new Map<string, Map<string, Entry>>(); // schoolKey -> test -> entry

  for (let i = 1; i < table.length; i++) {
    const row = table[i] as string[];
    const where = `extract line ${i + 1}`;
    if (row.length !== HEADER.length) throw new Error(`${where}: expected ${HEADER.length} columns, found ${row.length}`);
    const [year, id, name, test, indicator, sv, uv] = row.map((c) => c.trim()) as [string, string, string, string, string, string, string];
    years.add(year);
    const subject = test.startsWith('English Language Arts ') ? 'ela' : test.startsWith('Math ') ? 'math' : null;
    if (subject === null) throw new Error(`${where}: test "${test}" is neither English Language Arts nor Math`);
    if (indicator !== TESTED && indicator !== PROF) throw new Error(`${where}: unknown indicator "${indicator}"`);
    const key = `${subject}|${id}`;
    names.set(key, name);
    let byTest = entries.get(key);
    if (!byTest) entries.set(key, (byTest = new Map()));
    let e = byTest.get(test);
    if (!e) byTest.set(test, (e = { school: {}, union: {} }));
    const label = `${name} (${id}), ${test}`;
    for (const [side, cell] of [[e.school, sv], [e.union, uv]] as const) {
      const n = readNumber(cell, `${where}, ${label}`);
      if (indicator === TESTED) {
        if (side.tested !== undefined) throw new Error(`${where}: ${label} has two "${TESTED}" rows`);
        side.tested = n;
      } else {
        if (side.percent !== undefined) throw new Error(`${where}: ${label} has two "${PROF}" rows`);
        side.percent = n === null ? null : cell;
      }
    }
  }
  if (years.size !== 1) throw new Error(`The extract must hold exactly one school year; found ${[...years].join(', ') || 'none'}`);
  const fileYear = Number([...years][0]);
  if (!Number.isInteger(fileYear)) throw new Error(`School year "${[...years][0]}" is not a number`);

  // Pass 1: the mode belongs to the whole file.
  let exact = true;
  for (const byTest of entries.values()) {
    for (const e of byTest.values()) {
      for (const s of [e.school, e.union]) {
        if (s.percent != null && s.tested != null && !isWhole(Number(s.percent) * s.tested)) exact = false;
      }
    }
  }
  const mode: PercentMode = exact ? 'exact' : 'two_places';

  // Pass 2: counts.
  let usable = true;
  const schools = new Map<string, { name: string; grades: Map<string, GoalCount>; union_grades: Map<string, GoalCount> }>();
  for (const [key, byTest] of entries) {
    const out = { name: names.get(key) as string, grades: new Map<string, GoalCount>(), union_grades: new Map<string, GoalCount>() };
    for (const [test, e] of byTest) {
      for (const [which, side, target] of [['school', e.school, out.grades], ['union', e.union, out.union_grades]] as const) {
        if (side.percent === undefined || side.tested === undefined) {
          throw new Error(`${out.name} (${key}), ${test}: the ${which} figure lacks its "${side.percent === undefined ? PROF : TESTED}" row`);
        }
        const s: Side = { percent: side.percent, tested: side.tested };
        if (s.percent === null || s.tested === null) {
          target.set(test, { low: null, high: null, tested: null });
          continue;
        }
        const b = countBounds(s.percent, s.tested, mode);
        if (b === null) {
          if (which === 'union') {
            throw new Error(`${out.name} (${key}), ${test}: union figure ${s.percent} matches no whole number of pupils out of ${s.tested}`);
          }
          usable = false;
          target.set(test, { low: null, high: null, tested: s.tested });
        } else {
          target.set(test, { low: b.low, high: b.high, tested: s.tested });
        }
      }
    }
    schools.set(key, out);
  }
  return { file_year: fileYear, exact, schools, school_figures_usable: usable };
}
