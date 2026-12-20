import { readFileSync } from "node:fs";
import { join } from "node:path";

import { parse as parseYaml } from "yaml";
import { describe, expect, it } from "vitest";

import { REPO_ROOT } from "../../paths.ts";
import { currentWorkbook } from "../../tax-rates/workbook.ts";
import { readAllSheetRows } from "../adm/xlsx.ts";
import { parseFy28, parseFy28Sheet } from "./parse.ts";
import { buildFy28, loadWeighting } from "./record.ts";

const DIR = "intake/aoe-weighting/fy2028";
const DEC18 = `${DIR}/FY28 LTWADM Calculator 2026-12-18.xlsx`;
const DEC11 = `${DIR}/FY28 LTWADM Calculator 2026-12-11.xlsx`;
const FY26 = "intake/aoe-weighting/fy2026/FY26 Weighting FINAL summary.xlsx";

const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

async function modelData(path: string) {
  const sheet = (await readAllSheetRows(path)).find((s) => s.name === "ModelData");
  return sheet!.rows.map((r) => [...r]);
}

describe("parseFy28 (preliminary FY28 LTWADM calculator)", () => {
  it("reads 148 districts and 327 member rows that add up to AOE's statewide figure (Dec. 18 version)", async () => {
    const d = await parseFy28(DEC18);
    expect(d.data_as_of).toBe("2026-12-18");
    expect(d.population_basis).toBe("2025 census");
    expect(Object.keys(d.districts)).toHaveLength(148);
    expect(d.rows).toHaveLength(327);
    expect(d.statewide_ltwadm).toBeCloseTo(138182.75, 2);
    expect(sum(Object.values(d.districts).map((x) => x.ltwadm))).toBeCloseTo(138182.75, 2);
    expect(sum(d.rows.map((r) => r.ltwadm))).toBeCloseTo(138182.75, 2);
  });

  it("still parses the Dec. 11 version, whose statewide figure was 137816.19", async () => {
    const d = await parseFy28(DEC11);
    expect(d.data_as_of).toBe("2026-12-11");
    expect(d.statewide_ltwadm).toBeCloseTo(137816.19, 2);
  });

  it("joins the two-year table by TORO code: every poverty and EL count is the mean of its two years", async () => {
    const d = await parseFy28(DEC18);
    for (const r of d.rows) {
      const key = `${r.district_id}${r.town_id}`;
      const p = r.poverty_counts_by_year;
      const e = r.el_counts_by_year;
      expect(Math.abs((p.prior + p.current) / 2 - r.poverty_count), key).toBeLessThan(0.01);
      expect(Math.abs((e.prior + e.current) / 2 - r.el_count), key).toBeLessThan(0.01);
      expect(Math.abs(r.poverty_count * 1.03 - (r.poverty_weighted as number)), key).toBeLessThan(0.01);
      expect(Math.abs(r.el_count * 2.49 - (r.el_weighted as number)), key).toBeLessThan(0.01);
    }
  });

  it("reads Braintree in Orange Southwest: 83 current-year poverty pupils, 78.6 prior, 80.8 averaged", async () => {
    const d = await parseFy28(DEC18);
    const r = d.rows.find((x) => x.district_id === "U059" && x.town_id === "T024")!;
    expect(r.lt_adm).toBe(137.64);
    expect(r.grade_counts).toEqual({ prek: 8.03, k5: 53.5, middle: 38, secondary: 38.11 });
    expect(r.poverty_counts_by_year).toEqual({ prior: 78.6, current: 83 });
    expect(r.poverty_count).toBe(80.8);
    expect(r.sparsity_weighted).toBe(9.63);
    expect(r.town_area_sq_mi).toBe(38.5474);
    expect(r.town_population).toBe(1226);
    expect(d.districts.U059).toEqual({ ltwadm: 1434.4499999999998, area_sq_mi: 127.90990000000001, population: 7460, persons_per_square_mile: 58.3 });
  });

  it("keeps the calculator's figures as printed, including Newport Town's small-school weight above 55 people per square mile", async () => {
    const d = await parseFy28(DEC18);
    expect(d.districts.T140!.persons_per_square_mile).toBe(59.3);
    const r = d.rows.find((x) => x.district_id === "T140")!;
    expect(r.small_school_weighted).toBeCloseTo(19.53, 2);
  });

  it("throws when a header moves or the file is another workbook", async () => {
    const rows = await modelData(DEC18);
    expect(() => parseFy28Sheet(rows)).not.toThrow();
    for (const [r, c] of [[10, 11], [9, 49], [12, 45], [15, 65]] as const) {
      const moved = rows.map((x) => [...x]);
      moved[r]![c] = "Weight?";
      expect(() => parseFy28Sheet(moved), `row ${r + 1}, column ${c + 1}`).toThrow(
        new RegExp(`at row ${r + 1}, column ${c + 1}`),
      );
    }
    await expect(parseFy28(FY26)).rejects.toThrow(/ModelData/);
  });

  it("throws on text in a count column and on a K-5 weight", async () => {
    const rows = await modelData(DEC18);
    const i = rows.findIndex((r) => r[0] === "T024" && r[2] === "U059");
    const a = rows.map((x) => [...x]);
    a[i]![17] = "n/a";
    expect(() => parseFy28Sheet(a)).toThrow(new RegExp(`row ${i + 1}, column 18, found "n/a"`));
    const b = rows.map((x) => [...x]);
    b[i]![12] = 1;
    expect(() => parseFy28Sheet(b)).toThrow(/K-5 weight/);
  });
});

