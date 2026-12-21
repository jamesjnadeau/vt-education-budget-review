import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Copy pins for the public-text fixes from docs/law-and-aoe-audit/README.md
 * (E2, E3, E4/A8, C3). Source checks read the .astro files, so they run
 * without a site build. Built-page checks are skipped until the site is built.
 */
const pages = new URL('../pages/', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, pages), 'utf8');
const flat = (s: string) =>
  s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\{' '\}/g, ' ')
    .replace(/\s+/g, ' ');

const ltwadm = flat(read('ltwadm-error/index.astro'));
const smallSparse = read('methodology/small-sparse.astro');
const smallSparseText = flat(smallSparse);
const weights = flat(read('methodology/sparsity-weights/index.astro'));
const methodology = read('methodology/index.astro');

describe('E2: the LTWADM error page says what AOE promised', () => {
  it('no longer says AOE will redo FY2025, FY2026 and FY2027', () => {
    expect(ltwadm).not.toMatch(/will redo/i);
    expect(ltwadm).not.toContain('redo FY2025, FY2026 and FY2027');
  });

  it('quotes the commitment: a detailed analysis of the impact, with district-level impacts', () => {
    expect(ltwadm).toContain('complete and publicly share a detailed analysis of the impact');
    expect(ltwadm).toContain('including district-level impacts');
    expect(ltwadm).toContain('the error was also in its FY2025, FY2026 and FY2027 counts');
    expect(ltwadm).toContain('It has not said it will publish new counts');
  });

  it('still says when the last column will be filled', () => {
    expect(ltwadm).toContain('When AOE shares that analysis, we will see if it gives district counts for FY2026');
    expect(ltwadm).toContain('we will add them in the last column and link to them');
  });
});

describe('E3: the small/sparse methodology page cites the law that stands', () => {
  it('does not cite the repealed Act 73 Sec. 37', () => {
    expect(smallSparseText).not.toMatch(/Sec\. 37 creates/);
    expect(smallSparseText).toMatch(/repealed the earlier version, Sec\. 37 of Act 73/);
    expect(smallSparseText).not.toMatch(/legal numbers come from Act 73/);
    expect(smallSparseText).not.toContain('Every one is blank and unchecked');
  });

  it('cites 16 V.S.A. § 4019 as added by Act 170, Sec. 29', () => {
    expect(smallSparseText).toContain('16 V.S.A. § 4019');
    expect(smallSparseText).toContain('Act 170 of 2026, Sec. 29');
    expect(smallSparseText).not.toContain('Act 73 as amended');
  });

  it('works the signed counts out of the parameter file at build time', () => {
    expect(smallSparse).toMatch(/\.citation\.verified/);
    expect(smallSparseText).toContain('signed off by James Nadeau');
    expect(smallSparseText).toMatch(/still open/);
  });
});

describe('E3: the engine sentence for the density test cites § 4019', () => {
  const src = readFileSync(new URL('../../../model/src/small-sparse.ts', import.meta.url), 'utf8');
  it('does not say Act 73 defines a sparsely populated area', () => {
    expect(src).not.toContain('Act 73 defines');
    expect(src).toContain('16 V.S.A. § 4019');
  });
});

describe('E4/A8: the population year is our assumption, not the guide', () => {
  it('does not say the guide says FY2026 used three years before', () => {
    expect(weights).not.toContain("because the Agency's guide says FY2025 used 2022");
  });

  it('says we assume the same three-year gap the guide gives for FY2025', () => {
    expect(weights).toContain(
      "We assume the same three-year gap the guide gives for FY2025 (it used 2022 figures)",
    );
  });

  it("cites AOE's preliminary FY2028 calculator, which uses 2025 and fits the gap", () => {
    expect(weights).toContain('FY2028');
    expect(weights).toContain('2025 census');
  });
});

