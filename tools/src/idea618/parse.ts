/**
 * Parses the Vermont rows of two IDEA Section 618 Part B child count files
 * (data.ed.gov), as cut by intake/federal-gap-data/extract_vermont.py.
 *
 * LEA file (one row per local education agency): a few note lines, a blank
 * line, then a header starting "School Year". Cells are counts, or -8 (hidden:
 * small cell), -9 (flagged for data quality), or empty (the agency did not
 * report). Only the school-age (5 to 21) columns are read: AIR's student counts
 * reproduce at those ages, and the early childhood columns are a separate
 * count of ages 3 to 5.
 *
 * State file (one row per educational environment and disability type): the
 * "Total, School Age" environment, ages 5 to 21, is the statewide count. It is
 * not suppressed.
 *
 * The header is pinned, because a shifted column would put one disability's
 * count under another's name. A cell that is none of the above throws.
 */

import { DISABILITY_TYPES, type DisabilityType, type IdeaCell } from '@vt-budget/model';

import { parseCsv } from '../small-sparse/enrollment.ts';

/** The IDEA label for each type, as it appears after "School Age " in the LEA header. */
export const TYPE_LABELS: Readonly<Record<DisabilityType, string>> = {
  autism: 'Autism',
  deaf_blindness: 'Deaf-blindness',
  developmental_delay: 'Developmental delay',
  emotional_disturbance: 'Emotional disturbance',
  hearing_impairment: 'Hearing impairment',
  intellectual_disability: 'Intellectual disability',
  multiple_disabilities: 'Multiple disabilities',
  orthopedic_impairment: 'Orthopedic impairment',
  other_health_impairment: 'Other health impairment',
  specific_learning_disability: 'Specific learning disability',
  speech_or_language_impairment: 'Speech or language impairment',
  traumatic_brain_injury: 'Traumatic brain injury',
  visual_impairment: 'Visual impairment',
};

const LEA_ID_COLUMNS = ['School Year', 'State FIPS Code', 'State Name', 'LEA Name', 'State LEA ID', 'NCES LEA ID'] as const;
const SCHOOL_AGE_TOTAL = 'School Age All Disabilities';

export interface LeaRow {
  /** 1-based line in the Vermont file, so a reader can find it. */
  readonly source_row: number;
  readonly lea_name: string;
  readonly state_lea_id: string;
  readonly nces_lea_id: string;
  readonly school_age_total: IdeaCell;
  readonly by_type: Readonly<Record<DisabilityType, IdeaCell>>;
}

export interface LeaFile {
  readonly school_year: string;
  readonly extraction_date: string;
  readonly rows: ReadonlyArray<LeaRow>;
}

export function parseCell(raw: string, where: string): IdeaCell {
  const s = raw.trim();
  if (s === '') return 'not_reported';
  if (s === '-8') return 'suppressed';
  if (s === '-9') return 'flagged';
  if (/^[0-9]+$/.test(s)) return Number(s);
  throw new Error(`${where}: "${raw}" is not a count, -8, -9 or empty`);
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function parseLeaFile(text: string): LeaFile {
  const rows = parseCsv(stripBom(text));
  const headerAt = rows.findIndex((r) => r[0] === 'School Year');
  if (headerAt < 0) throw new Error('LEA file: no header row beginning "School Year"');
  const header = rows[headerAt] as string[];
  LEA_ID_COLUMNS.forEach((name, i) => {
    if (header[i] !== name) {
      throw new Error(`LEA file: header column ${i + 1} is "${header[i]}", expected "${name}"`);
    }
  });
  const col = (name: string): number => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`LEA file: no column "${name}"`);
    return i;
  };
  const totalCol = col(SCHOOL_AGE_TOTAL);
  const typeCols = DISABILITY_TYPES.map((t) => [t, col(`School Age ${TYPE_LABELS[t]}`)] as const);

  const extraction = rows.slice(0, headerAt).find((r) => r[0] === 'Extraction Date:')?.[1];
  if (!extraction) throw new Error('LEA file: no "Extraction Date:" note line');

  const out: LeaRow[] = [];
  const years = new Set<string>();
  rows.slice(headerAt + 1).forEach((r, i) => {
    if (r.length < header.length - 1 || r[0] === '') return;
    const source_row = headerAt + i + 2;
    const where = `LEA file row ${source_row} (${r[4]})`;
    if (r[1] !== '50' || (r[2] ?? '').toLowerCase() !== 'vermont') throw new Error(`${where}: not a Vermont row`);
    years.add(r[0] as string);
    const by_type = {} as Record<DisabilityType, IdeaCell>;
    for (const [t, c] of typeCols) by_type[t] = parseCell(r[c] ?? '', `${where}, ${TYPE_LABELS[t]}`);
    out.push({
      source_row,
      lea_name: (r[3] as string).trim(),
      state_lea_id: (r[4] as string).trim(),
      nces_lea_id: (r[5] as string).trim(),
      school_age_total: parseCell(r[totalCol] ?? '', `${where}, ${SCHOOL_AGE_TOTAL}`),
      by_type,
    });
  });
  if (out.length === 0) throw new Error('LEA file: no data rows');
  if (years.size !== 1) throw new Error(`LEA file: expected one school year, found ${[...years].join(', ')}`);
  const ids = out.map((r) => r.state_lea_id);
  if (new Set(ids).size !== ids.length) throw new Error('LEA file: a State LEA ID appears twice');
  return { school_year: [...years][0] as string, extraction_date: extraction, rows: out };
}

