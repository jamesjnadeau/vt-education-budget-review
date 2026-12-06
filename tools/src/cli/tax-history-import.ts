#!/usr/bin/env node
/**
 * Imports town education tax rates, common level of appraisal, equalized grand list and
 * spending per equalized pupil for FY2005-FY2020 (the years before warehouse/tax-rates/).
 *
 *   npm run tax-history:import                   every year
 *   npm run tax-history:import -- --year 2013    one year
 *   npm run tax-history:import -- --check        parse, verify and report; write nothing
 *
 * Where the Tax Department and the Agency of Education disagree, the Tax Department wins
 * (user decision, 2026-12-05). Rates, CLA and grand list are read ONLY from the Tax
 * Department's annual report in intake/tax-rates-history/fy<YYYY>/:
 *
 *   - FY2010-FY2013 and FY2015-FY2020: the `pdftotext -layout` .txt beside the hashed PDF.
 *   - FY2007-FY2009 and FY2014: the report is page scans with no text layer. The figures are
 *     the hand-checked `read-by-eye.yaml` transcription beside the PDF, marked
 *     `read_by_eye: true` in the warehouse.
 *   - FY2005-FY2006: no town table was found; written as a labelled gap.
 *
 * AOE workbooks feed only `spending_per_equalized_pupil`. A year or town with no Tax
 * Department figure is a `not_published` entry, never filled from AOE.
 *
 * Every parsed row is checked against the report's own arithmetic (see `checkRow` and
 * `checkCountyTotals`); a row that fails stops the import.
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';

import { readAllSheetRows } from '../aoe/adm/xlsx.ts';
import { PATHS, rel } from '../paths.ts';
import {
  checkCountyTotals,
  checkRow,
  mergeReport,
  parseBaseRates,
  parseReport,
  townEntity,
  type BaseRates,
  type MergedTown,
  type ReportTables,
} from '../tax-rates/history-parse.ts';
import { parseSpending, type SpendingRow } from '../tax-rates/spending-parse.ts';

const INTAKE = join(PATHS.intake, 'tax-rates-history');
const OUT = join(PATHS.warehouse, 'tax-rates-history');
const FIRST_YEAR = 2005;
const LAST_YEAR = 2020;

/** Years with no Tax Department town table found (docs/economics/sources-reachability.md 3.1). */
const NO_TOWN_TABLE: Readonly<Record<number, string>> = {
  2005:
    'The Tax Department\'s 2005-2006 Biennial Report (the only report for these years on the PVR annual report index) ' +
    'has no town tables, and the index starts at the 2007 report. No Tax Department town figure was found for FY2005.',
  2006:
    'The Tax Department\'s 2005-2006 Biennial Report (the only report for these years on the PVR annual report index) ' +
    'has no town tables, and the index starts at the 2007 report. No Tax Department town figure was found for FY2006.',
};

const SPENDING_NOT_FOUND: Readonly<Record<number, string>> = {
  2005: 'No AOE spending-per-equalized-pupil workbook was found for FY2005 (the cost-effectiveness file for FY2005 returns 404).',
  2006: 'No AOE spending-per-equalized-pupil workbook was found for FY2006 (the cost-effectiveness file for FY2006 returns 404).',
  2011:
    'No AOE spending-per-equalized-pupil workbook was found for FY2011: neither AOE index page lists one and ' +
    'edu-data-per-pupil-spending-fy2011.xlsx returns 404. The Tax Department does not publish this figure.',
  2020:
    'No AOE spending-per-equalized-pupil workbook was found for FY2020 (edu-data-per-pupil-spending-fy2020.xlsx ' +
    'and two FY20 cohort-file names return 404). The Tax Department does not publish this figure.',
};

interface ProvenanceArtifact {
  readonly file?: string;
  readonly sha256?: string;
  readonly retrieved_by?: string;
  readonly document_type?: string;
}

function provenance(dir: string): ProvenanceArtifact[] {
  const file = join(dir, 'provenance.yaml');
  if (!existsSync(file)) throw new Error(`${rel(dir)} has no provenance.yaml. Record the artifacts first.`);
  const data = parseYaml(readFileSync(file, 'utf8')) as { artifacts?: ProvenanceArtifact[] };
  return data.artifacts ?? [];
}

