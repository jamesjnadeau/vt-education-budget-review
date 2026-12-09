/**
 * Strict read of the AOE chronic absence file for the group comparison page.
 *
 * Only `All students` rows are read (the `GroupType` spelling varies, so it is
 * ignored). A count is a whole number of 0 or 12 or more, or the marker `***`.
 * A count from 1 to 11, or any other marker, means the state changed how it
 * hides small numbers, so the read stops. If either count of a row is hidden,
 * both are returned as null: the hidden one is never worked back out from
 * `ChronicallyAbsentPercent`, which is never read.
 */

import { parseCsv } from '../small-sparse/enrollment.ts';

export interface AbsenceCounts {
  readonly absent: number | null; // both null when withheld
  readonly not_absent: number | null;
}

export interface ChronicRead {
  readonly schools: ReadonlyMap<string, AbsenceCounts & { readonly su: string; readonly name: string }>; // `${schoolId}|${fileYear}`
  readonly unions: ReadonlyMap<string, AbsenceCounts>; // `${SU id}|${fileYear}`
  readonly years: readonly number[]; // file years with all-students rows, ascending
  readonly one_sided_rows: number; // all-students rows with one count published and one hidden
}

const COLUMNS = [
  'SchoolYear',
  'ADMINORGID',
  'OrganizationIdentifier',
  'OrganizationName',
  'OrganizationType',
  'GroupDescription',
  'ChronicallyAbsentCount',
  'NotChronicallyAbsentCount',
] as const;

const HIDDEN = '***';

function readCount(cell: string, where: string, column: string): number | null {
  const t = cell.trim();
  if (t === HIDDEN) return null;
  if (!/^\d+$/.test(t)) {
    throw new Error(
      `chronic absence file: ${where}: ${column} is ${JSON.stringify(cell)}, not a whole-number count or "***". The file's pattern for hidden counts has changed.`,
    );
  }
  const n = Number(t);
  if (n >= 1 && n <= 11) {
    throw new Error(
      `chronic absence file: ${where}: ${column} is ${n}, a published count from 1 to 11. The file's pattern for hidden counts has changed.`,
    );
  }
  return n;
}

export function readChronicAbsence(csvText: string): ChronicRead {
  const text = csvText.charCodeAt(0) === 0xfeff ? csvText.slice(1) : csvText;
  const rows = parseCsv(text);
  const header = rows[0];
  if (!header) throw new Error('chronic absence file: empty');
  const col = new Map(header.map((h, i) => [h.trim(), i]));
  for (const c of COLUMNS) {
    if (!col.has(c)) throw new Error(`chronic absence file: missing column ${c}`);
  }
  const at = (name: (typeof COLUMNS)[number]) => col.get(name) as number;

  const schools = new Map<string, AbsenceCounts & { su: string; name: string }>();
  const unions = new Map<string, AbsenceCounts>();
  const years = new Set<number>();
  let one_sided_rows = 0;

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i] as string[];
    const where = `line ${i + 1}`;
    if (r.length < header.length) {
      throw new Error(`chronic absence file: ${where}: short row (${r.length} of ${header.length} columns)`);
    }
    if ((r[at('GroupDescription')] as string).trim() !== 'All students') continue;
    const type = (r[at('OrganizationType')] as string).trim();
    if (type === 'State') continue;
    if (type !== 'School' && type !== 'Authorizing District' && type !== 'LEA') {
      throw new Error(`chronic absence file: ${where}: unknown OrganizationType ${JSON.stringify(type)}`);
    }
    const yearCell = (r[at('SchoolYear')] as string).trim();
    if (!/^\d{4}$/.test(yearCell)) {
      throw new Error(`chronic absence file: ${where}: bad year ${JSON.stringify(yearCell)}`);
    }
    const year = Number(yearCell);
    const id = (r[at('OrganizationIdentifier')] as string).trim();
    if (!id) throw new Error(`chronic absence file: ${where}: empty OrganizationIdentifier`);
    const key = `${id}|${year}`;

    let absent = readCount(r[at('ChronicallyAbsentCount')] as string, `${where} (${key})`, 'ChronicallyAbsentCount');
    let not_absent = readCount(
      r[at('NotChronicallyAbsentCount')] as string,
      `${where} (${key})`,
      'NotChronicallyAbsentCount',
    );
    if ((absent === null) !== (not_absent === null)) one_sided_rows++;
    if (absent === null || not_absent === null) {
      absent = null;
      not_absent = null;
    }

    const target = type === 'School' ? schools : unions;
    if (target.has(key)) {
      throw new Error(`chronic absence file: ${where}: a second all-students row for ${key}`);
    }
    if (type === 'School') {
      schools.set(key, {
        absent,
        not_absent,
        su: (r[at('ADMINORGID')] as string).trim(),
        name: (r[at('OrganizationName')] as string).trim(),
      });
    } else {
      unions.set(key, { absent, not_absent });
    }
    years.add(year);
  }

  return { schools, unions, years: [...years].sort((a, b) => a - b), one_sided_rows };
}
