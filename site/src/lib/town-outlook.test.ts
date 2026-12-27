/** "Students in the years ahead" on a town page: the words for each kind of town, and every built page. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { offerProjection, projectedCounts, roundedStudents, type TownProjections } from '../scripts/student-projection.ts';
import { gluedWords } from './glued-words.ts';
import { OUTLOOK_YEARS, countStatus, townOutlook, type CountStatus, type TownOutlook, type TownOutlookData } from './town-outlook.ts';

const SITE = fileURLToPath(new URL('../../', import.meta.url));
const generated = <T>(name: string): T => JSON.parse(readFileSync(join(SITE, 'src/generated', name), 'utf8')) as T;
const DATA = generated<TownOutlookData>('town-outlook.json');
const nameOf = (slug: string) => slug.replace('town/', '');

const projected = (slug: string, count: CountStatus = 'exact'): Extract<TownOutlook, { kind: 'projected' }> => {
  const o = townOutlook(DATA, slug, 'Our Town', count, nameOf);
  if (o.kind !== 'projected') throw new Error(o.reason);
  return o;
};
const made = (students: number, mid: number): TownOutlookData => ({
  ...DATA,
  towns: { 'town/x': { students, with: [], by_year: { '2034': { mid, low: mid * 0.9, high: mid * 1.1 } } } },
});
const leadOf = (students: number, mid: number): string => {
  const o = townOutlook(made(students, mid), 'town/x', 'X', 'exact', nameOf);
  return o.kind === 'projected' ? o.lead : o.reason;
};

describe('the words', () => {
  it('give a town of 100 or more one number, a range, and today beside it', () => {
    const o = projected('town/stowe');
    expect(o.lead).toBe('We project about 620 students in FY2034, down from 726 in FY2026. It will likely be between 560 and 680.');
    expect(o.rows).toHaveLength(6);
    expect(o.notes.join(' ')).toContain('about 4 out of 5 towns landed in a range this wide');
    expect(o.rows.at(-1)).toEqual({ year: 2034, about: '620', range: '560 to 680' });
  });

  it('give a town under 100 only a range', () => {
    const o = projected('town/ira');
    expect(o.lead).toMatch(/^We project between \d+ and \d+ students in FY2034\. In FY2026 there were 41\.$/);
    expect(o.rows.every((r) => r.about === null)).toBe(true);
    expect(o.notes.join(' ')).toContain('too few students for one number');
    expect(o.notes.join(' ')).not.toContain('4 out of 5');
  });

  it('go by today’s size, not the projected one', () => {
    expect(leadOf(104, 90)).toContain('about 90 students');
    expect(leadOf(99, 120)).toContain('between');
  });

  it('say up, down, or about the same as it will read on the page', () => {
    expect(leadOf(204, 201)).toContain('about 200 students in FY2034, about the same as the 204 in FY2026');
    expect(leadOf(204, 180)).toContain('down from 204');
    expect(leadOf(204, 230)).toContain('up from 204');
  });

  it('never put today’s number on a page that shows a hidden count', () => {
    for (const slug of ['town/winhall', 'town/ira']) {
      const o = projected(slug, 'partly_hidden');
      expect(o.lead).toMatch(/^We project (about [\d,]+|between [\d,]+ and [\d,]+) students in FY2034\.( It will likely be between [\d,]+ and [\d,]+\.)?$/);
      expect(o.notes.join(' ')).toContain('The State hides part of this town’s count');
      expect(o.notes.join(' ')).not.toContain('average of two school years');
    }
  });

  it('give no projection where the State leaves only a range with two ends, whatever the town’s size', () => {
    const reason = 'The State hides most of Norton’s count to protect students’ privacy, so we do not project it.';
    expect(townOutlook(DATA, 'town/norton', 'Norton', 'mostly_hidden', nameOf)).toEqual({ kind: 'none', reason });
    expect(townOutlook(DATA, 'town/victory', 'Norton', 'mostly_hidden', nameOf)).toEqual({ kind: 'none', reason });
  });

  it('take the most hidden of the counts it rests on', () => {
    const exact = { kind: 'sum', sum: { kind: 'exact', value: 50 } } as const;
    const open = { kind: 'sum', sum: { kind: 'range', low: 30, high: null, hidden: 1 } } as const;
    const closed = { kind: 'sum', sum: { kind: 'range', low: 4, high: 40, hidden: 4 } } as const;
    expect(countStatus([exact, exact])).toBe('exact');
    expect(countStatus([exact, open])).toBe('partly_hidden');
    expect(countStatus([exact, undefined])).toBe('partly_hidden');
    expect(countStatus([open, closed, exact])).toBe('mostly_hidden');
  });

  it('name a place that is projected together with this one', () => {
    expect(projected('town/essex-town').notes.join(' ')).toContain('We project Our Town together with essex-junction');
    expect(projected('town/stowe').notes.join(' ')).not.toContain('together with');
  });

  it('give a reason when there is no projection', () => {
    expect(townOutlook(DATA, 'town/victory', 'Victory', 'partly_hidden', nameOf)).toEqual({ kind: 'none', reason: 'Victory has too few students for us to project.' });
    expect(townOutlook(DATA, 'town/ferdinand', 'Ferdinand', 'partly_hidden', nameOf)).toEqual({ kind: 'none', reason: 'Ferdinand has too few students for us to project.' });
    expect(townOutlook(DATA, 'town/averill', 'Averill', 'partly_hidden', nameOf)).toEqual({ kind: 'none', reason: 'We do not have enough student counts for Averill to make a projection.' });
  });
});

describe('the numbers', () => {
  it('match the Foundation page for every one-town district', () => {
    const tools = generated<TownProjections>('town-projections.json');
    let checked = 0;
    for (const [slug, town] of Object.entries(DATA.towns)) {
      const offer = offerProjection(tools, [slug], 2026, nameOf);
      // A town that is a district by itself: the same count in both files.
      if (!offer.ok || Math.abs(offer.base - town.students) > 0.01) continue;
      checked++;
      for (const year of [2030, 2031, 2032, 2033, 2034] as const) {
        const page = projectedCounts(offer, year, offer.base);
        const row = projected(slug).rows.find((r) => r.year === year);
        const words = (n: number) => roundedStudents(n).toLocaleString('en-US');
        expect(row, `${slug} ${year}`).toEqual({ year, about: page.mid === null ? null : words(page.mid), range: `${words(page.low)} to ${words(page.high)}` });
      }
    }
    expect(checked).toBeGreaterThan(40);
  });
});

const DIST = join(SITE, 'dist/my');
describe.skipIf(!existsSync(join(DIST, '2026')))('the built town pages', () => {
  const block = (html: string) => /<section class="town-outlook"[\s\S]*?<\/section>/.exec(html)?.[0] ?? null;

  it('carry the block in the years it makes sense, and no others', () => {
    expect(OUTLOOK_YEARS).toEqual([2026, 2027]);
    for (const year of readdirSync(DIST).filter((y) => /^\d{4}$/.test(y))) {
      const html = readFileSync(join(DIST, year, 'town/stowe/index.html'), 'utf8');
      expect(block(html) !== null, year).toBe(OUTLOOK_YEARS.includes(Number(year)));
    }
  });

  it('print no count for today where any year it rests on is hidden, and link the method', { timeout: 60_000 }, () => {
    const exact = (year: number, slug: string): boolean => {
      const page = readFileSync(join(DIST, String(year), 'town', slug, 'index.html'), 'utf8');
      return /data-type="number"/.test(/Students counted by the state[\s\S]*?<\/article>/.exec(page)?.[0] ?? '');
    };
    /** "4 to 40": the State's own range has two ends, which our range would narrow. */
    const twoEnds = (year: number, slug: string): boolean => {
      const page = readFileSync(join(DIST, String(year), 'town', slug, 'index.html'), 'utf8');
      return /journey-stat-figure"[^>]*>[\d.,]+ to [\d.,]+ students/.test(/Students counted by the state[\s\S]*?<\/article>/.exec(page)?.[0] ?? '');
    };
    let hidden = 0;
    const dropped = new Set<string>();
    for (const year of OUTLOOK_YEARS) {
      for (const slug of readdirSync(join(DIST, String(year), 'town'))) {
        const html = readFileSync(join(DIST, String(year), 'town', slug, 'index.html'), 'utf8');
        const b = block(html) as string;
        const at = `${year} ${slug}`;
        const text = b.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
        if ([2025, 2026, 2027].some((y) => twoEnds(y, slug))) {
          dropped.add(slug);
          expect(text, at).toContain('so we do not project it');
          expect(b, at).not.toMatch(/<table|FY20/);
          continue;
        }
        // FY2026's figure averages the counts on the FY2025 and FY2026 pages: with one hidden, it gives the other away.
        if (![2025, 2026, year].every((y) => exact(y, slug))) {
          hidden++;
          expect(text, at).not.toMatch(/FY2026|down from|up from|about the same|there were/);
        } else expect(text, at).toContain('FY2026');
        expect(gluedWords(b), at).toEqual([]);
        if (DATA.towns[`town/${slug}`]) {
          expect(b, at).toContain('/model/foundation/projections/"');
          expect(text, at).toContain('our own estimate, not the State');
        } else expect(b, at).not.toContain('<table');
      }
    }
    expect(hidden).toBeGreaterThan(130);
    for (const slug of ['norton', 'goshen', 'stannard', 'waltham']) expect(dropped).toContain(slug);
    expect(dropped.has('ira')).toBe(false);
  });
});
