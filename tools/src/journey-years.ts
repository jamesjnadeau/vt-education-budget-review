/**
 * Per-fiscal-year figures for the "My journey" pages: each town's published
 * homestead rate, and, for the years the AOE resident district report covers,
 * its student total. Each town also carries the year's common level of
 * appraisal (CLA) from the same table, as the fraction the table stores.
 *
 * Kept apart from combiner.json on purpose. The combiner pools one year
 * (FY2026) against that year's spending; this file only carries what a
 * resident-facing page shows for a year, for as many years as are on file.
 *
 * Pure: plain records in, a plain object out.
 */

import { taxKey as key, taxRateRowName } from './combiner-data.ts';

export interface RateSource {
  readonly publisher: string;
  readonly title: string;
  readonly published_date: string;
  readonly document_page: string;
}

export interface StudentsSource {
  /** Which AOE count a year's student figures come from. */
  readonly kind: 'resident_district_report' | 'town_file';
  readonly count_year: string;
  readonly title: string | null;
  readonly preliminary: boolean;
}

export interface JourneyYear {
  readonly fiscal_year: number;
  readonly rate_source: RateSource | null;
  readonly students_source: StudentsSource | null;
  /** Keyed by registry slug. `students` is set only in resident_district_report years. */
  readonly towns: Record<string, { homestead_rate: number | null; cla: number | null; students?: number }>;
  /** Tax table rows that matched no registry town, by name as published. */
  readonly unmatched: string[];
}

export interface JourneyYears {
  readonly generated: string;
  readonly years: JourneyYear[];
}

export interface JourneyYearsInputs {
  readonly registry: ReadonlyArray<{ slug: string; name: string; type: string }>;
  readonly taxRates: ReadonlyArray<{
    fiscal_year: number;
    towns: ReadonlyArray<{ town: string; homestead_rate?: number | null; cla?: number | null }>;
  }>;
  readonly rateSources: Readonly<Record<number, RateSource | undefined>>;
  readonly admReports: ReadonlyArray<{
    fiscal_year: number;
    count_year: string;
    source_title?: string;
    towns: ReadonlyArray<{ entity: string; values: ReadonlyArray<number> }>;
  }>;
  readonly townFileYears: ReadonlyArray<{ fiscal_year: number; count_year: string; preliminary: boolean }>;
  readonly generated: string;
}

// The name rule (apostrophes dropped, the combiner's aliases, then Underhill and Warren
// Gore) lives in combiner-data.ts beside TAX_NAME_ALIASES, so the combiner's published rate
// reads the Tax table the same way: `taxKey`, `TAX_RATE_EXTRA_NAMES`, `taxRateRowName`.

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function buildJourneyYears(inputs: JourneyYearsInputs): JourneyYears {
  const registryTowns = inputs.registry.filter((e) => e.type === 'town');
  const admByYear = new Map(inputs.admReports.map((r) => [r.fiscal_year, r] as const));
  const fileByYear = new Map(inputs.townFileYears.map((y) => [y.fiscal_year, y] as const));

  const years = [...inputs.taxRates]
    .sort((a, b) => a.fiscal_year - b.fiscal_year)
    .map((table): JourneyYear => {
      const rows = new Map(table.towns.map((r) => [key(r.town), r] as const));
      const used = new Set<string>();
      const adm = admByYear.get(table.fiscal_year);
      const admTowns = new Map((adm?.towns ?? []).map((t) => [t.entity, t.values] as const));
      const file = fileByYear.get(table.fiscal_year);

      const towns: JourneyYear['towns'] = {};
      for (const e of [...registryTowns].sort((a, b) => a.slug.localeCompare(b.slug))) {
        const own = key(e.name);
        const name = taxRateRowName(own, (n) => rows.has(n));
        const row = name === undefined ? undefined : rows.get(name);
        if (name !== undefined) used.add(name);
        const values = admTowns.get(e.slug);
        if (!row && !values) continue;
        towns[e.slug] = {
          homestead_rate: typeof row?.homestead_rate === 'number' ? row.homestead_rate : null,
          cla: typeof row?.cla === 'number' ? row.cla : null,
          ...(values ? { students: round2(values.reduce((a, b) => a + b, 0)) } : {}),
        };
      }

      // The town file wins where both exist: it is what the pages already use.
      const students_source: StudentsSource | null = file
        ? { kind: 'town_file', count_year: file.count_year, title: null, preliminary: file.preliminary }
        : adm
          ? {
              kind: 'resident_district_report',
              count_year: adm.count_year,
              title: adm.source_title ?? null,
              preliminary: false,
            }
          : null;
      if (students_source?.kind !== 'resident_district_report') {
        for (const t of Object.values(towns)) delete t.students;
      }

      return {
        fiscal_year: table.fiscal_year,
        rate_source: inputs.rateSources[table.fiscal_year] ?? null,
        students_source,
        towns,
        unmatched: table.towns.filter((r) => !used.has(key(r.town))).map((r) => r.town),
      };
    });

  return { generated: inputs.generated, years };
}