describe('C3: the grant amounts say they are before the inflation adjustment', () => {
  const label = 'in FY2025 dollars, before the inflation adjustment the law requires';
  it('the methodology table labels both grant rows, with the § 4019(d) cite', () => {
    expect(methodology).toContain(label);
    expect(methodology).toContain('§ 4019(d)');
    expect(methodology).toContain('statutory.grants.small_school.per_pupil');
    expect(methodology).toContain('statutory.grants.sparse_school.per_pupil');
  });

  it('the small/sparse methodology page names both amounts with the label and the cite', () => {
    expect(smallSparseText).toContain(label);
    expect(smallSparseText).toContain('§ 4019(d)');
    expect(smallSparseText).toContain('from fiscal year 2025 through the fiscal year for which the amount is being determined');
  });
});

describe('C4: the contingent sentence makes room for the tables that hold the law’s figures', () => {
  // Since 2026-12-21 the four § 4019 numbers (3157, 1954, 12, 55) are contingent: true with the
  // figure the law states (audit item C4.1), as the foundation formula's numbers already were.
  // A sentence saying every contingent number "holds no value at all" would contradict both tables.
  const text = flat(methodology);
  it('names the small and sparse grants table beside the foundation formula table as holding the law’s figures', () => {
    expect(text).toContain(
      "Two tables above are different: the foundation formula table, and the law's numbers in the small and sparse school grants table. They hold the figures the new law states.",
    );
    expect(text).not.toContain('The foundation formula table above is different.');
  });

  it('says those numbers are marked contingent, not unchecked (every one is signed)', () => {
    expect(text).toContain('They are marked contingent because they are not law yet');
    expect(text).not.toContain('They are marked not checked');
  });
});

const dist = new URL('../../dist/', import.meta.url);
const builtSmallSparse = new URL('methodology/small-sparse/index.html', dist);
const builtMethodology = new URL('methodology/index.html', dist);
const parametersJson = new URL('../generated/parameters.json', import.meta.url);

describe.skipIf(!existsSync(builtSmallSparse) || !existsSync(parametersJson))('built methodology pages', () => {
  const html = (u: URL) => flat(readFileSync(u, 'utf8').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ''));
  const sets = JSON.parse(readFileSync(parametersJson, 'utf8')) as Array<{
    file: string;
    parameters: Array<{ key: string; description: string; citation: { verified: boolean } }>;
  }>;
  const params = sets.find((s) => s.file.includes('small-sparse'))!.parameters;
  const statutory = params.filter((p) => p.key.startsWith('statutory.'));
  const framework = params.filter((p) => p.key.startsWith('framework.'));
  const open = params.filter((p) => !p.citation.verified);

  it('pins the signed counts to the parameter file', () => {
    const text = html(builtSmallSparse);
    const sv = statutory.filter((p) => p.citation.verified).length;
    const fv = framework.filter((p) => p.citation.verified).length;
    // "All 17 are" when every one is signed; "N of them are" otherwise (owner review, 2026-12-20).
    const how = (n: number, total: number) => (n === total ? `All ${total} are` : `${n} of them are`);
    expect(text).toContain(`The ${statutory.length} legal numbers come from 16 V.S.A. § 4019, as added by Act 170 of 2026, Sec. 29. ${how(sv, statutory.length)} checked against the act and signed off by James Nadeau`);
    expect(text).toContain(`The ${framework.length} framework numbers record`);
    expect(text).toContain(`${how(fv, framework.length)} signed off: James Nadeau`);
    expect(open).toHaveLength(2);
    expect(text).toContain('Two questions are still open');
    expect(text).not.toMatch(/\.\d+ of them|\.Two |open:[a-z]/);
    for (const q of open) expect(text).toContain((q as unknown as { description: string }).description);
    // The real file today: 17 statutory + 10 framework signed, 2 open.
    expect([sv, fv]).toEqual([17, 10]);
  });

  it('shows the grant label on the built methodology table', () => {
    const text = html(builtMethodology);
    expect(text.split('in FY2025 dollars, before the inflation adjustment the law requires').length - 1).toBeGreaterThanOrEqual(2);
  });
});
