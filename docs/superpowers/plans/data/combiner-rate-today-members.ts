// Read-only probe: how many combiner town rows would get a "rate today" if each member used AOE's own
// FY2026 weighted components (sparsity + small school, and poverty/EL counts), and how many of those
// reproduce the Tax Department's published FY2026 rate. Simulates the proposed engine input without
// changing the engine: density is a stand-in that lands in AOE's band, and AOE's small-school amount
// is carried by stand-in schools whose weights add up to it.
// Run: copy to a worktree root, `npm run build:data`, then
//   npx tsx combiner-rate-today-members.ts [--exact] [--csv out.csv]
// --exact moves the per-row rounding gap into the poverty count so each member's weighted membership is
// AOE's own LTWADM, which is what the proposed published-weights input gives.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { runCombiner, type CombinerMember, type CombinerResult } from '@vt-budget/model';
import { loadParameterFile } from '@vt-budget/model/parameters';
import { planCombiner, isListed, type CombinerData } from './site/src/scripts/combiner-view.ts';
import type { CombinerShareState } from './site/src/scripts/combiner-share.ts';

const DATA = JSON.parse(readFileSync('site/src/generated/combiner.json', 'utf8')) as CombinerData;
const FY2026 = loadParameterFile(join('model', 'parameters', 'fy2026.yaml'));
const avg = FY2026.inputs.get('statewide_average_per_pupil')?.value ?? null;
type W = { entity: string; ltwadm_published: number; poverty_count: number; el_count: number; rows: { lt_adm: number; sparsity_weighted: number; small_school_weighted: number }[] };
const W26 = new Map((parse(readFileSync('warehouse/aoe-weighting/fy2026.yaml', 'utf8')) as { districts: W[] }).districts.map((d) => [d.entity, d]));
const TAX = new Map(
  (parse(readFileSync('warehouse/tax-rates/fy2026.yaml', 'utf8')) as { towns: { town: string; district_rate: number; homestead_rate: number }[] }).towns.map((t) => [t.town, t]),
);

const state = (districts: string[]): CombinerShareState => ({
  year: 2026, districts, factor: '1', act84: '0', density: '80', statePlaced: '', poverty: '', el: '',
  school: '', enrollment: '', schoolIn: '', avg: avg === null ? '' : String(avg), povertyEstimate: false, elEstimate: false,
});

/** The proposed input, simulated: AOE's band via a stand-in density, AOE's poverty/EL counts, AOE's small-school amount. */
function withAoeComponents(m: CombinerMember): CombinerMember {
  const w = W26.get(m.entity);
  if (!w) return m;
  const lt = w.rows.reduce((a, r) => a + r.lt_adm, 0);
  const implied = w.rows.reduce((a, r) => a + r.sparsity_weighted, 0) / lt;
  const density = Math.abs(implied - 0.15) < 0.01 ? 30 : Math.abs(implied - 0.12) < 0.01 ? 45 : Math.abs(implied - 0.07) < 0.01 ? 75 : 150;
  let small = w.rows.reduce((a, r) => a + r.small_school_weighted, 0);
  const schools: { name: string; average_two_year_enrollment: number }[] = [];
  while (small > 1e-9) {
    const part = Math.min(small, 99 * 0.21);
    schools.push({ name: `stand-in ${schools.length + 1}`, average_two_year_enrollment: part / 0.21 });
    small -= part;
  }
  return {
    ...m,
    membership: { ...m.membership, persons_per_square_mile: density, poverty_185_fpl: w.poverty_count, english_learners: w.el_count, small_schools: schools },
  };
}

// --- (1) every study group and supervisory union that can run, as docs/follow-ups.md counted ----
const pools: { kind: string; id: string; districts: string[] }[] = [
  ...DATA.groupings.map((g) => ({ kind: 'group', id: String(g.number), districts: g.members })),
  ...Object.entries(DATA.sus).map(([id, s]) => ({ kind: 'su', id, districts: (s as { districts: string[] }).districts })),
];
const tally = { pools: 0, rows: 0, todayNow: 0, todayAoe: 0, changeAoe: 0, todayDensityOnly: 0, noTodayShared: 0, noTodayOther: 0 };
const perPool: string[] = [];
for (const p of pools) {
  const plan = planCombiner(state(p.districts.filter((d) => isListed(d, DATA))), DATA);
  if (plan.kind !== 'ready') continue;
  tally.pools++;
  const now = runCombiner(FY2026, plan.members, plan.options);
  const aoe = runCombiner(FY2026, plan.members.map(withAoeComponents), plan.options);
  const densOnly = runCombiner(FY2026, plan.members.map((m) => { const a = withAoeComponents(m); return { ...a, membership: { ...a.membership, poverty_185_fpl: m.membership.poverty_185_fpl, english_learners: m.membership.english_learners } }; }), plan.options);
  tally.todayDensityOnly += densOnly.towns.filter((r) => r.today !== null).length;
  tally.rows += now.towns.length;
  tally.todayNow += now.towns.filter((r) => r.today !== null).length;
  const t = aoe.towns.filter((r) => r.today !== null).length;
  tally.todayAoe += t;
  tally.noTodayShared += aoe.towns.filter((r) => r.today === null && (r.todayNote !== undefined || /blends more than one district/.test(r.notComputable ?? ''))).length;
  for (const r of aoe.towns.filter((r) => r.today === null && r.todayNote === undefined && !/blends more/.test(r.notComputable ?? ''))) console.log('no rate today, not a shared town:', p.id, r.town, (r.notComputable ?? '').slice(0, 160));
  tally.noTodayOther += aoe.towns.filter((r) => r.today === null && !(r.todayNote !== undefined || /blends more than one district/.test(r.notComputable ?? ''))).length;
  tally.changeAoe += aoe.towns.filter((r) => r.delta !== null).length;
  perPool.push(`${p.kind} ${p.id}: ${t}/${aoe.towns.length} rate today, ${aoe.towns.filter((r) => r.delta !== null).length} change; pooled ${aoe.pooled.perPupil.value === null ? 'blank: ' + aoe.pooled.reasons.slice(0, 2).join(' | ') : 'computed'}`);
}
console.log('pools that can run, town rows, rate today now, rate today with AOE components, change shown:', tally);
console.log(perPool.join('\n'));

