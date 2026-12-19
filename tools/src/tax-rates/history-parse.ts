/**
 * Parses the county tables of the Vermont Department of Taxes (PVR) annual reports,
 * FY2010-FY2020, from `pdftotext -layout` text.
 *
 * Three county tables carry what the Economics section needs. Every county has one
 * page (or two) of each, in alphabetical order:
 *
 *   "<tax year> [ACTUAL] Taxes and Tax Rates"   Education Homestead Taxes, Education
 *       Non-Residential Taxes, Municipal Taxes, Homestead rate, Non-Residential rate,
 *       Municipal/Local Agr rate [, Local Agreement rate from FY2017]
 *   "Equalized Education Grand List / Effective January 1, <year>"
 *       Total Taxable parcels, Education Grand List, CLA (a percent), COD, Total
 *       Equalized Education Grand List
 *   "<tax year> Effective Tax Rates"   School Estimated Homestead, School Estimated
 *       Non-Residential, Local Agreement, Municipal  (the Department's own equalized rate)
 *
 * The same text layer is NOT available for FY2007-FY2009 and FY2014 (page scans); those
 * years are read from rendered page images and live in a hand-transcribed file instead
 * (see `read-by-eye.ts`).
 *
 * Rules the parser follows, each learned from the real files:
 *  - A county table can run onto a following page that repeats the title but not the
 *    county line. The county carries over from the page before.
 *  - Rows for villages, fire districts and similar carry zero education taxes and rates.
 *    They are not towns and are left out (and listed in `skipped`).
 *  - "County Totals" and "STATE TOTALS" lines are never towns. County totals are kept
 *    so a reader can check the sums.
 *  - A name alone at the foot of a page is joined to the numbers at the head of the next.
 *  - Numbers are read exactly as printed. CLA is converted from a percent to a fraction
 *    only in `mergeReport` (matching warehouse/tax-rates, where 1.0127 = 101.27%).
 *    The grand-list figures are kept as printed (the list is 1% of value); not rescaled.
 *  - A town with no row in a table is absent. Nothing is filled with zero.
 */

export const COUNTIES = [
  'Addison',
  'Bennington',
  'Caledonia',
  'Chittenden',
  'Essex',
  'Franklin',
  'Grand Isle',
  'Lamoille',
  'Orange',
  'Orleans',
  'Rutland',
  'Washington',
  'Windham',
  'Windsor',
] as const;

export interface RateRow {
  readonly county: string;
  readonly town: string;
  readonly homestead_taxes: number;
  readonly nonresidential_taxes: number;
  readonly municipal_taxes: number;
  readonly homestead_rate: number;
  readonly nonresidential_rate: number;
  readonly municipal_rate: number;
  /** Only the FY2017+ layout has a separate Local Agreement column. */
  readonly local_agreement_rate: number | null;
}

export interface GrandListRow {
  readonly county: string;
  readonly town: string;
  /** Null in the FY2007-FY2008 reports, whose grand list table has no parcel column. */
  readonly parcels: number | null;
  readonly education_grand_list: number;
  /** As printed: a percent (95.74). */
  readonly cla_percent: number;
  readonly cod: number;
  readonly equalized_grand_list: number;
  /** "* Municipality has active TIF district" (a leading star in the report). */
  readonly active_tif: boolean;
}

export interface EffectiveRow {
  readonly county: string;
  readonly town: string;
  readonly homestead: number;
  readonly nonresidential: number;
  readonly local_agreement: number;
  readonly municipal: number;
}

export type CountyTotal =
  | {
      readonly table: 'rates';
      readonly county: string;
      readonly homestead_taxes: number;
      readonly nonresidential_taxes: number;
    }
  | {
      readonly table: 'grand_list';
      readonly county: string;
      readonly education_grand_list: number;
      readonly equalized_grand_list: number;
    };

export interface SkippedLine {
  readonly table: 'rates' | 'grand_list' | 'effective';
  readonly county: string;
  readonly line: string;
  readonly reason: 'no education tax' | 'unrecognised row';
}

export interface ReportTables {
  readonly rates: RateRow[];
  readonly grandList: GrandListRow[];
  readonly effective: EffectiveRow[];
  readonly totals: CountyTotal[];
  readonly skipped: SkippedLine[];
}