const sha256Of = (file: string): string => createHash('sha256').update(readFileSync(file)).digest('hex');

function verifiedHash(file: string, artifacts: ProvenanceArtifact[]): string {
  const entry = artifacts.find((a) => a.file === basename(file));
  if (!entry?.sha256) throw new Error(`${rel(file)} has no provenance entry with a sha256. Record the artifact first.`);
  const actual = sha256Of(file);
  if (entry.sha256 !== actual) {
    throw new Error(
      `${rel(file)} does not match the sha256 in its provenance. A raw artifact is never ` +
        `edited, so a mismatch means the file changed after it was recorded.`,
    );
  }
  return actual;
}

interface TownRecord {
  readonly slug: string;
  readonly name: string;
  readonly aoe_org_id: string;
}

function readRegistry(): { byName: Map<string, string>; byLea: Map<string, string> } {
  const data = JSON.parse(readFileSync(join(PATHS.registryEntities, 'town.json'), 'utf8')) as {
    records: TownRecord[];
  };
  const byName = new Map<string, string>();
  const byLea = new Map<string, string>();
  for (const r of data.records) {
    byName.set(r.name.toUpperCase(), r.slug);
    byLea.set(r.aoe_org_id, r.slug);
  }
  return { byName, byLea };
}

/** A merged town plus, for a scanned year, how its row was verified. */
type SourcedTown = MergedTown & { readonly read_method?: ReadMethod; readonly note?: string };

/** What a year's Tax Department source gives: merged towns plus what was left out. */
interface TaxYear {
  readonly towns: SourcedTown[];
  readonly read_by_eye: boolean;
  /** Scanned years: rows that were read and rejected, with the reason. Never filled. */
  readonly read_gaps: Array<{ readonly county: string; readonly town: string; readonly reason: string }>;
  readonly base: (BaseRates & { page: number; read_by_eye?: boolean }) | null;
  readonly tables: ReportTables | null;
  readonly incomplete: string[];
  readonly pages: { rates: string; grand_list: string; effective: string; base_rates: number | null };
  readonly source: {
    file: string;
    sha256: string;
    text: string | null;
    transcription: string | null;
    transcription_sha256: string | null;
  };
}

/** Rows the parser reports as unrecognised that are known noise, not towns. */
const KNOWN_NOISE = /\bFD\b|\bFD \d|and Tax|Fire Dist|Tax0 Rates/i;

function basePage(text: string): { base: BaseRates; page: number } | null {
  const pages = text.split('\f');
  const hit = pages
    .map((p, i) => ({ base: parseBaseRates(p), page: i + 1, intro: /Taxes and Tax Rates/i.test(p) }))
    .filter((h) => h.base !== null);
  const best = hit.find((h) => h.intro) ?? hit[0];
  return best ? { base: best.base as BaseRates, page: best.page } : null;
}

/** [79, 80, 81, 83] -> "79-81, 83" */
export function pageRanges(pages: readonly number[]): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && (sorted[j + 1] as number) === (sorted[j] as number) + 1) j++;
    parts.push(j === i ? `${sorted[i]}` : `${sorted[i]}-${sorted[j]}`);
    i = j + 1;
  }
  return parts.join(', ');
}

function pagesOf(text: string): TaxYear['pages'] {
  const out = { rates: [] as number[], grand_list: [] as number[], effective: [] as number[] };
  text.split('\f').forEach((page, i) => {
    const t = parseReport(page);
    const n = i + 1;
    if (t.rates.length > 0 && !out.rates.includes(n)) out.rates.push(n);
    if (t.grandList.length > 0 && !out.grand_list.includes(n)) out.grand_list.push(n);
    if (t.effective.length > 0 && !out.effective.includes(n)) out.effective.push(n);
  });
  return { rates: pageRanges(out.rates), grand_list: pageRanges(out.grand_list), effective: pageRanges(out.effective), base_rates: null };
}