// --- (2) every listed district alone: membership vs AOE's LTWADM, and rate today vs the published rate ---
const towns = DATA.towns as Record<string, { label: string; cla_source?: string; published_homestead_rate?: number | null; districts: string[] }>;
const taxRowOf = (slug: string) => {
  const m = /row "([^"]+)"/.exec(towns[slug]?.cla_source ?? '');
  return m ? TAX.get(m[1]!) : undefined;
};
const out: string[] = ['district,town,ltwadm_engine,ltwadm_aoe,membership_match,equalized_engine,district_rate_published,equalized_match,billed_engine,homestead_rate_published,billed_match'];
const dist = { billedWithin3: 0, districts: 0, membershipMatch: 0, withRow: 0, districtsAllRowsMatch: 0, rows: 0, eqMatch: 0, billedMatch: 0 };
const misses: string[] = [];
for (const slug of Object.keys(DATA.districts).filter((s) => isListed(s, DATA) && W26.has(s))) {
  const plan = planCombiner(state([slug, slug === 'town/alburgh' ? 'town/arlington' : 'town/alburgh']), DATA);
  if (plan.kind !== 'ready') continue;
  let member = withAoeComponents(plan.members.find((m) => m.entity === slug)!);
  let r: CombinerResult = runCombiner(FY2026, [member], { ...plan.options });
  if (process.argv.includes('--exact')) {
    // The proposed input carries AOE's published amounts, so the member's LTWADM is AOE's own figure:
    // move the rounding gap into the poverty count (gap / 1.03) and run again.
    const gap = W26.get(slug)!.ltwadm_published - (r.members[0]!.membership.total.value ?? 0);
    member = { ...member, membership: { ...member.membership, poverty_185_fpl: (member.membership.poverty_185_fpl ?? 0) + gap / 1.03 } };
    r = runCombiner(FY2026, [member], { ...plan.options });
  }
  dist.districts++;
  const lt = r.members[0]!.membership.total.value;
  const aoeLt = W26.get(slug)!.ltwadm_published;
  const memOk = lt !== null && Math.abs(lt - aoeLt) <= 0.005;
  if (memOk) dist.membershipMatch++;
  const rows = r.towns.filter((t) => t.today !== null);
  if (rows.length === 0) continue;
  dist.withRow++;
  let all = true;
  for (const t of rows) {
    const tax = taxRowOf(t.town);
    const eq = t.today!.equalizedRate.value!;
    const billed = t.today!.billedRate.value!;
    const eqOk = tax !== undefined && Math.abs(Math.round(eq * 1e4) / 1e4 - tax.district_rate) < 0.00011;
    const bOk = tax !== undefined && Math.abs(Math.round(billed * 1e4) / 1e4 - tax.homestead_rate) < 0.00011;
    dist.rows++;
    if (eqOk) dist.eqMatch++;
    if (bOk) dist.billedMatch++;
    if (tax !== undefined && Math.abs(Math.round(billed * 1e4) / 1e4 - tax.homestead_rate) < 0.00031) dist.billedWithin3++;
    if (!eqOk) all = false;
    out.push([slug, t.town, lt?.toFixed(2), aoeLt, memOk, eq.toFixed(4), tax?.district_rate, eqOk, billed.toFixed(4), tax?.homestead_rate, bOk].join(','));
  }
  if (all) dist.districtsAllRowsMatch++;
  else misses.push(`${slug} (LTWADM engine ${lt?.toFixed(2)} vs AOE ${aoeLt}; equalized ${rows.map((t) => t.today!.equalizedRate.value!.toFixed(4)).join('/')} vs published ${rows.map((t) => taxRowOf(t.town)?.district_rate).join('/')})`);
}
console.log('\nper district:', dist);
console.log('districts whose rate today does not reproduce the published district rate:\n  ' + misses.join('\n  '));
const csvAt = process.argv.indexOf('--csv');
if (csvAt > 0) writeFileSync(process.argv[csvAt + 1]!, out.join('\n') + '\n');
