/**
 * Parses AOE's public "Teacher and Staff FTE Report" workbook (FY2020 to FY2026).
 *
 * Only the DATA1 tab is read: one row per school year, organization (a school,
 * a supervisory union's central office, a technical center), job function and
 * staff category, with FTE, salary and benefits. The other tabs are pivot
 * reports built on DATA1 (DATA2 and DATA3 add enrollment and ratios; they are
 * not read here).
 *
 * The layout is pinned: the header row must be exactly the twenty columns the
 * real file has, because a shifted column would put salary under the wrong
 * heading. A row that breaks a rule the file itself documents throws. Rows
 * that are merely odd (an "Invalid Code" category, a repeated line) are NOT
 * thrown on: they are what AOE published, and record.ts writes them down.
 *
 * Two columns are FTE. TOTFTE counts every line. StaffFTE excludes categories
 * 601, 602 and 605 (enterprise operations, community services, student
 * transportation), which AOE's Tab Descriptions call "not directly related to
 * regular education activities and/or inconsistent reporting from districts".
 * That sentence is written about DATA3, but the same rule holds on every
 * DATA1 row, so it is enforced here: StaffFTE equals TOTFTE except on those
 * three categories, where it is zero.
 */

import { readAllSheetRows, type Cell } from '../adm/xlsx.ts';

export const SHEET = 'DATA1';

export const HEADER = [
  'SY',
  'Fiscal Year',
  'SUID',
  'SUNameinTime',
  'SUName',
  'ORGID',
  'OrgNameinTime',
  'OrgName_Curr',
  'Subclass',
  'FCTCATNO',
  'FCTCAT',
  'Function',
  'STFCATNO',
  'STFCAT',
  'Staff Category',
  'TGrp',
  'TOTFTE',
  'StaffFTE',
  'SAL',
  'BEN',
] as const;

/** Categories whose FTE AOE leaves out of StaffFTE. */
export const EXCLUDED_FROM_STAFF_FTE: ReadonlySet<number> = new Set([601, 602, 605]);

export interface StaffLine {
  /** 1-based row in the sheet, so a reader can find it in Excel. */
  readonly source_row: number;
  readonly fiscal_year: number;
  readonly su_id: string;
  readonly su_name: string;
  readonly org_id: string;
  readonly org_name: string;
  readonly subclass: string;
  readonly function: string;
  readonly category_no: number;
  readonly category: string;
  readonly total_fte: number;
  readonly staff_fte: number;
  readonly salary: number;
  readonly benefits: number;
}

function text(row: Cell[], col: number, rowNo: number): string {
  const v = row[col];
  if (typeof v !== 'string' || v.trim() === '') {
    throw new Error(`${SHEET} row ${rowNo}: ${HEADER[col]} is not text (${JSON.stringify(v)})`);
  }
  return v.trim();
}

function whole(row: Cell[], col: number, rowNo: number): number {
  const v = row[col];
  if (typeof v !== 'number' || !Number.isInteger(v)) {
    throw new Error(`${SHEET} row ${rowNo}: ${HEADER[col]} is not a whole number (${JSON.stringify(v)})`);
  }
  return v;
}

function amount(row: Cell[], col: number, rowNo: number): number {
  const v = row[col];
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
    throw new Error(`${SHEET} row ${rowNo}: ${HEADER[col]} is not a non-negative number (${JSON.stringify(v)})`);
  }
  return v;
}

export function parseRows(rows: Cell[][]): StaffLine[] {
  const header = rows[0] ?? [];
  HEADER.forEach((name, i) => {
    if (header[i] !== name) {
      throw new Error(
        `${SHEET} header column ${i + 1} is ${JSON.stringify(header[i])}, expected ${JSON.stringify(name)}. ` +
          `The layout changed; the importer must be re-checked against the new file.`,
      );
    }
  });

  const out: StaffLine[] = [];
  rows.slice(1).forEach((row, i) => {
    const rowNo = i + 2;
    if (row.every((c) => c === null || c === '')) return;
    const fy = whole(row, 0, rowNo);
    const label = text(row, 1, rowNo);
    if (label !== `${fy - 1}-${fy}`) {
      throw new Error(`${SHEET} row ${rowNo}: Fiscal Year "${label}" does not match SY ${fy}`);
    }
    const category_no = whole(row, 12, rowNo);
    const total_fte = amount(row, 16, rowNo);
    const staff_fte = amount(row, 17, rowNo);
    if (staff_fte !== total_fte) {
      if (!EXCLUDED_FROM_STAFF_FTE.has(category_no) || staff_fte !== 0) {
        throw new Error(
          `${SHEET} row ${rowNo}: StaffFTE ${staff_fte} differs from TOTFTE ${total_fte} ` +
            `on category ${category_no}; only 601, 602 and 605 may, and then StaffFTE is 0`,
        );
      }
    }
    out.push({
      source_row: rowNo,
      fiscal_year: fy,
      su_id: text(row, 2, rowNo),
      su_name: text(row, 3, rowNo),
      org_id: text(row, 5, rowNo),
      org_name: text(row, 6, rowNo),
      subclass: text(row, 8, rowNo),
      function: text(row, 11, rowNo),
      category_no,
      category: text(row, 13, rowNo),
      total_fte,
      staff_fte,
      salary: amount(row, 18, rowNo),
      benefits: amount(row, 19, rowNo),
    });
  });
  if (out.length === 0) throw new Error(`${SHEET} has no data rows`);
  return out;
}

export async function parseWorkbook(path: string): Promise<StaffLine[]> {
  const sheets = await readAllSheetRows(path);
  const sheet = sheets.find((s) => s.name === SHEET);
  if (!sheet) {
    throw new Error(`No ${SHEET} tab in the workbook; found ${sheets.map((s) => s.name).join(', ')}`);
  }
  return parseRows(sheet.rows);
}
