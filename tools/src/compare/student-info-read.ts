/**
 * Strict read of the AOE student information file for the group comparison page.
 *
 * Two measures are read: `attendance` (group `Student Information`, label
 * `Attendance Rate`) and `graduation` (group `Graduation Rate`, label `Four-year`
 * or `4-year Graduation Rate`; the `Dropout Rate` group also has a `Four-year`
 * label and is not read). Only `PS` and `PI` rows are schools. A school's value
 * is `SchoolPercentage`: a number, `***` (withheld), or `null`/empty (not
 * published). A union's value is the `SupervisoryUnionPercentage` on its schools'
 * rows. Anything unexpected stops the read: a hidden number is never rebuilt.
 */

import { parseCsv } from '../small-sparse/enrollment.ts';
import type { UnionMeasure } from './types.ts';

export interface RateValue {
  readonly state: 'value' | 'withheld' | 'not_published';
  readonly value: number | null;
}

export interface StudentInfoRead {
  readonly schools: ReadonlyMap<string, RateValue & { readonly su: string; readonly name: string }>; // `${measure}|${schoolId}|${fileYear}`
  readonly unions: ReadonlyMap<string, RateValue>; // `${measure}|${SU id}|${fileYear}`
  readonly years: Readonly<Record<UnionMeasure, readonly number[]>>; // years with at least one union value
}

const COLUMNS = [
  'SchoolYear',
  'SupervisoryUnionIdentifier',
  'OrganizationIdentifier',
  'OrganizationName',
  'StudentInformationGroup',
  'StudentInformationLabel',
  'SchoolPercentage',
  'SupervisoryUnionPercentage',
] as const;

const OLD_GRAD = 'Four-year';
const NEW_GRAD = '4-year Graduation Rate';
const FIRST_YEAR_WITHOUT_UNION_ID = 2004;
const LAST_YEAR_WITHOUT_UNION_ID = 2006;
const NUMBER = /^\d+(\.\d+)?$/;

function measureOf(group: string, label: string): { measure: UnionMeasure; label: string } | null {
  if (group === 'Student Information' && label === 'Attendance Rate') return { measure: 'attendance', label };
  if (group === 'Graduation Rate' && (label === OLD_GRAD || label === NEW_GRAD)) return { measure: 'graduation', label };
  return null;
}

function readSchoolValue(cell: string, where: string): RateValue {
  const t = cell.trim();
  if (t === '***') return { state: 'withheld', value: null };
  if (t === '' || t === 'null') return { state: 'not_published', value: null };
  if (!NUMBER.test(t)) {
    throw new Error(`student information file: ${where}: SchoolPercentage is ${JSON.stringify(cell)}, not a number, "***", "null" or empty`);
  }
  return { state: 'value', value: Number(t) };
}

function readUnionValue(cell: string, where: string): number | null {
  const t = cell.trim();
  if (t === '' || t === 'null') return null;
  if (!NUMBER.test(t)) {
    throw new Error(`student information file: ${where}: SupervisoryUnionPercentage is ${JSON.stringify(cell)}, not a number, "null" or empty`);
  }
  return Number(t);
}

export function readStudentInfo(csvText: string): StudentInfoRead {
  const text = csvText.charCodeAt(0) === 0xfeff ? csvText.slice(1) : csvText;
  const rows = parseCsv(text);
  const header = rows[0];
  if (!header) throw new Error('student information file: empty');
  const col = new Map(header.map((h, i) => [h.trim(), i]));
  for (const c of COLUMNS) {
    if (!col.has(c)) throw new Error(`student information file: missing column ${c}`);
  }
  const at = (name: (typeof COLUMNS)[number]) => col.get(name) as number;

  const schools = new Map<string, RateValue & { su: string; name: string }>();
  const schoolUnionPct = new Map<string, number | null>(); // for the duplicate check
  const gradLabels = new Map<string, string>(); // `${schoolId}|${year}` -> label seen
  const unions = new Map<string, RateValue>();
  const years: Record<UnionMeasure, Set<number>> = { attendance: new Set(), graduation: new Set() };

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i] as string[];
    const where = `line ${i + 1}`;
    if (r.length < header.length) {
      throw new Error(`student information file: ${where}: short row (${r.length} of ${header.length} columns)`);
    }
    const m = measureOf(
      (r[at('StudentInformationGroup')] as string).trim(),
      (r[at('StudentInformationLabel')] as string).trim(),
    );
    if (!m) continue;
    const id = (r[at('OrganizationIdentifier')] as string).trim();
    if (!id.startsWith('PS') && !id.startsWith('PI')) continue;

    const yearCell = (r[at('SchoolYear')] as string).trim();
    if (!/^\d{4}$/.test(yearCell)) throw new Error(`student information file: ${where}: bad year ${JSON.stringify(yearCell)}`);
    const year = Number(yearCell);
    const su = (r[at('SupervisoryUnionIdentifier')] as string).trim();
    const name = (r[at('OrganizationName')] as string).trim();
    const key = `${m.measure}|${id}|${year}`;
    const ctx = `${where} (${key})`;

    if (m.measure === 'graduation') {
      const gk = `${id}|${year}`;
      const seen = gradLabels.get(gk);
      if (seen !== undefined && seen !== m.label) {
        throw new Error(
          `student information file: ${ctx}: school has both graduation labels (${JSON.stringify(seen)} and ${JSON.stringify(m.label)}) in one year. The file's labels have changed.`,
        );
      }
      gradLabels.set(gk, m.label);
    }

    const school = readSchoolValue(r[at('SchoolPercentage')] as string, ctx);
    const unionValue = readUnionValue(r[at('SupervisoryUnionPercentage')] as string, ctx);

    const prior = schools.get(key);
    if (prior) {
      if (prior.state !== school.state || prior.value !== school.value || prior.su !== su || schoolUnionPct.get(key) !== unionValue) {
        throw new Error(`student information file: ${ctx}: two rows for this school and year disagree`);
      }
      continue;
    }
    schools.set(key, { ...school, su, name });
    schoolUnionPct.set(key, unionValue);

    // Rows for school years 2004-2006 (end years, as the file labels them) carry no union id.
    // Their union percent cannot be tied to a union (and is never matched by name), so it is
    // left out; the school row is still kept. In any later year a missing id means the file's
    // pattern has changed, so the read stops.
    const noUnionId = su === '' || su === 'null';
    if (unionValue !== null && noUnionId && year > LAST_YEAR_WITHOUT_UNION_ID) {
      throw new Error(
        `student information file: ${ctx}: a union percent but no union id in ${year}. Only ${FIRST_YEAR_WITHOUT_UNION_ID}-${LAST_YEAR_WITHOUT_UNION_ID} rows lack one, so the file's pattern has changed.`,
      );
    }
    if (unionValue !== null && !noUnionId) {
      const uk = `${m.measure}|${su}|${year}`;
      const existing = unions.get(uk);
      if (existing && existing.value !== unionValue) {
        throw new Error(
          `student information file: ${ctx}: union ${su} has two different percents in ${year} (${existing.value} and ${unionValue})`,
        );
      }
      unions.set(uk, { state: 'value', value: unionValue });
      years[m.measure].add(year);
    }
  }

  const sorted = (s: Set<number>) => [...s].sort((a, b) => a - b);
  return { schools, unions, years: { attendance: sorted(years.attendance), graduation: sorted(years.graduation) } };
}
