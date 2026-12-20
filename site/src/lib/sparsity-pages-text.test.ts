import { existsSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

/**
 * Built-page checks for land only vs land + water: the new FY2026 sparsity
 * weights page and the column and explainer on /small-sparse/. Skipped until
 * the site is built (`cd site && npm run build`).
 */
const dist = new URL('../../dist/', import.meta.url);
const weightsPage = new URL('methodology/sparsity-weights/index.html', dist);
const weightsCsv = new URL('methodology/sparsity-weights/fy2026-district-sparsity-weights.csv', dist);
const smallSparsePage = new URL('small-sparse/index.html', dist);
const generated = new URL('../generated/', import.meta.url);
const built = existsSync(weightsPage) && existsSync(smallSparsePage);

function mainOf(html: string): string {
  const m = /<main[\s\S]*?<\/main>/.exec(html);
  return (m ? m[0] : html).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '');
}
const decode = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
const text = (html: string) => decode(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** Rows of the first table after `marker`, as arrays of cell text (th and td). */
/** The table that holds `marker` (a caption), or the first table after it (a heading). */
function tableAt(html: string, marker: RegExp): string {
  const at = html.search(marker);
  expect(at).toBeGreaterThan(-1);
  const open = html.lastIndexOf('<table', at);
  const start = open >= 0 && html.indexOf('</table>', open) > at ? open : at;
  return /<table[\s\S]*?<\/table>/.exec(html.slice(start))![0];
}
function tableRows(html: string, marker: RegExp): string[][] {
  const table = tableAt(html, marker);
  const body = /<tbody[\s\S]*?<\/tbody>/.exec(table)![0];
  return [...body.matchAll(/<tr[\s\S]*?<\/tr>/g)].map((tr) =>
    [...tr[0].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => text(c[1]!)),
  );
}
function headers(html: string, marker: RegExp): string[] {
  const table = tableAt(html, marker);
  return [.../<thead[\s\S]*?<\/thead>/.exec(table)![0].matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((c) => text(c[1]!));
}
function gluedWords(html: string): string[] {
  const out: string[] = [];
  for (const re of [/([A-Za-z0-9])<(a|strong|em)\b/g, /<\/(a|strong|em)>([A-Za-z0-9])/g]) {
    for (const m of html.matchAll(re)) out.push(html.slice(Math.max(0, m.index! - 20), m.index! + 60));
  }
  return out;
}

describe.skipIf(!built)('built /methodology/sparsity-weights/', () => {
  const html = built ? mainOf(readFileSync(weightsPage, 'utf8')) : '';
  const words = text(html);

  it('opens with the land-or-water explainer, before any district table', () => {
    const explainer = html.indexOf('id="land-or-water"');
    expect(explainer).toBeGreaterThan(-1);
    expect(explainer).toBeLessThan(html.indexOf('<table'));
    // The page's first heading after the title is the explainer's own.
    expect(html.indexOf('<h2')).toBeGreaterThan(explainer);
  });

  it('defines the words and gives the facts: bands, 116 and 121 of 122, the lakes, the law and the guide', () => {
    for (const s of [
      'A sparsity weight is extra help',
      'Density is how many people live in each square mile',
      'Fewer than 36 people per square mile: 0.15 extra for each student.',
      '36 to just under 55 people per square mile: 0.12 extra for each student.',
      '55 to just under 100 people per square mile: 0.07 extra for each student.',
      '100 or more people per square mile: no extra weight.',
      'land area',
      'land only , we get the weight the State used for 116 of 122 districts',
      'land and water , we get it for 121 of 122',
      'Lake Champlain or Lake Memphremagog',
      'Vermont Center for Geographic Information (VCGI)',
      'July 1, 2023',
      'This page does not say which way is right.',
      'August 22, 2024',
    ]) {
      expect(words).toContain(s);
    }
    expect(html).toContain('href="https://legislature.vermont.gov/statutes/section/16/133/04010"');
    expect(html).toContain('href="https://education.vermont.gov/sites/aoe/files/documents/edu-sbe-schools-sparsity-pop-density-2025.xlsx"');
    expect(html).toContain('edu-calculation-steps-for-long-term-weighted-average-daily-membership.pdf"');
    expect(html).toMatch(/href="[^"]*\/small-sparse\/"/);
  });

  it('lists the five districts that change with water, with their numbers, and Oxbow', () => {
    const rows = tableRows(html, /<caption[^>]*>Districts where counting water/);
    expect(rows).toEqual([
      ['Addison Northwest Unified Union School District #54', '66.5', '0.07', '53.6', '0.12', '0.12', '45.4', '3.0%'],
      ['Alburgh', '74.6', '0.07', '45.7', '0.12', '0.12', '14.0', '2.5%'],
      ['Champlain Islands Unified Union School District #66', '95.8', '0.07', '36.4', '0.12', '0.12', '20.6', '2.9%'],
      ['North Country Union Junior High School District', '56.6', '0.07', '52.9', '0.12', '0.12', '10.9', '2.3%'],
      ['South Hero', '115.5', '0', '37.1', '0.12', '0.12', '26.5', '7.8%'],
    ]);
    expect(words).toContain('The State gave all five the weight you get with water (0.12).');
    expect(words).toContain('about 117 weighted students');
    expect(words).toContain('about 82,500');
    expect(words).toContain('Oxbow Unified Union School District #91 is the one district where neither way gives the State');
  });

  it('shows all 122 districts in name order, with a Differs marker on exactly six', () => {
    const rows = tableRows(html, /<h2 id="every-district"/);
    expect(rows).toHaveLength(122);
    const names = rows.map((r) => r[0]!);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(rows.filter((r) => r[10]!.startsWith('Differs.'))).toHaveLength(6);
    expect(headers(html, /<h2 id="every-district"/)).toEqual([
      'District',
      'Towns',
      'People (July 1, 2023)',
      'Land (sq mi)',
      'Water (sq mi)',
      'People per sq mi, land only',
      'Weight, land only',
      'People per sq mi, land and water',
      'Weight, land and water',
      'Weight the State used',
      'Note',
    ]);
  });

  it('offers the table as a CSV whose every cell equals the table', () => {
    expect(html).toMatch(/href="[^"]*\/methodology\/sparsity-weights\/fy2026-district-sparsity-weights\.csv" download/);
    const rows = tableRows(html, /<h2 id="every-district"/);
    const csv = readFileSync(weightsCsv, 'utf8').trimEnd().split('\n').slice(1);
    expect(csv).toHaveLength(rows.length);
    const parse = (line: string) =>
      [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(,|$)/g)].slice(0, 12).map((m) => m[1]!.replace(/^"|"$/g, '').replace(/""/g, '"'));
    let mismatches = 0;
    rows.forEach((r, i) => {
      const c = parse(csv[i]!);
      const fromTable = [r[0], r[1], r[2]!.replace(/,/g, ''), r[3], r[4], r[5], r[6], r[7], r[8], r[9], r[10]!.startsWith('Differs.') ? 'yes' : 'no', r[10]!.replace(/^Differs\. /, '')];
      if (JSON.stringify(c) !== JSON.stringify(fromTable)) mismatches++;
    });
    expect(mismatches).toBe(0);
  });

  it('has no word glued to a link or bold text, and no ranking words', () => {
    expect(gluedWords(html)).toEqual([]);
    expect(words).not.toMatch(/\b(rank|ranked|worst|best|winner|loser)\b/i);
  });
});

describe.skipIf(!built)('built /small-sparse/ with land and water side by side', () => {
  const html = built ? mainOf(readFileSync(smallSparsePage, 'utf8')) : '';
  const words = text(html);
  const data = built ? JSON.parse(readFileSync(new URL('small-sparse.json', generated), 'utf8')) : null;

  it('puts the land-or-water explainer near the top, before "What the law asks for"', () => {
    const explainer = html.indexOf('id="land-or-water"');
    expect(explainer).toBeGreaterThan(-1);
    expect(explainer).toBeLessThan(html.indexOf('What the law asks for'));
  });

  it('says what the law, the Agency and this page each do, and names the population for each column', () => {
    for (const s of [
      'Land only, or land and water?',
      'The law for these grants says land.',
      'The Agency of Education does the same for this test.',
      'For a different rule, the Agency counts water.',
      'The sparse test on this page uses land only, as the law says.',
      'It does not change any result.',
      'Both density columns use the same people: the 2020 Census count.',
      'Lake Champlain or Lake Memphremagog',
    ]) {
      expect(words).toContain(s);
    }
    expect(html).toMatch(/href="[^"]*\/methodology\/sparsity-weights\/"/);
    expect(html).toContain('href="https://legislature.vermont.gov/Documents/2026/Docs/ACTS/ACT170/ACT170%20As%20Enacted.pdf"');
    expect(html).toContain('edu-sbe-schools-sparsity-pop-density-2025.xlsx"');
  });

  it('counts the towns and schools that would cross 55 with water, from the data', () => {
    expect(words).toContain(
      'If water were counted, 5 towns with a school would drop under 55 people per square mile: ' +
        'Alburgh (72.4 on land, 44.4 with water), Ferrisburgh (55.7 on land, 43.2 with water), ' +
        'Sheldon (55.3 on land, 54.3 with water), South Hero (112.2 on land, 36.0 with water) and ' +
        'Wilmington (55.7 on land, 53.1 with water). That is 5 schools. The other 175 towns with a school stay on the same side of 55 either way.',
    );
  });

  it('shows land only and land + water density side by side, and the sparse test still follows land', () => {
    const h = headers(html, /<caption[^>]*>\s*\d+ schools where we know the town/);
    const land = h.indexOf('Density, land only (2020 count)');
    const both = h.indexOf('Density, land and water (2020 count, to compare only)');
    expect(land).toBeGreaterThan(-1);
    expect(both).toBe(land + 1);
    expect(h).toContain('Water area (sq mi)');
    const sparse = h.indexOf('Sparse test (under 55 per sq mi)');
    const rows = tableRows(html, /<caption[^>]*>\s*\d+ schools where we know the town/);
    expect(rows).toHaveLength(275);
    const meets = rows.filter((r) => r[sparse]!.startsWith('meets')).length;
    const notMeets = rows.filter((r) => r[sparse]!.startsWith('does not meet')).length;
    expect([meets, notMeets]).toEqual([105, 170]);
    // Row by row, the result is the land-only screen in the data (same order as the page: by name).
    const expected = data.schools
      .filter((s: { municipality: string | null }) => s.municipality !== null)
      .sort((a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name))
      .map((s: { sparse_screen_met: boolean | null; density: number }) => {
        expect(s.sparse_screen_met).toBe(s.density < 55);
        return s.sparse_screen_met ? 'meets' : 'does not meet';
      });
    expect(rows.map((r) => (r[sparse]!.startsWith('meets') ? 'meets' : 'does not meet'))).toEqual(expected);
    expect(rows.filter((r) => r[both]!.includes('only with water'))).toHaveLength(data.water_comparison.schools);
  });

  it('has no word glued to a link, bold or italic text anywhere on the page', () => {
    expect(gluedWords(html)).toEqual([]);
  });
});

describe.skipIf(!built)('links to the sparsity weights page', () => {
  it('from /methodology/ and /methodology/small-sparse/', () => {
    for (const page of ['methodology/index.html', 'methodology/small-sparse/index.html']) {
      const html = mainOf(readFileSync(new URL(page, dist), 'utf8'));
      const at = html.search(/<a href="[^"]*\/methodology\/sparsity-weights\/"/);
      expect(at).toBeGreaterThan(-1);
      // The new paragraph's words are not glued to its link.
      expect(gluedWords(html.slice(html.lastIndexOf('<p', at), html.indexOf('</p>', at)))).toEqual([]);
    }
  });
});
