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
 *    Two figures from different fiscal years are `not_totaled` / `mixed_years`.
 *  - A group's spending is a sum only when every member has a figure in one fiscal year.
 *  - Each spending figure carries its own source file (`cell.source`); the row has none.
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
import { assessmentRow, assessmentUnionRow, isHiddenGoal } from './assessment-rows.ts';
import { chronicRow, chronicUnionRow, unionRateRow, type MeasureContext } from './measure-rows.ts';
import { groupTotal, rollupYear, type SchoolRef, type YearRollup } from './rollup.ts';
import type {
  CellNote,
  CellState,
  CommitteeForCompare,
  CompareCell,
  CompareCoverage,
  CompareDatasetCoverage,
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
import { unionsOfGroup } from './unions.ts';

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
    school_year: null,
    year: null,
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
    // Schools with no district whose whole union is in this group count in the total and in no column.
    // List them, and only them, so a reader can add the columns and see what is left over.
    const inColumns = new Set<string>([
      ...committee.members.flatMap((m) => (r.byMember.get(m.key) ?? []).map((s) => s.id)),
      ...shared.flatMap((s) => s.cell.schools.map((x) => x.id)),
    ]);
    const noDistrict = new Map<string, SchoolRef>();
    for (const g of r.groupOnly) if (g.group === committee.number && !inColumns.has(g.school.id)) noDistrict.set(g.school.id, g.school);
    const schools = [...noDistrict.values()];
    if (schools.length > 0) notes.push('includes_school_without_district');
    group = anySchool
      ? cell('value', { value: groupTotal(r, committee.number, committee), year, notes, schools })
      : cell('no_school', { year, notes });
  }

  return { ...base, fall_year: fileYear - 1, cells, shared, group };
}

// ------------------------------------------------------------ money rows

const SUM_SOURCE: SourceRef = {
  file: '(sum of the districts shown)',
  sha256: null,
  label: 'Sum of the district figures shown above',
};

interface SpendingFigure {
  readonly value: number;
  readonly fy: number;
  readonly basis: 'budget' | 'aoe_edspend';
  readonly file: string;
  /** The budget record's own status (budget figures only; an AOE-stated figure has none). */
  readonly status: BudgetStatus | null;
}

/** The warehouse budget `status` words (schemas/budget-1.0.schema.json), in the plain words a label uses. */
const BUDGET_STATUS_WORDS = {
  approved: 'approved',
  warned: 'the budget voters were asked to vote on; we have not checked the result',
  proposed: 'a proposed budget; we have not checked the vote',
  actual: 'what was spent by the end of the year',
} as const;
type BudgetStatus = keyof typeof BUDGET_STATUS_WORDS;
const isBudgetStatus = (s: string): s is BudgetStatus => Object.hasOwn(BUDGET_STATUS_WORDS, s);

/**
 * Where one spending figure came from. An AOE-stated figure is in the AOE file for its
 * fiscal year; a budget figure is in the budget record the figure was read from. Neither
 * file's own hash is recorded in the repo (the hashes are of the PDF or workbook behind it),
 * so `sha256` is null. A budget figure with no file path stops the build: no figure
 * without its source.
 */
function figureOf(member: CompareMember, slug: string, b: GroupingBudgets['members'][number] | undefined): SpendingFigure | null {
  const budget = b?.budget ?? null;
  if (!budget || budget.education_spending === null) return null;
  const fy = budget.fiscal_year;
  if (b!.spending_basis === 'aoe_edspend') {
    return { value: budget.education_spending, fy, basis: 'aoe_edspend', file: `warehouse/aoe-edspend/fy${fy}.yaml`, status: null };
  }
  if (!budget.file) {
    throw new Error(`compare: ${member.name} (${slug}) has an education spending figure for FY${fy} but no budget file path to cite`);
  }
  // No figure without its stage: an approved budget and one voters have not decided are not the same figure.
  const status = b!.status;
  if (status === null) throw new Error(`compare: ${member.name} (${slug}) has a budget figure for FY${fy} but no budget stage (approved, warned, proposed or actual)`);
  if (!isBudgetStatus(status)) throw new Error(`compare: ${member.name} (${slug}) has a budget figure for FY${fy} with a stage we do not know: ${status}`);
  return { value: budget.education_spending, fy, basis: 'budget', file: budget.file, status };
}

