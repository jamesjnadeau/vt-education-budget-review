import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const page = (p: string) => readFileSync(new URL(`../pages/${p}`, import.meta.url), 'utf8');
const pages = {
  town: page('my/[year]/town/[slug].astro'),
  district: page('my/[year]/district/[slug].astro'),
  union: page('my/[year]/union/[slug].astro'),
  grouping: page('my/[year]/grouping/[number].astro'),
};
const stats = readFileSync(new URL('../components/JourneyStats.astro', import.meta.url), 'utf8');

describe('people labels and the 2020 second line', () => {
  it('town page names the July 2025 estimate', () => {
    expect(pages.town).toContain('peopleLabel="People (Census estimate, July 2025)"');
  });

  it.each(['district', 'union', 'grouping'] as const)('%s page names the July 2025 estimate', (k) => {
    expect(pages[k]).toContain('peopleLabel="People, combined (Census estimate, July 2025)"');
  });

  it.each(Object.keys(pages) as (keyof typeof pages)[])('%s page does not label people as the 2020 Census', (k) => {
    expect(pages[k]).not.toMatch(/peopleLabel="[^"]*2020 Census/);
  });

  it('every page passes the 2020 count to JourneyStats; the town page also passes the note', () => {
    for (const p of Object.values(pages)) expect(p).toContain('people2020={page.people2020}');
    expect(pages.town).toContain('peopleNote={page.peopleNote}');
  });

  it("JourneyStats tags a blank people figure 'no figure', not 'not published'", () => {
    expect(stats).toContain("'no figure'");
  });

  it('JourneyStats prints the 2020 count only when it has a value, and the note when given', () => {
    expect(stats).toMatch(/people2020\?: Figure<number>/);
    expect(stats).toContain('2020 Census count:');
    expect(stats).toMatch(/peopleNote &&/);
  });

  it('town page share cards are not titled "Census share" (they show students and people)', () => {
    expect(pages.town).not.toContain('Census share of');
    expect(pages.town).toContain("Your town's share of the school district");
    expect(pages.town).toContain("Your town's number of people");
  });
});
