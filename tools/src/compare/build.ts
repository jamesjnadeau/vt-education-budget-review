/**
 * Build the group comparison document and the coverage document.
 * Design: docs/superpowers/specs/2026-12-08-group-comparison-page-design.md.
 *
 * One page per committee; one column per roster member; one row per definition in
 * `registry/compare-rows.yaml`. Every cell has a state, and a state that is not a figure
 * always says why (no blank without a reason). Nothing here scores, ranks or averages.
 *
 * Choices this file makes where the design leaves room:
 *  - A member with two registry records (West River, Lamoille North) gets a spending figure
 *    only when both records have one, in the same fiscal year. Otherwise the cell is
 *    `not_loaded` / `two_records_one_figure`: never half a total.
 *  - A group's spending is a sum only when every member has a figure in one fiscal year.
 *  - A member's tax cell is a range over its towns, matched to the tax table with
 *    `normalizeTown` alone (no alias table). One town with no rate makes the whole cell
 *    `not_published`, so a low-to-high is never built from the towns that do have one.
 *  - A one-member group has its group cells hidden, on every row.
 */
import { normalizeTown } from '../combiner-data.ts';
import type { GroupingBudgets } from '../grouping-budgets.ts';
import type { RegistryEntity } from '../registry/types.ts';
import { pickEarlierYear } from './earlier-year.ts';
import { assertCleanEnrollment, KNOWN_COLLECTIONS, type EnrollmentRead } from './enrollment-read.ts';
import { groupTotal, rollupYear, type SchoolRef, type YearRollup } from './rollup.ts';
import type {
  CellNote,
  CellState,
  CommitteeForCompare,
  CompareCell,
  CompareCoverage,
  CompareInputs,
  CompareMember,
  CompareRow,
  CompareRowDef,
  EarlierBasis,
  GroupCompare,
  GroupCompareDoc,
  ReasonCode,
  SourceRef,
} from './types.ts';

/** The committee list's header is "FY25 ADM": pupils who live here are the FY2025 figure. */
const PUPILS_LIVE_HERE_YEAR = 'FY2025';
/** The comparison year for the coverage list of schools with no operator (besides the latest). */
const COVERAGE_COMPARISON_FILE_YEAR = 2020;

// ------------------------------------------------------------ cells

function cell(state: CellState, over: Partial<CompareCell> = {}): CompareCell {
  return { state, value: null, low: null, high: null, reason: null, notes: [], year: null, schools: [], ...over };
}

const hiddenCell = (): CompareCell => cell('hidden', { reason: 'one_member' });
const notTotaled = (reason: ReasonCode, year: string | null): CompareCell => cell('not_totaled', { reason, year });

/** School year label for a file year: file year N is school year N-1 to N. */
function schoolYear(fileYear: number): string {
  return `${fileYear - 1}-${String(fileYear).slice(-2)}`;
}

const sum = (xs: readonly number[]): number => xs.reduce((t, n) => t + n, 0);

// ------------------------------------------------------------ enrollment rows

