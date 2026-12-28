#!/usr/bin/env node
/**
 * Emits the static JSON the site is built from and the modeling tool fetches.
 *
 *   npm run build:data
 *
 * Two destinations, for two different consumers:
 *
 *   site/src/generated/   imported at build time by Astro pages
 *   site/public/data/     fetched at run time by the modeling island
 *
 * Both are gitignored. The git history should only ever show source data
 * changing; everything here is reproducible from /registry, /warehouse and
 * /model. At Vermont's scale the whole dataset is a few megabytes, so the
 * per-SU split exists to keep the island's first fetch small, not because
 * there is a performance problem to solve.
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

import { parse as parseYaml } from 'yaml';

import { parseParameterSet, unverifiedParameters } from '@vt-budget/model';
import { act84Prefill } from '../act84-prefill.ts';
import { loadDeflatorRecord } from '../bea/record.ts';
import { buildHomesteadAdm } from '../adm-lookup.ts';
import { buildJourneyYears, type JourneyYearsInputs, type RateSource } from '../journey-years.ts';
import { buildPrefillAdm, type PrefillBudget } from '../adm-town-sums.ts';
import { isBudgetRecordPath } from '../warehouse-budgets.ts';
import { edspendEntities, prefillSpending, type EdspendRecord } from '../edspend-prefill.ts';
import { buildAdmPublication } from '../aoe/adm/publish.ts';
import type { Act84Record } from '../aoe/act84/record.ts';
import { buildSubgroupPublication, type SubgroupPublication } from '../aoe/adm-subgroups/publish.ts';
import type { YearRecord as SubgroupYearRecord } from '../aoe/adm-subgroups/record.ts';
import { loadSparsityRecord, SPARSITY_RECORD_PATH } from '../aoe/sparsity/record.ts';
import { loadWeighting } from '../aoe/weighting/record.ts';
import { buildSparsityWeights } from '../aoe/sparsity/weights-table.ts';
import type { SparsityRecord } from '@vt-budget/model';
import { buildCombinerData, type CombinerInputs } from '../combiner-data.ts';
import { NOT_LISTED } from '../combiner-not-listed.ts';
import { operativeGroupings, type GroupingsDoc } from '../committees.ts';
import { buildCoverage } from '../coverage.ts';
import { buildSourceDocuments } from '../source-documents.ts';
import { loadChangelog } from '../changelog-git.ts';
import { aoeSuSpending, buildSuSpending, mergeSuSpending, type AoeSuRecord } from '../su-spending.ts';
import { buildGroupingBudgets, type BudgetInput, type GroupingInput } from '../grouping-budgets.ts';
import { readAssessments } from '../compare/assessment-rows.ts';
import { buildGroupCompare } from '../compare/build.ts';
import { readChronicAbsence } from '../compare/chronic-read.ts';
import { compareCsv } from '../compare/csv.ts';
import { readFallEnrollment } from '../compare/enrollment-read.ts';
import { readCompareRows } from '../compare/rows.ts';
import { committeesForCompare, readJointDistricts } from '../compare/rollup.ts';
import { readStudentInfo } from '../compare/student-info-read.ts';
import type { CompareCoverage, CompareInputs } from '../compare/types.ts';
import { buildStateStudentsFromFiles } from '../projection/state-data.ts';
import { buildHomesteadComparison } from '../homestead-comparison.ts';
import { buildLtwadmCorrectionFromWarehouse } from '../ltwadm-correction.ts';
import { buildAoeCountsFromWarehouse } from '../aoe-counts-data.ts';
import { walkFiles } from '../fs-walk.ts';
import { buildTownProjectionsFromFiles } from '../projection/site-data.ts';
import { buildTownOutlookFromFiles } from '../projection/town-data.ts';
import { PATHS, REPO_ROOT, rel } from '../paths.ts';
import { readRegistry } from '../registry/store.ts';
import { readGroupSources } from '../group-sources.ts';
import { readTimeline } from '../timeline/read.ts';
import { countyFromGeoid } from '../census/county.ts';
import {
  buildSmallSparse,
  SMALL_SPARSE_PARAMETER_FILE,
  SMALL_SPARSE_PARAMETER_REF,
} from '../small-sparse/build.ts';
import type { RegistryEntity } from '../registry/types.ts';

interface BudgetRecord {
  entity: string;
  fiscal_year: number;
  status: string;
  [key: string]: unknown;
}

/** The latest IDEA child count record (warehouse/ed-idea-618), for the AIR card's special education starting counts. */
function loadIdeaCounts(): CombinerInputs['ideaCounts'] {
  const dir = join(PATHS.warehouse, 'ed-idea-618');
  if (!existsSync(dir)) return undefined;
  const files = readdirSync(dir).filter((f) => /^fy\d{4}\.yaml$/.test(f)).sort();
  const latest = files[files.length - 1];
  if (!latest) return undefined;
  const rec = parseYaml(readFileSync(join(dir, latest), 'utf8')) as { fiscal_year: number; leas: NonNullable<CombinerInputs['ideaCounts']>['leas'] };
  return { fiscal_year: rec.fiscal_year, leas: rec.leas };
}