export interface StateCounts {
  readonly school_year: string;
  readonly school_age_total: number;
  readonly by_type: Readonly<Record<DisabilityType, number>>;
}

/** Column that holds ages 5 to 21 in the state file, and the environment row that totals them. */
const STATE_AGE_COLUMN = 'Age 5 (School Age)-21';
const STATE_TOTAL_ENVIRONMENT = 'Total, School Age';

export function parseStateFile(text: string): StateCounts {
  const rows = parseCsv(stripBom(text));
  const headerAt = rows.findIndex((r) => r[0] === 'Year' && r[1] === 'State Name');
  if (headerAt < 0) throw new Error('State file: no header row beginning "Year, State Name"');
  const header = rows[headerAt] as string[];
  const env = header.indexOf('SEA Education Environment');
  const cat = header.indexOf('SEA Disability Category');
  const age = header.indexOf(STATE_AGE_COLUMN);
  if (env < 0 || cat < 0 || age < 0) {
    throw new Error(`State file: missing "SEA Education Environment", "SEA Disability Category" or "${STATE_AGE_COLUMN}"`);
  }
  const byLabel = new Map<string, number>();
  let year = '';
  for (const r of rows.slice(headerAt + 1)) {
    if (r[env] !== STATE_TOTAL_ENVIRONMENT) continue;
    if ((r[1] ?? '').toLowerCase() !== 'vermont') throw new Error(`State file: a ${r[1]} row in the Vermont cut`);
    const raw = (r[age] ?? '').trim();
    if (!/^[0-9]+$/.test(raw)) throw new Error(`State file: "${raw}" is not a count (${r[cat]})`);
    byLabel.set(r[cat] as string, Number(raw));
    // The state file labels a year by the fall the count was taken ("2024" is school year 2024-2025).
    if (!/^[0-9]{4}$/.test(r[0] ?? '')) throw new Error(`State file: Year "${r[0]}" is not a four-digit year`);
    year = `${r[0]}-${Number(r[0]) + 1}`;
  }
  const total = byLabel.get('All Disabilities');
  if (total === undefined) throw new Error('State file: no "All Disabilities" row in the school-age total');
  const by_type = {} as Record<DisabilityType, number>;
  for (const t of DISABILITY_TYPES) {
    const v = byLabel.get(TYPE_LABELS[t]);
    if (v === undefined) throw new Error(`State file: no "${TYPE_LABELS[t]}" row in the school-age total`);
    by_type[t] = v;
  }
  const sum = DISABILITY_TYPES.reduce((n, t) => n + by_type[t], 0);
  if (sum !== total) throw new Error(`State file: the 13 types add to ${sum}, not the ${total} stated`);
  return { school_year: year, school_age_total: total, by_type };
}
