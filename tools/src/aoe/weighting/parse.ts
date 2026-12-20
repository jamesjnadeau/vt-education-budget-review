/**
 * Parsers for the AOE weighting workbooks filed under intake/aoe-weighting/:
 * FY26 (Weighting FINAL summary), FY25 (the Task Force's district-level data),
 * FY27 (LTWADM by LEA) and the preliminary FY28 LTWADM calculator (ModelData).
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

/**
 * FY28 member row: the FY26 fields plus the K-5 count, the prior- and
 * current-year poverty and EL counts behind the two-year averages, the
 * small-school counts, and the town's area and population from the
 * calculator's lookup tables.
 */
export interface Fy28Row extends WeightingRow {
  readonly town_id: string;
  readonly grade_counts: { prek: number; k5: number; middle: number; secondary: number };
  readonly poverty_counts_by_year: { prior: number; current: number };
  readonly el_counts_by_year: { prior: number; current: number };
  readonly small_school_counts: { under_100: number; from_100_to_250: number };
  readonly town_area_sq_mi: number;
  readonly town_population: number;
  readonly ltwadm: number;
}

export interface Fy28District {
  readonly ltwadm: number;
  readonly area_sq_mi: number;
  readonly population: number;
  /** As the calculator prints it (column BU, one decimal). */
  readonly persons_per_square_mile: number;
}

export interface Fy28Weighting {
  /** The ModelData "Data as of" date (cell B3), YYYY-MM-DD. */
  data_as_of: string;
  /** The population header over the area table (e.g. "2025 census"). */
  population_basis: string;
  rows: Fy28Row[];
  districts: Record<string, Fy28District>;
  town_total_ltwadm: Record<string, number>;
  statewide_ltwadm: number;
}

export async function parseFy28(path: string): Promise<Fy28Weighting> {
  return parseFy28Sheet(await sheetNamed(path, "ModelData", "FY28 LTWADM calculator"));
}

/**
 * Parses the FY28 LTWADM calculator's ModelData sheet (exported so tests can
 * feed altered rows). The layout is the FY26 workbook's with a K-5 count and
 * weight inserted after pre-K, so every later column sits two to the right.
 * Columns AP-BC and BK-BU are lookup tables keyed by TORO code (district id +
 * town id), not aligned with the data rows, so they are joined by that key.
 */
