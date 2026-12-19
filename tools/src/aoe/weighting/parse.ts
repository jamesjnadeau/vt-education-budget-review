/**
 * Parsers for the three AOE weighting workbooks filed under
 * intake/aoe-weighting/: FY26 (Weighting FINAL summary), FY25 (the Task Force's
 * district-level data) and FY27 (LTWADM by LEA).
 *
 * Pure functions: a path in, typed rows out. Each one checks the header cells
 * it relies on and throws if they moved, because a shifted column would put
 * one weight's numbers under another's name without any error.
 *
 * FY26 row kinds (column 0 town id, column 2 district id, column 8 LT ADM):
 *   - member row: counts present. A town inside a union (`T159` in `U014`), or
 *     a town that is its own district (`T005` in `T005`). Column 30 holds the
 *     town's weighted count inside that district.
 *   - town district's own row also carries column 32 (district total) and
 *     column 34 (the town's total across all its districts).
 *   - `TxxxTxxx` with zero counts, for a town that is not itself a district:
 *     only column 34, the town's total across the districts it belongs to.
 *   - `UxxxUxxx`: only column 32, the union district's total.
 * Only member rows become WeightingRows.
 */

import { readAllSheetRows, type Cell } from "../adm/xlsx.ts";

export interface WeightingRow {
  /** 'U014', 'T005'. */
  readonly district_id: string;
  /** Member town for FY26 rows. */
  readonly town_id: string | null;
  readonly lt_adm: number;
  /** Published weighted amounts; preK can be negative. */
  readonly grade_weighted: { prek: number; middle: number; secondary: number };
  /** FY26 only: the long-term grade counts the weighted amounts are built on (columns 9, 11, 13). */
  readonly grade_counts?: { prek: number; middle: number; secondary: number };
  readonly poverty_count: number;
  readonly poverty_weighted: number | null;
  readonly el_count: number;
  readonly el_weighted: number | null;
  readonly sparsity_weighted: number;
  readonly small_school_weighted: number;
  /** Member-row LTW ADM (FY26 column 30). */
  readonly ltwadm: number | null;
}

export interface Fy26Weighting {
  rows: WeightingRow[];
  district_ltwadm: Record<string, number>;
  town_total_ltwadm: Record<string, number>;
  statewide_ltwadm: number;
}

/**
 * FY25 carries only district-level counts: no weighted amounts, no sparsity or
 * small-school figures, no LTWADM. Those fields are absent from the type
 * rather than zero-filled, so nothing can mistake "not published" for 0.
 */
export interface Fy25Row {
  readonly district_id: string;
  readonly lt_adm: number;
  /** Economically disadvantaged: EEE + PreK + K-Adult counts. */
  readonly poverty_count: number;
  /** English learners: EEE + PreK + K-Adult counts. */
  readonly el_count: number;
}

export interface Fy25Weighting {
  rows: Fy25Row[];
  ed_spending: Record<string, number>;
}

/** Any figure column can read "Suppressed" (student data <= 11); that maps to 'suppressed'. */
export interface Fy27Row {
  district_id: string;
  two_year_adm: number | "suppressed";
  grade: number | "suppressed";
  poverty_plus_el: number | "suppressed";
  sparsity: number | "suppressed";
  small_school: number | "suppressed";
  ltwadm: number | "suppressed";
}

/**
 * A numeric cell, or 0 when the cell is blank (null/undefined). Text in a
 * number column means the layout moved, so it throws rather than reading as 0.
 */
function numAt(label: string, rows: Cell[][], r: number, c: number): number {
  const v = rows[r]?.[c];
  if (v === null || v === undefined) return 0;
  if (typeof v === "number") return v;
  throw new Error(
    `${label}: expected a number at row ${r + 1}, column ${c + 1}, found ${JSON.stringify(v)}`,
  );
}
const str = (v: Cell | undefined): string =>
  typeof v === "string" ? v.trim() : "";

function expectCell(
  label: string,
  rows: Cell[][],
  r: number,
  c: number,
  want: string,
): void {
  const got = str(rows[r]?.[c]);
  if (got !== want) {
    throw new Error(
      `${label}: expected "${want}" at row ${r + 1}, column ${c + 1}, found "${got}"`,
    );
  }
}

async function sheetNamed(
  path: string,
  name: string,
  label: string,
): Promise<Cell[][]> {
  const sheet = (await readAllSheetRows(path)).find((s) => s.name === name);
  if (!sheet) throw new Error(`${label}: no sheet named "${name}" in ${path}`);
  return sheet.rows;
}

const ID = /^[TU]\d{3}[A-Z]?$/;

export async function parseFy26(path: string): Promise<Fy26Weighting> {
  return parseFy26Sheet(
    await sheetNamed(path, "FY26 Final v02", "FY26 weighting"),
  );
}

