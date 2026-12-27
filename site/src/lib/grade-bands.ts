/**
 * A town's students by grade, for the town page: what each row says, or the one sentence that stands in
 * for the table. Counts are AOE's own cells; a hidden one keeps only the bound AOE's rules give it.
 */
import { ROWS, bound, count, type TownYear } from './residents.ts';

export interface GradeRow {
  readonly label: string;
  /** The count, or for a hidden one its bound: "1 to 10 students". */
  readonly students: string;
  readonly hidden: boolean;
  /** Null on every row when any count is hidden: the shares need the whole total. */
  readonly share: string | null;
}

export type GradeBands =
  | { readonly kind: 'table'; readonly rows: readonly GradeRow[]; readonly notes: readonly string[] }
  | { readonly kind: 'sentence'; readonly text: string };

/** Preschool and the three K-12 groups; the other rows of `ROWS` are not grades. */
const GRADE_ROWS = ROWS.slice(0, 4);

/**
 * `source` is the kind of State count the year uses (`journey.studentsSource.kind`). Null when the town has no
 * students counted, which the page already says.
 */
export function gradeBands(source: 'town_file' | 'resident_district_report' | null, town: TownYear | undefined, name: string): GradeBands | null {
  if (source === 'resident_district_report') {
    return { kind: 'sentence', text: 'The State’s report for this year does not count kindergarten to grade 5, grades 6 to 8, and grades 9 to 12 separately.' };
  }
  if (source === null || town === undefined || town.row === 'not_applicable') return null;
  const cells = GRADE_ROWS.map((r) => ({ label: r.label, cell: r.pick(town) }));
  if (cells.slice(1).every((c) => !('value' in c.cell))) {
    return { kind: 'sentence', text: `The State hides ${name}’s counts for kindergarten to grade 12, to protect students’ privacy. So we cannot show its students by grade.` };
  }

  const values = cells.flatMap((c) => ('value' in c.cell ? [c.cell.value] : []));
  const whole = values.length === cells.length ? values.reduce((a, b) => a + b, 0) : null;
  const percent = (n: number): number => Math.round((n / (whole as number)) * 100);
  const share = (n: number): string => (n > 0 && percent(n) === 0 ? 'under 1%' : `${percent(n)}%`);
  const rows = cells.map(({ label, cell }): GradeRow => {
    if ('value' in cell) return { label, students: count(cell.value), hidden: false, share: whole ? share(cell.value) : null };
    return { label, students: (cell.status === 'suppressed' && bound(cell)) || '', hidden: true, share: null };
  });

  const notes: string[] = [];
  if (whole === null) {
    notes.push('Hidden means the State did not give us that number, to protect students’ privacy. It hides any group of fewer than 11 students, and some bigger ones so nobody can work out a hidden count by subtracting.');
  } else if (values.reduce((a, n) => a + percent(n), 0) !== 100) {
    notes.push('The shares are rounded, so they do not add up to exactly 100%.');
  }
  if (values.some((n) => count(n).includes('.'))) {
    notes.push('A student who was enrolled for part of the year counts as part of one, which is why some numbers have decimals.');
  }
  return { kind: 'table', rows, notes };
}
