/**
 * The seven stage 2 rows: chronic absence by district and by supervisory union, attendance and
 * four-year graduation by supervisory union. Design: the stage 2 spec section "Stage 2 findings
 * and decisions (2026-12-09)", items 8-10.
 *
 *  - A district or group rate is a quotient of summed counts. A percent is never averaged and
 *    never rebuilt from another percent.
 *  - A hidden figure is never worked back out: a district with one hidden school is withheld,
 *    and a group with one is not totaled. Nothing is taken from a union total minus its schools.
 *  - A union's figure is read from the union's own row, found by its `aoe_org_id` alone. A union
 *    with no row under that id that year is "not published"; nothing is matched by name.
 *
 * Choices this file makes where the brief leaves room:
 *  - A school whose two counts are both 0 has no rate: `rate_state` 'not_published', count 0.
 *    It is a gap in the file, not a school with no pupils, so nothing is built without it: its
 *    district is `not_published` and its group `not_totaled` / `part_missing` (a hidden count
 *    elsewhere in the group still makes it `cannot_be_totaled`). Both cells list the schools, so
 *    the reader sees which has no figure. A union row of 0 and 0 is `not_published`, and the
 *    group's union total treats it as a union with no row.
 *  - When the file has no earlier year, the group cell is `not_published` too (or `hidden`).
 *  - A school listed under a union rate (`unionRateRow`) has `count` 0: the file gives no count.
 *  - A group cell that can be totaled lists only its schools with no district, with the note
 *    `includes_school_without_district`, as the enrollment rows do. A `cannot_be_totaled` group
 *    cell lists all of the group's schools, the hidden ones marked by `rate_state`.
 */
import type { Registry } from '../registry/types.ts';
import type { AbsenceCounts, ChronicRead } from './chronic-read.ts';
import { pickEarlierYear } from './earlier-year.ts';
import { rollupYear, type SchoolRef, type YearRollup } from './rollup.ts';
import type { RateValue, StudentInfoRead } from './student-info-read.ts';
import type {
  CellNote,
  CellState,
  CommitteeForCompare,
  CompareCell,
  CompareRow,
  CompareRowDef,
  EarlierBasis,
  JointDistrict,
  SourceRef,
} from './types.ts';
import type { GroupUnion } from './unions.ts';

export interface MeasureContext {
  readonly committee: CommitteeForCompare;
  readonly committees: readonly CommitteeForCompare[];
  readonly registry: Registry;
  readonly joint: readonly JointDistrict[];
  readonly unions: readonly GroupUnion[];
}

// ------------------------------------------------------------ small helpers
// Exported for the state test rows (assessment-rows.ts), which follow the same conventions.

export function cell(state: CellState, over: Partial<CompareCell> = {}): CompareCell {
  return { state, value: null, low: null, high: null, reason: null, notes: [], year: null, schools: [], ...over };
}

export const hiddenCell = (): CompareCell => cell('hidden', { reason: 'one_member' });

/** School year label for a file year: file year N is school year N-1 to N. */
export function schoolYear(fileYear: number): string {
  return `${fileYear - 1}-${String(fileYear).slice(-2)}`;
}

export const byId = (a: SchoolRef, b: SchoolRef): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export interface RowYear {
  readonly fileYear: number | null;
  readonly basis: EarlierBasis | null;
}

/** `latest` is the last year the reader found; `earlier` is pickEarlierYear over the same years. */
export function rowYear(def: CompareRowDef, years: readonly number[]): RowYear {
  const latest = years[years.length - 1];
  if (latest === undefined) return { fileYear: null, basis: null };
  if (def.year !== 'earlier') return { fileYear: latest, basis: null };
  const pick = pickEarlierYear(years, def.timing ?? 'full_year', latest);
  return pick ? { fileYear: pick.file_year, basis: pick.basis } : { fileYear: null, basis: null };
}

export function baseRow(def: CompareRowDef, y: RowYear, source: SourceRef) {
  return {
    id: def.id,
    heading: def.heading,
    label: def.label,
    unit: def.unit,
    dataset: def.dataset,
    school_year: y.fileYear === null ? null : schoolYear(y.fileYear),
    year: def.year,
    fall_year: null,
    earlier_basis: y.basis,
    source,
  };
}

/** No such year in the file: every cell says "not published". */
export function notPublishedRow(def: CompareRowDef, ctx: MeasureContext, source: SourceRef): CompareRow {
  const c = cell('not_published');
  return {
    ...baseRow(def, { fileYear: null, basis: null }, source),
    cells: Object.fromEntries(ctx.committee.members.map((m) => [m.key, c])),
    shared: [],
    group: ctx.committee.members.length === 1 ? hiddenCell() : c,
  };
}

/**
 * Place one year's school rows on the roster with the stage 1 roll-up. Each school counts 1:
 * the roll-up decides only where a school goes, never what it holds.
 */