/** Parses already-read FY26 sheet rows (exported so tests can feed altered rows). */
export function parseFy26Sheet(sheet: Cell[][]): Fy26Weighting {
  const L = "FY26 weighting";

  // Header rows 7-11 (1-based): the labels the column indexes below depend on.
  const headers: [number, number, string][] = [
    [6, 9, "Grade weights"],
    [6, 15, "FRL weights"],
    [6, 17, "EL weights"],
    [6, 19, "Sparsity weights"],
    [6, 25, "Small school weights"],
    [7, 8, "LT ADM"],
    [8, 9, "EEE/pK"],
    [8, 11, "Middle, 6-8"],
    [8, 13, "Secondary, 9-12"],
    [8, 15, "Econ disadvan"],
    [8, 17, "ELL"],
    [10, 8, "plus SPS"],
    [10, 9, "Count"],
    [10, 10, "Weight"],
    [10, 11, "Count"],
    [10, 13, "Count"],
    [10, 15, "Count"],
    [10, 16, "Weight"],
    [10, 17, "Count"],
    [10, 18, "Weight"],
    [10, 29, "Weight"],
    [10, 30, "Weight ADM"],
    [10, 31, "Weight"],
    [10, 32, "Weight ADM"],
    [10, 34, "LTW ADM"],
  ];
  for (const [r, c, want] of headers) expectCell(L, sheet, r, c, want);
  expectCell(L, sheet, 5, 29, "District Members");
  expectCell(L, sheet, 5, 31, "District");
  expectCell(L, sheet, 9, 34, "Town");

  const rows: WeightingRow[] = [];
  const district_ltwadm: Record<string, number> = {};
  const town_total_ltwadm: Record<string, number> = {};
  let statewide: number | null = null;

  for (const [i, r] of sheet.entries()) {
    const n = (c: number) => numAt(L, sheet, i, c);
    const town = str(r[0]);
    if (town === "Z999") {
      statewide = n(32);
      continue;
    }
    if (!ID.test(town)) continue;
    const district = str(r[2]);
    if (!ID.test(district))
      throw new Error(`${L}: row for ${town} has district id "${district}"`);

    const isMember = n(8) > 0;
    if (isMember) {
      rows.push({
        district_id: district,
        town_id: town,
        lt_adm: n(8),
        grade_weighted: {
          prek: n(10),
          middle: n(12),
          secondary: n(14),
        },
        grade_counts: {
          prek: n(9),
          middle: n(11),
          secondary: n(13),
        },
        poverty_count: n(15),
        poverty_weighted: n(16),
        el_count: n(17),
        el_weighted: n(18),
        sparsity_weighted: n(20) + n(22) + n(24),
        small_school_weighted: n(26) + n(28),
        ltwadm: n(30),
      });
    }
    if (town === district) {
      // A district's own row. District total is col 32; a T-town's total is col 34.
      if (n(32) > 0) district_ltwadm[district] = n(32);
      if (town.startsWith("T") && n(34) > 0) town_total_ltwadm[town] = n(34);
    }
  }
  if (statewide === null) throw new Error(`${L}: no Z999 statewide row`);
  return {
    rows,
    district_ltwadm,
    town_total_ltwadm,
    statewide_ltwadm: statewide,
  };
}

export async function parseFy25(path: string): Promise<Fy25Weighting> {
  return parseFy25Sheet(await sheetNamed(path, "Sheet1", "FY25 weighting"));
}

/** Parses already-read FY25 sheet rows (exported so tests can feed altered rows). */
export function parseFy25Sheet(sheet: Cell[][]): Fy25Weighting {
  const L = "FY25 weighting";
  const header = (sheet[0] ?? []).map((c) => str(c));
  const col = (name: string): number => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`${L}: missing column "${name}"`);
    return i;
  };
  const cId = col("District ID");
  const cLt = col("Total LTADM");
  const cPov = [
    "Econ. Disadv. count EEE",
    "Econ. Disadv. count PreK",
    "Econ. Disadv. Count K-Adult",
  ].map(col);
  const cEl = ["EL count EEE", "EL count PreK", "EL Count K-Adult"].map(col);
  const cSpend = col("FY25 Ed Spend");

  const rows: Fy25Row[] = [];
  const ed_spending: Record<string, number> = {};
  for (const [i, r] of sheet.entries()) {
    if (i === 0) continue;
    const n = (c: number) => numAt(L, sheet, i, c);
    const id = str(r[cId]);
    if (!ID.test(id)) continue;
    if (id in ed_spending) throw new Error(`${L}: duplicate district ${id}`);
    rows.push({
      district_id: id,
      lt_adm: n(cLt),
      poverty_count: cPov.reduce((a, c) => a + n(c), 0),
      el_count: cEl.reduce((a, c) => a + n(c), 0),
    });
    ed_spending[id] = n(cSpend);
  }
  return { rows, ed_spending };
}

export async function parseFy27(path: string): Promise<Fy27Row[]> {
  const L = "FY27 LTWADM";
  const sheet = await sheetNamed(path, "FY27 LTWADM", L);
  const want: [number, string][] = [
    [1, "SU/SD"],
    [3, "LEA"],
    [5, "2 Year Average ADM"],
    [6, "Grade Levels"],
    [7, "Economically Disadvantaged + English Language Learners"],
    [8, "Sparsity"],
    [9, "Small Schools"],
    [10, "LTWADM (Long-Term Weighted ADM)"],
  ];
  for (const [c, text] of want) expectCell(L, sheet, 3, c, text);

  const maybe = (v: Cell | undefined, id: string): number | "suppressed" => {
    if (typeof v === "number") return v;
    if (typeof v === "string" && v.trim().toLowerCase() === "suppressed")
      return "suppressed";
    throw new Error(`${L}: ${id} has a non-numeric cell ${JSON.stringify(v)}`);
  };

  const out: Fy27Row[] = [];
  for (const r of sheet.slice(4)) {
    const id = str(r[3]);
    if (!id) continue;
    if (!ID.test(id)) throw new Error(`${L}: unexpected LEA id "${id}"`);
    out.push({
      district_id: id,
      two_year_adm: maybe(r[5], id),
      grade: maybe(r[6], id),
      poverty_plus_el: maybe(r[7], id),
      sparsity: maybe(r[8], id),
      small_school: maybe(r[9], id),
      ltwadm: maybe(r[10], id),
    });
  }
  return out;
}
