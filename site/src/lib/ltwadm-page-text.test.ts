import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Build-text checks on the built LTWADM page and the lines on SU and town pages.
 * Skipped when the site has not been built. Astro drops the whitespace between a
 * word and an inline tag that starts the next source line, which glues words
 * together ("It isthe weighted").
 */
const dist = new URL('../../dist/', import.meta.url);
const page = new URL('ltwadm-error/index.html', dist);
const built = existsSync(page);

function mainOf(html: string): string {
  const m = /<main[\s\S]*?<\/main>/.exec(html);
  return (m ? m[0] : html).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '');
}

/** Every place a letter or digit touches an inline tag with no space between them, outside tag text. */
export function gluedWords(html: string): string[] {
  const out: string[] = [];
  const open = /([A-Za-z0-9])<(a|strong|em)\b/g;
  const close = /<\/(a|strong|em)>([A-Za-z0-9])/g;
  for (const re of [open, close]) {
    for (const m of html.matchAll(re)) out.push(html.slice(Math.max(0, m.index! - 20), m.index! + 60));
  }
  return out;
}

describe('gluedWords', () => {
  it('finds a word glued to the start or end of an inline tag, and nothing else', () => {
    expect(gluedWords('It is<a href="x">the</a> word')).toHaveLength(1);
    expect(gluedWords('A rate<strong>may</strong> be')).toHaveLength(1);
    expect(gluedWords('<a href="x">the</a>word')).toHaveLength(1);
    expect(gluedWords('It is <a href="x">the</a>. Then <strong>may</strong>, ok')).toHaveLength(0);
  });
});

describe.skipIf(!built)('built FY2026 page text', () => {
  it('has no word glued to a link or bold text', () => {
    expect(gluedWords(mainOf(readFileSync(page, 'utf8')))).toEqual([]);
  });

  it('says what it should and drops the words the review flagged', () => {
    const html = readFileSync(page, 'utf8');
    const text = mainOf(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(text).toContain('We checked that we get the same count AOE published for each district.');
    expect(text).toContain('Two of those groups matter here');
    expect(text).toContain('AOE says it made the same mistake in FY2025 and FY2027 too.');
    expect(text).toContain(
      "FY2027: We have not worked it out yet. To turn the counts into tax rates we need each district's FY2027 education spending, and we do not have that in a form we can use yet.",
    );
    expect(text).not.toMatch(/tax-rate information|lack.*FY2027 tax rates|do not have.*FY2027 tax rates/i);
    expect(text).toContain('AOE counts these on one year of students, not two');
    expect(text).toContain('The state totals include the unorganized towns and gores');
    expect(text).toContain('15,926 per student');
    expect(text).not.toMatch(/Coming later|student weights|same measure|\bpoor\b|The law counts these/);
    expect(html).toContain('students from low-income families and English learners for one year');
    expect(html).toContain('href="https://education.vermont.gov/sites/aoe/files/documents/edu-calculation-steps-for-long-term-weighted-average-daily-membership.pdf"');
  });

  it('has a header row for each of the 122 districts, once each', () => {
    const html = readFileSync(page, 'utf8');
    const headers = [...html.matchAll(/<tr class="ltw-group ltw-district">[\s\S]*?<\/tr>/g)].map((m) => m[0]);
    expect(headers).toHaveLength(122);
    expect(headers.some((h) => /Southwest Vermont Union Elementary School District #87/.test(h))).toBe(true);
    expect(headers.some((h) => /Athens Grafton School District/.test(h))).toBe(true);
  });

  it('SU and town pages with the LTWADM line have no glued words in it', () => {
    const files: URL[] = [];
    for (const dir of ['su', 'town']) {
      const root = new URL(`${dir}/`, dist);
      if (!existsSync(root)) continue;
      for (const d of readdirSync(root)) files.push(new URL(`${d}/index.html`, root));
    }
    let checked = 0;
    for (const f of files) {
      if (!existsSync(f)) continue;
      const html = readFileSync(f, 'utf8');
      const i = html.indexOf('pupil-count mistake');
      const j = html.indexOf('What happened');
      if (i < 0 && j < 0) continue;
      const m = /<(p class="ltw-line"|h2)[^>]*>[\s\S]*?<\/ul>|<p class="ltw-line">[\s\S]*?<\/p>/.exec(html.slice(Math.max(0, (i >= 0 ? i : j) - 80)));
      if (!m) continue;
      checked++;
      expect(gluedWords(m[0]), f.pathname).toEqual([]);
    }
    expect(checked).toBeGreaterThan(100);
  });
});

// Audit E10: the page linked the December 11 calculator, which AOE has since replaced. AOE re-posts the file under a new
// dated name, so the page links the newest version we have checked and AOE's own folder for the rest.
describe('the FY2028 calculator link on the LTWADM page', () => {
  const folder = new URL('../../../intake/aoe-weighting/fy2028/', import.meta.url);
  const source = readFileSync(new URL('../pages/ltwadm-error/index.astro', import.meta.url), 'utf8');
  const dated = readdirSync(folder)
    .map((f) => /^FY28 LTWADM Calculator (\d{4}-\d{2}-\d{2})\.xlsx$/.exec(f)?.[1])
    .filter((d): d is string => d !== undefined)
    .sort();
  const newest = dated[dated.length - 1] as string;

  it('links the newest version in intake/, so importing a newer one fails here until the page is updated', () => {
    expect(newest).toBe('2026-12-18');
    expect(source).toContain(`FY28%20LTWADM%20Calculator%20${newest}.xlsx`);
    for (const older of dated.slice(0, -1)) expect(source, older).not.toContain(`Calculator%20${older}.xlsx`);
  });

  it('says which version we checked and gives AOE’s folder for the others', () => {
    expect(source).toContain('the newest version we have checked is dated December 18, 2026');
    expect(source).toContain('School%20Finance%20Reports%2FLTWADM');
    expect(source).toContain('We rebuilt the December 18 version’s count for all');
  });

  it('no longer says only that AOE posted a calculator on December 11', () => {
    expect(source).not.toMatch(/On December 11, 2026, AOE did post a/);
  });
});

describe.skipIf(!built)('built FY2028 calculator text', () => {
  it('shows the dated link and the folder link in the built page', () => {
    const html = readFileSync(page, 'utf8');
    expect(html).toContain('FY28%20LTWADM%20Calculator%202026-12-18.xlsx');
    expect(html).toContain('December 18, 2026');
    expect(html).not.toContain('Calculator%202026-12-11.xlsx');
  });
});
