/**
 * The worked example on /combiner/how-to/ (site/src/lib/combiner-how-to.ts) must say what
 * /combiner/ shows. Each choice is rebuilt from its own link the way the printable report
 * rebuilds the page (`rebuildCombiner`: the page's starting values, then the engine), on the
 * build's real data. When the data moves, this fails: re-read the tool and update the example.
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import type { DeflatorRecord } from '@vt-budget/model';

import { HOW_TO_CHOICES, HOW_TO_GROUP, HOW_TO_TOWNS, HOW_TO_WHAT_IF, HOW_TO_YEAR, howToLink, type HowToChoice } from '../lib/combiner-how-to.ts';
import { decodeCombiner, encodeCombiner } from './combiner-share.ts';
import { rateText, type CombinerData } from './combiner-view.ts';
import type { RawParameterSet } from './model-tool.ts';
import { rebuildCombiner, type CombinerSpending } from './report/combiner-rebuild.ts';

const generated = (name: string): string => fileURLToPath(new URL(`../generated/${name}`, import.meta.url));
const FILES = ['combiner.json', 'parameters.json', 'resolved-adm.json', 'deflator.json'];

const money = (n: number | null): string => (n === null ? 'blank' : `$${Math.round(n).toLocaleString('en-US')}`);

describe('howToLink', () => {
  it('opens /combiner/ on the year and the districts, as the share link writes them', () => {
    expect(howToLink('', { districts: ['town/alburgh', 'ud/champlain-islands-66'] })).toBe(
      '/combiner/?y=2026&d=town%2Falburgh%2Cud%2Fchamplain-islands-66',
    );
  });
});

const PAGE = fileURLToPath(new URL('../../dist/combiner/how-to/index.html', import.meta.url));

describe.skipIf(!existsSync(PAGE))('the built /combiner/how-to/ page', () => {
  const html = existsSync(PAGE) ? readFileSync(PAGE, 'utf8') : '';
  const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
  const text = main
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g, ' ')
    .replace(/<\/(p|li|h\d|tr|td|th|caption)>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ');
  const cell = (s: string | null): string => (s ?? 'Not in this choice').replace('$', '\\$');

  it('prints each town row of the example table', () => {
    for (const t of HOW_TO_TOWNS) {
      const row = new RegExp(
        `<th scope="row"[^>]*>${t.name}</th>\\s*<td[^>]*>${cell(t.today)}</td>\\s*<td[^>]*>${cell(t.combined.a)}</td>\\s*<td[^>]*>${cell(t.combined.b)}</td>`,
      );
      expect(main, t.name).toMatch(row);
    }
  });

  it('links each choice to the combiner, as howToLink writes it', () => {
    for (const choice of HOW_TO_CHOICES) expect(main).toContain(`href="${howToLink('', choice).replace(/&/g, '&amp;')}"`);
  });

  it('has no word stuck to the word or number next to it', () => {
    expect(text.match(/\b(?!FY)[A-Za-z]{2,}\$?\d[\d,.]*/g) ?? []).toEqual([]);
    expect(text.match(/\d[a-z]{2,}/g) ?? []).toEqual([]);
    expect(text.match(/\b(the|for|of|and|or|to|at|by|about|now|press|Read)[A-Z][a-z]+/g) ?? []).toEqual([]);
  });
});

describe.skipIf(!FILES.every((f) => existsSync(generated(f))))('the how-to example on the real build', () => {
  const read = <T,>(f: string): T => JSON.parse(readFileSync(generated(f), 'utf8')) as T;
  const data = read<CombinerData>('combiner.json');
  const inputs = {
    data,
    sets: read<RawParameterSet[]>('parameters.json'),
    spending: read<{ spending: CombinerSpending }>('resolved-adm.json').spending,
    series: read<DeflatorRecord>('deflator.json'),
  };
  const queryOf = (choice: Pick<HowToChoice, 'districts'>): string => howToLink('', choice).replace('/combiner/', '');
  const run = (query: string) => {
    const rebuilt = rebuildCombiner(query, inputs);
    if (rebuilt.kind !== 'ran') throw new Error(`did not run: ${rebuilt.message}`);
    return rebuilt;
  };

  it('is the year the page runs, and choice B is the whole group', () => {
    expect(data.fiscal_year).toBe(HOW_TO_YEAR);
    const group = data.groupings.find((g) => g.number === HOW_TO_GROUP);
    expect([...(group?.members ?? [])].sort()).toEqual([...HOW_TO_CHOICES[1]!.districts].sort());
    // Choice A is the districts that share the Grand Isle Supervisory Union.
    expect([...(data.sus['su/grand-isle']?.districts ?? [])].sort()).toEqual([...HOW_TO_CHOICES[0]!.districts].sort());
  });

  for (const choice of HOW_TO_CHOICES) {
    it(`${choice.title}: the figures on each step`, () => {
      const r = run(queryOf(choice));
      expect(r.plan.kind === 'ready' ? r.plan.members.map((m) => m.entity) : []).toEqual([...choice.districts]);
      expect(choice.districtNames.map((n) => n.toLowerCase())).toEqual(choice.districts.map((d) => data.districts[d]?.label.toLowerCase()));
      expect(r.result.towns).toHaveLength(choice.towns);
      expect(Math.round(r.result.pooled.membership.longTermMembership.value ?? NaN).toLocaleString('en-US')).toBe(choice.students);
      expect(money(r.result.pooled.spending.value)).toBe(choice.spending);
      expect(money(r.result.pooled.perPupil.value)).toBe(choice.perWeightedStudent);
      expect(r.state.act84).toBe(choice.act84);
      expect(data.districts[choice.districts.find((d) => data.districts[d]?.act84_decrease === Number(choice.act84))!]?.label.toLowerCase()).toBe(
        choice.act84From.toLowerCase(),
      );
      expect(r.foundation).not.toBeNull();
      expect(money(r.foundation!.district!.formulaPayment.value)).toBe(choice.payment2034);
      expect(money(r.foundation!.district!.cap.value)).toBe(choice.limit2034);
      // The page says: "the districts spend more today than the payment and the limit added together".
      const sum = (r.foundation!.district!.formulaPayment.value ?? NaN) + (r.foundation!.district!.cap.value ?? NaN);
      expect(r.result.pooled.spending.value ?? NaN).toBeGreaterThan(sum);
    });

    it(`${choice.title}: each town's rate today and if combined`, () => {
      const r = run(queryOf(choice));
      const shown = Object.fromEntries(r.result.towns.map((t) => [t.town, { today: rateText(t.today), combined: rateText(t.pooled) }]));
      const expected = Object.fromEntries(
        HOW_TO_TOWNS.filter((t) => t.combined[choice.key] !== null).map((t) => [t.slug, { today: t.today, combined: t.combined[choice.key] }]),
      );
      expect(shown).toEqual(expected);
    });
  }

  it('the what-if: choice A at a spending factor of 0.95', () => {
    const a = HOW_TO_CHOICES[0]!;
    const decoded = decodeCombiner(queryOf(a), new Set(Object.keys(data.districts)));
    const r = run(`?${encodeCombiner({ ...decoded.state, factor: HOW_TO_WHAT_IF.factor })}`);
    for (const town of HOW_TO_WHAT_IF.towns) {
      expect(rateText(r.result.towns.find((t) => t.town === town.slug)?.pooled ?? null), town.name).toBe(town.rate);
    }
  });
});
