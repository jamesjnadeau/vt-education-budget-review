/**
 * ZIP Code Business Patterns (ZBP): establishments per ZIP, summed to towns.
 *
 * Two files per year, both from www2.census.gov/programs-surveys/cbp/datasets/<year>/:
 *
 *   zbp<YY>totals.zip   one row per ZIP: employment, payroll and `est`, the
 *                       establishment count. This is the series.
 *   zbp<YY>detail.zip   one row per ZIP and industry, with establishments by
 *                       employee-size class. Only the all-industries row of
 *                       each Vermont ZIP is used, for the size bands.
 *
 * The detail files are 15-30 MB each (about 500 MB for 1994-2023) and almost
 * all of it is other states and industry detail, so the repo holds the totals
 * zips as received and a small extract of the detail files (header plus the
 * all-industries row of each Vermont ZIP, bytes unchanged), with the hash and
 * size of the zip it came from recorded in the provenance note.
 *
 * ZERO VERSUS MISSING. ZBP lists a ZIP in a year only if it had at least one
 * establishment. So "no row" is not "0 establishments": the ZIP list itself
 * changed (302 Vermont ZIPs in 2016, 285 in 2017), and a ZIP can drop out for
 * reasons unrelated to business. A town-year with no row for one of its ZIPs is
 * a labelled gap. This module never fills a missing row with zero.
 */

export type SizeBand = '1-4' | '5-9' | '10-19' | '20+';
export const SIZE_BANDS: readonly SizeBand[] = ['1-4', '5-9', '10-19', '20+'];
export type SizeBands = Record<SizeBand, number | null>;

export class ZbpParseError extends Error {}

/** One CSV line, honouring double quotes (names like "WHITE RIVER JUNCTION, VT"). */
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i] as string;
    if (quoted) {
      if (c === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else quoted = false;
      } else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out;
}

function table(text: string): { header: string[]; rows: string[][] } {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.length > 0);
  return {
    header: splitCsvLine(lines[0] ?? '').map((h) => h.trim().toLowerCase()),
    rows: lines.slice(1).map(splitCsvLine),
  };
}

function need(header: string[], names: string[], what: string): number {
  for (const n of names) {
    const i = header.indexOf(n);
    if (i >= 0) return i;
  }
  throw new ZbpParseError(`The ${what} file has no ${names.join(' or ')} column. Columns: ${header.join(', ')}.`);
}

/** "PLYMOUTH, VT" is Vermont. "Andover, MA" is not, though its ZIP (05501) starts with 05. */
export function isVermontZbpName(name: string): boolean {
  return /,\s*VT\s*$/i.test(name.trim());
}

export interface ZbpTotalsRow {
  readonly zip: string;
  readonly name: string;
  readonly establishments: number;
  readonly vermont: boolean;
}

/** Every row of a totals file, keyed by ZIP. Columns are found by name; layouts differ by era. */
export function parseZbpTotals(text: string): Map<string, ZbpTotalsRow> {
  const { header, rows } = table(text);
  const zipAt = need(header, ['zip'], 'ZBP totals');
  const estAt = need(header, ['est'], 'ZBP totals');
  const nameAt = header.indexOf('name');
  const stateAt = header.indexOf('stabbr');
  const out = new Map<string, ZbpTotalsRow>();
  for (const f of rows) {
    const zip = (f[zipAt] ?? '').trim();
    const est = Number(f[estAt]);
    if (!/^\d{5}$/.test(zip) || !Number.isFinite(est)) {
      throw new ZbpParseError(`Unreadable totals row: ${f.join(',')}`);
    }
    const name = nameAt >= 0 ? (f[nameAt] ?? '') : '';
    const vermont = stateAt >= 0 ? (f[stateAt] ?? '').trim() === 'VT' : isVermontZbpName(name);
    out.set(zip, { zip, name, establishments: est, vermont });
  }
  return out;
}

export interface ZbpDetailRow {
  readonly establishments: number;
  readonly bands: SizeBands;
}

const LARGE_COLUMNS = ['n20_49', 'n50_99', 'n100_249', 'n250_499', 'n500_999', 'n1000'] as const;

/** A numeric cell, or null for "N" and anything else that is not a number. Never 0. */
function cell(raw: string | undefined): number | null {
  const s = (raw ?? '').trim();
  if (s === '' || !/^\d+$/.test(s)) return null;
  return Number(s);
}

/**
 * The all-industries row of each ZIP in a detail file, as four size bands:
 * 1-4, 5-9, 10-19 and 20 or more employees.
 *
 * From 2017 the Bureau withholds some size cells ("N"). The three small bands
 * are read as published, and a withheld one stays null. The 20+ band is the
 * sum of the six large classes when all six are numbers. When some are
 * withheld it is the total minus the three small bands, which is exact because
 * the classes partition the establishments; that derivation needs the total
 * and all three small bands to be real numbers, and it is refused when it
 * would come out below the large classes that are published.
 */