/** Census land area and population by town, for the combiner's density prefill. */
function censusTownsForCombiner(): NonNullable<CombinerInputs['censusTowns']> {
  const dir = join(PATHS.warehouse, 'census');
  if (!existsSync(dir)) return [];
  const out: Array<NonNullable<CombinerInputs['censusTowns']>[number]> = [];
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.yaml'))) {
    const rec = parseYaml(readFileSync(join(dir, f), 'utf8')) as {
      towns?: Array<{
        entity: string | null;
        geoid?: string | null;
        land_area_sq_mi: number | null;
        population: Record<string, number | null>;
      }>;
    };
    for (const t of rec.towns ?? [])
      if (t.entity) out.push({ ...t, county: countyFromGeoid(t.geoid ?? '') });
  }
  return out;
}

/** SY25 (fiscal year 2026, final) ELL and free-or-reduced-lunch cells by town, for the combiner's estimates. */
function subgroupTownsForCombiner(
  publication: SubgroupPublication | null,
): NonNullable<CombinerInputs['subgroupTowns']> {
  const year = publication?.years.find((y) => y.fiscal_year === 2026);
  if (!publication || !year) return [];
  const out: Array<NonNullable<CombinerInputs['subgroupTowns']>[number]> = [];
  for (const [slug, byYear] of Object.entries(publication.towns)) {
    const t = byYear[year.school_year];
    if (!t) continue;
    out.push(t.row === 'not_applicable' ? { slug, absent: t.reason } : { slug, ell: t.ell, nslelg: t.nslelg });
  }
  return out;
}

function writeJson(path: string, data: unknown): void {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, JSON.stringify(data), 'utf8');
}

function readBudgets(): BudgetRecord[] {
  return walkFiles(PATHS.warehouse, (n) => n.endsWith('.yaml') || n.endsWith('.json'))
    // The warehouse holds more than budgets (AOE and Census series with no
    // entity); see warehouse-budgets.ts.
    .filter((file) => isBudgetRecordPath(rel(file)))
    .map((file) => {
    const text = readFileSync(file, 'utf8');
    const record = (file.endsWith('.json') ? JSON.parse(text) : parseYaml(text)) as BudgetRecord;
    return { ...record, _file: rel(file) };
  });
}

