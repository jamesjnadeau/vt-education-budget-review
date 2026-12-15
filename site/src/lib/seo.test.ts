import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  breadcrumbJsonLd,
  describe as describePage,
  ldScript,
  organizationJsonLd,
  robotsTxt,
  websiteJsonLd,
  type DescribeKind,
} from './seo.ts';

describe('robotsTxt', () => {
  it('adds a Sitemap line after the rules when the site has a real address', () => {
    expect(robotsTxt('A\n', 'https://x.org')).toBe('A\n\nSitemap: https://x.org/sitemap-index.xml\n');
  });

  it('serves the rules unchanged, with no Sitemap line and nothing added, in previews', () => {
    expect(robotsTxt('A\n', null)).toBe('A\n');
  });

  it('keeps the crawler rules byte for byte what they were when they were a static file', () => {
    const rules = readFileSync(new URL('./robots-rules.txt', import.meta.url));
    expect(createHash('sha256').update(rules).digest('hex')).toBe(
      'f8979c9e62e1789bbc54186520bd909ee64b5544e2dddbacc8c007eef947edb0',
    );
  });
});

const RATE = '$1.8916 per $100 of value';
const addison = { name: 'Addison', year: 2026 };

describe('describe', () => {
  it('names the rate on a town page when there is one', () => {
    expect(describePage('my-town', { ...addison, rate: RATE })).toBe(
      "Addison's school tax rate for fiscal year 2026 is $1.8916 per $100 of value. See student counts, people who live there, and the source for each number.",
    );
  });

  it('leaves the rate out of a town page when it is blank', () => {
    const blank =
      "See Addison's school tax rate, student counts, and people who live there for fiscal year 2026, with the source for each number.";
    expect(describePage('my-town', { ...addison, rate: null })).toBe(blank);
    expect(describePage('my-town', { ...addison, rate: undefined })).toBe(blank);
    expect(describePage('my-town', { ...addison, rate: '' })).toBe(blank);
  });

  it('says the same thing for a district, a union and a grouping page', () => {
    const text =
      'Addison: school tax rates, student counts, and people who live in its towns, for fiscal year 2026. Each number shows its source.';
    for (const kind of ['my-district', 'my-union', 'my-grouping'] as const) {
      expect(describePage(kind, addison)).toBe(text);
    }
  });

  it('describes a town page with only the facts the page shows', () => {
    const district = 'Addison Central';
    const union = 'Addison Central Supervisory District';
    expect(describePage('town', { name: 'Addison', district, union })).toBe(
      "Addison is a Vermont town. School district: Addison Central. Supervisory union: Addison Central Supervisory District. See the state's ID numbers for it.",
    );
    expect(describePage('town', { name: 'Addison', district, union: null })).toBe(
      "Addison is a Vermont town. School district: Addison Central. See the state's ID numbers for it.",
    );
    expect(describePage('town', { name: 'Addison', district: null, union })).toBe(
      "Addison is a Vermont town. Supervisory union: Addison Central Supervisory District. See the state's ID numbers for it.",
    );
    expect(describePage('town', { name: 'Addison' })).toBe("See the state's ID numbers for Addison.");
  });

  it('describes a supervisory union page, naming member districts only when it has some', () => {
    expect(describePage('su', { name: 'Addison', members: 3 })).toBe(
      'Addison: see its member districts, towns, schools, and budget documents, and where each number comes from.',
    );
    for (const members of [0, null, undefined]) {
      expect(describePage('su', { name: 'Addison', members })).toBe(
        "See what the state's records say about Addison, including its status and where each number comes from.",
      );
    }
  });

  it('describes the pages that show no figures without any figure', () => {
    expect(describePage('grouping', { name: 'Addison' })).toBe(
      'Addison, a Vermont school district merger study group. See who is in it, its budgets where we have them, and where each number comes from.',
    );
    expect(describePage('tracker', { name: 'Addison' })).toBe(
      'Where the Addison merger study stands: who is in the group, how it is doing, when it meets next, and what it has done so far.',
    );
  });

  it('is 100 to 155 characters for a short name, in every kind', () => {
    const kinds: DescribeKind[] = ['my-town', 'my-district', 'my-union', 'my-grouping', 'town', 'su', 'grouping', 'tracker'];
    const full = { ...addison, rate: RATE, district: 'Addison Central', union: 'Addison Central Supervisory District', members: 3 };
    for (const kind of kinds) {
      const n = describePage(kind, full).length;
      expect(n, kind).toBeGreaterThanOrEqual(100);
      expect(n, kind).toBeLessThanOrEqual(155);
    }
  });

  it('never lets a blank figure leak into the text', () => {
    const kinds: DescribeKind[] = ['my-town', 'my-district', 'my-union', 'my-grouping', 'town', 'su', 'grouping', 'tracker'];
    for (const kind of kinds) {
      const text = describePage(kind, { ...addison, rate: null });
      expect(text, kind).not.toMatch(/\$|null|undefined|NaN/);
    }
  });

  it('refuses a year-based page without a year', () => {
    expect(() => describePage('my-town', { name: 'Addison' })).toThrow();
  });
});

describe('JSON-LD', () => {
  it('describes the site as a WebSite, with no search action', () => {
    expect(websiteJsonLd('https://x.org')).toEqual({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'Vermont School Budgets',
      url: 'https://x.org/',
    });
  });

  it('describes the project as an Organization and links its repository when there is one', () => {
    expect(organizationJsonLd('https://x.org', 'https://github.com/a/b')).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'Vermont School Budgets',
      url: 'https://x.org/',
      sameAs: ['https://github.com/a/b'],
    });
    expect('sameAs' in organizationJsonLd('https://x.org', null)).toBe(false);
  });

  it('numbers breadcrumb items from 1 with absolute addresses', () => {
    expect(
      breadcrumbJsonLd('https://x.org', [
        { name: 'Home', path: '/' },
        { name: 'FAQ', path: '/faq/' },
      ]),
    ).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://x.org/' },
        { '@type': 'ListItem', position: 2, name: 'FAQ', item: 'https://x.org/faq/' },
      ],
    });
  });

  it('cannot be closed early by a name that holds a script tag or a quote', () => {
    const obj = { name: '</script><b>"quoted" & O\'Neil' };
    const text = ldScript(obj);
    expect(text).not.toContain('</script>');
    expect(text).not.toContain('<');
    expect(JSON.parse(text)).toEqual(obj);
  });
});