export function parseZbpDetail(text: string): Map<string, ZbpDetailRow> {
  const { header, rows } = table(text);
  const zipAt = need(header, ['zip'], 'ZBP detail');
  const codeAt = need(header, ['naics', 'sic'], 'ZBP detail');
  const estAt = need(header, ['est'], 'ZBP detail');
  const a14 = need(header, ['n1_4', 'n<5'], 'ZBP detail');
  const a59 = need(header, ['n5_9'], 'ZBP detail');
  const a1019 = need(header, ['n10_19'], 'ZBP detail');
  const large = LARGE_COLUMNS.map((c) => need(header, [c], 'ZBP detail'));

  const out = new Map<string, ZbpDetailRow>();
  for (const f of rows) {
    if (!/^-+$/.test((f[codeAt] ?? '').trim())) continue;
    const zip = (f[zipAt] ?? '').trim();
    const est = cell(f[estAt]);
    if (est === null) continue;
    const low = [cell(f[a14]), cell(f[a59]), cell(f[a1019])];
    const big = large.map((i) => cell(f[i]));

    let twentyPlus: number | null = null;
    if (big.every((v) => v !== null)) {
      twentyPlus = (big as number[]).reduce((a, b) => a + b, 0);
    } else if (low.every((v) => v !== null)) {
      const derived = est - (low as number[]).reduce((a, b) => a + b, 0);
      const knownLarge = big.reduce<number>((a, b) => a + (b ?? 0), 0);
      if (derived >= knownLarge) twentyPlus = derived;
    }
    out.set(zip, {
      establishments: est,
      bands: { '1-4': low[0] ?? null, '5-9': low[1] ?? null, '10-19': low[2] ?? null, '20+': twentyPlus },
    });
  }
  return out;
}

/**
 * Header plus the all-industries row of each wanted ZIP, lines unchanged
 * (line endings normalised to LF). Scans bytes rather than decoding a 300 MB
 * string. Used to cut the committed extract out of a detail file.
 */
export function extractVermontTotalRows(file: Buffer, wanted: ReadonlySet<string>): string {
  const out: string[] = [];
  let pos = 0;
  let first = true;
  while (pos < file.length) {
    let end = file.indexOf(10, pos);
    if (end < 0) end = file.length;
    let stop = end;
    if (stop > pos && file[stop - 1] === 13) stop -= 1;
    if (stop > pos) {
      if (first) {
        out.push(file.toString('utf8', pos, stop).replace(/^\uFEFF/, ''));
        first = false;
      } else if (file[pos] === 34 && stop - pos > 12) {
        const zip = file.toString('latin1', pos + 1, pos + 6);
        if (wanted.has(zip)) {
          const line = file.toString('utf8', pos, stop);
          const fields = splitCsvLine(line);
          // The total row is the one whose industry code is all dashes, and it
          // is the second column in the old files and the third in 2019+.
          if (fields.slice(1, 3).some((v) => /^-+$/.test(v))) out.push(line);
        }
      }
    }
    pos = end + 1;
  }
  return `${out.join('\n')}\n`;
}

export interface ZbpYearData {
  /** zip -> establishments, every ZIP the totals file lists for the year. */
  readonly totals: ReadonlyMap<string, number>;
  /** zip -> bands, or null when no size data is held for the year. */
  readonly sizes: ReadonlyMap<string, SizeBands> | null;
}

export interface TownYear {
  readonly establishments: number | null;
  readonly by_size: SizeBands | null;
  readonly zips: string[];
  readonly gap_reason: string | null;
  readonly by_size_gap_reason: string | null;
}

/**
 * One town-year: establishments summed over the town's included ZIPs.
 *
 * A gap, never a zero, when the year has no file, the town has no included ZIP,
 * or any included ZIP has no row that year. The ZIP list is returned either
 * way so a reader can see which ZIPs the number would have used.
 */
export function townEstablishments(
  includedZips: readonly string[],
  year: number,
  data: ZbpYearData | undefined,
): TownYear {
  const zips = [...includedZips];
  const gap = (reason: string): TownYear => ({
    establishments: null,
    by_size: null,
    zips,
    gap_reason: reason,
    by_size_gap_reason: null,
  });

  if (zips.length === 0) {
    return gap('No ZIP Code is at least 80 percent inside this town, so no ZIP count can stand for it.');
  }
  if (!data) return gap(`No ZIP Code Business Patterns file was obtained for ${year}.`);

  const missing = zips.filter((z) => !data.totals.has(z));
  if (missing.length > 0) {
    return gap(
      `ZIP Code Business Patterns has no row for ZIP ${missing.join(', ')} in ${year}. ` +
        `A ZIP with no row is not counted as zero establishments.`,
    );
  }
  const establishments = zips.reduce((sum, z) => sum + (data.totals.get(z) as number), 0);

  if (!data.sizes) {
    return {
      establishments,
      by_size: null,
      zips,
      gap_reason: null,
      by_size_gap_reason: `No size-class file was obtained for ${year}.`,
    };
  }
  const noSizes = zips.filter((z) => !data.sizes?.has(z));
  if (noSizes.length > 0) {
    return {
      establishments,
      by_size: null,
      zips,
      gap_reason: null,
      by_size_gap_reason: `The size-class file has no all-industries row for ZIP ${noSizes.join(', ')} in ${year}.`,
    };
  }
  const by_size = {} as Record<SizeBand, number | null>;
  for (const band of SIZE_BANDS) {
    let total: number | null = 0;
    for (const z of zips) {
      const v = (data.sizes.get(z) as SizeBands)[band];
      if (v === null) {
        total = null;
        break;
      }
      total += v;
    }
    by_size[band] = total;
  }
  return { establishments, by_size, zips, gap_reason: null, by_size_gap_reason: null };
}