function main(): number {
  rmSync(PATHS.siteGenerated, { recursive: true, force: true });
  rmSync(PATHS.siteData, { recursive: true, force: true });
  mkdirSync(PATHS.siteGenerated, { recursive: true });
  mkdirSync(PATHS.siteData, { recursive: true });

  const registry = readRegistry();
  const budgets = readBudgets();
  const today = new Date();

  // --- registry, grouped for the site's page generators --------------------
  const byType = new Map<string, RegistryEntity[]>();
  for (const entity of registry.values()) {
    const list = byType.get(entity.type) ?? [];
    list.push(entity);
    byType.set(entity.type, list);
  }
  for (const list of byType.values()) list.sort((a, b) => a.name.localeCompare(b.name));

  // Counts describe the active universe. A closed school or SU (one whose
  // effective_to has passed) still keeps its history page, but it is not
  // counted here — otherwise the headline tallies claim more exists than does.
  const todayIso = today.toISOString().slice(0, 10);
  const isActive = (e: RegistryEntity) => !e.effective_to || e.effective_to >= todayIso;

  writeJson(join(PATHS.siteGenerated, 'registry.json'), {
    generated: today.toISOString(),
    counts: Object.fromEntries([...byType].map(([k, v]) => [k, v.filter(isActive).length])),
    entities: [...registry.values()].sort((a, b) => a.slug.localeCompare(b.slug)),
  });

  // --- parameters ----------------------------------------------------------
  const parameterFiles = walkFiles(PATHS.parameters, (n) => n.endsWith('.yaml'));
  // Parsed once here and reused below: parameters.json wants the plain-object
  // shape (a Map does not serialize), but the homestead builder needs the real
  // ParameterSet -- Map-backed parameters/inputs -- to hand to createContext.
  const parsedParameterSets = parameterFiles.map((file) =>
    parseParameterSet(parseYaml(readFileSync(file, 'utf8'))),
  );
  const parameterSets = parameterFiles.map((file, i) => {
    const set = parsedParameterSets[i]!;
    return {
      file: rel(file),
      fiscal_year: set.fiscal_year,
      status: set.status,
      note: set.note,
      unverified_count: unverifiedParameters(set).length,
      parameters: [...set.parameters.values()],
      inputs: [...set.inputs.values()],
    };
  });
  writeJson(join(PATHS.siteGenerated, 'parameters.json'), parameterSets);

  // --- price series (BEA) --------------------------------------------------
  // The record as is: the compare card restates dollars with it in the browser.
  writeJson(join(PATHS.siteGenerated, 'deflator.json'), loadDeflatorRecord());

  // --- groupings -----------------------------------------------------------
  let groupings: unknown = { status: 'draft', groupings: [] };
  try {
    groupings = parseYaml(readFileSync(PATHS.groupings, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  writeJson(join(PATHS.siteGenerated, 'groupings.json'), groupings);
  // Where each group's agendas and minutes are posted (registry/group-sources.yaml).
  writeJson(join(PATHS.siteGenerated, 'group-sources.json'), readGroupSources(PATHS.groupSources));
  writeJson(join(PATHS.siteGenerated, 'act170-timeline.json'), readTimeline(PATHS.act170Timeline));
  // The committees the facilitators published, once their roster is in;
  // otherwise the act's groupings. See tools/src/committees.ts.
  const groupingList: GroupingInput[] = operativeGroupings(groupings as GroupingsDoc);

  // --- coverage ------------------------------------------------------------
  const coverage = buildCoverage(registry, { today });
  writeJson(join(PATHS.siteGenerated, 'coverage.json'), coverage);

  // Every source document we hold a provenance record for, listed at the
  // bottom of /admin/coverage/.
  const sourceDocuments = buildSourceDocuments(registry, { today });
  writeJson(join(PATHS.siteGenerated, 'source-documents.json'), sourceDocuments);

  // The /changelog page: the repository's own history, filtered to data changes.
  writeJson(join(PATHS.siteGenerated, 'changelog.json'), loadChangelog());

  // --- AOE average daily membership ---------------------------------------
  // The district rollup is computed here, not stored: it is derived from the
  // warehouse and the registry, and nothing derived is committed.
  const admDir = join(PATHS.warehouse, 'aoe-adm');
  const admRecords = walkFiles(admDir, (n) => /^adm\d{2}\.yaml$/.test(n)).map(
    (file) => parseYaml(readFileSync(file, 'utf8')) as unknown,
  );
  // Built once and reused by adm.json, resolved-adm.json and the homestead
  // builder below -- all three read the same publication.
  const admPublication =
    admRecords.length > 0 ? buildAdmPublication(admRecords, registry, today.toISOString()) : null;
  if (admPublication) {
    writeJson(join(PATHS.siteGenerated, 'adm.json'), admPublication);
  }

  // --- AOE ADM by town of residence, with subgroups -------------------------
  // Town grain only; never rolled up here. The supervisory union pages add
  // member towns together at render time (site/src/lib/residents.ts), as a
  // range when any town cell is withheld. The "no students live here" rows for
  // registry towns absent from a year are derived here against the current
  // registry, so the warehouse stays a transcription of what AOE delivered.
  const subgroupRecords = walkFiles(join(PATHS.warehouse, 'aoe-adm-subgroups'), (n) =>
    /^town-sy\d{2}\.yaml$/.test(n),
  ).map((file) => parseYaml(readFileSync(file, 'utf8')) as SubgroupYearRecord);
  const subgroupPublication =
    subgroupRecords.length > 0
      ? buildSubgroupPublication(subgroupRecords, registry, today.toISOString())
      : null;
  if (subgroupPublication) {
    writeJson(join(PATHS.siteGenerated, 'adm-subgroups.json'), subgroupPublication);
  }

  // --- resolved ADM for the homestead comparison ---------------------------
  // Kept exactly as it was before the town-sum prefill: the budget years only,
  // district first, the old aoe-adm rollup behind it. No town-of-residence sum
  // reaches the published rate comparison.
  const homesteadAdmByEntity = buildHomesteadAdm(
    budgets as unknown as PrefillBudget[],
    admPublication,
    registry,
  );

  // --- resolved ADM and spending for the model form's prefill -------------
  // District first per band, then the exact town-of-residence sums (withheld
  // where any town cell is), over the budget years and the publication's
  // years. The entities are those with a budget record plus every district
  // AOE's EdSpend records list in those years; EdSpend also gives each
  // district's education spending. Always written: the model page imports it.
  const edspendRecords = walkFiles(join(PATHS.warehouse, 'aoe-edspend'), (n) => /^fy\d{4}\.yaml$/.test(n)).map(
    (file) => parseYaml(readFileSync(file, 'utf8')) as EdspendRecord,
  );
  // Members with no usable budget figure fall back to AOE's stated education
  // spending, labelled as such, so a group's combined total can still be run.
  const groupingBudgets = buildGroupingBudgets(
    groupingList,
    registry,
    budgets as unknown as BudgetInput[],
    prefillSpending(edspendRecords),
  );
  writeJson(join(PATHS.siteGenerated, 'grouping-budgets.json'), groupingBudgets);

  // --- the group comparison page: JSON for the page, one CSV per committee --
  // Same inputs the real-data tests in tools/src/compare/build.test.ts use. With no
  // published roster there are no committees: empty documents, no CSVs.
  const compareCommittees = committeesForCompare(groupings, registry);
  if (compareCommittees.length === 0) {
    const emptyCoverage: CompareCoverage = {
      latest_file_year: 0,
      not_in_registry: [],
      open_without_latest_row: [],
      closed_with_latest_row: [],
      no_operator: [],
      outside_committees: [],
      skipped_rows: 0,
      conflicting_school_years: 0,
      unknown_collections: [],
      datasets: [],
    };
    writeJson(join(PATHS.siteGenerated, 'group-compare.json'), { generated: today.toISOString(), groups: [] });
    writeJson(join(PATHS.siteGenerated, 'group-compare-coverage.json'), emptyCoverage);
    console.log('build-data: group comparison: 0 groups (no published roster)');
  } else {
    // The sha256 a file's provenance.yaml records for it. No hash, no build: no figure without its source.
    const provenanceSha = (path: string): string => {
      const provenance = join(dirname(path), 'provenance.yaml');
      const doc = parseYaml(readFileSync(provenance, 'utf8')) as { artifacts: { file: string; sha256: string }[] };
      const sha = doc.artifacts.find((a) => a.file === basename(path))?.sha256;
      if (!sha) throw new Error(`${rel(provenance)} lists no sha256 for ${basename(path)}`);
      return sha;
    };
    const enrollmentDir = join(PATHS.intake, 'aoe-enrollment', '2026-dashboard');
    const enrollmentFile = 'Vermont-Education-Dashboard-Enrollment-2004-2026.csv';
    const enrollmentSha = provenanceSha(join(enrollmentDir, enrollmentFile));
    const reassignment = (groupings as { reassignment: { roster_as_of: unknown; by: string } }).reassignment;
    const compareInputs: CompareInputs = {
      committees: compareCommittees,
      rosterSource: {
        file: rel(PATHS.groupings),
        sha256: null,
        label: `Merger study committee list of ${String(reassignment.roster_as_of)} (${reassignment.by})`,
      },
      registry,
      defs: readCompareRows(PATHS.compareRows),
      enrollment: readFallEnrollment(readFileSync(join(enrollmentDir, enrollmentFile), 'utf8')),
      enrollmentSource: {
        file: rel(join(enrollmentDir, enrollmentFile)),
        sha256: enrollmentSha,
        label: 'Vermont Education Dashboard: Enrollment 2004-2026 (Agency of Education)',
      },
      chronic: readChronicAbsence(readFileSync(PATHS.vedChronic, 'utf8')),
      chronicSource: {
        file: rel(PATHS.vedChronic),
        sha256: provenanceSha(PATHS.vedChronic),
        label: 'Chronic Absenteeism Download (Agency of Education)',
      },
      studentInfo: readStudentInfo(readFileSync(PATHS.vedStudentInfo, 'utf8')),
      studentInfoSource: {
        file: rel(PATHS.vedStudentInfo),
        sha256: provenanceSha(PATHS.vedStudentInfo),
        label: 'Vermont Education Dashboard: Student Information (Agency of Education)',
      },
      // warehouse/aoe-assessment/sources.json, then each extract it lists. Never the full state files.
      assessments: readAssessments(PATHS.assessmentDir),
      joint: readJointDistricts(PATHS.jointDistricts),
      groupingBudgets,
      taxRates: parseYaml(
        readFileSync(join(PATHS.warehouse, 'tax-rates', 'fy2026.yaml'), 'utf8'),
      ) as CompareInputs['taxRates'],
      today: todayIso,
      generated: today.toISOString(),
    };
    const compare = buildGroupCompare(compareInputs);
    writeJson(join(PATHS.siteGenerated, 'group-compare.json'), compare.doc);
    writeJson(join(PATHS.siteGenerated, 'group-compare-coverage.json'), compare.coverage);
    const groupingsDir = join(PATHS.siteData, 'groupings');
    mkdirSync(groupingsDir, { recursive: true });
    for (const g of compare.doc.groups) writeFileSync(join(groupingsDir, `${g.number}-compare.csv`), compareCsv(g), 'utf8');
    console.log(`build-data: group comparison: ${compare.doc.groups.length} groups, one CSV each`);
  }
  const prefillYears = subgroupPublication?.years.map((y) => y.fiscal_year) ?? [];
  const prefillAdm = buildPrefillAdm(
    budgets as unknown as PrefillBudget[],
    subgroupPublication,
    registry,
    edspendEntities(edspendRecords, prefillYears),
  );
  // Spending only for the years the form can load. A district whose grade
  // counts cannot be summed (a town that runs some grades and tuitions or
  // sends the rest) is still listed, for its spending.
  const prefillSpendingRows = Object.fromEntries(
    Object.entries(prefillSpending(edspendRecords))
      .map(([slug, years]) => [
        slug,
        Object.fromEntries(Object.entries(years).filter(([fy]) => prefillYears.includes(Number(fy)))),
      ] as const)
      .filter(([, years]) => Object.keys(years).length > 0),
  );
  const prefillSlugs = [...new Set([...Object.keys(prefillAdm), ...Object.keys(prefillSpendingRows)])].sort();
  // The FY2025 Act 84 decrease: the worksheet's figure for a listed district,
  // 0 for any other district AOE listed in the worksheet's year, and nothing
  // for a supervisory union.
  const act84Record = parseYaml(
    readFileSync(join(PATHS.warehouse, 'aoe-act84', 'fy2025.yaml'), 'utf8'),
  ) as Act84Record;
  const act84Districts = (
    parseYaml(readFileSync(join(REPO_ROOT, act84Record.names_from), 'utf8')) as EdspendRecord
  ).districts
    .map((d) => d.entity)
    .filter((e): e is string => e !== null);
  writeJson(join(PATHS.siteGenerated, 'resolved-adm.json'), {
    generated: today.toISOString(),
    entities: prefillAdm,
    spending: prefillSpendingRows,
    act84: act84Prefill(act84Record, act84Districts, prefillSlugs),
    labels: Object.fromEntries(
      prefillSlugs.map((slug) => {
        const e = registry.get(slug);
        return [slug, { name: e?.name ?? slug, type: e?.type ?? slug.split('/')[0] }];
      }),
    ),
  });

  let smallSparseCounts: Record<string, number> | null = null;
  let smallSparseResult: ReturnType<typeof buildSmallSparse> | null = null;

  // --- small / sparse candidate table --------------------------------------
  // Computed here rather than committed: it is derived from the registry, the
  // census record and the parameter file, and nothing derived is committed.
  if (existsSync(SMALL_SPARSE_PARAMETER_FILE)) {
    const smallSparseSet = parseParameterSet(
      parseYaml(readFileSync(SMALL_SPARSE_PARAMETER_FILE, 'utf8')),
    );
    const sparsityRecord = loadSparsityRecord();
    if (!sparsityRecord) {
      throw new Error(`small/sparse: the sparse test reads ${rel(SPARSITY_RECORD_PATH)}, which is missing.`);
    }
    const smallSparse = buildSmallSparse(registry, smallSparseSet, {
      parameterSetRef: SMALL_SPARSE_PARAMETER_REF,
      generated: today.toISOString(),
      // Neither has a default in the statute as read, so the build states which
      // frame it published under and the page repeats it. A default chosen here
      // and forgotten downstream is how an unread question becomes an answer.
      enrollmentBasis: 'two_year_average',
      // The sparse test reads AOE's State Board sparsity file, July 1, 2024 (owner
      // ruling 2026-12-21, audit sign-off worksheet D4 (b)); the 2020 count is shown
      // beside it. The statute says "as of July 1 of the year of determination" and
      // names no year; which year AOE will use is on the list of questions for AOE.
      populationSeries: 'state_estimate',
      screenPopulation: {
        record: sparsityRecord,
        recordPath: rel(SPARSITY_RECORD_PATH),
        year: 2024,
      },
    });
    writeJson(join(PATHS.siteGenerated, 'small-sparse.json'), smallSparse);
    smallSparseCounts = smallSparse.counts;
    smallSparseResult = smallSparse;
  }

  // --- FY2026 district sparsity weights: land only vs land + water ----------
  // /methodology/sparsity-weights/. Every density goes through bandCheck, the
  // same code the band-check tests pin (116 of 122 on land, 121 with water).
  let sparsityWeightsCounts: Record<string, number> | null = null;
  const fy2026Parameters = join(PATHS.parameters, 'fy2026.yaml');
  if (existsSync(SPARSITY_RECORD_PATH) && existsSync(fy2026Parameters)) {
    const sparsityWeights = buildSparsityWeights({
      record: parseYaml(readFileSync(SPARSITY_RECORD_PATH, 'utf8')) as SparsityRecord,
      weighting: loadWeighting(2026),
      parameters: parseParameterSet(parseYaml(readFileSync(fy2026Parameters, 'utf8'))),
      generated: today.toISOString(),
    });
    writeJson(join(PATHS.siteGenerated, 'sparsity-weights.json'), sparsityWeights);
    sparsityWeightsCounts = sparsityWeights.counts;
  }

  // --- combiner: per-district pooling inputs, per-town CLA ------------------
  // FY2026 only: the Tax Department's per-town CLA table is imported for that
  // year. Without it there is nothing to pool against, so no file is written.
  const taxRatesPath = join(PATHS.warehouse, 'tax-rates', 'fy2026.yaml');
  const edspend2026 = edspendRecords.find((r) => r.fiscal_year === 2026) as
    | (EdspendRecord & { towns?: CombinerInputs['edspendTowns'] })
    | undefined;
  if (existsSync(taxRatesPath) && edspend2026) {
    const taxRates = parseYaml(readFileSync(taxRatesPath, 'utf8')) as { towns: CombinerInputs['taxRates'] };
    writeJson(
      join(PATHS.siteGenerated, 'combiner.json'),
      buildCombinerData({
        registry: [...registry.values()],
        resolved: {
          entities: prefillAdm as unknown as CombinerInputs['resolved']['entities'],
          spending: prefillSpendingRows,
          act84: act84Prefill(act84Record, act84Districts, prefillSlugs),
          labels: Object.fromEntries(
            prefillSlugs.map((slug) => [slug, { name: registry.get(slug)?.name ?? slug }]),
          ),
        },
        groupings: groupingList,
        taxRates: taxRates.towns,
        edspendTowns: edspend2026.towns ?? [],
        censusTowns: censusTownsForCombiner(),
        subgroupTowns: subgroupTownsForCombiner(subgroupPublication),
        ideaCounts: loadIdeaCounts(),
        schools: smallSparseResult?.schools ?? [],
        weightingFy26: loadWeighting(2026),
        weightingFy28: loadWeighting(2028),
        notListed: NOT_LISTED,
        sparsity: loadSparsityRecord(),
      }),
    );
  }

  // --- my journey: every fiscal year on file -------------------------------
  // The published homestead rate per town per year, and the resident district
  // report's student total for the years before the town file begins.
  const taxRateDir = join(PATHS.warehouse, 'tax-rates');
  if (existsSync(taxRateDir)) {
    const taxTables = walkFiles(taxRateDir, (n) => /^fy\d{4}\.yaml$/.test(n)).map(
      (file) => parseYaml(readFileSync(file, 'utf8')) as JourneyYearsInputs['taxRates'][number],
    );
    const rateSources: Record<number, RateSource | undefined> = {};
    for (const t of taxTables) {
      const provenance = join(PATHS.intake, 'tax-rates', `fy${t.fiscal_year}`, 'provenance.yaml');
      if (!existsSync(provenance)) continue;
      const doc = parseYaml(readFileSync(provenance, 'utf8')) as { artifacts?: Array<Partial<RateSource>> };
      const a = doc.artifacts?.find((x) => x.publisher && x.title && x.published_date && x.document_page);
      if (a) {
        rateSources[t.fiscal_year] = {
          publisher: a.publisher as string,
          title: a.title as string,
          published_date: a.published_date as string,
          document_page: a.document_page as string,
        };
      }
    }
    writeJson(
      join(PATHS.siteGenerated, 'journey-years.json'),
      buildJourneyYears({
        registry: [...registry.values()],
        taxRates: taxTables,
        rateSources,
        admReports: admRecords as JourneyYearsInputs['admReports'],
        townFileYears: (subgroupPublication?.years ?? []).map((y) => ({
          fiscal_year: y.fiscal_year,
          count_year: y.count_year,
          preliminary: y.preliminary,
        })),
        generated: today.toISOString(),
      }),
    );
  }

  // --- per-SU data, and the compact index the modeling island loads first ---
  const sus = (byType.get('su') ?? []).filter((e) => !e.effective_to);
  const districts = byType.get('ud') ?? [];
  // Reporting buckets are excluded from every derived count and listing. A
  // town record named UNKNOWN is how AOE records residency for pupils whose
  // town is not established: no membership is awarded to it, so counting it as
  // a town an SU serves would overstate every SU it touches. It stays in
  // registry.json, because other records reference it -- it just is not a place.
  const towns = (byType.get('town') ?? []).filter((t) => !t.reporting_only);
  const schools = byType.get('school') ?? [];

  // --- homestead: calculated vs published, per SU/year/town ----------------
  writeJson(
    join(PATHS.siteGenerated, 'homestead-comparison.json'),
    buildHomesteadComparison(
      sus,
      budgets as unknown as Parameters<typeof buildHomesteadComparison>[1],
      homesteadAdmByEntity,
      parsedParameterSets,
      today.toISOString(),
    ),
  );

  // --- LTWADM two-method correction: FY2026 rates as administered and with the two-year average
  writeJson(join(PATHS.siteGenerated, 'ltwadm-correction.json'), buildLtwadmCorrectionFromWarehouse(today.toISOString()));
  // Vermont's students by fiscal year, for the statewide graph on /model/foundation/projections/.
  writeJson(join(PATHS.siteGenerated, 'state-students.json'), buildStateStudentsFromFiles());
  // AOE's own FY2025/FY2026 poverty and English-learner counts, for the /model tool's prefill.
  writeJson(join(PATHS.siteGenerated, 'aoe-counts.json'), buildAoeCountsFromWarehouse());
  // Our projection of each district's students, for the new-formula card's "Our projection" switch.
  writeJson(join(PATHS.siteGenerated, 'town-projections.json'), buildTownProjectionsFromFiles());
  // The same projection by town, for the /my/ town pages.
  writeJson(join(PATHS.siteGenerated, 'town-outlook.json'), buildTownOutlookFromFiles());

  // The SU's own budget records, then AOE's EdSpend figures over them (AOE wins on a shared year).
  const suSpending = mergeSuSpending(
    buildSuSpending(budgets as unknown as Parameters<typeof buildSuSpending>[0]),
    aoeSuSpending(edspendRecords as unknown as AoeSuRecord[]),
  );
  for (const d of suSpending.differences) {
    console.log(
      `  su-spending: ${d.slug} FY${d.fiscal_year}: own ${d.own} (${d.own_status}) vs AOE ${d.aoe}; using AOE`,
    );
  }
  console.log(`  su-spending: ${suSpending.differences.length} year(s) where AOE and the SU's own record differ`);
  writeJson(join(PATHS.siteGenerated, 'su-spending.json'), suSpending.series);

  const budgetsByEntity = new Map<string, BudgetRecord[]>();
  for (const budget of budgets) {
    const list = budgetsByEntity.get(budget.entity) ?? [];
    list.push(budget);
    budgetsByEntity.set(budget.entity, list);
  }

  for (const su of sus) {
    const suDistricts = districts.filter((d) => d.supervisory_union === su.slug);
    const suSchools = schools.filter((s) => s.supervisory_union === su.slug);
    const suTowns = towns.filter((t) => t.supervisory_union === su.slug);

    writeJson(join(PATHS.siteData, 'su', `${su.slug.split('/')[1]}.json`), {
      entity: su,
      districts: suDistricts,
      schools: suSchools,
      towns: suTowns,
      budgets: [
        ...(budgetsByEntity.get(su.slug) ?? []),
        ...suDistricts.flatMap((d) => budgetsByEntity.get(d.slug) ?? []),
      ].sort((a, b) => b.fiscal_year - a.fiscal_year),
    });
  }

  writeJson(join(PATHS.siteData, 'index.json'), {
    generated: today.toISOString(),
    supervisory_unions: sus.map((s) => ({
      slug: s.slug,
      name: s.name,
      districts: districts.filter((d) => d.supervisory_union === s.slug).length,
      towns: towns.filter((t) => t.supervisory_union === s.slug).length,
    })),
    towns: towns.map((t) => ({
      slug: t.slug,
      name: t.name,
      supervisory_union: t.supervisory_union,
      operated_by: t.operated_by,
    })),
    budget_count: budgets.length,
    // Stated up front so a consumer of this file cannot mistake an empty
    // warehouse for a warehouse of zeros.
    warehouse_is_empty: budgets.length === 0,
  });

  console.log(`Wrote site data:`);
  console.log(`  ${registry.size} registry entities`);
  console.log(`  ${subgroupRecords.length} town-of-residence subgroup year(s)`);
  console.log(`  ${sus.length} active supervisory union files`);
  console.log(`  ${budgets.length} budget record(s)`);
  console.log(`  coverage: ${JSON.stringify(coverage.totals)}`);
  console.log(`  source documents: ${JSON.stringify(sourceDocuments.totals)}`);
  console.log(`  ${parameterSets.length} parameter set(s), ${parameterSets.reduce((n, p) => n + p.unverified_count, 0)} unverified parameter(s)`);
  if (sparsityWeightsCounts) {
    console.log(
      `  sparsity weights FY2026: ${sparsityWeightsCounts['districts']} districts, ` +
        `State's weight matched on land ${sparsityWeightsCounts['same_as_state_land']}, ` +
        `on land + water ${sparsityWeightsCounts['same_as_state_land_and_water']}, ` +
        `${sparsityWeightsCounts['water_changes_weight']} change with water`,
    );
  }
  if (smallSparseCounts) {
    console.log(
      `  small/sparse: ${smallSparseCounts['schools']} schools, ` +
        `${smallSparseCounts['with_municipality']} located in a town, ` +
        `${smallSparseCounts['with_land_area']} with land area, ` +
        `${smallSparseCounts['with_population']} with population, ` +
        `${smallSparseCounts['screens_resolved']} screens resolved`,
    );
    const sc = smallSparseResult?.series_comparison;
    if (sc) {
      console.log(
        `  small/sparse sparse test on AOE's July 1, ${smallSparseResult?.screen_population.year}: ` +
          `${sc.sparse_towns_screen} of ${sc.towns_compared} school towns sparse (${sc.sparse_towns_2020} on the 2020 count), ` +
          `${sc.flips.length} flip (${sc.flips.map((f) => f.town).join(', ') || 'none'}), ` +
          `${sc.towns_without_screen_figure.length} not in the AOE file, ${sc.whole_town_figures.length} villages on whole-town figures`,
      );
    }
  }

  return 0;
}

process.exit(main());
