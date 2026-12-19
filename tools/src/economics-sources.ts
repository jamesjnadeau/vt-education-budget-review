/**
 * Source lines for the economics charts, read from the hashed intake
 * provenance files and the warehouse headers, never typed by hand.
 *
 * `derived/economics/series.yaml` names each measure's sources by warehouse
 * path (`source_keys`). Each key here becomes one `SourceRef`: the agency that
 * published the files, what the files are (named as they are on disk), and the
 * day we retrieved them. The Census files carry no `publisher` of their own, so
 * the provenance `entity` (`source/us-census-bureau`) names the agency; an entity
 * this file does not know stops the build instead of being guessed.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';

import { REPO_ROOT } from './paths.ts';
import type { MethodFacts, SourceRef } from './economics-data.ts';

interface Artifact {
  file: string;
  source_url: string;
  retrieved_date: string;
  publisher?: string;
  title?: string;
  document_page?: string;
  published_date?: string;
}

interface ProvenanceFile {
  entity: string;
  artifacts: Artifact[];
}

const AGENCY_BY_ENTITY: Record<string, string> = {
  'source/us-census-bureau': 'U.S. Census Bureau',
  'source/vt-secretary-of-state': 'Vermont Secretary of State, Business Services Division',
  'source/vt-department-of-labor': 'Vermont Department of Labor',
  'source/tax-ed-rates-history': 'Vermont Department of Taxes',
  'source/tax-ed-rates': 'Vermont Department of Taxes',
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2026-12-05" to "December 5, 2026". */
export function longDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
  if (!m) throw new Error(`Not a YYYY-MM-DD date: ${iso}`);
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`;
}

function retrievedText(dates: string[]): string {
  const sorted = [...new Set(dates)].sort();
  if (sorted.length === 0) throw new Error('No retrieval date in provenance.');
  const first = longDate(sorted[0]!);
  const last = longDate(sorted[sorted.length - 1]!);
  return sorted.length === 1 ? `retrieved ${first}` : `retrieved ${first} to ${last}`;
}

function readProvenance(root: string, dir: string): ProvenanceFile {
  const path = join(root, 'intake', dir, 'provenance.yaml');
  if (!existsSync(path)) throw new Error(`Missing provenance file: intake/${dir}/provenance.yaml`);
  return parseYaml(readFileSync(path, 'utf8')) as ProvenanceFile;
}

function dirs(root: string, parent: string, pattern: RegExp): string[] {
  return readdirSync(join(root, 'intake', parent))
    .filter((n) => pattern.test(n))
    .sort()
    .map((n) => `${parent}/${n}`);
}

interface Gathered {
  agency: string;
  artifacts: Artifact[];
}

function gather(root: string, intakeDirs: string[]): Gathered {
  const agencies = new Set<string>();
  const artifacts: Artifact[] = [];
  for (const d of intakeDirs) {
    const p = readProvenance(root, d);
    for (const a of p.artifacts) {
      const agency = a.publisher ?? AGENCY_BY_ENTITY[p.entity];
      if (!agency) throw new Error(`intake/${d}: no publisher and no known agency for ${p.entity}`);
      agencies.add(agency);
      artifacts.push(a);
    }
  }
  return { agency: [...agencies].join('; '), artifacts };
}

/** The Census Bureau dataset a source_url points at, for example "2020/dec/dhc". */
function censusDataset(url: string): string | null {
  return /api\.census\.gov\/data\/(\d{4}\/[a-z]+\/[a-z0-9]+)/.exec(url)?.[1] ?? null;
}

function listFiles(names: string[], max = 4): string {
  const unique = [...new Set(names)];
  return unique.length <= max ? unique.join(', ') : `${unique.slice(0, max).join(', ')} and ${unique.length - max} more`;
}

export const ECON_SOURCE_KEYS = [
  'warehouse/census/decennial-town.yaml',
  'warehouse/census/acs5-town.yaml',
  'warehouse/census/income-brackets-town.yaml',
  'warehouse/census/pep-town-yearly.yaml',
  'warehouse/business/zbp-town.yaml',
  'warehouse/business/dol-qcew-town.yaml',
  'warehouse/business/sos-town.yaml',
  'warehouse/tax-rates-history/fy*.yaml',
  'warehouse/tax-rates/fy*.yaml',
] as const;

export function econSourceRefs(root: string = REPO_ROOT): SourceRef[] {
  const make = (key: string, g: Gathered, document: string, url: string): SourceRef => ({
    key,
    publisher: g.agency,
    document,
    date: retrievedText(g.artifacts.map((a) => a.retrieved_date)),
    url,
  });
  const refs: SourceRef[] = [];

  {
    const g = gather(root, ['census/econ-2000-dec-sf1', 'census/econ-2000-dec-sf3', 'census/econ-2010-dec-sf1', 'census/econ-2020-dec-dhc']);
    const sets = g.artifacts.map((a) => censusDataset(a.source_url)).filter((x): x is string => x !== null);
    refs.push(make('warehouse/census/decennial-town.yaml', g, `Decennial census counts for Vermont towns, 2000, 2010 and 2020 (datasets ${sets.join(', ')})`, g.artifacts[0]!.source_url.split('?')[0]!));
  }
  {
    const g = gather(root, dirs(root, 'census', /^econ-\d{4}-acs-acs5$/));
    const sets = g.artifacts.map((a) => censusDataset(a.source_url)).filter((x): x is string => x !== null);
    refs.push(make('warehouse/census/acs5-town.yaml', g, `American Community Survey 5-year estimates for Vermont towns (datasets ${sets[0]} to ${sets[sets.length - 1]}, ${sets.length} files)`, g.artifacts[0]!.source_url.split('?')[0]!));
  }
  {
    const g = gather(root, dirs(root, 'census', /^econ-brackets-/));
    const sets = g.artifacts.map((a) => censusDataset(a.source_url)).filter((x): x is string => x !== null);
    refs.push(make('warehouse/census/income-brackets-town.yaml', g, `Households by income bracket for Vermont towns (2000 sf3 table P052 and the American Community Survey 5-year table B19001, ${sets.length} files)`, g.artifacts[0]!.source_url.split('?')[0]!));
  }
  {
    const g = gather(root, ['census/econ-pep-sub-est00int', 'census/econ-pep-sub-est2020int', 'census/pep2025']);
    refs.push(make('warehouse/census/pep-town-yearly.yaml', g, `Yearly population estimates for Vermont towns (${listFiles(g.artifacts.map((a) => a.file))})`, 'https://www.census.gov/programs-surveys/popest.html'));
  }
  {
    const g = gather(root, ['census/zbp', 'census/zcta']);
    const zbp = g.artifacts.filter((a) => /^zbp\d\d/.test(a.file)).map((a) => a.file);
    refs.push(
      make('warehouse/business/zbp-town.yaml', g, `ZIP Code Business Patterns, ${zbp.length} yearly files (${listFiles(zbp, 2)}), and the ZIP Code to town relationship file (${g.artifacts.find((a) => /^tab20/.test(a.file))?.file ?? 'relationship file'})`, 'https://www.census.gov/programs-surveys/cbp.html'),
    );
  }
  {
    const g = gather(root, ['vt-dol/qcew']);
    refs.push(make('warehouse/business/dol-qcew-town.yaml', g, `Quarterly Census of Employment and Wages by town (${g.artifacts.map((a) => a.file).join(', ')})`, g.artifacts[0]!.document_page ?? g.artifacts[0]!.source_url));
  }
  {
    const g = gather(root, ['business/sos/2026-11-29']);
    const page = g.artifacts[0]!.document_page ?? g.artifacts[0]!.source_url;
    refs.push(make('warehouse/business/sos-town.yaml', g, `Weekly Full Data Downloads, made ${longDate(String(g.artifacts[0]!.published_date))} (${listFiles(g.artifacts.map((a) => a.file), 2)})`, page));
  }
  {
    const g = gather(root, dirs(root, 'tax-rates-history', /^fy\d{4}$/));
    const taxPage = g.artifacts.find((a) => a.publisher === 'Vermont Department of Taxes')?.document_page ?? g.artifacts[0]!.source_url;
    refs.push(
      make('warehouse/tax-rates-history/fy*.yaml', g, 'Property Valuation and Review annual reports (rates, common level of appraisal and grand list) and Agency of Education per-pupil spending workbooks, fiscal years 2007 to 2020', taxPage),
    );
  }
  {
    const g = gather(root, ['tax-rates/fy2020']);
    const a = g.artifacts[0]!;
    refs.push(make('warehouse/tax-rates/fy*.yaml', g, `${a.title ?? 'Education tax rates'} (${a.file}), used for the FY2020 common level of appraisal only`, a.document_page ?? a.source_url));
  }

  const keys = refs.map((r) => r.key).sort();
  const want = [...ECON_SOURCE_KEYS].sort();
  if (JSON.stringify(keys) !== JSON.stringify(want)) throw new Error(`econSourceRefs does not cover exactly ECON_SOURCE_KEYS: ${keys.join(', ')}`);
  return refs.sort((a, b) => a.key.localeCompare(b.key));
}

// ------------------------------------------------------------ coverage facts

interface SosWarehouse {
  file_created: string;
  file_groups: Record<string, { coverage: { formed: { first_year: number; last_year: number }; ended: { first_year: number; last_year: number } } }>;
  placed: Record<string, { records: number }>;
  unplaced: Record<string, { records: number }>;
}

/**
 * Parse only the header of a warehouse file: everything above its top-level
 * `towns:` key. Those files are 1 to 2 MB and the per-town rows are never
 * needed for the method facts; parsing them costs about 4 s over the four
 * files. A file with no `towns:` key is parsed whole.
 */
export function readWarehouseHead<T>(path: string): T {
  const text = readFileSync(path, 'utf8');
  const at = text.search(/^towns:/m);
  return parseYaml(at < 0 ? text : text.slice(0, at)) as T;
}

/** What each source covers, from the warehouse headers, for the method page. */
export function econMethodFacts(root: string = REPO_ROOT): MethodFacts {
  const read = <T>(rel: string): T => readWarehouseHead<T>(join(root, rel));
  const sos = read<SosWarehouse>('warehouse/business/sos-town.yaml');
  const zbp = read<{ first_year: number; last_year: number; share_rule: { min_share: number } }>('warehouse/business/zbp-town.yaml');
  const dol = read<{ first_year: number; last_year: number }>('warehouse/business/dol-qcew-town.yaml');
  const acs = read<{ latest_vintage: number; sources: { vintage: number }[] }>('warehouse/census/acs5-town.yaml');
  const span = (c: { first_year: number; last_year: number }): [number, number] => [c.first_year, c.last_year];
  const entity = sos.file_groups['entity']!.coverage;
  const assumed = sos.file_groups['assumed_name']!.coverage;
  return {
    sos: {
      file_made: String(sos.file_created),
      entity: { formed: span(entity.formed), ended: span(entity.ended) },
      assumed_name: { formed: span(assumed.formed), ended: span(assumed.ended) },
      entity_placed: sos.placed['entity']!.records,
      entity_unplaced: sos.unplaced['entity']!.records,
      assumed_name_placed: sos.placed['assumed_name']!.records,
      assumed_name_unplaced: sos.unplaced['assumed_name']!.records,
    },
    zbp: { first_year: zbp.first_year, last_year: zbp.last_year, min_land_share: zbp.share_rule.min_share },
    dol: { first_year: dol.first_year, last_year: dol.last_year },
    acs: { first_vintage: Math.min(...acs.sources.map((s) => s.vintage)), latest_vintage: acs.latest_vintage },
  };
}
