import { describe, expect, it } from 'vitest';
import {
  ALLOWED_TAGS,
  FAQ,
  faqHref,
  faqJsonLd,
  rebaseLinks,
  tagsIn,
  wordCount,
  type FaqEntry,
} from './faq.ts';
import { EXPLAIN } from './rate-copy.ts';

const ids = FAQ.map((e) => e.id);
const rootHrefs = (html: string) => [...html.matchAll(/href="(\/[^"]*)"/g)].map((m) => m[1]!);

describe('faq helpers', () => {
  it('builds the address of one answer', () => {
    expect(faqHref('cla')).toBe('/faq/#cla');
  });

  it('counts words with the tags stripped', () => {
    expect(wordCount('<p>One <a href="/x">two</a> three.</p>')).toBe(3);
  });

  it('lists every tag, opening and closing', () => {
    expect(tagsIn('<p><em>a</em></p>')).toEqual(['p', 'em', 'em', 'p']);
  });

  it('prefixes site links only', () => {
    const html = '<a href="/faq/">x</a> <a href="https://a.gov/">y</a> <a href="#z">z</a>';
    expect(rebaseLinks(html, 'https://s.org')).toBe(
      '<a href="https://s.org/faq/">x</a> <a href="https://a.gov/">y</a> <a href="#z">z</a>',
    );
    expect(rebaseLinks(html, '')).toBe(html);
  });
});

describe('faq entries', () => {
  it.each(FAQ.map((e) => [e.id, e] as [string, FaqEntry]))('%s has the agreed shape', (_id, e) => {
    expect(e.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(e.short).not.toContain('<');
    expect(e.short).toMatch(/[.?!]$/);
    const words = wordCount(e.body);
    expect(words).toBeGreaterThanOrEqual(80);
    expect(words).toBeLessThanOrEqual(150);
    for (const tag of tagsIn(e.body)) expect(ALLOWED_TAGS).toContain(tag);
    expect(e.body).not.toContain('<!');
    expect(e.sources.length).toBeGreaterThanOrEqual(1);
    for (const s of e.sources) expect(s.url).toMatch(/^https:\/\//);
    expect(e.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(e.readMore.href).toMatch(/^\/explanations\//);
    for (const href of rootHrefs(e.body)) expect(href).toMatch(/^\/(explanations\/|faq\/#|my\/)/);
  });

  it('gives every answer its own id', () => {
    expect(new Set(ids).size).toBe(FAQ.length);
  });

  it('links between answers only to answers that exist', () => {
    for (const e of FAQ) {
      for (const href of rootHrefs(e.body).filter((h) => h.startsWith('/faq/#'))) {
        expect(ids).toContain(href.slice('/faq/#'.length));
      }
    }
  });

  it('keeps the two moved notes first, then the credit lag', () => {
    expect(ids.slice(0, 3)).toEqual(['cla', 'property-tax-credit', 'credit-lag']);
  });

  it('is the agreed set of questions, in order', () => {
    expect(ids).toEqual([
      'cla',
      'property-tax-credit',
      'credit-lag',
      'tax-up-budget-flat',
      'excess-spending',
      'budget-fails',
      'where-money-goes',
      'reappraisal',
      'nonhomestead',
      'homestead-declaration',
      'read-the-rate',
      'low-rate-towns',
      'renters',
      'act-73',
    ]);
  });

});

describe('links from other pages', () => {
  it('points EXPLAIN at answers that exist', () => {
    expect(EXPLAIN.cla).toBe(faqHref('cla'));
    expect(EXPLAIN.credit).toBe(faqHref('property-tax-credit'));
    expect(ids).toContain('cla');
    expect(ids).toContain('property-tax-credit');
  });
});

describe('structured data', () => {
  const ld = faqJsonLd(FAQ, 'https://s.org') as {
    '@type': string;
    mainEntity: { name: string; acceptedAnswer: { text: string } }[];
  };

  it('is one FAQPage with every question', () => {
    expect(ld['@type']).toBe('FAQPage');
    expect(ld.mainEntity.length).toBe(FAQ.length);
    expect(ld.mainEntity[0]!.name).toBe(FAQ[0]!.question);
  });

  it('uses absolute links only', () => {
    for (const q of ld.mainEntity) expect(q.acceptedAnswer.text).not.toContain('href="/');
  });
});
