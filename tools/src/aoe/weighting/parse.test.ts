import { describe, expect, it } from "vitest";
import { readAllSheetRows } from "../adm/xlsx.ts";
import {
  parseFy25,
  parseFy25Sheet,
  parseFy26,
  parseFy26Sheet,
  parseFy27,
} from "./parse.ts";

const FY26 = "intake/aoe-weighting/fy2026/FY26 Weighting FINAL summary.xlsx";
const FY25 = "intake/aoe-weighting/fy2025/F.17.-F.18.-District-Level-Data.xlsx";
const FY27 = "intake/aoe-weighting/fy2027/FY27 LTWADM.xlsx";

const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

describe("parseFy26", () => {
  it("reads 122 districts summing to the AOE statewide figure", async () => {
    const d = await parseFy26(FY26);
    expect(Object.keys(d.district_ltwadm)).toHaveLength(122);
    expect(sum(Object.values(d.district_ltwadm))).toBeCloseTo(142564.12, 2);
    expect(d.statewide_ltwadm).toBeCloseTo(142564.12, 2);
    expect(sum(d.rows.map((r) => r.poverty_count))).toBeCloseTo(36734.17, 2);
    expect(sum(d.rows.map((r) => r.el_count))).toBeCloseTo(1943.3, 2);
    expect(d.district_ltwadm.U014).toBe(2935.85);
    expect(d.town_total_ltwadm.T159).toBeCloseTo(822.82, 2); // Pownal
    expect(
      d.rows.find((r) => r.district_id === "U014" && r.town_id === "T159")!
        .ltwadm,
    ).toBeCloseTo(363.45, 2);
  });

  it("makes a town district's own row a member of itself, with all three totals", async () => {
    const d = await parseFy26(FY26);
    const own = d.rows.filter((r) => r.district_id === "T005");
    expect(own).toHaveLength(1);
    expect(own[0]!.town_id).toBe("T005");
    expect(own[0]!.ltwadm).toBeGreaterThan(0);
    expect(d.district_ltwadm.T005).toBeGreaterThan(0);
    expect(d.town_total_ltwadm.T005).toBeGreaterThan(0);
  });

  it("makes no member row for zero-count blend rows or union rows", async () => {
    const d = await parseFy26(FY26);
    expect(d.rows.every((r) => r.lt_adm > 0)).toBe(true);
    expect(d.rows.some((r) => r.town_id?.startsWith("U"))).toBe(false);
    // Bennington ID: the town (T015) is a member of districts, not a district.
    expect(d.rows.some((r) => r.district_id === "T015")).toBe(false);
    expect(d.town_total_ltwadm.T015).toBeGreaterThan(0);
  });

  it("sums a town's member rows to its town total", async () => {
    const d = await parseFy26(FY26);
    const byTown: Record<string, number> = {};
    for (const r of d.rows)
      byTown[r.town_id!] = (byTown[r.town_id!] ?? 0) + r.ltwadm!;
    for (const [t, total] of Object.entries(d.town_total_ltwadm)) {
      expect(byTown[t] ?? 0, t).toBeCloseTo(total, 2);
    }
  });

  it("reads grade, sparsity and small-school weighted columns", async () => {
    const d = await parseFy26(FY26);
    expect(sum(d.rows.map((r) => r.grade_weighted.prek))).toBeCloseTo(
      -4172.65,
      2,
    );
    expect(sum(d.rows.map((r) => r.grade_weighted.middle))).toBeCloseTo(
      6228.31,
      2,
    );
    expect(sum(d.rows.map((r) => r.grade_weighted.secondary))).toBeCloseTo(
      9547.7,
      2,
    );
    expect(sum(d.rows.map((r) => r.poverty_weighted!))).toBeCloseTo(
      37836.28,
      2,
    );
    expect(sum(d.rows.map((r) => r.el_weighted!))).toBeCloseTo(4838.82, 2);
    expect(sum(d.rows.map((r) => r.sparsity_weighted))).toBeCloseTo(
      1370.14 + 1949.08 + 1174.34,
      2,
    );
    expect(sum(d.rows.map((r) => r.small_school_weighted))).toBeCloseTo(
      713.84 + 617.99999,
      2,
    );
  });

  it("reads the grade Count columns: T031 in U061 has prek 67.73, middle 98.55, secondary 144.76", async () => {
    const d = await parseFy26(FY26);
    const r = d.rows.find((x) => x.town_id === "T031" && x.district_id === "U061")!;
    expect(r.grade_counts).toEqual({ prek: 67.73, middle: 98.55, secondary: 144.76 });
  });

  it("every FY26 member row's count times its FY2026 weight equals its weighted figure within 0.02 (301 rows)", async () => {
    const d = await parseFy26(FY26);
    expect(d.rows).toHaveLength(301);
    const W = { prek: -0.54, middle: 0.36, secondary: 0.39 } as const;
    for (const r of d.rows) {
      for (const band of ["prek", "middle", "secondary"] as const) {
        const c = r.grade_counts![band];
        expect(c, `${r.town_id} in ${r.district_id} ${band}`).toBeGreaterThanOrEqual(0);
        expect(
          Math.abs(c * W[band] - r.grade_weighted[band]),
          `${r.town_id} in ${r.district_id} ${band}`,
        ).toBeLessThanOrEqual(0.02);
      }
    }
  });

  it("throws on an unrecognized layout", async () => {
    await expect(parseFy26(FY27)).rejects.toThrow();
  });
});