function fromTextLayer(year: number, dir: string, pdf: string, artifacts: ProvenanceArtifact[]): TaxYear {
  const sha = verifiedHash(pdf, artifacts);
  const txt = pdf.replace(/\.pdf$/i, '.txt');
  if (!existsSync(txt)) throw new Error(`${rel(dir)} has the PDF but no ${basename(txt)} (pdftotext -layout output).`);
  const text = readFileSync(txt, 'utf8');
  const tables = parseReport(text);

  const unknown = tables.skipped.filter((s) => s.reason === 'unrecognised row' && !KNOWN_NOISE.test(s.line));
  if (unknown.length > 0) {
    throw new Error(
      `FY${year}: ${unknown.length} table row(s) did not parse:\n` + unknown.map((u) => `  [${u.table} ${u.county}] ${u.line}`).join('\n'),
    );
  }

  const merged = mergeReport(tables);
  const base = basePage(text);
  const pages = { ...pagesOf(text), base_rates: base?.page ?? null };
  return {
    towns: merged.towns,
    read_by_eye: false,
    read_gaps: [],
    base: base ? { ...base.base, page: base.page } : null,
    tables,
    incomplete: merged.incomplete.map((i) => i.town),
    pages,
    source: { file: rel(pdf), sha256: sha, text: rel(txt), transcription: null, transcription_sha256: null },
  };
}

type ReadMethod = 'hand_read_twice' | 'ocr_machine_verified';

interface TranscribedRow {
  readonly county: string;
  readonly town: string;
  /** Null in the FY2007-FY2008 reports, which print no parcel count. */
  readonly parcels: number | null;
  readonly education_grand_list: number;
  readonly cla_percent: number;
  readonly cod: number;
  readonly equalized_grand_list: number;
  readonly homestead_taxes: number;
  readonly nonresidential_taxes: number;
  readonly homestead_rate: number;
  readonly nonresidential_rate: number;
  readonly effective_homestead_rate?: number | null;
  readonly effective_nonresidential_rate?: number | null;
  readonly active_tif?: boolean;
  /** `hand_read_twice`: read from two separately cropped page images that agree digit for digit.
   *  `ocr_machine_verified`: two OCR runs agree in every field and the report's own arithmetic holds. */
  readonly read_method: ReadMethod;
  readonly note?: string;
}

interface Transcription {
  readonly schema_version: string;
  readonly fiscal_year: number;
  readonly pdf: string;
  readonly pdf_sha256: string;
  readonly method: string;
  readonly pages: { rates: number[]; grand_list: number[]; effective: number[] };
  readonly statewide_base: {
    readonly homestead_rate: number;
    readonly nonresidential_rate: number | null;
    readonly property_yield: number | null;
    readonly page: number;
    readonly sentence: string;
  } | null;
  readonly county_totals?: Array<Record<string, number | string>>;
  /** Rows that were read and then rejected, with why. Listed in `not_published`, never filled. */
  readonly gaps?: Array<{ readonly county: string; readonly town: string; readonly reason: string }>;
  readonly rows: TranscribedRow[];
}