export function placeSchools(
  fileYear: number,
  rows: Iterable<{ id: string; su: string; name: string }>,
  ctx: MeasureContext,
): YearRollup {
  const counts = new Map<string, Map<number, number>>();
  const su = new Map<string, string>();
  const names = new Map<string, string>();
  for (const r of rows) {
    counts.set(r.id, new Map([[fileYear, 1]]));
    su.set(`${r.id}|${fileYear}`, r.su);
    names.set(r.id, r.name);
  }
  return rollupYear(fileYear, { counts, su, names }, ctx.registry, ctx.committees, ctx.joint);
}

// ------------------------------------------------------------ chronic absence by district

const isWithheld = (c: AbsenceCounts): boolean => c.absent === null || c.not_absent === null;

function absenceRef(id: string, name: string, c: AbsenceCounts): SchoolRef {
  if (isWithheld(c)) return { id, name, count: 0, rate: null, rate_state: 'withheld' };
  const total = c.absent! + c.not_absent!;
  return total === 0
    ? { id, name, count: 0, rate: null, rate_state: 'not_published' }
    : { id, name, count: total, rate: c.absent! / total, rate_state: 'value' };
}

/**
 * A quotient over schools, or withheld / no_school / not_published. `whole` cells use the group
 * states. A school with no figure (0 of 0) is never left out of a total silently: see the header.
 */
function absenceCell(
  schools: readonly SchoolRef[],
  counts: ReadonlyMap<string, AbsenceCounts>,
  year: string,
  notes: CellNote[],
  whole: boolean,
): CompareCell {
  if (schools.length === 0) return cell('no_school', { year, notes });
  const hidden = schools.filter((s) => s.rate_state === 'withheld').length;
  if (hidden > 0) {
    return whole
      ? cell('cannot_be_totaled', { reason: 'part_withheld', year, notes, schools: [...schools], withheld_schools: hidden })
      : cell('withheld', { year, notes, schools: [...schools], withheld_schools: hidden });
  }
  if (schools.some((s) => s.rate_state === 'not_published')) {
    return whole
      ? cell('not_totaled', { reason: 'part_missing', year, notes, schools: [...schools] })
      : cell('not_published', { year, notes, schools: [...schools] });
  }
  let absent = 0;
  let total = 0;
  for (const s of schools) {
    const c = counts.get(s.id)!;
    absent += c.absent!;
    total += c.absent! + c.not_absent!;
  }
  return cell('value', { value: absent / total, year, notes, schools: whole ? [] : [...schools] });
}

export function chronicRow(def: CompareRowDef, ctx: MeasureContext, read: ChronicRead, source: SourceRef): CompareRow {
  const y = rowYear(def, read.years);
  if (y.fileYear === null) return notPublishedRow(def, ctx, source);
  const fy = y.fileYear;
  const year = schoolYear(fy);
  const { committee } = ctx;

  // That year's school rows, and their counts by school id.
  const rows: { id: string; su: string; name: string }[] = [];
  const counts = new Map<string, AbsenceCounts>();
  const suffix = `|${fy}`;
  for (const [key, v] of read.schools) {
    if (!key.endsWith(suffix)) continue;
    const id = key.slice(0, -suffix.length);
    rows.push({ id, su: v.su, name: v.name });
    counts.set(id, v);
  }
  const r = placeSchools(fy, rows, ctx);
  const ref = (s: SchoolRef): SchoolRef => absenceRef(s.id, s.name, counts.get(s.id)!);

  const cells: Record<string, CompareCell> = {};
  for (const m of committee.members) {
    const schools = (r.byMember.get(m.key) ?? []).map(ref);
    const notes: CellNote[] = r.marked.has(m.key) ? ['may_leave_out_closed_schools'] : [];
    cells[m.key] = absenceCell(schools, counts, year, notes, false);
  }

  const shared = r.shared
    .filter((s) => s.group === committee.number)
    .map((s) => ({
      members: s.members,
      label: s.school.name,
      cell: absenceCell([ref(s.school)], counts, year, ['shared_school'], false),
    }));

  let group: CompareCell;
  if (committee.members.length === 1) {
    group = hiddenCell();
  } else {
    // The group's distinct schools: its members', the shared ones (once), and those with no district.
    const all = new Map<string, SchoolRef>();
    for (const m of committee.members) for (const s of r.byMember.get(m.key) ?? []) all.set(s.id, ref(s));
    for (const s of r.shared) if (s.group === committee.number) all.set(s.school.id, ref(s.school));
    const noDistrict = new Map<string, SchoolRef>();
    for (const g of r.groupOnly) {
      if (g.group !== committee.number || all.has(g.school.id)) continue;
      all.set(g.school.id, ref(g.school));
      noDistrict.set(g.school.id, ref(g.school));
    }
    const schools = [...all.values()].sort(byId);
    const notes: CellNote[] = r.markedGroups.has(committee.number) ? ['may_leave_out_closed_schools'] : [];
    group = absenceCell(schools, counts, year, notes, true);
    if (group.state === 'value' && noDistrict.size > 0) {
      group = { ...group, notes: [...notes, 'includes_school_without_district'], schools: [...noDistrict.values()].sort(byId) };
    }
  }

  return { ...baseRow(def, y, source), cells, shared, group };
}

