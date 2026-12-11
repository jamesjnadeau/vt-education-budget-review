/**
 * The six state test rows: pupils at or above the state's "proficient" line, all students,
 * English and math, grades 3 to 9 added together as counts. Design: the spec section
 * "Stage 3 decisions: state test results (2026-12-09)".
 *
 *  - By district (`assessmentRow`): the latest year only, built from each school's counts.
 *    A school with one hidden grade is withheld; a district with one withheld school is
 *    withheld; a group with one is not totaled. A hidden figure is never worked back out.
 *  - By supervisory union (`assessmentUnionRow`): the union figure the state prints on its
 *    schools' rows, taken over every school in the file whose registry union it is. Two schools
 *    that print different union figures for one test leave the union "not published". A
 *    two-place file (2023-24) gives each count only as a low and a high: the cell is a range.
 *  - The extract has no union column, so a school's union is its registry `supervisory_union`,
 *    both for placing it and for reading its union's figure.
 *
 * Choices this file makes where the brief leaves room:
 *  - A grade with nobody tested (0 of 0) adds 0 to both sums; it is never divided. A school
 *    whose grades add up to nobody tested has no rate: `rate_state` 'not_published', count 0,
 *    and, as in the chronic absence row, its district is `not_published` and its group
 *    `not_totaled` / `part_missing`. A union whose tests add up to nobody tested is
 *    `not_published`. Neither happens in the 2025-26 file.
 *  - A school's grade whose low and high differ stops the district row: district figures come
 *    from an exact year only, so a count is never picked from a range.
 *  - When two schools disagree on a union figure, that is said even if one of them prints it
 *    hidden: "not published" with `union_values_disagree`, before any "withheld".
 *  - A school the registry does not know has no union, so its union figures are not read.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

import { rel } from '../paths.ts';
import type { Registry } from '../registry/types.ts';
import type { AssessmentSource } from './assessment-extract.ts';
import { readAssessmentExtract, type GoalCount } from './assessment-read.ts';
import {
  baseRow,
  byId,
  cell,
  hiddenCell,
  notPublishedRow,
  placeSchools,
  rowYear,
  schoolYear,
  shownInUnion,
  unionNotes,
  type MeasureContext,
} from './measure-rows.ts';
import type { SchoolRef } from './rollup.ts';
import type { CellNote, CompareCell, CompareInputs, CompareRow, CompareRowDef, SourceRef, Subject } from './types.ts';

type Reads = CompareInputs['assessments'];

// ------------------------------------------------------------ reading the files

/**
 * The file's name as the state gives it: the last part of its address, decoded
 * ("Assessment%202024.zip" -> "Assessment 2024.zip"). `download.name` is the saved copy's name,
 * which `vt:fetch` may have changed ("Assessment_2024.zip").
 */
export function stateFileName(sourceUrl: string): string {
  const last = new URL(sourceUrl).pathname.split('/').pop() ?? '';
  const name = decodeURIComponent(last);
  if (name.length === 0) throw new Error(`compare: ${sourceUrl} names no file`);
  return name;
}

/**
 * The row source for one year's extract: the extract itself, with the full download's hash and
 * the extract's own. The label names the school year, the state's dataset page, and the full
 * file by the state's name for it.
 */
export function assessmentSource(entry: AssessmentSource, file: string): SourceRef {
  const sha = entry.download.sha256;
  return {
    file,
    sha256: sha,
    extract_sha256: entry.extract.sha256,
    label: `Vermont Education Dashboard: Assessment ${schoolYear(entry.file_year)} (Agency of Education), ${entry.document_page}; full file ${stateFileName(entry.source_url)}, file fingerprint (sha256) ${sha.slice(0, 12)}…`,
  };
}

/**
 * `<dir>/sources.json` and each extract it lists, oldest first. Reads only the small extracts,
 * never a full state file. Stops on an extract whose sha256 or school year is not the one
 * sources.json records for it.
 */
export function readAssessments(dir: string): Reads {
  const sourcesPath = join(dir, 'sources.json');
  const doc = JSON.parse(readFileSync(sourcesPath, 'utf8')) as { schema_version?: unknown; files?: unknown };
  if (doc.schema_version !== '1.0' || !Array.isArray(doc.files)) {
    throw new Error(`${rel(sourcesPath)}: expected schema_version "1.0" and a "files" list`);
  }
  const out = (doc.files as AssessmentSource[]).map((entry) => {
    const name = entry.extract?.file;
    if (typeof name !== 'string' || name !== basename(name)) {
      throw new Error(`${rel(sourcesPath)}: file year ${entry.file_year} names no extract file in this folder`);
    }
    const path = join(dir, name);
    const bytes = readFileSync(path);
    const sha = createHash('sha256').update(bytes).digest('hex');
    if (sha !== entry.extract.sha256) {
      throw new Error(`${rel(path)} has sha256 ${sha}; ${rel(sourcesPath)} records ${entry.extract.sha256}. Rebuild the extract or check the file.`);
    }
    const read = readAssessmentExtract(bytes.toString('utf8'));
    if (read.file_year !== entry.file_year) {
      throw new Error(`${rel(path)} holds school year ${read.file_year}; ${rel(sourcesPath)} lists it as ${entry.file_year}`);
    }
    return { read, source: assessmentSource(entry, rel(path)) };
  });
  return out.sort((a, b) => a.read.file_year - b.read.file_year);
}