function enrollmentRow(
  def: CompareRowDef,
  committee: CommitteeForCompare,
  fileYear: number | null,
  basis: EarlierBasis | null,
  rollups: (fy: number) => YearRollup,
  source: SourceRef,
): CompareRow {
  const base = {
    id: def.id,
    heading: def.heading,
    label: def.label,
    unit: def.unit,
    dataset: def.dataset,
    earlier_basis: basis,
    source,
  };
  const hidden = committee.members.length === 1;

  // No such year in the file at all: say so in every cell.
  if (fileYear === null) {
    const cells = Object.fromEntries(committee.members.map((m) => [m.key, cell('not_published')]));
    return {
      ...base,
      fall_year: null,
      cells,
      shared: [],
      group: hidden ? hiddenCell() : notTotaled('part_missing', null),
    };
  }

  const r = rollups(fileYear);
  const year = schoolYear(fileYear);
  const cells: Record<string, CompareCell> = {};
  for (const m of committee.members) {
    const schools = r.byMember.get(m.key) ?? [];
    const notes: CellNote[] = r.marked.has(m.key) ? ['may_leave_out_closed_schools'] : [];
    cells[m.key] =
      schools.length === 0
        ? cell('no_school', { year, notes })
        : cell('value', { value: sum(schools.map((s) => s.count)), year, notes, schools });
  }

  const shared = r.shared
    .filter((s) => s.group === committee.number)
    .map((s) => ({
      members: s.members,
      label: s.school.name,
      cell: cell('value', { value: s.school.count, year, notes: ['shared_school'] as CellNote[], schools: [s.school] }),
    }));

  let group: CompareCell;
  if (hidden) {
    group = hiddenCell();
  } else {
    const anySchool =
      committee.members.some((m) => (r.byMember.get(m.key) ?? []).length > 0) ||
      shared.length > 0 ||
      r.groupOnly.some((g) => g.group === committee.number);
    const notes: CellNote[] = r.markedGroups.has(committee.number) ? ['may_leave_out_closed_schools'] : [];
    group = anySchool
      ? cell('value', { value: groupTotal(r, committee.number, committee), year, notes })
      : cell('no_school', { year, notes });
  }

  return { ...base, fall_year: fileYear - 1, cells, shared, group };
}

// ------------------------------------------------------------ money rows

/** A member's spending: the sum over its records, only when every record has a figure in one fiscal year. */
function spendingCell(member: CompareMember, budgets: GroupingBudgets | undefined): CompareCell {
  const figures = member.slugs.map((slug) => {
    const b = budgets?.members.find((m) => m.slug === slug)?.budget ?? null;
    return b && b.education_spending !== null ? { value: b.education_spending, fy: b.fiscal_year } : null;
  });
  const have = figures.filter((f): f is { value: number; fy: number } => f !== null);
  if (have.length === 0) return cell('not_loaded');
  const sameYear = have.every((f) => f.fy === have[0]!.fy);
  if (have.length < figures.length || !sameYear) {
    // A two-record member with one figure, or two figures from different years: never a half sum.
    return cell('not_loaded', { reason: 'two_records_one_figure' });
  }
  return cell('value', { value: sum(have.map((f) => f.value)), year: `FY${have[0]!.fy}` });
}

function spendingGroup(cells: readonly CompareCell[]): CompareCell {
  if (cells.some((c) => c.state !== 'value')) return notTotaled('part_missing', null);
  const years = new Set(cells.map((c) => c.year));
  if (years.size > 1) return notTotaled('mixed_years', null);
  return cell('value', { value: sum(cells.map((c) => c.value!)), year: cells[0]!.year });
}

/** A member's town names: the town itself, or the towns of a district. Null when there is no list. */
function townsOf(member: CompareMember, registry: ReadonlyMap<string, RegistryEntity>): string[] | null {
  const names: string[] = [];
  for (const slug of member.slugs) {
    const e = registry.get(slug);
    if (!e) return null;
    if (e.type === 'town') {
      names.push(e.name);
      continue;
    }
    if (e.member_towns.length === 0) return null;
    for (const t of e.member_towns) names.push(registry.get(t)?.name ?? t);
  }
  return [...new Set(names)];
}

function rangeCell(low: number, high: number, year: string): CompareCell {
  return low === high
    ? cell('value', { value: low, year })
    : cell('range', { low, high, year, notes: ['varies_by_town'] });
}

function taxCell(
  member: CompareMember,
  registry: ReadonlyMap<string, RegistryEntity>,
  rateByTown: ReadonlyMap<string, number | null>,
  year: string,
): CompareCell {
  const towns = townsOf(member, registry);
  if (towns === null) return cell('not_loaded', { reason: 'no_town_list', year });
  const rates: number[] = [];
  for (const t of towns) {
    const rate = rateByTown.get(normalizeTown(t));
    if (typeof rate !== 'number') return cell('not_published', { reason: 'town_without_rate', year });
    rates.push(rate);
  }
  return rangeCell(Math.min(...rates), Math.max(...rates), year);
}