function spendingSource(member: CompareMember, figures: readonly SpendingFigure[]): SourceRef {
  const first = figures[0]!;
  const fy = first.fy;
  const two = figures.length > 1;
  const bases = new Set(figures.map((f) => f.basis));
  // The stage of the budget records only: an AOE-stated figure has no stage.
  const stages = new Set(figures.flatMap((f) => (f.status === null ? [] : [f.status])));
  const stage = stages.size === 1 ? BUDGET_STATUS_WORDS[[...stages][0]!] : null;
  let label: string;
  if (bases.size > 1) {
    label = `${member.name} budget and state figures, FY${fy} (two records added; the budget part is ${stage ?? 'at different stages'})`;
  } else if (first.basis === 'aoe_edspend') {
    label = `State education spending figures, FY${fy} (Agency of Education${two ? '; two records added' : ''})`;
  } else if (two) {
    label = `${member.name} budgets, FY${fy} (two records added; ${stage ?? 'the two records are at different stages'})`;
  } else {
    label = `${member.name} budget, FY${fy} (${stage})`;
  }
  return { file: first.file, sha256: null, label };
}

/** A member's spending: the sum over its records, only when every record has a figure in one fiscal year. */
function spendingCell(member: CompareMember, budgets: GroupingBudgets | undefined): CompareCell {
  const all = member.slugs.map((slug) =>
    figureOf(member, slug, budgets?.members.find((m) => m.slug === slug)),
  );
  const have = all.filter((f): f is SpendingFigure => f !== null);
  if (have.length === 0) return cell('not_loaded');
  // A two-record member with a figure missing: never a half sum.
  if (have.length < all.length) return cell('not_loaded', { reason: 'two_records_one_figure' });
  // Both records have a figure, but not for the same year: no honest sum either.
  if (!have.every((f) => f.fy === have[0]!.fy)) return cell('not_totaled', { reason: 'mixed_years' });
  return cell('value', {
    value: sum(have.map((f) => f.value)),
    year: `FY${have[0]!.fy}`,
    source: spendingSource(member, have),
  });
}

