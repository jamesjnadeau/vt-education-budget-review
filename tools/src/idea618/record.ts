/**
 * Builds one warehouse record per school year from the parsed IDEA files.
 *
 * The record is a transcription: each agency's school-age total and 13
 * disability-type cells as the file prints them (a count, or "suppressed",
 * "flagged" or "not_reported"). It does NOT sort types into AIR's groups or
 * compute ranges; that is model/src/special-ed-groups.ts, so the sorting can
 * be corrected without re-importing. Findings (an agency whose hidden cells
 * cannot fit in its own total, a prefix on an ID) are named under
 * `discrepancies` and nothing is corrected.
 *
 * Agencies are joined to the registry on AOE ID. The 2024-25 file prints one
 * ID with a "VT-" prefix ("VT-J105"); the prefix is stripped for the join and
 * the ID is kept as published.
 */

import { DISABILITY_TYPES, groupRanges, type DisabilityType, type IdeaCell } from '@vt-budget/model';

import type { RegistryEntity } from '../registry/types.ts';
import { slugsByAoeId } from '../aoe/staff-fte/record.ts';
import type { LeaFile, StateCounts } from './parse.ts';

export interface LeaRecord {
  readonly state_lea_id: string;
  readonly name: string;
  readonly nces_lea_id: string;
  readonly entity: string | null;
  readonly school_age_total: IdeaCell;
  readonly by_type: Readonly<Record<DisabilityType, IdeaCell>>;
}

export type DiscrepancyKind = 'lea_id_prefix' | 'hidden_cells_exceed_total' | 'visible_cells_not_total';

export interface Discrepancy {
  readonly kind: DiscrepancyKind;
  readonly state_lea_id: string;
  readonly row: number;
  readonly note: string;
}

export interface IdeaRecord {
  readonly schema_version: '1.0';
  readonly source: { readonly lea_file: string; readonly state_file: string | null };
  readonly school_year_as_published: string;
  readonly fiscal_year: number;
  readonly lea_extraction_date_as_published: string;
  readonly statewide: {
    readonly school_age_total: number;
    readonly by_type: Readonly<Record<DisabilityType, number>>;
  } | null;
  readonly leas: ReadonlyArray<LeaRecord>;
  readonly discrepancies: ReadonlyArray<Discrepancy>;
  readonly unresolved_leas: ReadonlyArray<{ readonly state_lea_id: string; readonly name: string; readonly note: string }>;
  readonly extracted_by: string;
}

export interface BuildOptions {
  readonly lea_source: string;
  readonly state_source: string | null;
  readonly registry: ReadonlyMap<string, RegistryEntity>;
  readonly extracted_by: string;
}

/** "2024-2025" is FY2025: the year the school year ends in. */
export function fiscalYearOf(schoolYear: string): number {
  const m = /^(\d{4})-(\d{4})$/.exec(schoolYear);
  if (!m || Number(m[2]) !== Number(m[1]) + 1) throw new Error(`"${schoolYear}" is not a school year like 2024-2025`);
  return Number(m[2]);
}

export function buildYear(lea: LeaFile, state: StateCounts | null, opts: BuildOptions): IdeaRecord {
  if (state && state.school_year !== lea.school_year) {
    throw new Error(`State file is for ${state.school_year} but the LEA file is for ${lea.school_year}`);
  }
  const slugs = slugsByAoeId(opts.registry);
  const discrepancies: Discrepancy[] = [];
  const unresolved: IdeaRecord['unresolved_leas'][number][] = [];
  const leas: LeaRecord[] = lea.rows.map((r) => {
    const joinId = r.state_lea_id.replace(/^VT-/, '').toUpperCase();
    if (joinId !== r.state_lea_id.toUpperCase()) {
      discrepancies.push({
        kind: 'lea_id_prefix',
        state_lea_id: r.state_lea_id,
        row: r.source_row,
        note: `Printed as "${r.state_lea_id}" (other years print "${joinId}"); joined to the registry without the prefix.`,
      });
    }
    const entity = slugs.get(joinId) ?? null;
    if (entity === null) {
      unresolved.push({
        state_lea_id: r.state_lea_id,
        name: r.lea_name,
        note: `AOE ID "${joinId}" matches no registry record. Kept with entity null.`,
      });
    }
    const counts = { school_age_total: r.school_age_total, by_type: r.by_type };
    if (!groupRanges(counts).consistent) {
      discrepancies.push({
        kind: 'hidden_cells_exceed_total',
        state_lea_id: r.state_lea_id,
        row: r.source_row,
        note: 'The hidden cells (each at least 1) do not fit in what the stated total leaves after the visible cells. Kept as published.',
      });
    }
    const cells = DISABILITY_TYPES.map((t) => r.by_type[t]);
    if (typeof r.school_age_total === 'number' && cells.every((c) => typeof c === 'number')) {
      const sum = cells.reduce((n: number, c) => n + (c as number), 0);
      if (sum !== r.school_age_total) {
        discrepancies.push({
          kind: 'visible_cells_not_total',
          state_lea_id: r.state_lea_id,
          row: r.source_row,
          note: `All 13 cells are visible and add to ${sum}, but the stated total is ${r.school_age_total}.`,
        });
      }
    }
    return {
      state_lea_id: r.state_lea_id,
      name: r.lea_name,
      nces_lea_id: r.nces_lea_id,
      entity,
      school_age_total: r.school_age_total,
      by_type: r.by_type,
    };
  });
  return {
    schema_version: '1.0',
    source: { lea_file: opts.lea_source, state_file: state ? opts.state_source : null },
    school_year_as_published: lea.school_year,
    fiscal_year: fiscalYearOf(lea.school_year),
    lea_extraction_date_as_published: lea.extraction_date,
    statewide: state ? { school_age_total: state.school_age_total, by_type: state.by_type } : null,
    leas,
    discrepancies,
    unresolved_leas: unresolved,
    extracted_by: opts.extracted_by,
  };
}