// ------------------------------------------------------------ small helpers

/** Hidden in the file ("***"): the reader sets all three to null. */
export const isHiddenGoal = (c: GoalCount): boolean => c.low === null || c.high === null || c.tested === null;

function subjectOf(def: CompareRowDef): Subject {
  if (def.subject === null) throw new Error(`compare: row ${def.id} is a state test row with no subject`);
  return def.subject;
}

/** The file years, ascending. Two files for one year stop the build. */
function yearsOf(reads: Reads): number[] {
  const years = reads.map((r) => r.read.file_year).sort((a, b) => a - b);
  for (let i = 1; i < years.length; i++) {
    if (years[i] === years[i - 1]) throw new Error(`compare: two state test files for file year ${years[i]}`);
  }
  return years;
}

function yearRead(reads: Reads, fileYear: number): Reads[number] {
  return reads.find((r) => r.read.file_year === fileYear)!;
}

/** AOE school id -> the registry slug of the school's supervisory union. */
function schoolUnions(registry: Registry): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of registry.values()) {
    if (e.type === 'school' && e.aoe_org_id && e.supervisory_union) out.set(e.aoe_org_id, e.supervisory_union);
  }
  return out;
}

/** `${subject}|${id}` -> id, or null for the other subject. */
function idOf(key: string, subject: Subject): string | null {
  const prefix = `${subject}|`;
  return key.startsWith(prefix) ? key.slice(prefix.length) : null;
}

// ------------------------------------------------------------ by district

/** A school's pupils at the line and pupils tested, over its grades; null when any grade is hidden. */
interface SchoolCounts {
  readonly met: number;
  readonly tested: number;
}

function schoolCounts(id: string, name: string, grades: ReadonlyMap<string, GoalCount>): SchoolCounts | null {
  let met = 0;
  let tested = 0;
  for (const [test, c] of grades) {
    if (isHiddenGoal(c)) return null;
    if (c.low !== c.high) {
      throw new Error(`compare: ${name} (${id}), ${test}: the count is ${c.low} to ${c.high}, not exact; district rows need an exact year`);
    }
    met += c.low!;
    tested += c.tested!;
  }
  return { met, tested };
}

function schoolRef(id: string, name: string, c: SchoolCounts | null): SchoolRef {
  if (c === null) return { id, name, count: 0, rate: null, rate_state: 'withheld' };
  return c.tested === 0
    ? { id, name, count: 0, rate: null, rate_state: 'not_published' }
    : { id, name, count: c.tested, rate: c.met / c.tested, rate_state: 'value' };
}

/** A quotient over schools, or withheld / no_school / not_published. `whole` cells use the group states. */
function districtCell(
  schools: readonly SchoolRef[],
  counts: ReadonlyMap<string, SchoolCounts | null>,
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
  let met = 0;
  let tested = 0;
  for (const s of schools) {
    const c = counts.get(s.id)!;
    met += c.met;
    tested += c.tested;
  }
  return cell('value', { value: met / tested, year, notes, schools: whole ? [] : [...schools] });
}

