/**
 * Merger Comparisons, the words and the markup. Pure: rows in, strings out, no DOM.
 * Every name is escaped. Nothing here shows a slug; names come from the data.
 */
import { formatValue, type FoundationYear } from '@vt-budget/model';

import { combinerFy2025 } from './combiner-foundation.ts';
import {
  AOE_COUNT_SOURCE,
  COUNT_MISTAKE_LINK,
  COUNT_MISTAKE_PATH,
  COUNT_MISTAKE_TEXT,
  SPENDING_SOURCE,
  nameOf,
  pooledAct84Start,
  stateDensity,
  stateDensityText,
  type CombinerData,
} from './combiner-view.ts';
import { NOT_LAW_NOTE, omissionFacts } from './foundation-card.ts';
import type { GroupComparison, MergerRun, MergerSources, RateCell, RatePair } from './merger-comparison.ts';
import { esc } from './wizard/math-view.ts';

type Ready = Extract<GroupComparison, { kind: 'ready' }>;

/** Every fixed sentence on the page. `{names}` and `{group}` are filled in by `fill`. */
export const MERGER_COPY: Readonly<Record<string, string>> = {
  lede: 'Pick a merger study group. See what each town’s home tax rate could be if the school districts in each supervisory union became one district, or if the whole group became one district.',
  suGloss: 'A supervisory union is a group of school districts that share one central office.',
  notLaw: NOT_LAW_NOTE,
  countMistake: COUNT_MISTAKE_TEXT,
  countMistakeLink: COUNT_MISTAKE_LINK,
  countMistakePath: COUNT_MISTAKE_PATH,
  pickGroup: 'Pick a group to see its towns.',
  factorHelp:
    '1 means no change in spending. 0.95 means 5% less, and 1.05 means 5% more. Both boxes start at 1, so any change is one you chose. The Combine districts page calls this the spending factor.',
  suFactorHelp:
    'This changes spending for every district in the supervisory union, even one outside this group. It does not change a supervisory union that is already one district.',
  rateHelp: 'The new formula has one State tax rate for homes. The State has not set it, so this is a what-if. You can change it.',
  yieldHelp:
    'The yield is how many dollars a $1.00 tax rate raises for each student. It matters when a district spends more than the State pays. The State has not set one for the new formula, so this is a what-if. You can change it.',
  whySame:
    'Under the new formula, the State’s payment is based on students. In our math, a merged district gets the same payment its districts would get apart. A town’s rate moves only when a district spends more than that payment. That is why many 2034 rates are the same in both columns.',
  floorLine: 'These years leave out a floor in the law that could change the rates.',
  alreadyOne: 'Already one district, so this column shows it as it is.',
  outside: 'Not in this group: {names}.',
  leftOut: 'Left out: {names}. It has no school district budget of its own, so we can’t work out its numbers.',
  oneDistrict: '{group} is one school district, so there is no merger to compare.',
  rateToday: 'Rate today is what each town’s own school district bills now, before any merger. It is the same figure the Combine districts page shows.',
  claGloss: 'how close the town’s listed property values are to what homes really sell for',
};

const copy = (key: string): string => MERGER_COPY[key] as string;
const fill = (text: string, values: Record<string, string>): string => text.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? '');
const DASH = '—';

