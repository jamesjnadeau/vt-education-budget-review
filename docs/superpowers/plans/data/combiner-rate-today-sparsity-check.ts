// Read-only check: does AOE's SBE "Schools Sparsity and Population Density 2025" file reproduce the
// sparsity bands AOE used in FY2026 (and FY2027), for EVERY district, by population year?
// Area: land + water (the owner's ruling Q43, 2026-12-19) is the measure the plan uses; land alone
// (the file's ALAND_sqmi) is reported beside it. Water is AWATER_SQMI from the Census 2023 Gazetteer
// (intake/census/fy2023/2023_gaz_cousubs_50.txt), joined on the Census name; the script also checks
// that the file's ALAND_sqmi equals the Gazetteer's ALAND_SQMI for every municipality.
// Run: copy to a worktree root, then `npx tsx combiner-rate-today-sparsity-check.ts [--xlsx <file>] [--csv out.csv]`.
// --xlsx defaults to the file P0 puts in intake/; before P0, fetch it with `npm run vt:fetch` and pass its path.
import { readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'yaml';
import { readAllSheetRows } from './tools/src/aoe/adm/xlsx.ts';

const xlsxAt = process.argv.indexOf('--xlsx');
const XLSX = xlsxAt > 0 ? process.argv[xlsxAt + 1]! : 'intake/sbe/2025-10-10-schools-sparsity-pop-density/edu-sbe-schools-sparsity-pop-density-2025.xlsx';
const GAZ = 'intake/census/fy2023/2023_gaz_cousubs_50.txt';
const YEARS = ['Y2020', 'Y2021', 'Y2022', 'Y2023', 'Y2024'] as const;
type Year = (typeof YEARS)[number];

// --- the AOE file -----------------------------------------------------------------------------
const sheets = await readAllSheetRows(XLSX);
const census = sheets.find((s) => String(s.rows[0]?.[0]) === 'Geographic Area')!.rows;
const head = census[0]!.map(String);
const col = (n: string) => {
  const i = head.indexOf(n);
  if (i < 0) throw new Error(`no column ${n}`);
  return i;
};
interface Muni { name: string; geo: string; pop: Record<Year, number>; land: number; water: number | null }
const munis = new Map<string, Muni>();
for (const r of census.slice(1)) {
  if (r[col('Municipality')] == null) continue;
  const pop = {} as Record<Year, number>;
  for (const y of YEARS) pop[y] = Number(r[col(y)]);
  const m: Muni = { name: String(r[col('Municipality')]), geo: String(r[col('Geographic Area')]), pop, land: Number(r[col('ALAND_sqmi')]), water: null };
  munis.set(m.name, m);
}
// Census 2023 Gazetteer water area, joined on the Census name ("Addison town").
const gaz = readFileSync(GAZ, 'utf8').trim().split('\n').map((l) => l.split('\t').map((c) => c.trim()));
const gh = gaz[0]!;
const water = new Map(gaz.slice(1).map((r) => [r[gh.indexOf('NAME')]!, Number(r[gh.indexOf('AWATER_SQMI')])]));
for (const m of munis.values()) m.water = water.get(m.geo) ?? null;
const gazLand = new Map(gaz.slice(1).map((r) => [r[gh.indexOf('NAME')]!, Number(r[gh.indexOf('ALAND_SQMI')])]));
// The file carries unrounded square miles; the Gazetteer rounds to 3 places (4 towns differ by 0.0006).
const landDiffers = [...munis.values()].filter((m) => !(Math.abs((gazLand.get(m.geo) ?? NaN) - m.land) <= 0.001)).map((m) => `${m.name} ${m.land} vs ${gazLand.get(m.geo)}`);
console.log(`file ALAND_sqmi vs Gazetteer ALAND_SQMI (within 0.001 sq mi): ${munis.size - landDiffers.length} of ${munis.size} equal; no water area for ${[...munis.values()].filter((m) => m.water === null).length}`, landDiffers);

// --- entity -> municipality ------------------------------------------------------------------
// Incorporated villages / IDs are inside a town; the file has towns only, so they map to the
// parent town, flagged `part` (their own population and land are not in the file).
const PARTS: Record<string, string> = {
  'town/barton-id': 'Barton',
  'town/orleans-id': 'Barton',
  'town/bradford-id': 'Bradford',
  'town/bennington-id': 'Bennington',
  'town/north-bennington': 'Bennington',
  'town/wells-river': 'Newbury',
};
const ALIASES: Record<string, string> = {
  'town/essex-town': 'Essex',
  'town/underhill-town': 'Underhill',
};
const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
const byNorm = new Map([...munis.values()].map((m) => [norm(m.name), m]));
function muniFor(entity: string): { m: Muni | undefined; part: boolean; rule: string } {
  if (PARTS[entity]) return { m: munis.get(PARTS[entity]!), part: true, rule: `part of ${PARTS[entity]}` };
  if (ALIASES[entity]) return { m: munis.get(ALIASES[entity]!), part: false, rule: `alias ${ALIASES[entity]}` };
  const slug = entity.replace(/^town\//, '').replace(/^st-/, 'saint-').replace(/^mt-/, 'mount-');
  const m = byNorm.get(norm(slug));
  return { m, part: false, rule: slug !== entity.replace(/^town\//, '') ? 'St./Mt. spelled out' : 'name' };
}

// --- AOE's weights ---------------------------------------------------------------------------
const w26 = parse(readFileSync('warehouse/aoe-weighting/fy2026.yaml', 'utf8')) as {
  districts: { entity: string; rows: { town_entity: string; lt_adm: number; sparsity_weighted: number; small_school_weighted: number }[] }[];
};
const w27 = parse(readFileSync('warehouse/aoe-weighting/fy2027.yaml', 'utf8')) as {
  districts: { entity: string; two_year_adm: number | { suppressed: true }; sparsity: number | { suppressed: true } }[];
};
const BANDS = [0.15, 0.12, 0.07, 0] as const;
const band = (d: number) => (d < 36 ? 0.15 : d < 55 ? 0.12 : d < 100 ? 0.07 : 0);
const nearestBand = (x: number) => BANDS.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a));

type Area = 'land' | 'land+water';
interface Row {
  fy: number; entity: string; towns: string; implied: number; aoe_band: number; parts: string;
  density: Record<Year, number>; match: Record<Year, boolean>; density_total_2023: number | null; match_total_2023: boolean | null;
  densityTotal: Record<Year, number>; matchTotal: Record<Year, boolean>;
}
const rows: Row[] = [];
const totalHits: Record<string, number> = {};
const unmatched: string[] = [];
function check(fy: number, entity: string, townEntities: string[], implied: number) {
  const got = townEntities.map((t) => ({ t, ...muniFor(t) }));
  const missing = got.filter((g) => !g.m);
  if (missing.length) { unmatched.push(`FY${fy} ${entity}: ${missing.map((g) => g.t).join(', ')}`); return; }
  const ms = [...new Map(got.map((g) => [g.m!.name, g.m!])).values()]; // each town once
  const land = ms.reduce((a, m) => a + m.land, 0);
  const total = ms.every((m) => m.water !== null) ? land + ms.reduce((a, m) => a + (m.water ?? 0), 0) : null;
  const aoe = nearestBand(implied);
  const density = {} as Record<Year, number>;
  const match = {} as Record<Year, boolean>;
  for (const y of YEARS) {
    const pop = ms.reduce((a, m) => a + m.pop[y], 0);
    density[y] = pop / land;
    match[y] = band(density[y]) === aoe;
  }
  const p23 = ms.reduce((a, m) => a + m.pop.Y2023, 0);
  if (total === null) throw new Error(`${entity}: a town has no Gazetteer water area`);
  const densityTotal = {} as Record<Year, number>;
  const matchTotal = {} as Record<Year, boolean>;
  for (const y of YEARS) { densityTotal[y] = ms.reduce((a, m) => a + m.pop[y], 0) / total; matchTotal[y] = band(densityTotal[y]) === aoe; }
  if (total !== null) for (const y of YEARS) {
    const pop = ms.reduce((a, m) => a + m.pop[y], 0);
    totalHits[`${fy} ${y}`] = (totalHits[`${fy} ${y}`] ?? 0) + (band(pop / total) === aoe ? 1 : 0);
  }
  rows.push({
    fy, entity, towns: ms.map((m) => m.name).join(' + '), implied, aoe_band: aoe,
    parts: got.filter((g) => g.part).map((g) => `${g.t}->${g.rule}`).join('; '),
    density, match, densityTotal, matchTotal,
    density_total_2023: total === null ? null : p23 / total,
    match_total_2023: total === null ? null : band(p23 / total) === aoe,
  });
}
const townsOf = new Map<string, string[]>();
for (const d of w26.districts) {
  const towns = d.rows.map((r) => r.town_entity);
  townsOf.set(d.entity, towns);
  const lt = d.rows.reduce((a, r) => a + r.lt_adm, 0);
  if (lt <= 0) continue;
  check(2026, d.entity, towns, d.rows.reduce((a, r) => a + r.sparsity_weighted, 0) / lt);
}
let fy27Skipped = 0;
for (const d of w27.districts) {
  if (typeof d.two_year_adm !== 'number' || typeof d.sparsity !== 'number' || d.two_year_adm <= 0 || !townsOf.has(d.entity)) { fy27Skipped++; continue; }
  check(2027, d.entity, townsOf.get(d.entity)!, d.sparsity / d.two_year_adm);
}

// --- report ----------------------------------------------------------------------------------
for (const fy of [2026, 2027]) {
  const rs = rows.filter((r) => r.fy === fy);
  console.log(`\nFY${fy}: districts compared ${rs.length}`);
  console.log('  matches by population year (land area):', Object.fromEntries(YEARS.map((y) => [y, rs.filter((r) => r.match[y]).length])));
  const t = rs.filter((r) => r.match_total_2023 !== null);
  console.log(`  Y2023 with land+water area: ${t.filter((r) => r.match_total_2023).length} of ${t.length}`);
  const bestYear = fy === 2026 ? 'Y2023' : 'Y2024';
  console.log(`  misses at ${bestYear}:`);
  for (const r of rs.filter((r) => !r.match[bestYear as Year]))
    console.log(`    ${r.entity}: AOE ${r.aoe_band} (implied ${r.implied.toFixed(4)}); density ${r.density[bestYear as Year].toFixed(1)} -> ${band(r.density[bestYear as Year])}; land+water 2023 ${r.density_total_2023?.toFixed(1)} -> ${r.density_total_2023 === null ? '?' : band(r.density_total_2023)}; towns ${r.towns}`);
  console.log('  matches by population year (land + water, the plan\'s measure):', Object.fromEntries(YEARS.map((y) => [y, rs.filter((r) => r.matchTotal[y]).length])));
  console.log(`  misses at ${bestYear} with land + water:`);
  for (const r of rs.filter((r) => !r.matchTotal[bestYear as Year]))
    console.log(`    ${r.entity}: AOE ${r.aoe_band} (implied ${r.implied.toFixed(4)}); land+water ${r.densityTotal[bestYear as Year].toFixed(2)} -> ${band(r.densityTotal[bestYear as Year])}; land ${r.density[bestYear as Year].toFixed(2)}; towns ${r.towns}`);
  const nearT = rs.filter((r) => YEARS.some((y) => r.matchTotal[y]) && !YEARS.every((y) => r.matchTotal[y]));
  console.log(`  land + water: districts whose match depends on the year: ${nearT.length}`, nearT.map((r) => `${r.entity} ${YEARS.filter((y) => r.matchTotal[y]).join('/')} (densities ${YEARS.map((y) => r.densityTotal[y].toFixed(1)).join(', ')})`));
  const bandT = rs.filter((r) => new Set(YEARS.map((y) => band(r.densityTotal[y]))).size > 1);
  console.log(`  land + water: districts whose band changes across 2020-2024: ${bandT.length}`, bandT.map((r) => `${r.entity} AOE ${r.aoe_band} (${YEARS.map((y) => r.densityTotal[y].toFixed(1)).join(', ')})`));
  console.log('  districts using a village/ID mapped to its town:', rs.filter((r) => r.parts).map((r) => `${r.entity} [${r.parts}] match23=${r.match.Y2023}`).join('\n    '));
  const near = rs.filter((r) => YEARS.some((y) => r.match[y]) && !YEARS.every((y) => r.match[y]));
  console.log(`  districts whose match depends on the year: ${near.length}`, near.map((r) => `${r.entity} ${YEARS.filter((y) => r.match[y]).join('/')} (densities ${YEARS.map((y) => r.density[y].toFixed(1)).join(', ')})`));
}
console.log('\nmatches with land+water area, by FY and year:', totalHits);
console.log('\nnot compared (town not matched):', unmatched.length, unmatched);
console.log('FY2027 rows skipped (suppressed or no FY2026 town list):', fy27Skipped);
const imp = rows.filter((r) => r.fy === 2027).map((r) => r.implied - r.aoe_band);
console.log('FY2027 implied - band: max abs', Math.max(...imp.map(Math.abs)).toFixed(4));

const csvAt = process.argv.indexOf('--csv');
if (csvAt > 0) {
  const headRow = ['fiscal_year', 'district', 'towns_in_file', 'villages_mapped_to_town', 'aoe_implied_sparsity_weight', 'aoe_band', ...YEARS.map((y) => `density_${y}`), ...YEARS.map((y) => `match_${y}`), ...YEARS.map((y) => `density_${y}_land_plus_water`), ...YEARS.map((y) => `match_${y}_land_plus_water`)];
  const q = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const lines = [headRow.join(','), ...rows.map((r) => [r.fy, r.entity, r.towns, r.parts, r.implied.toFixed(4), r.aoe_band, ...YEARS.map((y) => r.density[y].toFixed(2)), ...YEARS.map((y) => r.match[y]), ...YEARS.map((y) => r.densityTotal[y].toFixed(2)), ...YEARS.map((y) => r.matchTotal[y])].map(q).join(','))];
  writeFileSync(process.argv[csvAt + 1]!, lines.join('\n') + '\n');
  console.log('wrote', process.argv[csvAt + 1], rows.length, 'rows');
}