function taxGroup(cells: readonly CompareCell[], year: string): CompareCell {
  if (cells.some((c) => c.state !== 'value' && c.state !== 'range')) return notTotaled('part_missing', year);
  return rangeCell(
    Math.min(...cells.map((c) => c.low ?? c.value!)),
    Math.max(...cells.map((c) => c.high ?? c.value!)),
    year,
  );
}

// ------------------------------------------------------------ the builder

export function buildGroupCompare(inputs: CompareInputs): { doc: GroupCompareDoc; coverage: CompareCoverage } {
  const { enrollment, registry, committees, joint, defs } = inputs;
  assertCleanEnrollment(enrollment);

  const latest = enrollment.years[enrollment.years.length - 1];
  if (latest === undefined) throw new Error('compare: the enrollment file has no fall rows');

  const cache = new Map<number, YearRollup>();
  const rollups = (fy: number): YearRollup => {
    let r = cache.get(fy);
    if (!r) cache.set(fy, (r = rollupYear(fy, enrollment, registry, committees, joint)));
    return r;
  };

  const taxYear = `FY${inputs.taxRates.fiscal_year}`;
  const rateByTown = new Map<string, number | null>();
  for (const t of inputs.taxRates.towns) {
    const key = normalizeTown(t.town);
    if (!rateByTown.has(key)) rateByTown.set(key, typeof t.homestead_rate === 'number' ? t.homestead_rate : null);
  }
  const taxSource: SourceRef = {
    file: inputs.taxRates.source,
    sha256: inputs.taxRates.sha256,
    label: `Vermont Tax Department education tax rates table, FY${inputs.taxRates.fiscal_year}`,
  };
  const spendingSource: SourceRef = {
    file: 'warehouse/',
    sha256: null,
    label: 'District budget records, or the education spending AOE states for the district (Data Request #853). Each figure shows its own year.',
  };

  const earlier = (def: CompareRowDef) => pickEarlierYear(enrollment.years, def.timing!, latest);

  const groups: GroupCompare[] = committees.map((committee) => {
    const hidden = committee.members.length === 1;
    const budgets = inputs.groupingBudgets.find((g) => g.number === committee.number);

    const rows: CompareRow[] = defs.rows.map((def): CompareRow => {
      const base = {
        id: def.id,
        heading: def.heading,
        label: def.label,
        unit: def.unit,
        dataset: def.dataset,
        fall_year: null,
        earlier_basis: null,
        shared: [],
      };
      const sameInEveryCell = (c: CompareCell): Record<string, CompareCell> =>
        Object.fromEntries(committee.members.map((m) => [m.key, c]));

      switch (def.source) {
        case 'pupils_live_here': {
          const cells: Record<string, CompareCell> = {};
          for (const m of committee.members) {
            cells[m.key] =
              m.adm_as_published === null
                ? cell('not_published', { year: PUPILS_LIVE_HERE_YEAR })
                : cell('value', { value: m.adm_as_published, year: PUPILS_LIVE_HERE_YEAR });
          }
          const all = Object.values(cells);
          const group = hidden
            ? hiddenCell()
            : all.some((c) => c.state !== 'value')
              ? notTotaled('part_missing', PUPILS_LIVE_HERE_YEAR)
              : cell('value', { value: sum(all.map((c) => c.value!)), year: PUPILS_LIVE_HERE_YEAR });
          return { ...base, source: inputs.rosterSource, cells, group };
        }

        case 'enrollment_latest':
          return enrollmentRow(def, committee, latest, null, rollups, inputs.enrollmentSource);

        case 'enrollment_earlier': {
          const pick = earlier(def);
          return enrollmentRow(def, committee, pick?.file_year ?? null, pick?.basis ?? null, rollups, inputs.enrollmentSource);
        }

        case 'education_spending': {
          const cells: Record<string, CompareCell> = {};
          for (const m of committee.members) cells[m.key] = spendingCell(m, budgets);
          const group = hidden ? hiddenCell() : spendingGroup(Object.values(cells));
          return { ...base, source: spendingSource, cells, group };
        }

        case 'homestead_rate': {
          const cells: Record<string, CompareCell> = {};
          for (const m of committee.members) cells[m.key] = taxCell(m, registry, rateByTown, taxYear);
          const group = hidden ? hiddenCell() : taxGroup(Object.values(cells), taxYear);
          return { ...base, source: taxSource, cells, group };
        }

        case 'not_loaded':
        case 'state_does_not_publish': {
          const c = cell(def.source);
          return { ...base, source: null, cells: sameInEveryCell(c), group: hidden ? hiddenCell() : c };
        }
      }
    });

    return {
      number: committee.number,
      name: committee.name,
      members: committee.members.map((m) => ({ key: m.key, name: m.name, slugs: m.slugs })),
      tech_centers: committee.tech_centers,
      headings: defs.headings,
      rows,
    };
  });

  return {
    doc: { generated: inputs.generated, groups },
    coverage: buildCoverage(inputs, latest, rollups),
  };
}

