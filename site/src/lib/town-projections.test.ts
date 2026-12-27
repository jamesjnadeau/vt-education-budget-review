import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { indexingFor } from './indexing.mjs';
import { gluedWords } from './glued-words.ts';
import { about, projectionPageNumbers, projectionResult } from './town-projections.ts';

const SITE = fileURLToPath(new URL('../../', import.meta.url));
const PAGE = join(SITE, 'dist/model/foundation/projections/index.html');
const built = existsSync(join(SITE, 'dist/model/index.html'));
const stateStudents = JSON.parse(readFileSync(join(SITE, 'src/generated/state-students.json'), 'utf8')) as Array<{ year: number; students: number }>;
const r = projectionResult();
const n = projectionPageNumbers(r);

describe('the numbers', () => {
  it('match the method doc', () => {
    const doc = readFileSync(join(SITE, '../docs/town-projections/README.md'), 'utf8');
    expect(doc).toContain(`${about(n.today)} students in FY2026`);
    expect(doc).toContain(`Of ${n.places} places, ${n.fewer} are projected to have fewer students in FY2034 than in FY2026 and ${n.places - n.fewer} to have more`);
    expect(doc).toContain(`${n.drop.toFixed(1)}% below FY2026`);
    expect(doc).toContain(`All ${n.tests} tests`);
  });

  it('carry on from the State’s last count, and back “losing students for years”', () => {
    const counts = stateStudents.map((c) => c.students);
    for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeLessThan(counts[i - 1] as number);
    expect(n.state.map((p) => p.year)).toEqual([2029, 2030, 2031, 2032, 2033, 2034]);
    expect(stateStudents.at(-1)?.year).toBe(2028);
    expect(n.state.at(-1)).toMatchObject(n.last);
    expect(Math.round(n.today / 10)).toBe(Math.round((stateStudents.find((c) => c.year === 2026)?.students as number) / 10));
  });

  it('back what the page says about its own record', () => {
    // "In our longest test, over seven school years, the average came closest."
    const longest = r.backtest.filter((t) => t.basis === 'school').sort((a, b) => b.to - b.from - (a.to - a.from))[0] as unknown as {
      median: { share: number; aged: number; average: number };
    };
    expect((longest as unknown as { from: number; to: number }).to - (longest as unknown as { from: number }).from).toBe(7);
    expect(longest.median.average).toBeLessThan(Math.min(longest.median.share, longest.median.aged));
    // "One or two years ahead … about as well"; "helps more the further out you go".
    const gain = n.run.map(({ test }) => test.median.none - test.median.average);
    expect(n.run.map((x) => x.ahead)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(Math.max(...gain.slice(0, 2).map(Math.abs))).toBeLessThan(0.2);
    for (let i = 1; i < gain.length; i++) expect(gain[i]).toBeGreaterThan(gain[i - 1] as number);
  });

  it('stop the build if the method changes, because the steps would be wrong', () => {
    expect(() => projectionPageNumbers({ ...r, method: 'aged' })).toThrow(/Rewrite its steps/);
  });
});

describe('the page', () => {
  it('may be indexed and listed', () => {
    expect(indexingFor('/model/foundation/projections/')).toMatchObject({ index: true, sitemap: true });
  });

  describe.skipIf(!built)('as built', () => {
    const html = built ? readFileSync(PAGE, 'utf8') : '';
    const main = (/<main[\s\S]*?<\/main>/.exec(html)?.[0] ?? html).replace(/<(script|style)[\s\S]*?<\/\1>/g, '');
    const text = main.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const cells = (name: string) =>
      [...(new RegExp(`<table data-table="${name}"[\\s\\S]*?</table>`).exec(main)?.[0] ?? '').matchAll(/<td[^>]*>([^<]*)<\/td>/g)].map((m) => m[1]);

    it('takes every table number from the result file', () => {
      expect(cells('misses')).toEqual(n.run.flatMap(({ test }) => [`${test.median.average.toFixed(1)}%`, `${test.median.none.toFixed(1)}%`]));
      expect(cells('ranges')).toEqual(r.ranges.flatMap((x) => x.by_years_ahead.map((m) => `${Math.round(m * 100)}%`)));
    });

    it('says whose it is, that the start is preliminary, and what is left out', () => {
      for (const words of ["our own estimate, not the State's", 'preliminary', 'New homes', 'School closings', 'School choice', 'Single schools', 'use that instead of ours']) {
        expect(text).toContain(words);
      }
      expect(gluedWords(main)).toEqual([]);
      // A number put in by the page, stuck to the word before it: "about87,280".
      expect(text.match(/\b(?!FY)[A-Za-z]{2,}\d[\d,.]*/g) ?? []).toEqual([]);
    });

    it('says the small-town numbers further out were not tested the same way', () => {
      expect(text).toContain('we had few past cases that far out');
    });

    it('shows the whole state just above what it leaves out, with the same numbers in the graph and its table', () => {
      const heads = [...main.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((m) => m[1]);
      expect(heads.indexOf('The whole state')).toBe(heads.indexOf('What it leaves out') - 1);
      const want = [...stateStudents.map((c) => about(c.students)), ...n.state.map((p) => about(p.mid))];
      expect(want).toHaveLength(14);
      const svg = /<svg[^>]*aria-label="Public school students[\s\S]*?<\/svg>/.exec(main)?.[0] ?? '';
      expect([...svg.matchAll(/class="value"[^>]*>([^<]*)</g)].map((m) => m[1])).toEqual(want);
      const rows = cells('state');
      expect(rows.filter((_, i) => i % 4 === 0)).toEqual(want);
      expect(rows.slice(-4)).toEqual([about(n.last.mid), 'Our projection', about(n.last.low), about(n.last.high)]);
      expect(svg.match(/<circle/g)).toHaveLength(14);
      expect(text).toContain('The FY2027 count leaves out 3 districts');
    });

    it('is in the menu on every page', () => {
      expect(html).toMatch(/Foundation Formula Best Guess<\/a>\s*<a href="\/model\/foundation\/projections\/">Student Population Best Guess<\/a>/);
    });

    it('is linked from both switches', () => {
      for (const page of ['combiner', 'model/foundation']) {
        expect(readFileSync(join(SITE, 'dist', page, 'index.html'), 'utf8')).toContain('/model/foundation/projections/"');
      }
    });
  });
});