export function parseFy28Sheet(sheet: Cell[][]): Fy28Weighting {
  const L = "FY28 LTWADM calculator";
  const headers: [number, number, string][] = [
    [5, 31, "District Members"],
    [5, 33, "District"],
    [6, 9, "Grade weights"],
    [6, 17, "FRL weights"],
    [6, 19, "EL weights"],
    [6, 21, "Sparsity weights"],
    [6, 27, "Small school weights"],
    [7, 8, "LT ADM"],
    [7, 17, "(2 Yr Avg)"],
    [7, 19, "(2 Yr Avg)"],
    [8, 9, "EEE/pK"],
    [8, 11, "Elem K-5"],
    [8, 13, "Middle, 6-8"],
    [8, 15, "Secondary, 9-12"],
    [8, 17, "Econ disadvan"],
    [8, 19, "ELL"],
    [9, 36, "Town"],
    [9, 48, "Prior Year"],
    [9, 49, "Current Year"],
    [9, 50, "2 Yr Avg"],
    [9, 52, "Prior Year"],
    [9, 53, "Current Year"],
    [9, 54, "2 Yr Avg"],
    [10, 8, "plus SPS"],
    [10, 9, "Count"],
    [10, 10, "Weight"],
    [10, 11, "Count"],
    [10, 12, "Weight"],
    [10, 13, "Count"],
    [10, 15, "Count"],
    [10, 17, "Count"],
    [10, 18, "Weight"],
    [10, 19, "Count"],
    [10, 20, "Weight"],
    [10, 27, "Count"],
    [10, 28, "Weight"],
    [10, 29, "Count"],
    [10, 30, "Weight"],
    [10, 32, "Weight ADM"],
    [10, 34, "Weight ADM"],
    [10, 36, "LTW ADM"],
    [10, 48, "FRL"],
    [10, 52, "ELL"],
    [12, 45, "TOROtown"],
    [13, 70, "District"],
    [13, 71, "District Pop"],
    [13, 72, "District"],
    [14, 68, "Area, mi2"],
    [14, 70, "Area, mi2"],
    [14, 72, "Sparsity"],
    [15, 65, "TOROtown"],
  ];
  for (const [r, c, want] of headers) expectCell(L, sheet, r, c, want);
  const population_basis = str(sheet[14]?.[69]);
  if (!/census/i.test(population_basis))
    throw new Error(`${L}: expected a census population header at row 15, column 70, found "${population_basis}"`);

  const asOf = sheet[2]?.[1] as unknown;
  if (!(asOf instanceof Date)) throw new Error(`${L}: expected the "Data as of" date at row 3, column 2`);
  const data_as_of = asOf.toISOString().slice(0, 10);

  // Lookup tables: TORO key -> row index.
  const keyed = (col: number): Map<string, number> => {
    const m = new Map<string, number>();
    for (const [i, r] of sheet.entries()) {
      if (i < 16) continue;
      const k = str(r[col]);
      if (k) m.set(k, i);
    }
    return m;
  };
  const twoYear = keyed(45);
  const areas = keyed(65);

  const rows: Fy28Row[] = [];
  const districts: Record<string, Fy28District> = {};
  const town_total_ltwadm: Record<string, number> = {};
  let statewide: number | null = null;

  for (const [i, r] of sheet.entries()) {
    if (i < 16) continue;
    const n = (c: number) => numAt(L, sheet, i, c);
    const town = str(r[0]);
    if (town === "Z999") {
      statewide = n(34);
      continue;
    }
    if (!ID.test(town)) continue;
    const district = str(r[2]);
    if (!ID.test(district)) throw new Error(`${L}: row for ${town} has district id "${district}"`);
    const key = str(r[4]);
    if (key !== `${district}${town}`) throw new Error(`${L}: row ${i + 1} has TORO "${key}", expected ${district}${town}`);
    const ai = areas.get(key);
    if (ai === undefined) throw new Error(`${L}: ${key} has no row in the area table (columns BK-BU)`);
    const a = (c: number) => numAt(L, sheet, ai, c);

    if (n(8) > 0) {
      if (n(12) !== 0) throw new Error(`${L}: ${key} has a K-5 weight of ${n(12)}; the statute gives K-5 none`);
      const ti = twoYear.get(key);
      if (ti === undefined) throw new Error(`${L}: ${key} has no row in the two-year table (columns AP-BC)`);
      const t = (c: number) => numAt(L, sheet, ti, c);
      rows.push({
        district_id: district,
        town_id: town,
        lt_adm: n(8),
        grade_weighted: { prek: n(10), middle: n(14), secondary: n(16) },
        grade_counts: { prek: n(9), k5: n(11), middle: n(13), secondary: n(15) },
        poverty_count: n(17),
        poverty_weighted: n(18),
        poverty_counts_by_year: { prior: t(48), current: t(49) },
        el_count: n(19),
        el_weighted: n(20),
        el_counts_by_year: { prior: t(52), current: t(53) },
        sparsity_weighted: n(22) + n(24) + n(26),
        small_school_counts: { under_100: n(27), from_100_to_250: n(29) },
        small_school_weighted: n(28) + n(30),
        town_area_sq_mi: a(68),
        town_population: a(69),
        ltwadm: n(32),
      });
    }
    if (town === district) {
      if (n(34) > 0) {
        districts[district] = {
          ltwadm: n(34),
          area_sq_mi: a(70),
          population: a(71),
          persons_per_square_mile: a(72),
        };
      }
      if (town.startsWith("T") && n(36) > 0) town_total_ltwadm[town] = n(36);
    }
  }
  if (statewide === null) throw new Error(`${L}: no Z999 statewide row`);
  return { data_as_of, population_basis, rows, districts, town_total_ltwadm, statewide_ltwadm: statewide };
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