// ------------------------------------------------------------ coverage

function buildCoverage(
  inputs: CompareInputs,
  latest: number,
  rollups: (fy: number) => YearRollup,
): CompareCoverage {
  const { enrollment, registry, today } = inputs;
  const open = (e: RegistryEntity): boolean => e.effective_to === null || e.effective_to > today;
  const byId = <T extends { id: string }>(a: T, b: T): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

  const schoolIds = new Set<string>();
  for (const e of registry.values()) if (e.type === 'school' && e.aoe_org_id) schoolIds.add(e.aoe_org_id);

  const notInRegistry: CompareCoverage['not_in_registry'][number][] = [];
  for (const [id, years] of enrollment.counts) {
    if (schoolIds.has(id)) continue;
    notInRegistry.push({ id, name: enrollment.names.get(id) ?? id, years: [...years.keys()].sort((a, b) => a - b) });
  }

  const openWithout: { id: string; name: string }[] = [];
  const closedWith: { id: string; name: string; closed: string }[] = [];
  for (const e of registry.values()) {
    if (e.type !== 'school' || !e.aoe_org_id) continue;
    const hasLatest = enrollment.counts.get(e.aoe_org_id)?.has(latest) ?? false;
    if (open(e) && !hasLatest) openWithout.push({ id: e.aoe_org_id, name: e.name });
    if (!open(e) && hasLatest) closedWith.push({ id: e.aoe_org_id, name: e.name, closed: e.effective_to! });
  }

  // File years 2020 (the comparison year) and the latest only.
  const noOperator: CompareCoverage['no_operator'][number][] = [];
  for (const fy of [...new Set([COVERAGE_COMPARISON_FILE_YEAR, latest])].sort((a, b) => a - b)) {
    if (!enrollment.years.includes(fy)) continue;
    const r = rollups(fy);
    const entry = (s: SchoolRef, su: string | null, group: number | null) => ({
      id: s.id,
      name: s.name,
      file_year: fy,
      count: s.count,
      su,
      counted_in_group: group,
    });
    for (const g of r.groupOnly) noOperator.push(entry(g.school, g.su, g.group));
    for (const u of r.unplaced) if (u.why === 'no_operator') noOperator.push(entry(u.school, u.su, null));
  }
  noOperator.sort((a, b) => a.file_year - b.file_year || byId(a, b));

  const known = new Set(KNOWN_COLLECTIONS);
  return {
    latest_file_year: latest,
    not_in_registry: notInRegistry.sort(byId),
    open_without_latest_row: openWithout.sort(byId),
    closed_with_latest_row: closedWith.sort(byId),
    no_operator: noOperator,
    outside_committees: rollups(latest)
      .outside.map((o) => ({ id: o.school.id, name: o.school.name, operator: o.operator, count: o.school.count }))
      .sort(byId),
    skipped_rows: enrollment.skipped_rows,
    conflicting_school_years: enrollment.conflicting_school_years,
    unknown_collections: enrollment.collections.filter((c) => !known.has(c)),
  };
}
