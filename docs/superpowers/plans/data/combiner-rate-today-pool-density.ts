// Read-only: pooled density for every study group and supervisory union, from the AOE SBE file,
// at the July 1, 2023 estimate. Area = land + water (the owner's ruling Q43, 2026-12-19): the file's
// ALAND_sqmi plus AWATER_SQMI from the Census 2023 Gazetteer (intake/census/fy2023/2023_gaz_cousubs_50.txt,
// the same numbers as water_area_sq_mi in warehouse/census/vt-town-land-and-population.yaml). Land alone is
// printed beside it. Also compares with what the page fills in today (Census 2020 over land).
// Run: copy to a worktree root, `npm run build:data`, then `npx tsx combiner-rate-today-pool-density.ts [--xlsx <file>]`.
import { readFileSync } from 'node:fs';
import { readAllSheetRows } from './tools/src/aoe/adm/xlsx.ts';
const sheets = await readAllSheetRows(process.argv.indexOf('--xlsx') > 0 ? process.argv[process.argv.indexOf('--xlsx') + 1]! : 'intake/sbe/2025-10-10-schools-sparsity-pop-density/edu-sbe-schools-sparsity-pop-density-2025.xlsx');
const census = sheets.find((s) => String(s.rows[0]?.[0]) === 'Geographic Area')!.rows;
const h = census[0]!.map(String);
const gaz = readFileSync('intake/census/fy2023/2023_gaz_cousubs_50.txt', 'utf8').trim().split('\n').map((l) => l.split('\t').map((c) => c.trim()));
const water = new Map(gaz.slice(1).map((r) => [r[gaz[0]!.indexOf('NAME')]!, Number(r[gaz[0]!.indexOf('AWATER_SQMI')])]));
const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
const munis = new Map<string, { name: string; p23: number; p24: number; land: number; water: number }>();
for (const r of census.slice(1)) if (r[1] != null) munis.set(norm(String(r[1])), { name: String(r[1]), p23: Number(r[h.indexOf('Y2023')]), p24: Number(r[h.indexOf('Y2024')]), land: Number(r[h.indexOf('ALAND_sqmi')]), water: water.get(String(r[0])) ?? NaN });
const PARTS: Record<string, string> = { 'town/barton-id': 'barton', 'town/orleans-id': 'barton', 'town/bradford-id': 'bradford', 'town/bennington-id': 'bennington', 'town/north-bennington': 'bennington', 'town/wells-river': 'newbury', 'town/essex-town': 'essex', 'town/underhill-town': 'underhill' };
const key = (t: string) => PARTS[t] ?? norm(t.replace('town/', '').replace(/^st-/, 'saint-').replace(/^mt-/, 'mount-'));
const data = JSON.parse(readFileSync('site/src/generated/combiner.json', 'utf8'));
const listed = (d: string) => !data.not_listed.some((n: { entity: string }) => n.entity === d);
const band = (d: number) => (d < 36 ? 0.15 : d < 55 ? 0.12 : d < 100 ? 0.07 : 0);
const pools = [...data.groupings.map((g: any) => [`group ${g.number}`, g.members]), ...Object.entries(data.sus).map(([k, s]: any) => [k, s.districts])];
let differ = 0, all = 0, unmatched = new Set<string>();
const census2020Differ: string[] = [];
const atOrUnder55: string[] = []; let landAtOrUnder55 = 0;
const PRINT = new Set(['su/grand-isle', 'group 13', 'su/addison-northwest', 'su/orleans-central', 'group 1', 'group 12', 'su/north-country', 'su/orange-east', 'group 10', 'su/southwest-vermont']);
for (const [id, ds] of pools) {
  const towns = new Set<string>();
  for (const d of ds.filter(listed)) for (const t of data.districts[d]?.towns ?? []) towns.add(t);
  const ms = new Map<string, any>();
  for (const t of towns) { const m = munis.get(key(t)); if (!m) unmatched.add(t); else ms.set(m.name, m); }
  if (ms.size === 0) continue;
  all++;
  const v = [...ms.values()];
  const p = v.reduce((a, m) => a + m.p23, 0), land = v.reduce((a, m) => a + m.land, 0), wat = v.reduce((a, m) => a + m.water, 0);
  const dl = p / land, dt = p / (land + wat);
  // what the page fills in today: Census 2020 over the combiner's land area
  let p20 = 0, l20 = 0;
  for (const t of towns) { p20 += data.towns[t]?.population_2020 ?? NaN; l20 += data.towns[t]?.land_area_sq_mi ?? NaN; }
  const d20 = p20 / l20;
  if (band(d20) !== band(dt)) census2020Differ.push(`${id}: Census 2020 ${d20.toFixed(1)} (${band(d20)}) vs AOE file 2023 land+water ${dt.toFixed(1)} (${band(dt)})`);
  if (dt <= 55) atOrUnder55.push(id); if (dl <= 55) landAtOrUnder55++;
  if (PRINT.has(id)) console.log(`${id}: land+water ${dt.toFixed(1)} (${band(dt)}); land ${dl.toFixed(1)} (${band(dl)}); Census 2020 ${d20.toFixed(1)}`);
  if (band(dl) !== band(dt)) { differ++; console.log(`${id}: land ${dl.toFixed(1)} -> ${band(dl)}; land+water ${dt.toFixed(1)} -> ${band(dt)}`); }
}
console.log(`pools ${all}; band differs land vs land+water: ${differ}; unmatched towns: ${[...unmatched].join(', ') || 'none'}`);
console.log(`band differs, today's Census 2020 prefill vs AOE file 2023 (land + water): ${census2020Differ.length}\n  ${census2020Differ.join('\n  ')}`);
console.log(`pools at 55 or under (small-school carry applies): land + water ${atOrUnder55.length}, land ${landAtOrUnder55}`);