function fromTranscription(year: number, dir: string, pdf: string, artifacts: ProvenanceArtifact[]): TaxYear | null {
  const sha = verifiedHash(pdf, artifacts);
  const file = join(dir, 'read-by-eye.yaml');
  if (!existsSync(file)) return null;
  const t = parseYaml(readFileSync(file, 'utf8')) as Transcription;
  if (t.pdf_sha256 !== sha) throw new Error(`${rel(file)} was transcribed from a different PDF than ${basename(pdf)} (sha256 mismatch).`);
  if (t.fiscal_year !== year) throw new Error(`${rel(file)} says FY${t.fiscal_year}, expected FY${year}.`);

  const round = (n: number, p: number): number => Math.round(n * 10 ** p) / 10 ** p;
  const towns: SourcedTown[] = t.rows.map((r) => {
    const cla = round(r.cla_percent / 100, 6);
    const hsX = round(r.homestead_rate * cla, 4);
    const nrX = round(r.nonresidential_rate * cla, 4);
    const eh = r.effective_homestead_rate ?? null;
    const en = r.effective_nonresidential_rate ?? null;
    return {
      town: r.town,
      county: r.county,
      homestead_rate: r.homestead_rate,
      nonresidential_rate: r.nonresidential_rate,
      cla,
      cla_percent: r.cla_percent,
      equalized_grand_list: r.equalized_grand_list,
      education_grand_list: r.education_grand_list,
      parcels: r.parcels,
      cod: r.cod,
      active_tif: r.active_tif ?? false,
      homestead_taxes: r.homestead_taxes,
      nonresidential_taxes: r.nonresidential_taxes,
      effective_homestead_rate: eh,
      effective_nonresidential_rate: en,
      homestead_rate_x_cla: hsX,
      nonresidential_rate_x_cla: nrX,
      published_effective_matches: eh === null || en === null ? null : Math.abs(eh - hsX) <= 0.0005 && Math.abs(en - nrX) <= 0.0005,
      read_method: r.read_method,
      ...(r.note ? { note: r.note } : {}),
    };
  });
  return {
    towns,
    read_by_eye: true,
    read_gaps: t.gaps ?? [],
    base: t.statewide_base
      ? {
          homestead_rate: t.statewide_base.homestead_rate,
          nonresidential_rate: t.statewide_base.nonresidential_rate,
          property_yield: t.statewide_base.property_yield,
          sentence: t.statewide_base.sentence,
          page: t.statewide_base.page,
          read_by_eye: true,
        }
      : null,
    tables: null,
    incomplete: [],
    pages: {
      rates: pageRanges(t.pages.rates),
      grand_list: pageRanges(t.pages.grand_list),
      effective: pageRanges(t.pages.effective),
      base_rates: t.statewide_base?.page ?? null,
    },
    source: { file: rel(pdf), sha256: sha, text: null, transcription: rel(file), transcription_sha256: sha256Of(file) },
  };
}

interface SpendingYear {
  readonly file: string;
  readonly sha256: string;
  readonly sheet: string;
  readonly rows: SpendingRow[];
}

async function readSpending(dir: string, artifacts: ProvenanceArtifact[]): Promise<SpendingYear | null> {
  const books = readdirSync(dir).filter((n) => /\.xlsx$/i.test(n));
  if (books.length === 0) return null;
  if (books.length > 1) throw new Error(`${rel(dir)} holds ${books.length} workbooks; expected one.`);
  const file = join(dir, books[0] as string);
  const sha = verifiedHash(file, artifacts);
  const sheets = await readAllSheetRows(file);
  const candidates = sheets.filter((s) => s.rows.some((r) => r.some((c) => typeof c === 'string' && /^(?:LEA ID|LEA)$/i.test(c.trim()))));
  if (candidates.length !== 1) {
    throw new Error(`${rel(file)}: expected exactly one sheet with an LEA column, found ${candidates.length} (${sheets.map((s) => s.name).join(', ')}).`);
  }
  const sheet = candidates[0] as { name: string; rows: (string | number | null)[][] };
  return { file: rel(file), sha256: sha, sheet: sheet.name, rows: parseSpending(sheet.rows) };
}

function problemsOf(year: number, tax: TaxYear): string[] {
  const out: string[] = [];
  for (const t of tax.towns) for (const p of checkRow(t)) out.push(`FY${year} ${t.county}: ${p.detail}`);
  if (tax.tables) {
    for (const p of checkCountyTotals(tax.tables)) {
      out.push(`FY${year} ${p.county} ${p.table} ${p.field}: rows sum to ${p.summed}, the report prints ${p.printed}`);
    }
  }
  return out;
}