type Kind = 'rates' | 'grand_list' | 'effective';

const NUM = String.raw`\d{1,3}(?:,\d{3})*`;
const RATE = String.raw`\d+(?:\.\d+)?`;
const PCT = String.raw`\d+\.\d{2}`;

const RATE_ROW = new RegExp(
  `^(.+?)\\s+(${NUM})\\s+(${NUM})\\s+(${NUM})\\s+(${RATE})\\s+(${RATE})\\s+(${RATE})(?:\\s+(${RATE}))?$`,
);
// FY2007-FY2008 print no parcel count: four numbers, not five.
const GRAND_LIST_ROW = new RegExp(`^(.+?)\\s+(?:(${NUM})\\s+)?(${NUM})\\s+(${PCT})\\s+(${PCT})\\s+(${NUM})$`);
const EFFECTIVE_ROW = new RegExp(`^(.+?)\\s+(${RATE})\\s+(${RATE})\\s+(${RATE})\\s+(${RATE})$`);
/** Unorganized places print N/A for the homestead rate (no homestead property). */
const EFFECTIVE_NO_HOMESTEAD = new RegExp(`^(.+?)\\s+N/A\\s+(${RATE})\\s+(${RATE})\\s+(${RATE})$`);
const RATE_TOTALS = new RegExp(`^County Totals\\s+(${NUM})\\s+(${NUM})\\s+(${NUM})$`);
const GRAND_LIST_TOTALS = new RegExp(`^County Totals\\s+(${NUM})\\s+(${NUM})\\s+(${NUM})$`);

/** Words that only occur in table headings, never as a whole town name. */
const HEADING_WORD =
  /^(?:Town Name|Education|Homestead|Non-?Residential|Nonhomestead|Residential|Municipal|Local|Taxes?|Tax Rate|Total|Taxable|Grand List|CLA|COD|School|Estimated|Agreement|Effective)\b/i;

const num = (s: string): number => Number(s.replace(/,/g, ''));

/** "* Burlington" -> "Burlington" (the star marks an active TIF district). */
const cleanName = (name: string): string => name.replace(/^\*\s*/, '').trim();

const WATERMARK = /ACTUAL Taxes|Taxes|and Tax|Tax|Rates|and/g;

/**
 * In a few rows the page's "<year> [ACTUAL] Taxes and Tax Rates" watermark lands on top of
 * the row and pdftotext scrambles it. FY2015, Wallingford:
 *
 *     Wallingford                     2014
 *                              2,192,105     Taxes    and Tax702,054
 *                                         1,315,227       Rates             1.4773   1.4390   0.2995
 *
 * and FY2019, where the year is glued to a figure:
 *
 *     Wallingford
 *                                                        ACTUAL Taxes
 *                                         1,819,4202018 1,382,609 802,112and Tax
 *                                                                    1.3443Rates1.4635   0.3508   0.0049
 *
 * The six (or seven) numbers are all there, still in their own columns, so the row is
 * rebuilt by blanking the watermark words, dropping the stray year, and ordering the numbers
 * by where they end. A scrambled row that does not yield exactly six or seven numbers is left
 * alone and shows up as an unrecognised row.
 */