// ------------------------------------------------------------ by supervisory union

export function unionNotes(u: GroupUnion): Pick<CompareCell, 'notes' | 'other_groups'> {
  return u.other_groups.length > 0
    ? { notes: ['whole_union', 'union_in_other_groups'], other_groups: [...u.other_groups] }
    : { notes: ['whole_union'] };
}

export function shownInUnion(ctx: MeasureContext, year: string): Record<string, CompareCell> {
  const c = cell('shown_in_union', { year });
  return Object.fromEntries(ctx.committee.members.map((m) => [m.key, c]));
}

export function chronicUnionRow(def: CompareRowDef, ctx: MeasureContext, read: ChronicRead, source: SourceRef): CompareRow {
  const y = rowYear(def, read.years);
  if (y.fileYear === null) return notPublishedRow(def, ctx, source);
  const year = schoolYear(y.fileYear);

  // By AOE id only. A union with no row under its own id that year is not published.
  const figures = ctx.unions.map((u) => ({ u, counts: read.unions.get(`${u.aoe_org_id}|${y.fileYear}`) }));
  const shared = figures.map(({ u, counts }) => {
    const over = { year, ...unionNotes(u) };
    let c: CompareCell;
    if (!counts) c = cell('not_published', over);
    else if (isWithheld(counts)) c = cell('withheld', over);
    else {
      const total = counts.absent! + counts.not_absent!;
      c = total === 0 ? cell('not_published', over) : cell('value', { ...over, value: counts.absent! / total });
    }
    return { members: [...u.members], label: u.name, cell: c };
  });

  let group: CompareCell;
  if (ctx.committee.members.length === 1) group = hiddenCell();
  else if (ctx.unions.some((u) => u.other_groups.length > 0)) group = cell('not_totaled', { reason: 'union_outside_group', year });
  else if (figures.some(({ counts }) => !counts || isWithheld(counts) || counts.absent! + counts.not_absent! === 0)) {
    // Withheld, no row, or 0 of 0 (not published): no union total without that union.
    group = cell('cannot_be_totaled', { reason: 'part_withheld', year });
  } else {
    let absent = 0;
    let total = 0;
    for (const { counts } of figures) {
      absent += counts!.absent!;
      total += counts!.absent! + counts!.not_absent!;
    }
    group = cell('value', { value: absent / total, year });
  }

  return { ...baseRow(def, y, source), cells: shownInUnion(ctx, year), shared, group };
}

function rateRef(id: string, name: string, v: RateValue): SchoolRef {
  return { id, name, count: 0, rate: v.state === 'value' ? v.value : null, rate_state: v.state };
}

export function unionRateRow(def: CompareRowDef, ctx: MeasureContext, read: StudentInfoRead, source: SourceRef): CompareRow {
  const measure = def.measure;
  if (measure === null) throw new Error(`compare: row ${def.id} is a union_rate row with no measure`);
  const y = rowYear(def, read.years[measure]);
  if (y.fileYear === null) return notPublishedRow(def, ctx, source);
  const fy = y.fileYear;
  const year = schoolYear(fy);
  const { committee } = ctx;

  // That year's school rows for this measure, placed on the roster.
  const rows: { id: string; su: string; name: string }[] = [];
  const values = new Map<string, RateValue>();
  const prefix = `${measure}|`;
  const suffix = `|${fy}`;
  for (const [key, v] of read.schools) {
    if (!key.startsWith(prefix) || !key.endsWith(suffix)) continue;
    const id = key.slice(prefix.length, -suffix.length);
    rows.push({ id, su: v.su, name: v.name });
    values.set(id, v);
  }
  const r = placeSchools(fy, rows, ctx);
  const ref = (s: SchoolRef): SchoolRef => rateRef(s.id, s.name, values.get(s.id)!);

  const shared = ctx.unions.map((u) => {
    // The group's schools in this union: its members' schools, the schools they run jointly,
    // and schools with no district whose union this is.
    const members = new Set(u.members);
    const schools = new Map<string, SchoolRef>();
    for (const k of u.members) for (const s of r.byMember.get(k) ?? []) schools.set(s.id, ref(s));
    for (const s of r.shared) {
      if (s.group === committee.number && s.members.some((k) => members.has(k))) schools.set(s.school.id, ref(s.school));
    }
    for (const g of r.groupOnly) if (g.group === committee.number && g.su === u.slug) schools.set(g.school.id, ref(g.school));

    const v = read.unions.get(`${measure}|${u.aoe_org_id}|${fy}`);
    const over = { year, ...unionNotes(u), schools: [...schools.values()].sort(byId) };
    const c =
      !v || v.state === 'not_published'
        ? cell('not_published', over)
        : v.state === 'withheld'
          ? cell('withheld', over)
          : cell('value', { ...over, value: v.value });
    return { members: [...u.members], label: u.name, cell: c };
  });

  const group = committee.members.length === 1 ? hiddenCell() : cell('not_totaled', { reason: 'rate_only', year });
  return { ...baseRow(def, y, source), cells: shownInUnion(ctx, year), shared, group };
}