async function importYear(year: number, check: boolean): Promise<{ year: number; summary: string }> {
  const dir = join(INTAKE, `fy${year}`);
  const registry = readRegistry();
  const today = new Date().toISOString().slice(0, 10);
  const notPublished: Array<Record<string, unknown>> = [];

  // --- Tax Department -----------------------------------------------------------------
  let tax: TaxYear | null = null;
  let scannedGap: { file: string; sha256: string } | null = null;
  let artifacts: ProvenanceArtifact[] = [];
  if (existsSync(dir)) {
    artifacts = provenance(dir);
    const pdfs = readdirSync(dir).filter((n) => /\.pdf$/i.test(n));
    if (pdfs.length !== 1) throw new Error(`${rel(dir)} holds ${pdfs.length} PDFs; expected the one annual report.`);
    const pdf = join(dir, pdfs[0] as string);
    const hasText = existsSync(pdf.replace(/\.pdf$/i, '.txt'));
    tax = hasText ? fromTextLayer(year, dir, pdf, artifacts) : fromTranscription(year, dir, pdf, artifacts);
    if (tax === null) scannedGap = { file: rel(pdf), sha256: verifiedHash(pdf, artifacts) };
  } else if (NO_TOWN_TABLE[year] === undefined) {
    throw new Error(`No ${rel(dir)} and no recorded reason that FY${year} has no town table.`);
  }

  if (tax === null) {
    notPublished.push({
      field: 'tax_rates',
      scope: 'year',
      reason:
        NO_TOWN_TABLE[year] ??
        `The Tax Department report for FY${year} is page scans with no text layer, and no hand-checked transcription of its town tables ` +
          `could be made reliably. Left as a gap; the rates are not filled from AOE.`,
    });
  } else {
    const problems = problemsOf(year, tax);
    if (problems.length > 0) throw new Error(`FY${year}: the report's own arithmetic fails for ${problems.length} check(s):\n  ${problems.slice(0, 12).join('\n  ')}`);
  }

  // --- AOE spending -----------------------------------------------------------------
  const spending = existsSync(dir) ? await readSpending(dir, artifacts) : null;
  const spendingBySlug = new Map<string, number>();
  const zeroSpending: string[] = [];
  const noTownRow: string[] = [];
  if (spending) {
    for (const r of spending.rows) {
      const slug = registry.byLea.get(r.lea);
      if (slug === undefined) continue; // a union district or other non-town id
      if (r.spending_per_equalized_pupil === null) zeroSpending.push(slug);
      else spendingBySlug.set(slug, r.spending_per_equalized_pupil);
    }
  } else {
    notPublished.push({
      field: 'spending_per_equalized_pupil',
      scope: 'year',
      reason: SPENDING_NOT_FOUND[year] ?? `No AOE spending-per-equalized-pupil workbook was found for FY${year}.`,
    });
  }

  // --- join, by registry entity ------------------------------------------------------
  const unplaced: string[] = [];
  const entities = new Map<string, SourcedTown>();
  for (const t of tax?.towns ?? []) {
    const slug = townEntity(t.town, registry.byName);
    if (slug === null) {
      unplaced.push(t.town);
      continue;
    }
    if (entities.has(slug)) throw new Error(`FY${year}: ${t.town} and ${entities.get(slug)?.town} both map to ${slug}`);
    entities.set(slug, t);
  }

  // A scanned year is read for some towns only. Every other registry town is a labelled gap,
  // and a row that was read but failed the report's own arithmetic is a gap with its reason.
  if (tax?.read_by_eye) {
    const gapSlugs = new Set<string>();
    for (const g of tax.read_gaps) {
      const slug = townEntity(g.town, registry.byName);
      if (slug === null) throw new Error(`FY${year}: gap for ${g.town} (${g.county}) matches no registry town`);
      if (entities.has(slug)) throw new Error(`FY${year}: ${g.town} is both a read row and a gap`);
      gapSlugs.add(slug);
      notPublished.push({ field: 'tax_rates', scope: 'towns', entities: [slug], reason: g.reason });
    }
    const unread = [...new Set(registry.byName.values())].filter((slug) => !entities.has(slug) && !gapSlugs.has(slug)).sort();
    if (unread.length > 0) {
      notPublished.push({
        field: 'tax_rates',
        scope: 'towns',
        entities: unread,
        reason:
          `The FY${year} Tax Department report is page scans with no text layer. Only the towns that were read by hand twice, ` +
          `or read by OCR twice with the report's own arithmetic holding, are filled. These towns have neither, so they stay a gap and are not filled from AOE.`,
      });
    }
  }

  const baseRate = tax?.base?.homestead_rate ?? null;
  const towns = [...entities.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([slug, t]) => ({
      entity: slug,
      homestead_rate: t.homestead_rate,
      nonresidential_rate: t.nonresidential_rate,
      cla: t.cla,
      equalized_grand_list: t.equalized_grand_list,
      effective_homestead_rate: t.effective_homestead_rate,
      effective_nonresidential_rate: t.effective_nonresidential_rate,
      active_tif: t.active_tif,
      spending_per_equalized_pupil: spendingBySlug.get(slug) ?? null,
      statewide_base_rate: baseRate,
      ...(t.read_method === 'hand_read_twice' ? { read_by_eye: true } : {}),
      ...(t.read_method ? { read_method: t.read_method } : {}),
      ...(t.note ? { note: t.note } : {}),
    }));

  if (spending) {
    for (const t of towns) if (t.spending_per_equalized_pupil === null) noTownRow.push(t.entity);
    const zero = noTownRow.filter((e) => zeroSpending.includes(e));
    const missing = noTownRow.filter((e) => !zeroSpending.includes(e));
    if (missing.length > 0) {
      notPublished.push({
        field: 'spending_per_equalized_pupil',
        scope: 'towns',
        entities: missing,
        reason:
          `The AOE workbook ${basename(spending.file)} has no town-school-district row for these towns that year ` +
          `(their pupils belong to a union or other district, or the town is not listed).`,
      });
    }
    if (zero.length > 0) {
      notPublished.push({
        field: 'spending_per_equalized_pupil',
        scope: 'towns',
        entities: zero,
        reason:
          `The AOE workbook prints 0 for these towns' own district rows (a gore or unorganized place has no pupils; for a town in a union ` +
          `district the pupils are counted on the union's row). A printed 0 is no figure, not $0 per pupil.`,
      });
    }
    }

  const spendingOnly = [...spendingBySlug.entries()]
    .filter(([slug]) => !entities.has(slug))
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([entity, spending_per_equalized_pupil]) => ({ entity, spending_per_equalized_pupil }));

  const record: Record<string, unknown> = {
    schema_version: '1.0',
    fiscal_year: year,
    source: {
      tax_department: scannedGap
        ? {
            file: scannedGap.file,
            sha256: scannedGap.sha256,
            text: null,
            transcription: null,
            pages: null,
          }
        : tax
        ? {
            file: tax.source.file,
            sha256: tax.source.sha256,
            text: tax.source.text,
            transcription: tax.source.transcription,
            ...(tax.source.transcription_sha256 ? { transcription_sha256: tax.source.transcription_sha256 } : {}),
            pages: tax.pages,
          }
        : null,
      aoe_spending: spending
        ? {
            file: spending.file,
            sha256: spending.sha256,
            sheet: spending.sheet,
            ...(year === 2019
              ? {
                  note:
                    'The workbook is the FY19 report ("FY19 Cohort School Spending by School Type v2 Web") but every column heading in it still says "FY 2018". ' +
                    'Its values differ from the FY2018 workbook for 110 of 117 town districts, so it is taken as FY2019 data under a stale heading. ' +
                    'Plymouth has no row: its pupils are in Windsor Central MUSD 76A/76B.',
                }
              : {}),
          }
        : null,
    },
    statewide_base: tax?.base
      ? {
          homestead_rate: tax.base.homestead_rate,
          nonresidential_rate: tax.base.nonresidential_rate,
          property_yield: tax.base.property_yield,
          source_page: tax.base.page,
          sentence: tax.base.sentence,
          ...(tax.read_by_eye ? { read_by_eye: true } : {}),
          note: baseNote(year),
        }
      : null,
    towns,
    not_published: notPublished,
    ...(spendingOnly.length > 0 ? { spending_without_tax_data: spendingOnly } : {}),
    ...(unplaced.length > 0 ? { unplaced: [...new Set(unplaced)].sort() } : {}),
    ...(tax && tax.incomplete.length > 0 ? { no_grand_list: [...new Set(tax.incomplete)].sort() } : {}),
    extracted_by: 'tools/src/cli/tax-history-import.ts (npm run tax-history:import)',
    extracted_date: today,
  };

  const out = join(OUT, `fy${year}.yaml`);
  if (!check) {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, `${header(year, tax)}\n${stringifyYaml(record, { lineWidth: 100 })}`, 'utf8');
  }
  return {
    year,
    summary:
      `FY${year}: ${towns.length} town(s)` +
      `${tax?.read_by_eye ? ' [read by eye]' : tax ? ' [text layer]' : ' [gap]'}, ` +
      `spending for ${towns.filter((t) => t.spending_per_equalized_pupil !== null).length}` +
      `${spendingOnly.length > 0 ? ` (+${spendingOnly.length} without tax data)` : ''}, ` +
      `base ${baseRate ?? 'none'}` +
      `${unplaced.length > 0 ? `, unplaced: ${[...new Set(unplaced)].join('; ')}` : ''}` +
      `${tax && tax.incomplete.length > 0 ? `, no grand list: ${tax.incomplete.length}` : ''}`,
  };
}

