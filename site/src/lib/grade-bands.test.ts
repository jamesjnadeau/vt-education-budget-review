/** Students by grade on a town page: the words for each kind of town, and every built page against the warehouse. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';

import { gluedWords } from './glued-words.ts';
import { gradeBands, type GradeBands } from './grade-bands.ts';
import type { Cell, TownYear } from './residents.ts';

const v = (value: number): Cell => ({ value });
const small: Cell = { status: 'suppressed', low: 0, high: 10, exclusive_low: true };
const pair: Cell = { status: 'suppressed', low: 0, high: null, exclusive_low: true };
const town = (prek: Cell, k5: Cell, mid: Cell, high: Cell): TownYear => ({
  row: 'published',
  bands: { prekindergarten: prek, kindergarten_through_5: k5, grades_6_through_8: mid, grades_9_through_12: high },
  ell: v(0),
  nslelg: v(0),
});
const table = (t: TownYear): Extract<GradeBands, { kind: 'table' }> => {
  const b = gradeBands('town_file', t, 'Our Town');
  if (b?.kind !== 'table') throw new Error('no table');
  return b;
};

describe('the grade table', () => {
  it('gives each group its count and its share of all four', () => {
    const b = table(town(v(70), v(269.32), v(173.6), v(207.1)));
    expect(b.rows).toEqual([
      { label: 'Preschool', students: '70', hidden: false, share: '10%' },
      { label: 'Kindergarten to grade 5', students: '269.32', hidden: false, share: '37%' },
      { label: 'Grades 6 to 8', students: '173.6', hidden: false, share: '24%' },
      { label: 'Grades 9 to 12', students: '207.1', hidden: false, share: '29%' },
    ]);
    expect(b.notes).toEqual(['A student who was enrolled for part of the year counts as part of one, which is why some numbers have decimals.']);
  });

  it('gives no share at all when any count is hidden, and says what hidden means', () => {
    const b = table(town(small, v(40), pair, v(31)));
    expect(b.rows.map((r) => [r.students, r.hidden])).toEqual([['1 to 10 students', true], ['40', false], ['at least 1 student', true], ['31', false]]);
    expect(b.rows.every((r) => r.share === null)).toBe(true);
    expect(b.notes.join(' ')).toContain('Hidden means the State did not give us that number');
    // The rule goes by children, not ADM: a group of 11 can print as 10.8.
    expect(b.notes.join(' ')).toContain('It hides any group of fewer than 11 students');
    expect(b.notes.join(' ')).not.toContain('decimals');
  });

  it('says when rounded shares do not add up to 100%, and never calls a real count 0%', () => {
    expect(table(town(v(20), v(20), v(20), v(0))).notes).toEqual(['The shares are rounded, so they do not add up to exactly 100%.']);
    expect(table(town(v(25), v(25), v(25), v(25))).notes).toEqual([]);
    const b = table(town(v(1), v(400), v(300), v(299)));
    expect(b.rows[0]?.share).toBe('under 1%');
    expect(table(town(v(0), v(50), v(25), v(25))).rows[0]?.share).toBe('0%');
  });

  it('is one sentence when every K-12 count is hidden, or the year has no such split', () => {
    const hidden = { kind: 'sentence', text: 'The State hides Our Town’s counts for kindergarten to grade 12, to protect students’ privacy. So we cannot show its students by grade.' };
    expect(gradeBands('town_file', town(small, small, small, small), 'Our Town')).toEqual(hidden);
    expect(gradeBands('town_file', town(v(12), small, small, small), 'Our Town')).toEqual(hidden);
    expect(gradeBands('resident_district_report', undefined, 'Our Town')).toEqual({
      kind: 'sentence',
      text: 'The State’s report for this year does not count kindergarten to grade 5, grades 6 to 8, and grades 9 to 12 separately.',
    });
  });

  it('is nothing for a town with no students counted', () => {
    expect(gradeBands('town_file', undefined, 'X')).toBeNull();
    expect(gradeBands('town_file', { row: 'not_applicable', reason: 'no_resident_students' }, 'X')).toBeNull();
    expect(gradeBands(null, undefined, 'X')).toBeNull();
  });
});

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const DIST = join(ROOT, 'site/dist/my');
const FILES: Record<number, string> = { 2025: 'town-sy24', 2026: 'town-sy25', 2027: 'town-sy26' };
const BANDS = ['prekindergarten', 'kindergarten_through_5', 'grades_6_through_8', 'grades_9_through_12'] as const;

describe.skipIf(!existsSync(join(DIST, '2026')))('the built town pages', () => {
  const read = (year: number, slug: string): string => readFileSync(join(DIST, String(year), 'town', slug, 'index.html'), 'utf8');
  const block = (html: string): string => /<div class="grade-bands"[\s\S]*?<\/div>/.exec(html)?.[0] ?? '';
  const words = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const shown = (n: number): string => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

  for (const year of [2025, 2026, 2027]) {
    it(`match the State's file in FY${year}`, { timeout: 60_000 }, () => {
      const file = parseYaml(readFileSync(join(ROOT, 'warehouse/aoe-adm-subgroups', `${FILES[year]}.yaml`), 'utf8')) as {
        towns: Array<{ entity: string; bands: Record<(typeof BANDS)[number], number | { suppressed: object }> }>;
      };
      const bySlug = new Map(file.towns.map((t) => [t.entity.replace('town/', ''), t.bands]));
      const seen = { table: 0, shares: 0, sentence: 0, none: 0 };
      for (const slug of readdirSync(join(DIST, String(year), 'town'))) {
        const at = `${year} ${slug}`;
        const html = read(year, slug);
        const b = block(html);
        const bands = bySlug.get(slug);
        if (!bands) {
          seen.none++;
          expect(b, at).toBe('');
          continue;
        }
        const cells = BANDS.map((k) => bands[k]);
        const known = cells.filter((c): c is number => typeof c === 'number');
        expect(gluedWords(b), at).toEqual([]);
        if (cells.slice(1).every((c) => typeof c !== 'number')) {
          seen.sentence++;
          expect(b, at).not.toContain('<table');
          expect(words(b), at).toContain('The State hides');
          continue;
        }
        seen.table++;
        const rows = [...b.matchAll(/<tr[^>]*>\s*<th scope="row"[\s\S]*?<\/tr>/g)].map((m) => [...m[0].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => words(c[1] as string)));
        expect(rows, at).toHaveLength(4);
        cells.forEach((c, i) => {
          if (typeof c === 'number') expect(rows[i]?.[0], at).toBe(shown(c));
          else expect(rows[i]?.[0], at).toMatch(/^hidden \((1 to 10 students|at least 1 student)\)$/);
        });
        expect(b.includes('%'), at).toBe(known.length === 4);
        if (known.length === 4) {
          seen.shares++;
          // The rows add up to the total at the top of the same page.
          const top = /data-type="number"[^>]*>([\d.,]+)</.exec(/Students counted by the state[\s\S]*?<\/article>/.exec(html)?.[0] ?? '')?.[1] ?? '';
          expect(Number(top.replace(/,/g, '')), at).toBeCloseTo(known.reduce((x, y) => x + y, 0), 1);
        }
      }
      expect(seen.table).toBeGreaterThan(220);
      expect(seen.shares).toBeGreaterThan(160);
      expect(seen.sentence).toBeGreaterThan(10);
    });
  }

  it('say why there is no split in the years before', () => {
    for (const year of [2020, 2021, 2022, 2023, 2024]) {
      const b = block(read(year, 'stowe'));
      expect(b).not.toContain('<table');
      expect(words(b)).toContain('does not count kindergarten to grade 5');
    }
  });

  it('put it under "Your town’s students", before the years ahead', () => {
    const html = read(2026, 'stowe');
    const at = ["Your town's students", 'class="grade-bands"', 'class="town-outlook"'].map((s) => html.replaceAll('&#39;', "'").indexOf(s));
    expect(at.every((n) => n > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
});
