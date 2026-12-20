// Milton FY2026 through the /model/ page's computeModel, with the boxes the prefill would fill.
import { readFileSync } from 'node:fs';
import { computeModel } from './site/src/scripts/model-compute.ts';
import { combinedDensity } from './site/src/scripts/combiner-view.ts';

const params = JSON.parse(readFileSync('site/src/generated/parameters.json', 'utf8'));
const resolved = JSON.parse(readFileSync('site/src/generated/resolved-adm.json', 'utf8'));
const counts = JSON.parse(readFileSync('site/src/generated/aoe-counts.json', 'utf8'));
const combiner = JSON.parse(readFileSync('site/src/generated/combiner.json', 'utf8'));
const { parametersFor } = await import('./site/src/scripts/model-compute.ts');
const sets = params.sets ?? params.parameter_sets ?? params;
const mode = { kind: 'live', year: 2026, adjusted: false } as const;
const parameters = parametersFor(mode as never, Array.isArray(sets) ? sets : Object.values(sets));
const m = resolved.entities['town/milton'];
const d = combinedDensity(['town/milton'], combiner);
const sw = parameters.inputs?.get?.('statewide_average_per_pupil')?.value ?? 13497;
const boxes: Record<string, string> = {
  'prek-1': String(m['2025'].prekindergarten.value), 'k5-1': String(m['2025'].kindergarten_through_5.value),
  'g68-1': String(m['2025'].grades_6_through_8.value), 'g912-1': String(m['2025'].grades_9_through_12.value),
  'prek-2': String(m['2026'].prekindergarten.value), 'k5-2': String(m['2026'].kindergarten_through_5.value),
  'g68-2': String(m['2026'].grades_6_through_8.value), 'g912-2': String(m['2026'].grades_9_through_12.value),
  econ: String(counts.years['2026']['town/milton'].poverty_185_fpl), el: String(counts.years['2026']['town/milton'].english_learners),
  density: String(d?.density2020 ?? ''), spending: String(resolved.spending['town/milton']['2026'].value),
  cla: String(combiner.towns['town/milton'].cla), 'statewide-avg': String(sw), 'act84-decrease': '0.07',
  'state-placed': '0',
};
const read = (id: string) => (id in boxes ? boxes[id] : '');
const out = computeModel(read, { mode: mode as never, parameters, foundation: { set: null, series: null } as never, estimates: new Map() });
if (!out) throw new Error('null');
console.log(JSON.stringify({
  boxes,
  membership: out.membership.total.value,
  aoe_published_ltwadm: resolved.spending['town/milton']['2026'].pupils,
  perPupil: out.perPupil.value,
  equalized: out.rate.equalizedRate.value,
  billed: out.rate.billedRate.value,
  published: { district_rate: 1.5239, homestead_rate: combiner.towns['town/milton'].published_homestead_rate },
}, null, 1));