function baseNote(year: number): string | null {
  if (year === 2010) {
    return (
      'This report states 0.87/1.36 for tax year 2009. The FY2012 and FY2013 reports\' base-rate tables list 0.86/1.35 for the row they label FY10 ' +
      '(and print the homestead and nonresidential columns in the opposite order), so the Department\'s own tables disagree for this year. ' +
      'The report for the year itself is used.'
    );
  }
  if (year >= 2017) {
    return (
      'From tax year 2016 the homestead rate is driven by the homestead property yield; the base rate stays 1.00. ' +
      'A town\'s equalized rate relative to this base is therefore spending per pupil relative to the yield, not the pre-2016 spending adjustment.'
    );
  }
  return null;
}

function header(year: number, tax: TaxYear | null): string {
  const lines = [
    `# FY${year} town education tax rates, common level of appraisal, equalized grand list and`,
    `# spending per equalized pupil.`,
    `#`,
  ];
  if (tax) {
    lines.push(
      `# Rates, CLA and grand list: Vermont Department of Taxes annual report, ${tax.source.file}`,
      tax.read_by_eye
        ? `# (a scan with no text layer, read from page images: ${tax.source.transcription}). Each town below says how it was verified:\n# read_method hand_read_twice (read_by_eye: true) or ocr_machine_verified. Towns with neither are listed under not_published.`
        : `# (text layer: ${tax.source.text}).`,
    );
  } else {
    lines.push(`# No Tax Department town table was found for this year (see not_published).`);
  }
  lines.push(
    `# Spending per equalized pupil: Agency of Education workbook (the Tax Department does not publish it).`,
    `# Where the two sources disagree about a rate, the Tax Department is used; AOE never fills a Tax Department gap.`,
    `#`,
    `# CLA is a fraction (1.025 = 102.50%). Rates are per $100. equalized_grand_list is as printed (1% of value).`,
    `# Do not hand-edit: re-run npm run tax-history:import so the record matches the hashed artifacts.`,
  );
  return lines.join('\n');
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  const check = argv.includes('--check');
  const yearAt = argv.indexOf('--year');
  const only = yearAt >= 0 ? Number(argv[yearAt + 1]) : null;
  const years: number[] = [];
  for (let y = FIRST_YEAR; y <= LAST_YEAR; y++) {
    if (only === null || y === only) years.push(y);
  }
  if (years.length === 0) {
    console.error(`FY${only} is outside FY${FIRST_YEAR}-FY${LAST_YEAR}.`);
    return 1;
  }
  let failed = 0;
  for (const y of years) {
    try {
      const r = await importYear(y, check);
      console.log(r.summary);
    } catch (error) {
      failed++;
      console.error(`FY${y}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  console.log(check ? '\nchecked.' : '\nimported.');
  return failed > 0 ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(`\n${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  },
);