describe("parseFy25", () => {
  it("reads 122 districts matching AOE testimony", async () => {
    const d = await parseFy25(FY25);
    expect(d.rows).toHaveLength(122);
    expect(sum(d.rows.map((r) => r.lt_adm))).toBeCloseTo(83368.11, 2);
    expect(sum(d.rows.map((r) => r.poverty_count))).toBeCloseTo(36258.06, 2);
    expect(sum(d.rows.map((r) => r.el_count))).toBeCloseTo(1873.07, 2);
    expect(sum(Object.values(d.ed_spending))).toBe(1880641427);
    expect(Object.keys(d.ed_spending)).toHaveLength(122);
  });

  it("throws on an unrecognized layout", async () => {
    await expect(parseFy25(FY27)).rejects.toThrow();
  });
});

describe("parseFy27", () => {
  it("reads 122 rows, 7 with a suppressed cell, statewide 141361.77", async () => {
    const d = await parseFy27(FY27);
    expect(d).toHaveLength(122);
    expect(
      d.filter((r) => Object.values(r).includes("suppressed")),
    ).toHaveLength(7);
    const unsuppressed = sum(
      d.map((r) => (typeof r.ltwadm === "number" ? r.ltwadm : 0)),
    );
    // The sheet's own row-1 total (cell K1) includes the three suppressed UTG rows.
    const [sheet] = await readAllSheetRows(FY27);
    const sheetTotal = sheet!.rows[0]![10] as number;
    expect(sheetTotal).toBeCloseTo(141361.77, 2);
    // Second pin: the unsuppressed rows alone fall 10.82 short of the sheet total.
    expect(unsuppressed).toBeCloseTo(141350.95, 2);
    expect(sheetTotal - unsuppressed).toBeCloseTo(10.82, 2);
    expect(d.find((r) => r.district_id === "U061")!.ltwadm).toBe(1923.59);
  });

  it("throws on an unrecognized layout", async () => {
    await expect(parseFy27(FY26)).rejects.toThrow();
  });
});

describe("cross-year ids", () => {
  it("every FY25 district id appears in FY26 and vice versa", async () => {
    const a = new Set((await parseFy25(FY25)).rows.map((r) => r.district_id));
    const b = new Set(Object.keys((await parseFy26(FY26)).district_ltwadm));
    expect([...a].filter((x) => !b.has(x))).toEqual([]);
    expect([...b].filter((x) => !a.has(x))).toEqual([]);
  });
});

describe("strict numeric cells", () => {
  it("FY26: text in a used count/weight column throws with row and column", async () => {
    const [sheet] = await readAllSheetRows(FY26);
    const rows = sheet!.rows.map((r) => [...r]);
    expect(() => parseFy26Sheet(rows)).not.toThrow();
    const i = rows.findIndex((r) => r[0] === "T159" && r[2] === "U014");
    rows[i]![15] = "n/a"; // poverty count
    expect(() => parseFy26Sheet(rows)).toThrow(
      new RegExp(`row ${i + 1}, column 16, found "n/a"`),
    );
    rows[i]![15] = 1;
    rows[i]![11] = "n/a"; // grades 6-8 count
    expect(() => parseFy26Sheet(rows)).toThrow(
      new RegExp(`row ${i + 1}, column 12, found "n/a"`),
    );
  });

  it("FY26: a moved grade Count or LT ADM header throws", async () => {
    const [sheet] = await readAllSheetRows(FY26);
    for (const [r, c] of [[10, 11], [10, 13], [10, 8]] as const) {
      const rows = sheet!.rows.map((x) => [...x]);
      rows[r]![c] = "Weight";
      expect(() => parseFy26Sheet(rows), `row ${r + 1}, column ${c + 1}`).toThrow(
        new RegExp(`at row ${r + 1}, column ${c + 1}`),
      );
    }
  });

  it("FY25: text in a used count column throws with row and column", async () => {
    const [sheet] = await readAllSheetRows(FY25);
    const rows = sheet!.rows.map((r) => [...r]);
    expect(() => parseFy25Sheet(rows)).not.toThrow();
    rows[1]![15] = "x"; // Econ. Disadv. Count K-Adult
    expect(() => parseFy25Sheet(rows)).toThrow(/row 2, column 16, found "x"/);
  });

  it("treats blank cells as 0", async () => {
    const [sheet] = await readAllSheetRows(FY26);
    const rows = sheet!.rows.map((r) => [...r]);
    const i = rows.findIndex((r) => r[0] === "T159" && r[2] === "U014");
    rows[i]![15] = null;
    const d = parseFy26Sheet(rows);
    expect(
      d.rows.find((r) => r.town_id === "T159" && r.district_id === "U014")!
        .poverty_count,
    ).toBe(0);
  });
});