function spendingGroup(cells: readonly CompareCell[]): CompareCell {
  if (cells.some((c) => c.state !== 'value')) return notTotaled('part_missing', null);
  const years = new Set(cells.map((c) => c.year));
  if (years.size > 1) return notTotaled('mixed_years', null);
  // A total is worked out from the member figures above, so its source says so.
  return cell('value', { value: sum(cells.map((c) => c.value!)), year: cells[0]!.year, source: SUM_SOURCE });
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
  const earlier = (def: CompareRowDef) => pickEarlierYear(enrollment.years, def.timing!, latest);

  const groups: GroupCompare[] = committees.map((committee) => {
    const hidden = committee.members.length === 1;
    const budgets = inputs.groupingBudgets.find((g) => g.number === committee.number);
    // A group's unions, worked out only when a row needs them.
    let ctx: MeasureContext | null = null;
    const measureCtx = (): MeasureContext =>
      (ctx ??= { committee, committees, registry, joint, unions: unionsOfGroup(committee, committees, registry) });

    const rows: CompareRow[] = defs.rows.map((def): CompareRow => {
      const base = {
        id: def.id,
        heading: def.heading,
        label: def.label,
        unit: def.unit,
        dataset: def.dataset,
        school_year: null,
        year: null,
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
          // Each member figure (and the sum) carries its own source, so the row has none.
          return { ...base, source: null, cells, group };
        }

        case 'homestead_rate': {
          const cells: Record<string, CompareCell> = {};
          for (const m of committee.members) cells[m.key] = taxCell(m, registry, rateByTown, taxYear);
          const group = hidden ? hiddenCell() : taxGroup(Object.values(cells), taxYear);
          return { ...base, source: taxSource, cells, group };
        }

        case 'chronic_absence':
          return chronicRow(def, measureCtx(), inputs.chronic, inputs.chronicSource);
        case 'chronic_absence_union':
          return chronicUnionRow(def, measureCtx(), inputs.chronic, inputs.chronicSource);
        case 'union_rate':
          return unionRateRow(def, measureCtx(), inputs.studentInfo, inputs.studentInfoSource);

        case 'assessment':
          return assessmentRow(def, measureCtx(), inputs.assessments);
        case 'assessment_union':
          return assessmentUnionRow(def, measureCtx(), inputs.assessments);

        case 'not_loaded':
        case 'state_does_not_publish': {
          const c = cell(def.source === 'state_does_not_publish' ? 'state_does_not_publish' : 'not_loaded');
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
    datasets: datasetCoverage(inputs, schoolIds),
  };
}

/** The dataset names of the stage 2 and 3 rows in `registry/compare-rows.yaml`. */
const CHRONIC_DATASET = 'Chronic Absenteeism';
const STUDENT_INFO_DATASET = 'Student Information';
const ASSESSMENT_DATASET = 'Assessment';

/**
 * One entry per file that has rows. The student information file holds two measures: its years
 * are those of either, and a school counts once however many measures it has. The state test
 * files are one per year; a school is withheld when any of its English or math grades is hidden.
 */
function datasetCoverage(inputs: CompareInputs, schoolIds: ReadonlySet<string>): CompareDatasetCoverage[] {
  const out: CompareDatasetCoverage[] = [];
  const entry = (
    dataset: string,
    years: readonly number[],
    rows: readonly { id: string; year: number; name: string; withheld: boolean }[],
  ): void => {
    const latest = years[years.length - 1];
    if (latest === undefined) return;
    const inLatest = new Map<string, boolean>(); // id -> any figure withheld
    const unknown = new Map<string, { name: string; nameYear: number; years: Set<number> }>();
    for (const r of rows) {
      if (r.year === latest) inLatest.set(r.id, (inLatest.get(r.id) ?? false) || r.withheld);
      if (schoolIds.has(r.id)) continue;
      const u = unknown.get(r.id) ?? { name: r.name, nameYear: r.year, years: new Set<number>() };
      if (r.year >= u.nameYear) Object.assign(u, { name: r.name, nameYear: r.year });
      u.years.add(r.year);
      unknown.set(r.id, u);
    }
    out.push({
      dataset,
      latest_file_year: latest,
      earlier_file_year: pickEarlierYear(years, 'full_year', latest)?.file_year ?? null,
      schools_latest: inLatest.size,
      withheld_latest: [...inLatest.values()].filter(Boolean).length,
      not_in_registry: [...unknown.entries()]
        .map(([id, u]) => ({ id, name: u.name, years: [...u.years].sort((a, b) => a - b) }))
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    });
  };

  const split = (key: string): [string, number] => {
    const i = key.lastIndexOf('|');
    return [key.slice(0, i), Number(key.slice(i + 1))];
  };

  entry(
    CHRONIC_DATASET,
    inputs.chronic.years,
    [...inputs.chronic.schools].map(([key, v]) => {
      const [id, year] = split(key);
      return { id, year, name: v.name, withheld: v.absent === null || v.not_absent === null };
    }),
  );

  const si = inputs.studentInfo;
  entry(
    STUDENT_INFO_DATASET,
    [...new Set([...si.years.attendance, ...si.years.graduation])].sort((a, b) => a - b),
    [...si.schools].map(([key, v]) => {
      const [measureAndId, year] = split(key);
      return { id: measureAndId.slice(measureAndId.indexOf('|') + 1), year, name: v.name, withheld: v.state === 'withheld' };
    }),
  );

  entry(
    ASSESSMENT_DATASET,
    inputs.assessments.map((a) => a.read.file_year).sort((a, b) => a - b),
    inputs.assessments.flatMap(({ read }) =>
      [...read.schools].map(([key, s]) => ({
        id: key.slice(key.indexOf('|') + 1),
        year: read.file_year,
        name: s.name,
        withheld: [...s.grades.values()].some(isHiddenGoal),
      })),
    ),
  );
  return out;
}