export function assessmentRow(def: CompareRowDef, ctx: MeasureContext, reads: Reads): CompareRow {
  if (def.year !== 'latest') throw new Error(`compare: row ${def.id}: a state test row by district is for the latest year only`);
  const subject = subjectOf(def);
  const years = yearsOf(reads);
  const fy = years[years.length - 1];
  if (fy === undefined) throw new Error(`compare: row ${def.id}: no state test file`);
  const { read, source } = yearRead(reads, fy);
  if (!read.school_figures_usable) {
    throw new Error(`compare: row ${def.id}: the ${fy} state test file has school percents that match no whole count; district rows must come from an exact year`);
  }
  const year = schoolYear(fy);
  const { committee, registry } = ctx;

  // That year's schools, placed by their registry union (the extract has no union column).
  const unionOf = schoolUnions(registry);
  const rows: { id: string; su: string; name: string }[] = [];
  const counts = new Map<string, SchoolCounts | null>();
  for (const [key, s] of read.schools) {
    const id = idOf(key, subject);
    if (id === null) continue;
    const su = unionOf.get(id);
    rows.push({ id, su: (su ? registry.get(su)?.aoe_org_id : undefined) ?? '', name: s.name });
    counts.set(id, schoolCounts(id, s.name, s.grades));
  }
  const r = placeSchools(fy, rows, ctx);
  const ref = (s: SchoolRef): SchoolRef => schoolRef(s.id, s.name, counts.get(s.id)!);

  const cells: Record<string, CompareCell> = {};
  for (const m of committee.members) {
    const schools = (r.byMember.get(m.key) ?? []).map(ref);
    const notes: CellNote[] = r.marked.has(m.key) ? ['may_leave_out_closed_schools'] : [];
    cells[m.key] = districtCell(schools, counts, year, notes, false);
  }

  const shared = r.shared
    .filter((s) => s.group === committee.number)
    .map((s) => ({
      members: s.members,
      label: s.school.name,
      cell: districtCell([ref(s.school)], counts, year, ['shared_school'], false),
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
    group = districtCell(schools, counts, year, notes, true);
    if (group.state === 'value' && noDistrict.size > 0) {
      group = { ...group, notes: [...notes, 'includes_school_without_district'], schools: [...noDistrict.values()].sort(byId) };
    }
  }

  return { ...baseRow(def, { fileYear: fy, basis: null }, source), cells, shared, group };
}

// ------------------------------------------------------------ by supervisory union

interface UnionSums {
  readonly low: number;
  readonly high: number;
  readonly tested: number;
}

const sameGoal = (a: GoalCount, b: GoalCount): boolean => a.low === b.low && a.high === b.high && a.tested === b.tested;

/** A rate, or a range of rates when the counts are known only to within a few pupils. */
function sumsCell(s: UnionSums, over: Partial<CompareCell>): CompareCell {
  if (s.low === s.high) return cell('value', { ...over, value: s.low / s.tested });
  return cell('range', { ...over, low: s.low / s.tested, high: s.high / s.tested, notes: [...(over.notes ?? []), 'rounded_in_source'] });
}

export function assessmentUnionRow(def: CompareRowDef, ctx: MeasureContext, reads: Reads): CompareRow {
  const subject = subjectOf(def);
  const years = yearsOf(reads);
  const latest = years[years.length - 1];
  if (latest === undefined) throw new Error(`compare: row ${def.id}: no state test file`);
  const y = rowYear(def, years);
  if (y.fileYear === null) return notPublishedRow(def, ctx, yearRead(reads, latest).source);
  const fy = y.fileYear;
  const { read, source } = yearRead(reads, fy);
  const year = schoolYear(fy);

  // Union slug -> test -> the union figures its schools carry, over every school in the file.
  const unionOf = schoolUnions(ctx.registry);
  const figures = new Map<string, Map<string, GoalCount[]>>();
  for (const [key, s] of read.schools) {
    const id = idOf(key, subject);
    if (id === null) continue;
    const su = unionOf.get(id);
    if (!su) continue;
    let byTest = figures.get(su);
    if (!byTest) figures.set(su, (byTest = new Map()));
    for (const [test, c] of s.union_grades) {
      const list = byTest.get(test) ?? [];
      list.push(c);
      byTest.set(test, list);
    }
  }

  const sums: (UnionSums | null)[] = [];
  const shared = ctx.unions.map((u) => {
    const over = { year, ...unionNotes(u) };
    const tests = figures.get(u.slug);
    let c: CompareCell;
    let total: UnionSums | null = null;
    if (!tests || tests.size === 0) {
      c = cell('not_published', over);
    } else if ([...tests.values()].some((list) => list.some((x) => !sameGoal(x, list[0]!)))) {
      c = cell('not_published', { ...over, reason: 'union_values_disagree' });
    } else if ([...tests.values()].some((list) => isHiddenGoal(list[0]!))) {
      c = cell('withheld', over);
    } else {
      let low = 0;
      let high = 0;
      let tested = 0;
      for (const list of tests.values()) {
        low += list[0]!.low!;
        high += list[0]!.high!;
        tested += list[0]!.tested!;
      }
      if (tested === 0) {
        c = cell('not_published', over);
      } else {
        total = { low, high, tested };
        c = sumsCell(total, over);
      }
    }
    sums.push(total);
    return { members: [...u.members], label: u.name, cell: c };
  });

  let group: CompareCell;
  if (ctx.committee.members.length === 1) group = hiddenCell();
  else if (ctx.unions.some((u) => u.other_groups.length > 0)) group = cell('not_totaled', { reason: 'union_outside_group', year });
  else if (sums.some((s) => s === null)) group = cell('cannot_be_totaled', { reason: 'part_withheld', year });
  else {
    const all = sums as UnionSums[];
    group = sumsCell(
      {
        low: all.reduce((t, s) => t + s.low, 0),
        high: all.reduce((t, s) => t + s.high, 0),
        tested: all.reduce((t, s) => t + s.tested, 0),
      },
      { year },
    );
  }

  return { ...baseRow(def, y, source), cells: shownInUnion(ctx, year), shared, group };
}