describe("FY28 warehouse record", () => {
  const rec = loadWeighting(2028);

  it("is the newest calculator on file, marked preliminary and two-year", () => {
    expect(join(REPO_ROOT, rec.source)).toBe(currentWorkbook(join(REPO_ROOT, DIR)));
    expect(rec.source).toBe(DEC18);
    expect(rec.status).toBe("preliminary");
    expect(rec.counts_as_administered).toBe("two_year");
    expect(rec.data_as_of).toBe("2026-12-18");
    expect(rec.statewide_ltwadm).toBe(138182.75);
  });

  it("resolves 148 districts; each district total is the sum of its member rows", () => {
    expect(rec.districts).toHaveLength(148);
    for (const d of rec.districts) {
      const rows = sum(d.rows.map((r) => r.ltwadm));
      expect(Math.abs(rows - d.ltwadm_published), d.aoe_org_id).toBeLessThanOrEqual(0.011);
    }
  });

  it("every town total equals the sum of its by_district parts", () => {
    for (const t of rec.towns) {
      const parts = sum(t.by_district.map((b) => b.ltwadm));
      expect(Math.abs(parts - t.total_ltwadm), t.entity).toBeLessThanOrEqual(0.011);
    }
  });

  it("names every calculator version in provenance, each superseding the one before", () => {
    const prov = parseYaml(readFileSync(join(REPO_ROOT, DIR, "provenance.yaml"), "utf8")) as {
      artifacts: { file: string; supersedes?: string }[];
    };
    const files = prov.artifacts.map((a) => a.file);
    expect(files).toEqual([
      "FY28 LTWADM Calculator 2026-12-11.xlsx",
      "FY28 LTWADM Calculator 2026-12-14.xlsx",
      "FY28 LTWADM Calculator 2026-12-15.xlsx",
      "FY28 LTWADM Calculator 2026-12-16.xlsx",
      "FY28 LTWADM Calculator 2026-12-17.xlsx",
      "FY28 LTWADM Calculator 2026-12-18.xlsx",
    ]);
    prov.artifacts.slice(1).forEach((a, i) => expect(a.supersedes).toBe(files[i]));
  });

  it("refuses an AOE id that matches no entity", async () => {
    const parsed = await parseFy28(DEC18);
    const OPTS = { source: DEC18, ids: new Map<string, string>(), extracted_by: "T", extracted_date: "2026-12-20" };
    expect(() => buildFy28(parsed, OPTS)).toThrow(/matches no entity/);
  });
});
