/**
 * Pure: rows of any of the three state test-result layouts in, extract rows out.
 * Used only by tools/src/cli/assessment-extract.ts; never by build:data or a test
 * on the full state files (they are 98 MB and 645,000 rows).
 */

export const EXTRACT_HEADER = ['school_year', 'school_id', 'school_name', 'test', 'indicator', 'school_value', 'union_value'] as const;
export const EXTRACTOR_VERSION = 1;

interface Layout {
  readonly name: string;
  /** Source column names, in the order of EXTRACT_HEADER, then the assessment label. */
  readonly columns: readonly [string, string, string, string, string, string, string, string];
}

const LAYOUTS: readonly Layout[] = [
  { name: '2026 CSV', columns: ['SchoolYear', 'School Identifier', 'Organization Name', 'Test Name', 'Indicator Label', 'School Value', 'Supervisory Union Value', 'Assessment Label'] },
  { name: '2023-2024 xlsx', columns: ['SchoolYear', 'SchoolIdentifier', 'OrgName', 'TestName', 'IndicatorLabel', 'SchoolValue', 'SupervisoryUnionValue', 'AssessLabel'] },
  { name: '2025 CSV', columns: ['SchoolYear', 'SchoolIdentifier', 'OrgName', 'TestName', 'IndicatorLabel', 'Value_W', 'Value_W_SUSD', 'AssessLabel'] },
];

const INDICATORS = new Set(['Total Proficient and Above', 'Number of Students Tested']);
const SCHOOL_ID = /^P[SI]\d+$/;

type Cell = string | number | null;

const text = (c: Cell | undefined): string => (c === null || c === undefined ? '' : String(c));

/** `rows[0]` is the header. Returns the extract's lines, header first. */
export function extractRows(rows: readonly (readonly Cell[])[]): string[][] {
  const header = rows[0];
  if (!header) throw new Error('The state file is empty: no header row.');
  const names = header.map((h) => text(h));
  const layout = LAYOUTS.find((l) => l.columns.every((c) => names.includes(c)));
  if (!layout) {
    throw new Error(
      `Unknown header in the state test file: ${names.join(', ')}. Accepted layouts: ` +
        LAYOUTS.map((l) => `${l.name} (${l.columns.join(', ')})`).join('; '),
    );
  }
  const at = layout.columns.map((c) => names.indexOf(c));
  const [iYear, iId, iName, iTest, iInd, iSchool, iUnion, iLabel] = at as [number, number, number, number, number, number, number, number];

  const kept: string[][] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r] as readonly Cell[];
    if (text(row[iLabel]) !== 'All Students') continue;
    const test = text(row[iTest]);
    if (!test.startsWith('English Language Arts ') && !test.startsWith('Math ')) continue;
    const indicator = text(row[iInd]);
    if (!INDICATORS.has(indicator)) continue;
    const id = text(row[iId]);
    if (!SCHOOL_ID.test(id)) continue;
    kept.push([text(row[iYear]), id, text(row[iName]), test, indicator, text(row[iSchool]), text(row[iUnion])]);
  }
  const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
  kept.sort((a, b) => cmp(a[1] as string, b[1] as string) || cmp(a[3] as string, b[3] as string) || cmp(a[4] as string, b[4] as string));
  return [[...EXTRACT_HEADER], ...kept];
}

/** CSV text, one "\n"-ended line per row; a field is quoted only when it holds a comma or a quote. */
export function toCsvText(rows: readonly (readonly string[])[]): string {
  const field = (f: string): string => (/[",]/.test(f) ? `"${f.replace(/"/g, '""')}"` : f);
  return rows.map((r) => r.map(field).join(',') + '\n').join('');
}

export interface AssessmentSource {
  readonly file_year: number;
  readonly source_url: string;
  readonly document_page: string;
  readonly retrieved_date: string;
  readonly retrieved_by: string;
  readonly download: { readonly name: string; readonly bytes: number; readonly sha256: string };
  readonly inner: { readonly name: string; readonly sha256: string } | null;
  readonly extract: { readonly file: string; readonly rows: number; readonly sha256: string };
  readonly extractor_version: number;
}