/** "A", "A and B", "A, B and C". */
function andList(names: readonly string[]): string {
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** Group rate less SU rate, said the same way up or down. */
export function differenceText(difference: number | null): string {
  if (difference === null || !Number.isFinite(difference)) return DASH;
  const size = Math.abs(difference);
  if (Math.round(size * 1e4) === 0) return 'no change';
  return `${formatValue(size, 'rate_per_100')} ${difference > 0 ? 'more' : 'less'}`;
}

function cellMarkup(cell: RateCell, about: string): string {
  if (cell.value !== null) return esc(formatValue(cell.value, 'rate_per_100'));
  return `${DASH}<details class="merger-why"><summary>Why?<span class="sr-only"> No rate ${esc(about)}</span></summary><p>${esc(cell.reason ?? 'not worked out')}</p></details>`;
}

function tableMarkup(c: Ready, caption: string, pick: (r: Ready['rows'][number]) => RatePair, data: CombinerData): string {
  const head = ['Town', 'Rate today', 'If each supervisory union merged', 'If the whole group merged', 'Difference'];
  const body = c.sus
    .map((su) => {
      const single = su.run.single ? ` <span class="merger-single">(already one district)</span>` : '';
      const rows = c.rows
        .filter((r) => r.su === su.su)
        .map((r) => {
          const p = pick(r);
          const name = nameOf(r.town, data);
          return (
            `<tr><th scope="row">${esc(name)}</th>` +
            `<td class="numeric">${cellMarkup(r.rateToday, `for ${name}, rate today`)}</td>` +
            `<td class="numeric">${cellMarkup(p.su, `for ${name}, if each supervisory union merged`)}</td>` +
            `<td class="numeric">${cellMarkup(p.group, `for ${name}, if the whole group merged`)}</td>` +
            `<td class="numeric">${esc(differenceText(p.difference))}</td></tr>`
          );
        })
        .join('');
      return `<tbody><tr><th scope="rowgroup" colspan="5">${esc(su.label)}${single}</th></tr>${rows}</tbody>`;
    })
    .join('');
  return (
    `<table class="merger-table"><caption>${esc(caption)}</caption>` +
    `<thead><tr>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>${body}</table>`
  );
}

/** The two tables apart, so the page can put the year picker between them and keep its focus. */
export function tablesParts(c: Ready, year: FoundationYear, data: CombinerData): { today: string; newFormula: string } {
  const floor = year >= 2031 && year <= 2033 ? `<p class="merger-floor">${esc(copy('floorLine'))}</p>` : '';
  return {
    today: tableMarkup(c, 'Under today’s rules', (r) => r.today, data),
    newFormula: `<p class="merger-not-law">${esc(copy('notLaw'))}</p>${floor}${tableMarkup(c, `Under the new formula, ${year}`, (r) => r.years[year], data)}`,
  };
}

export function tablesMarkup(c: Ready, year: FoundationYear, data: CombinerData): string {
  const { today, newFormula } = tablesParts(c, year, data);
  return today + newFormula;
}

const names = (slugs: readonly string[], data: CombinerData): string[] => slugs.map((s) => nameOf(s, data));

export function mergerListMarkup(c: Ready, data: CombinerData): string {
  const items = c.sus
    .map((su) => {
      const outside = su.outside.length > 0 ? ` ${esc(fill(copy('outside'), { names: andList(names(su.outside, data)) }))}` : '';
      const single = su.run.single ? ` ${esc(copy('alreadyOne'))}` : '';
      return `<li><strong>${esc(su.label)}:</strong> ${esc(andList(names(su.run.districts.filter((d) => !su.outside.includes(d)), data)))}.${outside}${single}</li>`;
    })
    .join('');
  const left = c.leftOut.length > 0 ? `<p>${esc(fill(copy('leftOut'), { names: andList(names(c.leftOut, data)) }))}</p>` : '';
  return (
    `<h2>If each supervisory union merged</h2><ul class="merger-list">${items}</ul>` +
    `<h2>If the whole group merged</h2><p>${esc(andList(names(c.group.districts, data)))}.</p>${left}`
  );
}

function mergerFacts(label: string, run: MergerRun, sources: MergerSources): string {
  const { data } = sources;
  const m = run.result.pooled.membership;
  const fy25 = combinerFy2025(run.districts, sources.spending)?.value ?? null;
  const act84 = pooledAct84Start(run.districts, data);
  const density = stateDensity(run.districts, data);
  const fact = (term: string, value: string): string => `<dt>${esc(term)}</dt><dd>${esc(value)}</dd>`;
  return (
    `<h3>${esc(label)}</h3><dl class="merger-facts">` +
    fact('Districts', andList(names(run.districts, data))) +
    fact(`Students (${AOE_COUNT_SOURCE})`, formatValue(m.longTermMembership.value, 'pupils')) +
    fact(`Weighted students (${AOE_COUNT_SOURCE})`, formatValue(m.total.value, 'pupils')) +
    fact(`Spending for FY${data.fiscal_year} (${SPENDING_SOURCE})`, formatValue(run.result.pooled.spending.value, 'usd')) +
    fact(`Spending for FY2025 (${SPENDING_SOURCE})`, fy25 === null ? 'not on file for every district' : formatValue(fy25, 'usd')) +
    fact('People per square mile', density?.density == null ? 'not on file for every town' : String(density.density)) +
    fact(
      'Act 84 cut',
      act84.value > 0 ? `${formatValue(act84.value, 'rate_per_100')} from ${andList(names(act84.from, data))}` : 'none on file',
    ) +
    `</dl>`
  );
}

export function filledInMarkup(c: Ready, sources: MergerSources): string {
  const { data } = sources;
  const mergers = [...c.sus.map((s) => mergerFacts(`If ${s.label} merged`, s.run, sources)), mergerFacts('If the whole group merged', c.group, sources)].join('');
  const density = stateDensityText(stateDensity(c.group.districts, data));
  const avg = sources.statewideAverage === null ? 'not on file' : formatValue(sources.statewideAverage, 'usd');
  const cla = c.rows
    .map((r) => {
      const t = data.towns[r.town];
      const value = t?.cla == null ? DASH : formatValue(t.cla, 'ratio');
      return `<li><strong>${esc(nameOf(r.town, data))}:</strong> ${esc(value)}. Source: ${esc(t?.cla_source ?? 'none on file')}.</li>`;
    })
    .join('');
  return (
    mergers +
    `<p>Weighted students count some students more than once, as the State does, because they cost more to teach. The Act 84 cut is a lower tax rate the State gave some districts for a while.</p>` +
    `<p>Statewide average spending for each weighted student: ${esc(avg)}.</p>` +
    `<p>${esc(density)}</p>` +
    `<h3>Common level of appraisal, by town</h3>` +
    `<p>A town’s common level of appraisal is ${esc(copy('claGloss'))}.</p>` +
    `<ul class="merger-cla">${cla}</ul>`
  );
}

export function messageMarkup(c: Exclude<GroupComparison, Ready>, _data?: CombinerData): string {
  if (c.kind === 'one_district') {
    return `<p class="merger-message">${esc(fill(copy('oneDistrict'), { group: c.name }))}</p>`;
  }
  return `<p class="merger-message">${esc(copy('pickGroup'))}</p>`;
}

/** What the page leaves out: the card's list, and the line about today's rates. */
export function leavesOutMarkup(): string {
  const items = omissionFacts(false).map((o) => `<li>${esc(o.text)}</li>`).join('');
  return `<ul>${items}</ul><p>${esc(copy('rateToday'))}</p>`;
}
