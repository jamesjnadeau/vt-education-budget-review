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
      "Both density columns use the same people: the Agency of Education's figure for July 1, 2024.",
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
        'Alburgh (74.5 on land, 45.7 with water), Ferrisburgh (56.7 on land, 44.0 with water), ' +
        'South Hero (115.8 on land, 37.2 with water), West Windsor (55.1 on land, 54.9 with water) and ' +
        'Wilmington (56.7 on land, 54.0 with water). That is 5 schools. The other 176 towns with a school stay on the same side of 55 either way.',
    );
  });

  it('shows land only and land + water density side by side, and the sparse test still follows land', () => {
    const h = headers(html, /<caption[^>]*>\s*\d+ schools where we know the town/);
    const land = h.indexOf('Density, land only (July 1, 2024 figure; used by the test)');
    const both = h.indexOf('Density, land and water (July 1, 2024 figure; to compare only)');
    expect(land).toBeGreaterThan(-1);
    expect(both).toBe(land + 1);
    expect(h).toContain('Water area (sq mi)');
    const sparse = h.indexOf('Sparse test (under 55 per sq mi)');
    const rows = tableRows(html, /<caption[^>]*>\s*\d+ schools where we know the town/);
    expect(rows).toHaveLength(275);
    const meets = rows.filter((r) => r[sparse]!.startsWith('meets')).length;
    const notMeets = rows.filter((r) => r[sparse]!.startsWith('does not meet')).length;
    expect([meets, notMeets]).toEqual([103, 172]);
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

  it("names the sparse test's figure as the Agency's July 1, 2024 one, and says why", () => {
    for (const s of [
      "The sparse test uses the Agency of Education's population figure for each town as of July 1, 2024.",
      // The file name is a link, so the period after it reads as " ." here.
      'It is a Census Bureau estimate, from the file the Agency gave the State Board of Education in 2025 .',
      'The law counts the people in a town "as of July 1 of the year of determination." It does not say which year, or which count.',
      'The 2020 Census counted people on April 1, not July 1.',
      'In 2025, the State Board used this same file to mark which towns are sparse, under the same 55-person line.',
      'We are asking the Agency of Education which year it will use.',
      'Until it says, the table also shows the 2020 count and the July 1, 2025 estimate, so you can compare.',
      "The sparse test uses the Agency of Education's figure for July 1, 2024. We also hold three Census figures: decennial_2020, acs_5yr, pep_july1_2025. The table shows the 2020 count and the July 1, 2025 estimate beside the test's figure.",
    ]) {
      expect(words).toContain(s);
    }
    expect(html).toMatch(/<a href="[^"]*edu-sbe-schools-sparsity-pop-density-2025\.xlsx" rel="noopener"[^>]*>the file the Agency gave the State Board of Education in 2025<\/a>/);
    for (const gone of [
      'The sparse test uses the Census 2020 count for the town.',
      'so we chose the 2020 count',
      'The tests use the 2020 count',
      'the tests use the first',
      'Density, land only (2020 count)',
    ]) {
      expect(words).not.toContain(gone);
    }
  });

  it('names the two schools that come out differently on the 2020 count, with both densities and the town counts', () => {
    expect(words).toContain(
      'Of the 180 towns with a school, 97 are sparse on the July 1, 2024 figure and 99 on the 2020 count. ' +
        '2 schools come out differently (people per square mile): ' +
        'Newport Town School in Newport Town, 58.3 on the July 1, 2024 figure and 36.7 on the 2020 count; ' +
        'Albert Bridge School (West Windsor) in West Windsor, 55.1 on the July 1, 2024 figure and 54.4 on the 2020 count. ' +
        'Each one is sparse on the 2020 count but not on the July 1, 2024 figure. The table marks them.',
    );
  });

  it('shows the 2020 count density beside the test figure for every school and marks exactly the two that flip', () => {
    const marker = /<caption[^>]*>\s*\d+ schools where we know the town/;
    const h = headers(html, marker);
    const pop2020 = h.indexOf('Population (2020 count)');
    const d2020 = h.indexOf('Density, land only (2020 count; to compare only)');
    expect(h.indexOf('Population (July 1, 2024 figure)')).toBeGreaterThan(-1);
    expect(pop2020).toBeGreaterThan(h.indexOf('Density, land and water (July 1, 2024 figure; to compare only)'));
    expect(d2020).toBe(pop2020 + 1);
    expect(h).toContain('Population (July 2025 est.)');
    expect(h).toContain('Density (July 2025 est.)');
    const rows = tableRows(html, marker);
    // The City of Essex Junction has no 2020 count of its own: a dash, not a number.
    for (const r of rows) expect(r[d2020]).toMatch(r[1] === 'ESSEX JUNCTION' ? /^—$/ : /^\d+\.\d/);
    const marked = rows.filter((r) => r[d2020]!.includes('sparse on the 2020 count, not on the 2024 figure'));
    expect(marked.map((r) => [r[0], r[d2020]])).toEqual([
      ['Albert Bridge School (West Windsor)', '54.4 sparse on the 2020 count, not on the 2024 figure'],
      ['Newport Town School', '36.7 sparse on the 2020 count, not on the 2024 figure'],
    ]);
  });

  it('says every school town is in the Agency file and how the three village districts are counted', () => {
    expect(words).toContain(
      "Every town with a school is in the Agency's file. Three of them are villages that run their own school district, " +
        "in Barton, Bennington and Bradford. The file lists whole towns only, so for these we use the whole town's people " +
        "and the whole town's land.",
    );
  });

  it('compares all four figures and lists the 8 school towns that flip among them, West Windsor included', () => {
    expect(words).toContain(
      '8 towns with a school flip between sparse and not sparse depending on which figure is used ' +
        '(people per square mile: July 1, 2024 figure, 2020 count, 2019 to 2023 estimate, July 1, 2025 estimate; the test uses the first):',
    );
    expect(words).toContain('West Windsor 55.1, 54.4, 44.7 and 54.8');
    expect(words).toContain('Newport Town 58.3, 36.7, 35.7 and 62.2');
    // One decimal place throughout, even for a whole number.
    expect(words).toContain('Richford 54.0, 54.6, 57.8 and 53.9');
    expect(words).toContain('For these schools, the sparse test is a toss-up until the State says which figure it uses.');
  });

  it('has no word glued to a link, bold or italic text anywhere on the page', () => {
    expect(gluedWords(html)).toEqual([]);
  });
});

describe.skipIf(!built)('built /methodology/small-sparse/ names the population the sparse test uses', () => {
  it("says the test uses the Agency's July 1, 2024 figure and the Census counts are shown beside it", () => {
    const html = readFileSync(new URL('methodology/small-sparse/index.html', dist), 'utf8');
    const words = text(mainOf(html));
    expect(words).toContain(
      "The sparse test itself uses the Agency of Education's figure for July 1, 2024, from its 2025 file for the State Board.",
    );
    expect(words).not.toContain('Pulled for both the 10-year census and the ACS series');
    // The sentence before it ends in a period, and the next one starts after a space.
    expect(html).toContain('town-level numbers. This build had one.');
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