export function repairWatermarkRows(page: string): string {
  const raw = page.split('\n');
  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const line = raw[i] as string;
    const head = /^(\s*[A-Za-z][A-Za-z.'& -]*?)(?:\s+(?:19|20)\d{2})?\s*$/.exec(line);
    if (head && !HEADING_WORD.test(line.trim()) && !isCounty(line.trim())) {
      const found: Array<{ end: number; text: string }> = [];
      let sawWatermark = false;
      let consumed = 0;
      let j = i + 1;
      let accepted = false;
      while (j < raw.length && consumed < 3) {
        const t = raw[j] as string;
        j++;
        if (t.trim() === '') continue;
        consumed++;
        if (WATERMARK_PRESENT.test(t)) sawWatermark = true;
        else if ((t.match(/\d[\d,.]*/g) ?? []).length >= 3 && /^\s*[A-Za-z]/.test(t)) break; // an ordinary row
        const blanked = t.replace(WATERMARK, (w) => ' '.repeat(w.length));
        for (const m of blanked.matchAll(/\d{1,3}(?:,\d{3})+|\d+\.\d+|\d+/g)) {
          // The watermark's own year, glued to a figure or loose.
          if (/^(?:19|20)\d{2}$/.test(m[0])) continue;
          found.push({ end: (m.index ?? 0) + m[0].length, text: m[0] });
        }
        if (sawWatermark && (found.length === 6 || found.length === 7)) {
          accepted = true;
          break;
        }
        if (found.length > 7) break;
      }
      if (accepted) {
        found.sort((x, y) => x.end - y.end);
        out.push(`${(head[1] as string).trimEnd().padEnd(24)} ${found.map((f) => f.text).join('   ')}`);
        i = j - 1;
        continue;
      }
    }
    out.push(line);
  }
  return out.join('\n');
}

const WATERMARK_PRESENT = /ACTUAL Taxes|Taxes|and Tax|Tax\d|Rates/;

const stripped = (page: string): string[] =>
  page
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

function classify(lines: readonly string[]): Kind | null {
  for (const l of lines.slice(0, 15)) {
    if (/^(?:\d{4}\s+)?(?:actual\s+)?taxes and tax rates$/i.test(l)) return 'rates';
    if (/^(?:\d{4}\s+)?effective tax rates$/i.test(l)) return 'effective';
    if (/^equalized education grand list$/i.test(l)) return 'grand_list';
  }
  return null;
}

const isCounty = (l: string): boolean => (COUNTIES as readonly string[]).includes(l);

/** Digits only (page numbers, bare footers). */
const isPageNumber = (l: string): boolean => /^\d{1,3}$/.test(l);
const isNumbersOnly = (l: string): boolean => /^[\d,.\s]+$/.test(l) && l.split(/\s+/).length >= 3;
const isNameOnly = (l: string): boolean =>
  /^[A-Za-z][A-Za-z.'’& -]*(?:\s#?\d+)?$/.test(l) && !HEADING_WORD.test(l) && !isCounty(l) && !/^(?:County|STATE)\b/i.test(l);

/**
 * Parses every county table page in a report. `text` is the whole `pdftotext -layout`
 * output; pages are split on form feed.
 */
export function parseReport(text: string): ReportTables {
  const out = {
    rates: [] as RateRow[],
    grandList: [] as GrandListRow[],
    effective: [] as EffectiveRow[],
    totals: [] as CountyTotal[],
    skipped: [] as SkippedLine[],
  };

  let previousKind: Kind | null = null;
  let county = '';
  let carry: string | null = null;

  for (const page of text.split('\f')) {
    const lines = stripped(page);
    const kind = classify(lines);
    if (kind === null) {
      previousKind = null;
      carry = null;
      continue;
    }

    // The county line sits in the first few lines under the title. A continuation page
    // has none and inherits the county from the page before, if that page was the same table.
    const named = lines.find(isCounty);
    if (named !== undefined) {
      county = named;
    } else if (kind !== previousKind) {
      // A table title with no county line that does not follow a table of its own kind:
      // a summary page, not a county table.
      previousKind = null;
      carry = null;
      continue;
    }
    previousKind = kind;

    const body = stripped(repairWatermarkRows(page)).filter((l) => !isPageNumber(l));
    for (let i = 0; i < body.length; i++) {
      let line = body[i] as string;
      // A county line inside the page: Grand Isle and Lamoille share a page from FY2015.
      if (isCounty(line)) {
        county = line;
        continue;
      }

      if (carry !== null && isNumbersOnly(line)) {
        line = `${carry} ${line}`;
        carry = null;
      } else if (isNameOnly(line)) {
        const next = body[i + 1];
        if (next === undefined || isNumbersOnly(next)) {
          // A name with its numbers on the next line (or the next page).
          if (next !== undefined) {
            body[i + 1] = `${line} ${next}`;
          } else {
            carry = line;
          }
        }
        continue;
      }

      if (/^STATE TOTALS/i.test(line)) continue;

      if (/^County Totals/i.test(line)) {
        if (kind === 'rates') {
          const m = RATE_TOTALS.exec(line);
          if (m) out.totals.push({ table: 'rates', county, homestead_taxes: num(m[1] as string), nonresidential_taxes: num(m[2] as string) });
        } else if (kind === 'grand_list') {
          const m = GRAND_LIST_TOTALS.exec(line);
          if (m) out.totals.push({ table: 'grand_list', county, education_grand_list: num(m[2] as string), equalized_grand_list: num(m[3] as string) });
        }
        continue;
      }

      if (kind === 'rates') {
        const m = RATE_ROW.exec(line);
        if (!m) {
          noteUnrecognised(out.skipped, kind, county, line);
          continue;
        }
        const [, name, hsTax, nrTax, muTax, hsRate, nrRate, muRate, la] = m as unknown as string[];
        // "Wallingford FD 1   0  0  0 ..." also matches with the 1 read as a tax, so the rates count too.
        if ((num(hsTax as string) === 0 && num(nrTax as string) === 0) || (Number(hsRate) === 0 && Number(nrRate) === 0)) {
          out.skipped.push({ table: kind, county, line, reason: 'no education tax' });
          continue;
        }
        out.rates.push({
          county,
          town: cleanName(name as string),
          homestead_taxes: num(hsTax as string),
          nonresidential_taxes: num(nrTax as string),
          municipal_taxes: num(muTax as string),
          homestead_rate: Number(hsRate),
          nonresidential_rate: Number(nrRate),
          municipal_rate: Number(muRate),
          local_agreement_rate: la === undefined ? null : Number(la),
        });
      } else if (kind === 'grand_list') {
        const m = GRAND_LIST_ROW.exec(line);
        if (!m) {
          noteUnrecognised(out.skipped, kind, county, line);
          continue;
        }
        const [, name, parcels, gl, cla, cod, eq] = m as unknown as string[];
        out.grandList.push({
          county,
          town: cleanName(name as string),
          active_tif: (name as string).trimStart().startsWith('*'),
          parcels: parcels === undefined ? null : num(parcels),
          education_grand_list: num(gl as string),
          cla_percent: Number(cla),
          cod: Number(cod),
          equalized_grand_list: num(eq as string),
        });
      } else {
        const m = EFFECTIVE_ROW.exec(line);
        if (!m && EFFECTIVE_NO_HOMESTEAD.test(line)) {
          out.skipped.push({ table: kind, county, line, reason: 'no education tax' });
          continue;
        }
        if (!m) {
          noteUnrecognised(out.skipped, kind, county, line);
          continue;
        }
        const [, name, hs, nr, la, mu] = m as unknown as string[];
        // Sub-municipal districts print 0 in both school columns.
        if (Number(hs) === 0 && Number(nr) === 0) {
          out.skipped.push({ table: kind, county, line, reason: 'no education tax' });
          continue;
        }
        out.effective.push({
          county,
          town: cleanName(name as string),
          homestead: Number(hs),
          nonresidential: Number(nr),
          local_agreement: Number(la),
          municipal: Number(mu),
        });
      }
    }
  }
  return out;
}

/** A line that starts like a town row (a name, then digits) but did not parse. */
function noteUnrecognised(skipped: SkippedLine[], table: Kind, county: string, line: string): void {
  if (/^[A-Za-z]/.test(line) && /\d/.test(line) && !HEADING_WORD.test(line)) {
    // Prose and headings contain digits too; a table row has at least three numbers.
    if ((line.match(/\d[\d,.]*/g) ?? []).length >= 3) {
      skipped.push({ table, county, line, reason: 'unrecognised row' });
    }
  }
}

export interface BaseRates {
  /** The homestead base rate: 0.87, or 1.00 from tax year 2016 on. */
  readonly homestead_rate: number;
  /** Null where the report says only that it "remained unchanged". */
  readonly nonresidential_rate: number | null;
  /** The homestead property yield in dollars, stated from tax year 2016 on. */
  readonly property_yield: number | null;
  /** The sentence the figures were read from, as printed. */
  readonly sentence: string;
}

const money = (s: string): number => Number(s.replace(/,/g, ''));

/**
 * The statewide base education rates, read from the "Taxes and Tax Rates" introduction of a
 * report. The wording changed over the years:
 *
 *   FY2010-FY2011  "Homestead Education Rate: For the tax year 2009, the base education rate
 *                  of $0.87 adjusted by ..." and a separate "Nonresidential Education Rate"
 *   FY2012-FY2016  "The FY13 base rates were $0.89 and $1.38, respectively." (homestead first)
 *   FY2017-FY2020  "The homestead base rate remained the same at 1.00. ... the homestead
 *                  property yield is set at $10,220. The nonresidential rate increased to 1.58."
 *
 * Returns null if the text carries none of those, so the caller can flag the year.
 */
export function parseBaseRates(text: string): BaseRates | null {
  const flat = text.replace(/\s+/g, ' ');

  const hs10 = /Homestead Education Rate: (For the tax year \d{4}, the base education rate of \$(\d+(?:\.\d+)?) adjusted by the district spending adjustment and by the town’s common level of appraisal\.)/.exec(flat);
  const nr10 = /Nonresidential Education Rate: For the tax year \d{4}, the base education rate of \$(\d+(?:\.\d+)?)/.exec(flat);
  if (hs10 && nr10) {
    return {
      homestead_rate: Number(hs10[2]),
      nonresidential_rate: Number(nr10[1]),
      property_yield: null,
      sentence: hs10[1] as string,
    };
  }

  const pair = /(The (?:(?:FY\s?)?\d{2,4} )?base rates were \$(\d+(?:\.\d+)?) and \$(\d+(?:\.\d+)?), respectively\.)/.exec(flat);
  if (pair) {
    return {
      homestead_rate: Number(pair[2]),
      nonresidential_rate: Number(pair[3]),
      property_yield: null,
      sentence: pair[1] as string,
    };
  }

  const hs = /The homestead base rate (?:rose to|remained(?: the same)? at|is|was|rose|increased to)(?: at)? (\d+(?:\.\d+)?)\./.exec(flat);
  const yieldAt = /homestead property yield (?:which has a value of|is set at|was set at|of) \$(\d{1,3}(?:,\d{3})+)|property yield which has a value of \$(\d{1,3}(?:,\d{3})+)/.exec(flat);
  if (hs && yieldAt) {
    const nr = /The non-?(?:residential|homestead) rate increased to \$?(\d+(?:\.\d+)?)/.exec(flat);
    return {
      homestead_rate: Number(hs[1]),
      nonresidential_rate: nr ? Number(nr[1]) : null,
      property_yield: money((yieldAt[1] ?? yieldAt[2]) as string),
      sentence: hs[0],
    };
  }
  return null;
}

export interface MergedTown {
  readonly town: string;
  readonly county: string;
  readonly homestead_rate: number;
  readonly nonresidential_rate: number;
  /** A fraction: 1.025 means 102.50%. */
  readonly cla: number;
  readonly cla_percent: number;
  readonly equalized_grand_list: number;
  readonly education_grand_list: number;
  readonly parcels: number | null;
  readonly cod: number;
  readonly active_tif: boolean;
  readonly homestead_taxes: number;
  readonly nonresidential_taxes: number;
  /** The Department's own printed equalized rate, or null where the report has none for the town. */
  readonly effective_homestead_rate: number | null;
  readonly effective_nonresidential_rate: number | null;
  /** Billed rate x CLA, rounded to 4 places. Within rounding of the printed effective rate. */
  readonly homestead_rate_x_cla: number;
  readonly nonresidential_rate_x_cla: number;
  /** null when the report prints no effective rate for the town. */
  readonly published_effective_matches: boolean | null;
}

export interface IncompleteTown {
  readonly town: string;
  readonly county: string;
  readonly missing: Array<'rates' | 'grand_list'>;
}

export interface MergedReport {
  readonly towns: MergedTown[];
  /** Towns with a row in one required table but not the other. Never written out. */
  readonly incomplete: IncompleteTown[];
}

const round = (n: number, places: number): number => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};

/** The printed effective rate differs from billed x CLA by at most rounding. */
export const EFFECTIVE_TOLERANCE = 0.0005;

export function mergeReport(report: ReportTables): MergedReport {
  const key = (r: { town: string }): string => r.town;
  const rates = new Map<string, RateRow>();
  for (const r of report.rates) {
    if (rates.has(key(r))) throw new Error(`The rates table lists ${r.town} more than once`);
    rates.set(key(r), r);
  }
  const lists = new Map<string, GrandListRow>();
  for (const g of report.grandList) {
    if (lists.has(key(g))) throw new Error(`The grand list table lists ${g.town} more than once`);
    lists.set(key(g), g);
  }
  const effective = new Map<string, EffectiveRow>();
  for (const e of report.effective) effective.set(key(e), e);

  const towns: MergedTown[] = [];
  const incomplete: IncompleteTown[] = [];
  const names = [...new Set([...rates.keys(), ...lists.keys()])].sort();
  for (const name of names) {
    const r = rates.get(name);
    const g = lists.get(name);
    if (!r || !g) {
      incomplete.push({
        town: name,
        county: (r ?? g)?.county ?? '',
        missing: [...(r ? [] : ['rates' as const]), ...(g ? [] : ['grand_list' as const])],
      });
      continue;
    }
    const cla = round(g.cla_percent / 100, 6);
    const e = effective.get(name);
    const hsXCla = round(r.homestead_rate * cla, 4);
    const nrXCla = round(r.nonresidential_rate * cla, 4);
    towns.push({
      town: name,
      county: r.county,
      homestead_rate: r.homestead_rate,
      nonresidential_rate: r.nonresidential_rate,
      cla,
      cla_percent: g.cla_percent,
      equalized_grand_list: g.equalized_grand_list,
      education_grand_list: g.education_grand_list,
      parcels: g.parcels,
      cod: g.cod,
      active_tif: g.active_tif,
      homestead_taxes: r.homestead_taxes,
      nonresidential_taxes: r.nonresidential_taxes,
      effective_homestead_rate: e?.homestead ?? null,
      effective_nonresidential_rate: e?.nonresidential ?? null,
      homestead_rate_x_cla: hsXCla,
      nonresidential_rate_x_cla: nrXCla,
      published_effective_matches: e
        ? Math.abs(e.homestead - hsXCla) <= EFFECTIVE_TOLERANCE && Math.abs(e.nonresidential - nrXCla) <= EFFECTIVE_TOLERANCE
        : null,
    });
  }
  return { towns, incomplete };
}

export interface Problem {
  readonly check: 'taxes_over_rates_equals_grand_list' | 'equalized_equals_grand_list_over_cla';
  readonly detail: string;
}

/** Relative tolerance for the two identities; see checkRow. */
export const IDENTITY_TOLERANCE = 0.005;

/**
 * Arithmetic every row of a real report satisfies, used to catch a misread digit in a page
 * read from an image and to sanity-check the text parse:
 *
 *  1. homestead taxes / homestead rate + nonresidential taxes / nonresidential rate
 *     = education grand list. (A tax is the rate times the grand list printed in the
 *     report, so dividing each tax by its rate gives that part of the list.)
 *  2. total equalized grand list = education grand list / CLA.
 *
 * Identity 1 ties the three rates-table money columns, both rates and the grand list
 * together; identity 2 ties CLA and the equalized list to the grand list. A single wrong
 * digit anywhere in those columns breaks one of them. CLA is also covered by comparing
 * billed rate x CLA with the printed effective rate where the report prints one.
 */
export function checkRow(
  row: Pick<
    MergedTown,
    | 'town'
    | 'homestead_rate'
    | 'nonresidential_rate'
    | 'cla'
    | 'equalized_grand_list'
    | 'education_grand_list'
    | 'homestead_taxes'
    | 'nonresidential_taxes'
  > & { readonly active_tif?: boolean },
  tolerance: number = IDENTITY_TOLERANCE,
): Problem[] {
  const problems: Problem[] = [];

  const parts =
    (row.homestead_rate > 0 ? row.homestead_taxes / row.homestead_rate : 0) +
    (row.nonresidential_rate > 0 ? row.nonresidential_taxes / row.nonresidential_rate : 0);
  // Education taxes are not levied on a TIF district's increment, so for a town with an
  // active TIF district the taxes can only fall short of the list, never exceed it.
  const gap = (parts - row.education_grand_list) / row.education_grand_list;
  const off1 = row.active_tif === true && gap < 0 ? 0 : Math.abs(gap);
  if (!(off1 <= tolerance)) {
    problems.push({
      check: 'taxes_over_rates_equals_grand_list',
      detail: `${row.town}: taxes / rates = ${Math.round(parts)} but the education grand list is ${row.education_grand_list} (off ${(off1 * 100).toFixed(2)}%)`,
    });
  }

  const expected = row.education_grand_list / row.cla;
  const off2 = Math.abs(expected - row.equalized_grand_list) / row.equalized_grand_list;
  if (!(off2 <= tolerance)) {
    problems.push({
      check: 'equalized_equals_grand_list_over_cla',
      detail: `${row.town}: grand list / CLA = ${Math.round(expected)} but the equalized list is ${row.equalized_grand_list} (off ${(off2 * 100).toFixed(2)}%)`,
    });
  }
  return problems;
}

export interface TotalsProblem {
  readonly county: string;
  readonly table: 'rates' | 'grand_list';
  readonly field: string;
  readonly summed: number;
  readonly printed: number;
}

/** Sums each county's rows and compares them with the report's printed "County Totals" line. */
export function checkCountyTotals(report: ReportTables): TotalsProblem[] {
  const problems: TotalsProblem[] = [];
  const sum = <T>(rows: readonly T[], pick: (r: T) => number): number => rows.reduce((a, r) => a + pick(r), 0);
  for (const t of report.totals) {
    if (t.table === 'rates') {
      const rows = report.rates.filter((r) => r.county === t.county);
      for (const [field, summed, printed] of [
        ['homestead_taxes', sum(rows, (r) => r.homestead_taxes), t.homestead_taxes],
        ['nonresidential_taxes', sum(rows, (r) => r.nonresidential_taxes), t.nonresidential_taxes],
      ] as const) {
        // Each printed figure is rounded to the dollar, so the line can differ by a few dollars.
        if (Math.abs(summed - printed) > Math.max(2, rows.length)) {
          problems.push({ county: t.county, table: 'rates', field, summed, printed });
        }
      }
    } else {
      const rows = report.grandList.filter((r) => r.county === t.county);
      for (const [field, summed, printed] of [
        ['education_grand_list', sum(rows, (r) => r.education_grand_list), t.education_grand_list],
        ['equalized_grand_list', sum(rows, (r) => r.equalized_grand_list), t.equalized_grand_list],
      ] as const) {
        // The equalized column is printed rounded to tens, so its sum can differ by a few units.
        const slack = field === 'equalized_grand_list' ? 10 * rows.length : 0;
        if (Math.abs(summed - printed) > slack) problems.push({ county: t.county, table: 'grand_list', field, summed, printed });
      }
    }
  }
  return problems;
}

/** Report spellings the registry spells differently. Keys and values are upper case. */
const ALIASES: Readonly<Record<string, string>> = {
  ENOSBURG: 'ENOSBURGH',
  FERRISBURG: 'FERRISBURGH',
  ALBURG: 'ALBURGH',
  'ISLE LA MOTTE': 'ISLE LAMOTTE',
  ESSEX: 'ESSEX TOWN',
  'ESSEX JCT': 'ESSEX JUNCTION',
  UNDERHILL: 'UNDERHILL TOWN',
  // AOE records residency for these three through the incorporated school district.
  BENNINGTON: 'BENNINGTON ID',
  BRADFORD: 'BRADFORD ID',
  BARTON: 'BARTON ID',
  "WARREN'S GORE": 'WARRENS GRANT',
  'WARRENS GORE': 'WARRENS GRANT',
  "AVERY'S GORE": 'AVERYS GORE',
  "WARNER'S GRANT": 'WARNERS GRANT',
};

/**
 * Maps a town name as the Department prints it to a registry slug. `registry` maps the
 * upper-case registry name ("ST ALBANS CITY") to its slug. Returns null for a name it
 * cannot place; the caller reports it rather than guessing.
 */
export function townEntity(name: string, registry: ReadonlyMap<string, string>): string | null {
  let key = name
    .toUpperCase()
    .replace(/[.’]/g, (c) => (c === '’' ? "'" : ''))
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^SAINT /, 'ST ')
    .replace(/^MOUNT /, 'MT ');
  key = ALIASES[key] ?? key;
  return registry.get(key) ?? registry.get(key.replace(/'/g, '')) ?? null;
}
